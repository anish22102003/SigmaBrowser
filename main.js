const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const StorageManager = require('./storage/storage-manager');
const SettingsModel = require('./storage/settings');
const BookmarksModel = require('./storage/bookmarks');
const HistoryModel = require('./storage/history');
const TabManager = require('./browser/tab-manager');
const AdBlockEngine = require('./blocker/adblock-engine');
const MediaDetector = require('./media/media-detector');
const DownloadManager = require('./downloads/download-manager');

let mainWindow;
let storageManager;
let settingsModel;
let bookmarksModel;
let historyModel;
let tabManager;
let adblockEngine;
let mediaDetector;
let downloadManager;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 320,
    minHeight: 480,
    title: 'SIGMA Browser',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    },
    show: false // Show only after loading index.html
  });

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Renderer UI Console] Line ${line}: ${message}`);
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Initialise core services
app.whenReady().then(() => {
  storageManager = new StorageManager(app);
  settingsModel = new SettingsModel(storageManager);
  bookmarksModel = new BookmarksModel(storageManager);
  historyModel = new HistoryModel(storageManager);
  
  adblockEngine = new AdBlockEngine(storageManager.userDataPath);

  createWindow();

  tabManager = new TabManager(mainWindow);
  mediaDetector = new MediaDetector(tabManager);
  downloadManager = new DownloadManager(mainWindow, storageManager);

  // Setup listeners for default session and custom session partition
  registerSessionListeners(session.defaultSession);
  registerSessionListeners(session.fromPartition('persist:sigma-session'));

  // Intercept IPC events from preload scripts
  registerIPCHandlers();
  
  // Custom user-agent override or Do-Not-Track configuration
  const settings = settingsModel.get();
  if (settings.doNotTrack) {
    session.defaultSession.setUserAgent(session.defaultSession.getUserAgent() + ' DNT/1');
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

/**
 * Attaches network request blockers and media listeners to a session.
 * Used for both default session and dynamic private mode partitions.
 * @param {Session} sess 
 */
function registerSessionListeners(sess) {
  // 1. Ad / Tracker blocking in onBeforeRequest
  sess.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    let pageUrl = details.referrer || '';
    
    // Verify blocking decision
    const isBlocked = adblockEngine.shouldBlock(details.url, pageUrl);
    if (isBlocked) {
      callback({ cancel: true });
      // Notify UI to update counters
      if (mainWindow) {
        mainWindow.webContents.send('shield-stats-updated', adblockEngine.stats.getStats());
      }
      return;
    }
    callback({ cancel: false });
  });

  // 2. Media resource snooping in onHeadersReceived
  mediaDetector.setupWebRequestListeners(sess);

  // 3. Download listeners
  if (downloadManager) {
    downloadManager.registerSession(sess);
  }
}

/**
 * Registers all IPC communication channels between Main and Renderer.
 */
function registerIPCHandlers() {
  // --- Tab Control ---
  ipcMain.on('create-tab', (event, { url }) => {
    tabManager.createTab(url);
  });

  ipcMain.on('close-tab', (event, { tabId }) => {
    tabManager.closeTab(tabId);
  });

  ipcMain.on('switch-tab', (event, { tabId }) => {
    tabManager.switchTab(tabId);
  });

  ipcMain.on('navigate-active-tab', (event, { url }) => {
    tabManager.navigateActiveTab(url);
  });

  ipcMain.on('resize-active-tab', (event, { rect }) => {
    tabManager.resizeActiveTab(rect);
  });

  ipcMain.on('go-back', () => tabManager.goBack());
  ipcMain.on('go-forward', () => tabManager.goForward());
  ipcMain.on('reload', () => tabManager.reload());
  ipcMain.on('go-home', () => {
    const settings = settingsModel.get();
    tabManager.navigateActiveTab(settings.homepage === 'home' ? 'home' : settings.homepage);
  });

  // Private browsing helper (creates a separate session partition)
  ipcMain.on('create-private-tab', (event, { url }) => {
    const tab = tabManager.createTab(url, true);
    // Register blocker and media detector for the private tab's session
    registerSessionListeners(tab.view.webContents.session);
  });

  // Reopen closed tab
  ipcMain.on('reopen-closed-tab', () => {
    tabManager.reopenClosedTab();
  });

  // Duplicate tab
  ipcMain.on('duplicate-tab', (event, { tabId }) => {
    tabManager.duplicateTab(tabId);
  });

  // --- DOM Media & DRM Events ---
  ipcMain.on('media-element-detected', (event, data) => {
    mediaDetector.handleDOMMediaDetected(event.sender.id, data);
  });

  ipcMain.on('drm-keysystem-requested', (event) => {
    mediaDetector.handleDrmKeysystemRequested(event.sender.id);
  });

  // --- Ad-Blocker Shield ---
  ipcMain.on('toggle-shield', (event, { host, enabled }) => {
    adblockEngine.toggleShieldForSite(host, enabled);
    // Refresh active tab to apply blocker toggle
    tabManager.reload();
  });

  ipcMain.on('toggle-shield-global', (event, { enabled }) => {
    adblockEngine.toggleShieldGlobal(enabled);
    tabManager.reload();
  });

  ipcMain.handle('get-shield-stats', () => {
    return adblockEngine.stats.getStats();
  });

  ipcMain.handle('is-shield-enabled-for-site', (event, { host }) => {
    return adblockEngine.isShieldEnabledForSite(host);
  });

  ipcMain.handle('update-filter-lists', async () => {
    const success = await adblockEngine.updateFilters((progressMessage) => {
      mainWindow.webContents.send('filter-update-progress', progressMessage);
    });
    return success;
  });

  // --- Downloads Manager ---
  ipcMain.on('start-download', (event, { mediaUrl, filename, duration, estimatedSize }) => {
    console.log(`[Main IPC] start-download called for URL: ${mediaUrl}, filename: ${filename}`);
    const activeTab = tabManager.getActiveTab();
    const sess = activeTab ? activeTab.view.webContents.session : session.defaultSession;
    console.log(`[Main IPC] activeTab session partition: ${sess.getStoragePath ? 'partitioned' : 'default'}`);
    
    if (mediaUrl && (mediaUrl.includes('.m3u8') || mediaUrl.includes('m3u8'))) {
      downloadManager.downloadStream(mediaUrl, filename, duration, estimatedSize);
    } else {
      downloadManager.queueDownload(mediaUrl, filename, sess);
    }
  });

  ipcMain.on('pause-download', (event, { id }) => {
    downloadManager.pauseDownload(id);
  });

  ipcMain.on('resume-download', (event, { id }) => {
    downloadManager.resumeDownload(id);
  });

  ipcMain.on('cancel-download', (event, { id }) => {
    downloadManager.cancelDownload(id);
  });

  ipcMain.handle('open-download-file', (event, { filePath }) => {
    return downloadManager.openFile(filePath);
  });

  ipcMain.handle('delete-download-file', (event, { id, filePath }) => {
    return downloadManager.deleteFile(id, filePath);
  });

  ipcMain.handle('select-download-folder', async () => {
    return downloadManager.selectFolder();
  });

  ipcMain.handle('get-completed-downloads', () => {
    return storageManager.getCompletedDownloads();
  });

  // --- Bookmarks & Storage ---
  ipcMain.handle('get-bookmarks', () => {
    return bookmarksModel.get();
  });

  ipcMain.handle('add-bookmark', (event, bookmark) => {
    const result = bookmarksModel.add(bookmark);
    // Send updated bookmarks list to all tabs
    mainWindow.webContents.send('bookmarks-updated', bookmarksModel.get());
    return result;
  });

  ipcMain.handle('delete-bookmark', (event, url) => {
    const result = bookmarksModel.delete(url);
    mainWindow.webContents.send('bookmarks-updated', bookmarksModel.get());
    return result;
  });

  // --- Browsing History ---
  ipcMain.handle('get-history', () => {
    return historyModel.get();
  });

  ipcMain.on('history-record-navigate', (event, item) => {
    // Write history record
    historyModel.add(item);
  });

  ipcMain.handle('delete-history-item', (event, id) => {
    return historyModel.delete(id);
  });

  ipcMain.handle('clear-history', () => {
    return historyModel.clear();
  });

  // --- Application Settings ---
  ipcMain.handle('get-settings', () => {
    return settingsModel.get();
  });

  ipcMain.handle('save-setting', (event, { key, value }) => {
    const result = settingsModel.save(key, value);
    
    // Apply dynamic main process configurations
    if (key === 'doNotTrack') {
      if (value) {
        session.defaultSession.setUserAgent(session.defaultSession.getUserAgent() + ' DNT/1');
      } else {
        // Reset user agent
        session.defaultSession.setUserAgent(app.userAgentFallback);
      }
    }

    return result;
  });

  ipcMain.handle('clear-browsing-data', async (event, { options }) => {
    return storageManager.clearBrowsingData(options, session.defaultSession);
  });

  ipcMain.on('renderer-ready', () => {
    if (tabManager.tabs.size === 0) {
      tabManager.createTab('home');
    } else {
      tabManager.resendTabState();
    }
  });
}
