const { contextBridge, ipcRenderer } = require('electron');

// Expose safe, scoped APIs to the renderer window
contextBridge.exposeInMainWorld('electronAPI', {
  // Navigation & Tab Management
  createTab: (url) => ipcRenderer.send('create-tab', { url }),
  closeTab: (tabId) => ipcRenderer.send('close-tab', { tabId }),
  switchTab: (tabId) => ipcRenderer.send('switch-tab', { tabId }),
  navigateActiveTab: (url) => ipcRenderer.send('navigate-active-tab', { url }),
  resizeActiveTab: (rect) => ipcRenderer.send('resize-active-tab', { rect }),
  goBack: () => ipcRenderer.send('go-back'),
  goForward: () => ipcRenderer.send('go-forward'),
  reload: () => ipcRenderer.send('reload'),
  goHome: () => ipcRenderer.send('go-home'),
  rendererReady: () => ipcRenderer.send('renderer-ready'),
  
  // Tab Event Listeners
  onTabCreated: (callback) => ipcRenderer.on('tab-created', callback),
  onTabUpdated: (callback) => ipcRenderer.on('tab-updated', callback),
  onTabClosed: (callback) => ipcRenderer.on('tab-closed', callback),
  onActiveTabChanged: (callback) => ipcRenderer.on('active-tab-changed', callback),
  
  // Media Detection Listeners
  onMediaDetected: (callback) => ipcRenderer.on('media-detected', callback),
  
  // Shield / Ad-Blocker controls
  toggleShield: (host, enabled) => ipcRenderer.send('toggle-shield', { host, enabled }),
  toggleShieldGlobal: (enabled) => ipcRenderer.send('toggle-shield-global', { enabled }),
  isShieldEnabledForSite: (host) => ipcRenderer.invoke('is-shield-enabled-for-site', { host }),
  getShieldStats: () => ipcRenderer.invoke('get-shield-stats'),
  updateFilterLists: () => ipcRenderer.invoke('update-filter-lists'),
  onShieldStatsUpdated: (callback) => ipcRenderer.on('shield-stats-updated', callback),
  onFilterUpdateProgress: (callback) => ipcRenderer.on('filter-update-progress', callback),

  // Downloads Management
  startDownload: (mediaUrl, filename, duration, estimatedSize) => ipcRenderer.send('start-download', { mediaUrl, filename, duration, estimatedSize }),
  pauseDownload: (id) => ipcRenderer.send('pause-download', { id }),
  resumeDownload: (id) => ipcRenderer.send('resume-download', { id }),
  cancelDownload: (id) => ipcRenderer.send('cancel-download', { id }),
  openDownloadFile: (filePath) => ipcRenderer.invoke('open-download-file', { filePath }),
  deleteDownloadFile: (id, filePath) => ipcRenderer.invoke('delete-download-file', { id, filePath }),
  selectDownloadFolder: () => ipcRenderer.invoke('select-download-folder'),
  getCompletedDownloads: () => ipcRenderer.invoke('get-completed-downloads'),
  onDownloadStarted: (callback) => ipcRenderer.on('download-started', callback),
  onDownloadProgress: (callback) => ipcRenderer.on('download-progress', callback),
  onDownloadCompleted: (callback) => ipcRenderer.on('download-completed', callback),
  onDownloadFailed: (callback) => ipcRenderer.on('download-failed', callback),
  
  // Storage Integration (JSON settings, bookmarks, history)
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSetting: (key, value) => ipcRenderer.invoke('save-setting', { key, value }),
  clearBrowsingData: (options) => ipcRenderer.invoke('clear-browsing-data', { options }),
  
  getBookmarks: () => ipcRenderer.invoke('get-bookmarks'),
  addBookmark: (bookmark) => ipcRenderer.invoke('add-bookmark', bookmark),
  deleteBookmark: (url) => ipcRenderer.invoke('delete-bookmark', url),
  
  getHistory: () => ipcRenderer.invoke('get-history'),
  deleteHistoryItem: (id) => ipcRenderer.invoke('delete-history-item', id),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  onHistoryRecordNavigate: (callback) => ipcRenderer.on('history-record-navigate', callback),
  addHistoryItem: (item) => ipcRenderer.send('history-record-navigate', item)
});
