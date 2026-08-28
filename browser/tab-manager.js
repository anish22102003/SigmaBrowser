const { createBrowserView } = require('./browser-view');
const { resolveURL } = require('./navigation');

class TabManager {
  constructor(mainWindow) {
    this.mainWindow = mainWindow;
    this.tabs = new Map(); // tabId -> tabObject
    this.activeTabId = null;
    this.closedTabsQueue = []; // For "Reopen closed tab" feature
    this.lastValidatedBounds = null;
  }

  createTab(url = 'home', isPrivate = false) {
    const tabId = 'tab-' + Date.now() + '-' + Math.floor(Math.random() * 1000);

    const view = createBrowserView(isPrivate, (manifestInfo) => {
      const t = this.tabs.get(tabId);
      if (!t) return;

      // Skip HLS files since they are processed in media-detector.js
      if (manifestInfo.type === 'hls' || manifestInfo.url.includes('.m3u8')) return;

      // Skip template/master placeholder manifests (contain "_TPL_")
      if (manifestInfo.url.includes('_TPL_')) return;

      // Extract quality label like "144p", "480p", "720p", "1080p" from the URL
      const qualityMatch = manifestInfo.url.match(/(\d{3,4})p(?!.*\d{3,4}p)/);
      const qualityNum = qualityMatch ? parseInt(qualityMatch[1], 10) : 0;

      // Build a "base key" for the video by stripping the quality segment,
      // so all renditions of the same video group together
      const baseKey = manifestInfo.url.replace(/\/\d{3,4}p\.av1/, '/__STREAM__');

      if (!t._streamGroups) t._streamGroups = new Map();

      const existing = t._streamGroups.get(baseKey);
      if (existing && existing.qualityNum >= qualityNum) {
        // Already have an equal or better quality for this video, ignore this one
        return;
      }

      const entry = {
        url: manifestInfo.url,
        type: manifestInfo.type,
        mimeType: 'video/mp4',
        width: 0,
        height: 0,
        duration: 0,
        filename: 'stream-' + Date.now() + '.mp4',
        isStream: true,
        isBlob: false,
        isProtected: false,
        qualityLabel: qualityNum ? `${qualityNum}p` : 'Unknown quality'
      };

      if (existing) {
        // Replace the old lower-quality entry in mediaList with this better one
        const idx = t.mediaList.indexOf(existing.entry);
        if (idx !== -1) t.mediaList.splice(idx, 1, entry);
      } else {
        t.mediaList.push(entry);
      }

      t._streamGroups.set(baseKey, { qualityNum, entry });

      this.mainWindow.webContents.send('stream-manifest-detected', {
        tabId,
        ...manifestInfo
      });
    });

    const resolvedUrl = resolveURL(url);
    const isHome = resolvedUrl === 'home';

    const tab = {
      id: tabId,
      view: view,
      webContentsId: view.webContents.id,
      url: resolvedUrl,
      title: isHome ? 'New Tab' : 'Loading...',
      favicon: '',
      loading: !isHome,
      progress: isHome ? 0 : 0.1,
      isPrivate: isPrivate,
      mediaList: [],
      mediaUrls: new Set(),
      drmRequested: false
    };

    this.tabs.set(tabId, tab);

    // Setup event listeners for WebContents
    this._setupWebContentsListeners(tab);

    // Add view to mainWindow
    this.mainWindow.contentView.addChildView(view);

    // Start navigation
    if (isHome) {
      view.webContents.loadURL('about:blank').catch(err => {});
    } else {
      view.webContents.loadURL(resolvedUrl).catch(err => {
        console.error(`Failed to load URL ${resolvedUrl}:`, err);
      });
    }

    // Notify UI of new tab
    this.mainWindow.webContents.send('tab-created', {
      id: tab.id,
      url: tab.url,
      title: tab.title,
      favicon: tab.favicon,
      loading: tab.loading,
      isPrivate: tab.isPrivate
    });

    // Set active if first tab
    if (this.tabs.size === 1) {
      this.switchTab(tabId);
    } else {
      // Hide inactive view
      view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    }

    return tab;
  }

  switchTab(tabId) {
    if (!this.tabs.has(tabId)) return;

    const prevActiveTab = this.getActiveTab();
    if (prevActiveTab) {
      // Hide previous view by setting bounds to 0
      prevActiveTab.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    }

    this.activeTabId = tabId;
    const activeTab = this.getActiveTab();

    // Show active view by restoring bounds
    if (activeTab && this.lastValidatedBounds) {
      activeTab.view.setBounds(this.lastValidatedBounds);
      // Bring view to front
      this.mainWindow.contentView.addChildView(activeTab.view);
    }

    // Notify UI about changed tab and its current mediaState
    this.mainWindow.webContents.send('active-tab-changed', {
      activeTabId: tabId,
      url: activeTab.url,
      title: activeTab.title,
      favicon: activeTab.favicon,
      loading: activeTab.loading,
      isPrivate: activeTab.isPrivate,
      mediaList: activeTab.mediaList,
      canGoBack: activeTab.view.webContents.canGoBack(),
      canGoForward: activeTab.view.webContents.canGoForward()
    });
  }

