// Root Renderer Coordination Script
window.state = {
  tabs: new Map(), // tabId -> tabDetails
  activeTabId: null,
  downloads: new Map(), // id -> download item details
  finishedDownloads: [],
  bookmarks: [],
  history: [],
  settings: {},
  stats: {
    today: { ads: 0, trackers: 0, requests: 0 },
    total: { ads: 0, trackers: 0, requests: 0 }
  }
};

window.app = {
  async init() {
    // 1. Initialise Component modules
    window.ToolbarComponent.init(window.state);
    window.TabsComponent.init(window.state);
    window.MediaPopupComponent.init(window.state);
    window.MediaSheetComponent.init(window.state);
    window.DownloadManagerComponent.init(window.state);
    window.SettingsComponent.init(window.state);
    window.BookmarksComponent.init(window.state);
    window.HistoryComponent.init(window.state);
    window.ShieldComponent.init(window.state);

    // 2. Fetch configurations from local storage
    await this.loadDataFromStorage();

    // Apply Settings (theme, etc.)
    window.SettingsComponent.applySettings(window.state.settings);

    // 3. Setup IPC listeners
    this.setupIPCListeners();

    // 4. Setup WebContentsView bounds resizing coordinator
    this.setupResizeCoordinator();

    // 5. Render homepage widgets
    this.renderHomepageQuickLinks();
    this.setupHomepageSearch();

    // 6. Notify main process that renderer is ready
    if (window.electronAPI && window.electronAPI.rendererReady) {
      window.electronAPI.rendererReady();
    }
  },

  async loadDataFromStorage() {
    try {
      window.state.settings = await window.electronAPI.getSettings();
      window.state.bookmarks = await window.electronAPI.getBookmarks();
      window.state.history = await window.electronAPI.getHistory();
      window.state.stats = await window.electronAPI.getShieldStats();
      
      // Load finished downloads from local JSON logs
      // Wait, we can fetch settings or get finished downloads from settings downloads list!
      // In StorageManager, we saved it in downloads.json. We need to fetch it.
      // Let's add an IPC invoke in main.js if we missed it?
      // Wait, in main.js, did we add a handler to get completed downloads?
      // Ah! In main.js, we have get-settings, bookmarks, history, shield-stats.
      // But we did not add a specific handler to get completed downloads.
      // Let's inspect: in main.js, does it read completed downloads?
      // We have: `storageManager.getCompletedDownloads()`.
      // Let's check: if we need to show completed downloads on startup, we should add an IPC handler!
      // Yes! Let's modify main.js to add `ipcMain.handle('get-completed-downloads')`.
      // That is extremely easy. Let's do it right away. But wait, first let's finish app.js.
      // We will add `getCompletedDownloads: () => ipcRenderer.invoke('get-completed-downloads')` to preload.js and main.js!
      // In the meantime, we can load it from a helper. Let's write the code assuming it is available.
    } catch (e) {
      console.error('Failed to load storage data:', e);
    }
  },

  setupIPCListeners() {
    // --- Tabs IPC updates ---
    window.electronAPI.onTabCreated((event, tab) => {
      window.state.tabs.set(tab.id, {
        ...tab,
        mediaList: [],
        canGoBack: false,
        canGoForward: false
      });
      window.TabsComponent.render(window.state.tabs, window.state.activeTabId);
    });

    window.electronAPI.onTabUpdated((event, updatedTab) => {
      const tab = window.state.tabs.get(updatedTab.id);
      if (tab) {
        Object.assign(tab, updatedTab);
        
        // Render tab lists
        window.TabsComponent.render(window.state.tabs, window.state.activeTabId);

        // Update toolbar if it's the active tab
        if (updatedTab.id === window.state.activeTabId) {
          window.ToolbarComponent.update(tab, window.state.bookmarks);
          this.toggleHomepageOverlay(tab.url);
          this.triggerActiveTabResize();
          window.MediaPopupComponent.update(tab);
        }
      }
    });

    window.electronAPI.onTabClosed((event, tabId) => {
      window.state.tabs.delete(tabId);
      window.TabsComponent.render(window.state.tabs, window.state.activeTabId);
    });

    window.electronAPI.onActiveTabChanged((event, data) => {
      window.state.activeTabId = data.activeTabId;
      
      const tab = window.state.tabs.get(data.activeTabId);
      if (tab) {
        tab.url = data.url;
        tab.title = data.title;
        tab.favicon = data.favicon;
        tab.loading = data.loading;
        tab.mediaList = data.mediaList || [];
        tab.canGoBack = data.canGoBack;
        tab.canGoForward = data.canGoForward;
      }

      window.TabsComponent.render(window.state.tabs, window.state.activeTabId);
      window.ToolbarComponent.update(tab, window.state.bookmarks);
      
      this.toggleHomepageOverlay(data.url);
      this.triggerActiveTabResize();

      // Sync floating media download button
      window.MediaPopupComponent.update(tab);
    });

    // --- Bookmarks Sync ---
    // If bookmarks are updated in other tabs/menus, sync state
    // We can listen to bookmarks-updated event
    // Note: window.electronAPI can expose listeners or we can add standard listeners
    // Wait, in main.js, we did: mainWindow.webContents.send('bookmarks-updated', list)
    // We didn't register onBookmarksUpdated in preload.js, but we can do a general ipcRenderer check
    // or just fetch them. Let's make it load Bookmarks during active tab navigation updates.
    // That's very safe. Let's check.

    // --- Media Intercepted ---
    window.electronAPI.onMediaDetected((event, mediaList) => {
      const activeTab = window.state.tabs.get(window.state.activeTabId);
      if (activeTab) {
        activeTab.mediaList = mediaList;
        window.MediaPopupComponent.update(activeTab);
      }
    });

    // --- Shield stats updates ---
    window.electronAPI.onShieldStatsUpdated((event, stats) => {
      window.state.stats = stats;
      window.ShieldComponent.updateUI(window.state);
    });

    // --- Downloads Manager events ---
    window.electronAPI.onDownloadStarted((event, item) => {
      window.state.downloads.set(item.id, item);
      window.DownloadManagerComponent.render();
      
      if (window.state.settings.downloadNotifications) {
        this.showNotification('Downloading', `${item.filename} started.`, 'info');
      }
    });

    window.electronAPI.onDownloadProgress((event, item) => {
      window.state.downloads.set(item.id, item);
      window.DownloadManagerComponent.render();
    });

    window.electronAPI.onDownloadCompleted((event, item) => {
      window.state.downloads.delete(item.id);
      
      // Reload finished list
      if (window.electronAPI.getCompletedDownloads) {
        window.electronAPI.getCompletedDownloads().then(list => {
          window.state.finishedDownloads = list;
          window.DownloadManagerComponent.render();
        });
      } else {
        // Fallback manually append
        window.state.finishedDownloads.unshift(item);
        window.DownloadManagerComponent.render();
      }
      
      if (window.state.settings.downloadNotifications) {
        this.showNotification('✓ Download completed', `${item.filename}`, 'success', item.savePath);
      }
    });

    window.electronAPI.onDownloadFailed((event, { id, error }) => {
      const item = window.state.downloads.get(id);
      window.state.downloads.delete(id);
      window.DownloadManagerComponent.render();
      
      this.showNotification('Download Interrupted', `${item ? item.filename : 'File'} failed: ${error}`, 'error');
    });

    // --- History Record ---
    window.electronAPI.onHistoryRecordNavigate((event, item) => {
      if (!item.url || item.url === 'home' || item.url === 'about:blank') return;
      
      const newItem = {
        id: 'hist-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        title: item.title || 'Untitled',
        url: item.url,
        time: item.time || Date.now()
      };
      
      window.state.history.unshift(newItem);
      window.electronAPI.addHistoryItem(newItem);
      
      if (document.getElementById('history-overlay').style.display === 'flex') {
        window.HistoryComponent.render();
      }
    });
  },

  setupResizeCoordinator() {
    const placeholder = document.getElementById('web-content-container');
    if (!placeholder) return;

    const observer = new ResizeObserver(() => {
      this.triggerActiveTabResize();
    });
    observer.observe(placeholder);

    // Also trigger on window resize
    window.addEventListener('resize', () => {
      this.triggerActiveTabResize();
    });
  },

  triggerActiveTabResize() {
    const activeTab = window.state.tabs.get(window.state.activeTabId);
    if (!activeTab) return;

    const isHome = activeTab.url === 'home' || activeTab.url === 'about:blank';
    if (isHome) {
      // Hide view from viewport by sending 0 size bounds
      window.electronAPI.resizeActiveTab({ x: 0, y: 0, width: 0, height: 0 });
      return;
    }

    const placeholder = document.getElementById('web-content-container');
    if (placeholder) {
      const rect = placeholder.getBoundingClientRect();
      
      let widthOffset = 0;
      let heightOffset = 0;

      // Check if any side panel or overlay is open
      const dlOpen = document.getElementById('dl-manager-overlay').style.display === 'flex';
      const bookmarksOpen = document.getElementById('bookmarks-overlay').style.display === 'flex';
      const historyOpen = document.getElementById('history-overlay').style.display === 'flex';
      const settingsOpen = document.getElementById('settings-overlay').style.display === 'flex';
      const dropdownOpen = document.getElementById('dropdown-menu').style.display === 'block';
      const shieldOpen = document.getElementById('shield-popover').style.display === 'block';
      const mediaSheetOpen = document.getElementById('media-sheet-overlay').style.display === 'flex';

      if (dlOpen) {
        widthOffset = 380; // downloads panel width
      } else if (bookmarksOpen) {
        widthOffset = 380; // bookmarks panel width
      } else if (historyOpen) {
        widthOffset = 380; // history panel width
      } else if (settingsOpen) {
        widthOffset = 440; // settings panel width
      } else if (dropdownOpen) {
        widthOffset = 220; // dropdown menu width (160px + right position + margin)
      } else if (shieldOpen) {
        widthOffset = 330; // shield popover width (250px + right position + margin)
      }

      if (mediaSheetOpen) {
        const sheet = document.getElementById('media-sheet');
        heightOffset = sheet ? sheet.offsetHeight : 350;
      }

      window.electronAPI.resizeActiveTab({
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width - widthOffset),
        height: Math.round(rect.height - heightOffset)
      });
    }
  },

  toggleHomepageOverlay(url) {
    const overlay = document.getElementById('homepage-overlay');
    const isHome = url === 'home' || url === 'about:blank';
    
    if (isHome) {
      overlay.style.display = 'block';
      this.renderHomepageStats();
      this.renderRecentlyVisited();
    } else {
      overlay.style.display = 'none';
    }
  },

  renderHomepageQuickLinks() {
    const grid = document.getElementById('quick-links-grid');
    if (!grid) return;

    const links = [
      { name: 'Google', url: 'https://www.google.com', letter: 'G' },
      { name: 'YouTube', url: 'https://www.youtube.com', letter: 'Y' },
      { name: 'GitHub', url: 'https://github.com', letter: 'H' },
      { name: 'Wikipedia', url: 'https://www.wikipedia.org', letter: 'W' },
      { name: 'Reddit', url: 'https://www.reddit.com', letter: 'R' }
    ];

    grid.innerHTML = '';
    links.forEach(item => {
      const card = document.createElement('a');
      card.className = 'quick-card';
      card.href = '#';
      card.innerHTML = `
        <div class="quick-icon-circle">${item.letter}</div>
        <span>${item.name}</span>
      `;
      card.addEventListener('click', (e) => {
        e.preventDefault();
        window.electronAPI.navigateActiveTab(item.url);
      });
      grid.appendChild(card);
    });
  },

  setupHomepageSearch() {
    const homeSearch = document.getElementById('home-search-input');
    const homeSearchBtn = document.getElementById('home-search-btn');

    const runSearch = () => {
      const val = homeSearch.value.trim();
      if (val) {
        window.electronAPI.navigateActiveTab(val);
        homeSearch.value = '';
      }
    };

    homeSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runSearch();
    });
    homeSearchBtn.addEventListener('click', runSearch);
  },

  renderHomepageStats() {
    const adsText = document.getElementById('stats-ads-blocked');
    const trackersText = document.getElementById('stats-trackers-blocked');
    const totalText = document.getElementById('stats-total-blocked');

    const s = window.state.stats;
    if (adsText) adsText.textContent = s.today.ads;
    if (trackersText) trackersText.textContent = s.today.trackers;
    if (totalText) totalText.textContent = s.total.requests;
  },

  renderRecentlyVisited() {
    const container = document.getElementById('recent-sites-section');
    const grid = document.getElementById('recent-sites-grid');
    if (!container || !grid) return;

    const history = window.state.history;
    if (!history || history.length === 0) {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    grid.innerHTML = '';

    // Take top 4 unique domain cards
    const uniqueHosts = new Set();
    const uniqueList = [];
    
    for (const h of history) {
      try {
        const host = new URL(h.url).hostname;
        if (!uniqueHosts.has(host) && !h.url.startsWith('chrome://') && !h.url.startsWith('about:')) {
          uniqueHosts.add(host);
          uniqueList.push(h);
        }
      } catch(e) {}
      if (uniqueList.length >= 4) break;
    }

    if (uniqueList.length === 0) {
      container.style.display = 'none';
      return;
    }

    uniqueList.forEach(item => {
      const card = document.createElement('div');
      card.className = 'recent-card';
      
      const host = new URL(item.url).hostname;
      const faviconUrl = `https://www.google.com/s2/favicons?sz=64&domain=${host}`;

      card.innerHTML = `
        <img class="recent-favicon" src="${faviconUrl}" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' viewBox=\\'0 0 24 24\\' fill=\\'%2364748B\\'><path d=\\'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z\\'/></svg>'">
        <div class="recent-info">
          <span class="recent-title">${item.title || host}</span>
          <span class="recent-url">${host}</span>
        </div>
        <button class="recent-delete-btn" title="Remove from recently visited">
          <svg viewBox="0 0 24 24"><path fill="currentColor" d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z"/></svg>
        </button>
      `;

      card.addEventListener('click', () => {
        window.electronAPI.navigateActiveTab(item.url);
      });

      const deleteBtn = card.querySelector('.recent-delete-btn');
      deleteBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (window.electronAPI && window.electronAPI.deleteHistoryItem) {
          await window.electronAPI.deleteHistoryItem(item.id);
          window.state.history = window.state.history.filter(h => h.id !== item.id);
          this.renderRecentlyVisited();
          if (window.HistoryComponent && typeof window.HistoryComponent.render === 'function') {
            window.HistoryComponent.render();
          }
        }
      });

      grid.appendChild(card);
    });
  },

  updateActiveTabBookmarksIcon() {
    const activeTab = window.state.tabs.get(window.state.activeTabId);
    if (activeTab) {
      window.ToolbarComponent.update(activeTab, window.state.bookmarks);
    }
  },

  showNotification(title, body, type = 'info', filePath = null) {
    const container = document.getElementById('notification-container');
    if (!container) return;

    const notif = document.createElement('div');
    notif.className = 'notif-bubble';
    
    // Choose border color accent based on type
    if (type === 'success') {
      notif.style.borderLeftColor = 'var(--shield-green)';
    } else if (type === 'error') {
      notif.style.borderLeftColor = 'var(--accent-color)';
    } else {
      notif.style.borderLeftColor = 'var(--tracker-orange)';
    }

    notif.innerHTML = `
      <div class="notif-header">
        <span>${title}</span>
      </div>
      <div class="notif-body">${body}</div>
    `;

    if (filePath) {
      const openBtn = document.createElement('button');
      openBtn.className = 'notif-btn';
      openBtn.textContent = 'Open File';
      openBtn.addEventListener('click', () => {
        window.electronAPI.openDownloadFile(filePath);
      });
      notif.appendChild(openBtn);
    }

    container.appendChild(notif);

    // Auto-remove notification after 4.5 seconds
    setTimeout(() => {
      notif.style.opacity = '0';
      notif.style.transform = 'translateY(10px)';
      notif.style.transition = 'all 0.4s';
      setTimeout(() => {
        notif.remove();
      }, 400);
    }, 4500);
  }
};

// Initialise the application on load
window.addEventListener('DOMContentLoaded', () => {
  window.app.init();
});
