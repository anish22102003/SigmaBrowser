const { app } = require('electron');
const path = require('path');
const fs = require('fs');

class StorageManager {
  constructor(electronApp) {
    this.app = electronApp || app;
    this.userDataPath = this.app.getPath('userData');
    
    // Paths to store JSON structures
    this.settingsPath = path.join(this.userDataPath, 'settings.json');
    this.bookmarksPath = path.join(this.userDataPath, 'bookmarks.json');
    this.historyPath = path.join(this.userDataPath, 'history.json');
    this.downloadsPath = path.join(this.userDataPath, 'downloads.json');

    this.initStorage();
  }

  initStorage() {
    if (!fs.existsSync(this.userDataPath)) {
      fs.mkdirSync(this.userDataPath, { recursive: true });
    }
  }

  // --- SETTINGS STORAGE ---
  getSettings() {
    const defaultSettings = {
      homepage: 'home',
      searchEngine: 'Google',
      startupBehavior: 'homepage',
      adblockEnabled: true,
      trackerblockEnabled: true,
      doNotTrack: true,
      cookiesOption: 'allow',
      mediaDetectionOn: true,
      showFloatingButton: true,
      detectVideo: true,
      detectAudio: true,
      downloadFolder: path.join(this.app.getPath('downloads'), 'SIGMA Browser'),
      askBeforeSave: false,
      downloadNotifications: true,
      theme: 'system'
    };

    try {
      if (fs.existsSync(this.settingsPath)) {
        const data = fs.readFileSync(this.settingsPath, 'utf-8');
        return { ...defaultSettings, ...JSON.parse(data) };
      }
    } catch (e) {
      console.error('Failed to read settings, using defaults:', e);
    }
    return defaultSettings;
  }

  saveSetting(key, value) {
    try {
      const current = this.getSettings();
      current[key] = value;
      fs.writeFileSync(this.settingsPath, JSON.stringify(current, null, 2), 'utf-8');
      return current;
    } catch (e) {
      console.error('Failed to save settings:', e);
      return null;
    }
  }

  // --- BOOKMARKS STORAGE ---
  getBookmarks() {
    try {
      if (fs.existsSync(this.bookmarksPath)) {
        const data = fs.readFileSync(this.bookmarksPath, 'utf-8');
        return JSON.parse(data);
      }
    } catch (e) {
      console.error('Failed to read bookmarks:', e);
    }
    return [];
  }

  saveBookmarks(bookmarks) {
    try {
      fs.writeFileSync(this.bookmarksPath, JSON.stringify(bookmarks, null, 2), 'utf-8');
      return true;
    } catch (e) {
      console.error('Failed to save bookmarks:', e);
      return false;
    }
  }

  addBookmark(bookmark) {
    const bookmarks = this.getBookmarks();
    // Prevent duplicate URLs
    if (bookmarks.some(b => b.url === bookmark.url)) {
      return false;
    }
    bookmarks.push({
      title: bookmark.title || 'Untitled',
      url: bookmark.url,
      addedAt: Date.now(),
      folder: bookmark.folder || 'Bookmarks Bar'
    });
    return this.saveBookmarks(bookmarks);
  }

  deleteBookmark(url) {
    const bookmarks = this.getBookmarks();
    const filtered = bookmarks.filter(b => b.url !== url);
    return this.saveBookmarks(filtered);
  }

  // --- HISTORY STORAGE ---
  getHistory() {
    try {
      if (fs.existsSync(this.historyPath)) {
        const data = fs.readFileSync(this.historyPath, 'utf-8');
        return JSON.parse(data);
      }
    } catch (e) {
      console.error('Failed to read history:', e);
    }
    return [];
  }

  saveHistory(history) {
    try {
      fs.writeFileSync(this.historyPath, JSON.stringify(history, null, 2), 'utf-8');
      return true;
    } catch (e) {
      console.error('Failed to save history:', e);
      return false;
    }
  }

  addHistoryItem(item) {
    // Avoid saving duplicate immediate history entries or non-browsing URLs
    if (!item.url || item.url.startsWith('chrome://') || item.url.startsWith('about:')) {
      return false;
    }
    
    const history = this.getHistory();
    const newItem = {
      id: 'hist-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      title: item.title || 'Untitled',
      url: item.url,
      time: item.time || Date.now()
    };
    
    history.unshift(newItem); // Add to top
    // Limit to last 1000 items
    if (history.length > 1000) {
      history.pop();
    }
    return this.saveHistory(history);
  }

  deleteHistoryItem(id) {
    const history = this.getHistory();
    const filtered = history.filter(h => h.id !== id);
    return this.saveHistory(filtered);
  }

  clearHistory() {
    return this.saveHistory([]);
  }

  // --- COMPLETED DOWNLOADS STORAGE ---
  getCompletedDownloads() {
    try {
      if (fs.existsSync(this.downloadsPath)) {
        const data = fs.readFileSync(this.downloadsPath, 'utf-8');
        return JSON.parse(data);
      }
    } catch (e) {
      console.error('Failed to read completed downloads:', e);
    }
    return [];
  }

  saveCompletedDownloads(downloads) {
    try {
      fs.writeFileSync(this.downloadsPath, JSON.stringify(downloads, null, 2), 'utf-8');
      return true;
    } catch (e) {
      console.error('Failed to save completed downloads:', e);
      return false;
    }
  }

  addCompletedDownload(item) {
    const downloads = this.getCompletedDownloads();
    downloads.unshift(item); // Add to top
    return this.saveCompletedDownloads(downloads);
  }

  deleteCompletedDownload(id) {
    const downloads = this.getCompletedDownloads();
    const filtered = downloads.filter(d => d.id !== id);
    return this.saveCompletedDownloads(filtered);
  }

  // --- CLEAR BROWSING DATA ---
  async clearBrowsingData(options, session) {
    try {
      if (options.history) {
        this.clearHistory();
      }
      if (options.downloadHistory) {
        this.saveCompletedDownloads([]);
      }
      if (options.bookmarks) {
        this.saveBookmarks([]);
      }
      
      // Cache, Cookies, Site Data require session-level clears
      if (session) {
        const storages = [];
        if (options.cookies) storages.push('cookies');
        if (options.siteData) {
          storages.push('localstorage', 'indexeddb', 'websql', 'serviceworkers');
        }
        
        if (storages.length > 0) {
          await session.clearStorageData({
            storages: storages
          });
        }
        
        if (options.cache) {
          await session.clearCache();
        }
      }
      return true;
    } catch (e) {
      console.error('Failed to clear browsing data:', e);
      return false;
    }
  }
}

module.exports = StorageManager;