  closeTab(tabId) {
    if (!this.tabs.has(tabId)) return;

    const tab = this.tabs.get(tabId);

    // Add to closed queue (max 15 items) for reopen functionality
    this.closedTabsQueue.push({
      url: tab.url,
      isPrivate: tab.isPrivate
    });
    if (this.closedTabsQueue.length > 15) {
      this.closedTabsQueue.shift();
    }

    // Remove from main window
    this.mainWindow.contentView.removeChildView(tab.view);

    // Destroy WebContents
    tab.view.webContents.destroy();

    this.tabs.delete(tabId);

    // Notify UI
    this.mainWindow.webContents.send('tab-closed', tabId);

    // If active tab closed, switch to another
    if (this.activeTabId === tabId) {
      if (this.tabs.size > 0) {
        const nextTabId = this.tabs.keys().next().value;
        this.switchTab(nextTabId);
      } else {
        this.activeTabId = null;
        // Create an empty tab if none left
        this.createTab();
      }
    }
  }

  reopenClosedTab() {
    if (this.closedTabsQueue.length === 0) return;
    const closedTab = this.closedTabsQueue.pop();
    this.createTab(closedTab.url, closedTab.isPrivate);
  }

  duplicateTab(tabId) {
    const tab = this.tabs.get(tabId);
    if (!tab) return;
    this.createTab(tab.url, tab.isPrivate);
  }

  resizeActiveTab(rect) {
    const activeTab = this.getActiveTab();
    if (!activeTab || !this.mainWindow) return;

    const winBounds = this.mainWindow.getContentBounds();

    // Clamp values in main process to ensure views don't overlay navigation toolbars
    const minHeaderHeight = 40; // Title bar minimum
    const maxHeaderHeight = 150;

    let x = Math.max(0, Math.min(rect.x, winBounds.width - 50));
    let y = Math.max(minHeaderHeight, Math.min(rect.y, maxHeaderHeight));
    let width = Math.max(10, Math.min(rect.width, winBounds.width - x));
    let height = Math.max(10, Math.min(rect.height, winBounds.height - y));

    this.lastValidatedBounds = { x, y, width, height };

    activeTab.view.setBounds(this.lastValidatedBounds);
  }

  navigateActiveTab(url) {
    const activeTab = this.getActiveTab();
    if (!activeTab) {
      console.log(`[Navigation Request Failed] No active tab found.`);
      return;
    }

    console.log(`[Navigation Request] Input: "${url}", Active Tab ID: "${activeTab.id}"`);

    const resolvedUrl = resolveURL(url);
    console.log(`[Navigation Request] Resolved URL: "${resolvedUrl}"`);

    activeTab.url = resolvedUrl;

    // Ensure WebContentsView is attached to the main window
    try {
      this.mainWindow.contentView.addChildView(activeTab.view);
    } catch (e) {
      // Ignore if already attached
    }

    // Ensure the view has valid non-zero bounds if it's not a home page
    if (resolvedUrl !== 'home' && resolvedUrl !== 'about:blank') {
      if (this.lastValidatedBounds) {
        activeTab.view.setBounds(this.lastValidatedBounds);
      } else {
        const winBounds = this.mainWindow.getContentBounds();
        this.lastValidatedBounds = {
          x: 0,
          y: 85, // Default header height
          width: winBounds.width,
          height: winBounds.height - 85
        };
        activeTab.view.setBounds(this.lastValidatedBounds);
      }
    } else {
      activeTab.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    }

    // Start navigation
    if (resolvedUrl === 'home') {
      activeTab.view.webContents.loadURL('about:blank').catch(err => {
        console.log(`[Navigation Failure] Tab ID: "${activeTab.id}", Error loading homepage:`, err);
      });
    } else {
      activeTab.loading = true;
      activeTab.progress = 0.1;
      activeTab.view.webContents.loadURL(resolvedUrl).catch(err => {
        console.log(`[Navigation Failure] Tab ID: "${activeTab.id}", loadURL failed:`, err);
      });
    }

    // Notify UI immediately to trigger transitions (hiding homepage overlay, starting progress bar, etc.)
    this._notifyTabUpdate(activeTab);
  }

  goBack() {
    const activeTab = this.getActiveTab();
    if (activeTab && activeTab.view.webContents.canGoBack()) {
      activeTab.view.webContents.goBack();
    }
  }

  goForward() {
    const activeTab = this.getActiveTab();
    if (activeTab && activeTab.view.webContents.canGoForward()) {
      activeTab.view.webContents.goForward();
    }
  }

  reload() {
    const activeTab = this.getActiveTab();
    if (activeTab) {
      activeTab.view.webContents.reload();
    }
  }

  getActiveTab() {
    return this.tabs.get(this.activeTabId);
  }

  getTab(tabId) {
    return this.tabs.get(tabId);
  }

  getTabByWebContentsId(webContentsId) {
    for (const tab of this.tabs.values()) {
      if (tab.webContentsId === webContentsId) {
        return tab;
      }
    }
    return null;
  }

  _setupWebContentsListeners(tab) {
    const wc = tab.view.webContents;

    wc.on('console-message', (event, level, message, line, sourceId) => {
      console.log(`[Tab ${tab.id} Console] Line ${line}: ${message}`);
    });

    wc.on('did-start-loading', () => {
      // Don't mark as loading if we are loading homepage (about:blank)
      if (tab.url === 'home') {
        return;
      }
      tab.loading = true;
      tab.progress = 0.1;
      this._notifyTabUpdate(tab);
    });

    wc.on('did-stop-loading', () => {
      if (tab.url === 'home') {
        return;
      }
      tab.loading = false;
      tab.progress = 1.0;
      this._notifyTabUpdate(tab);
    });

    wc.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
      tab.loading = false;
      tab.progress = 0;
      this._notifyTabUpdate(tab);

      // Ignore ERR_ABORTED (-3)
      if (errorCode === -3) {
        return;
      }

      console.log(`[Navigation Failure] Tab ID: "${tab.id}", URL: "${validatedURL}", Error: ${errorDescription} (${errorCode})`);

      // Load a custom error page directly into the web contents
      const errorHtml = `
        <html>
          <head>
            <title>Navigation Failed</title>
            <style>
              body {
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                background-color: #f8fafc;
                color: #0f172a;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                height: 100vh;
                margin: 0;
                text-align: center;
              }
              .container {
                max-width: 500px;
                padding: 40px;
                background: white;
                border-radius: 12px;
                box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
                border: 1px solid #e2e8f0;
              }
              h1 {
                color: #ff3e3e;
                font-size: 24px;
                margin-bottom: 16px;
              }
              p {
                color: #64748b;
                font-size: 15px;
                margin-bottom: 24px;
                line-height: 1.5;
              }
              .btn {
                background-color: #ff3e3e;
                color: white;
                border: none;
                padding: 10px 20px;
                font-size: 14px;
                border-radius: 6px;
                cursor: pointer;
                text-decoration: none;
                transition: background-color 0.2s;
              }
              .btn:hover {
                background-color: #e02f2f;
              }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Failed to load page</h1>
              <p>The browser could not load <strong>${validatedURL}</strong>.<br><br>Reason: ${errorDescription} (${errorCode})</p>
              <button class="btn" onclick="window.location.reload()">Retry</button>
            </div>
          </body>
        </html>
      `;

      if (tab.url === validatedURL) {
        wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`).catch(() => {});
      }
    });

    wc.on('did-finish-load', () => {
      if (tab.url !== 'home' && tab.url !== 'about:blank') {
        console.log(`[Navigation Success] Tab ID: "${tab.id}", Loaded URL: "${tab.url}"`);
      }
    });

    wc.on('page-title-updated', (event, title) => {
      tab.title = title || 'Untitled';
      this._notifyTabUpdate(tab);
    });

    wc.on('page-favicon-updated', (event, favicons) => {
      if (favicons && favicons.length > 0) {
        tab.favicon = favicons[0];
        this._notifyTabUpdate(tab);
      }
    });

    wc.on('did-navigate', (event, url) => {
      // If we are currently loading the homepage and the webContents nav report is about:blank, preserve 'home'
      if (tab.url === 'home' && url === 'about:blank') {
        console.log(`[Navigation Success] Tab ID: "${tab.id}", Loaded Homepage`);
        return;
      }

      tab.url = url;
      // Clear tab media list on new page navigation to avoid leaks from old page
      tab.mediaList = [];
      tab.mediaUrls.clear();
      tab.drmRequested = false;
      tab._streamGroups = new Map();

      this._notifyTabUpdate(tab);
      // Trigger history record event (we'll capture this in storage manager)
      this.mainWindow.webContents.send('history-record-navigate', {
        title: tab.title,
        url: tab.url,
        time: Date.now()
      });

      console.log(`[Navigation Success] Tab ID: "${tab.id}", Loaded URL: "${url}"`);
    });

    wc.on('did-navigate-in-page', (event, url) => {
      tab.url = url;
      this._notifyTabUpdate(tab);
    });
  }

  resendTabState() {
    for (const tab of this.tabs.values()) {
      this.mainWindow.webContents.send('tab-created', {
        id: tab.id,
        url: tab.url,
        title: tab.title,
        favicon: tab.favicon,
        loading: tab.loading,
        isPrivate: tab.isPrivate
      });
    }
    if (this.activeTabId) {
      this.switchTab(this.activeTabId);
    }
  }

  _notifyTabUpdate(tab) {
    const payload = {
      id: tab.id,
      url: tab.url,
      title: tab.title,
      favicon: tab.favicon,
      loading: tab.loading,
      progress: tab.progress,
      isPrivate: tab.isPrivate,
      canGoBack: tab.view.webContents.canGoBack(),
      canGoForward: tab.view.webContents.canGoForward()
    };

    // Send to UI renderer
    this.mainWindow.webContents.send('tab-updated', payload);

    // Also if this is the active tab, notify the controls
    if (tab.id === this.activeTabId) {
      this.mainWindow.webContents.send('active-tab-updated', payload);
    }
  }
}

module.exports = TabManager;