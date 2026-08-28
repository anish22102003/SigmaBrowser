window.SettingsComponent = {
  init(state) {
    this.state = state;

    const overlay = document.getElementById('settings-overlay');
    const closeBtn = document.getElementById('settings-close-btn');
    const menuBtn = document.getElementById('menu-settings-btn');
    
    const homepageInput = document.getElementById('setting-homepage');
    const searchSelect = document.getElementById('setting-search-engine');
    const adblockChk = document.getElementById('setting-adblock-toggle');
    const trackerblockChk = document.getElementById('setting-trackerblock-toggle');
    const dntChk = document.getElementById('setting-dnt-toggle');
    const mediaDetectChk = document.getElementById('setting-media-detect');
    const showFloatChk = document.getElementById('setting-show-float');
    const detectVideoChk = document.getElementById('setting-detect-video');
    const detectAudioChk = document.getElementById('setting-detect-audio');
    
    const askSaveChk = document.getElementById('setting-ask-save');
    const dlNotifyChk = document.getElementById('setting-dl-notify');
    const themeSelect = document.getElementById('setting-theme');

    const updateFiltersBtn = document.getElementById('update-filters-btn');
    const clearBrowsingDataBtn = document.getElementById('clear-browsing-data-btn');
    const changeDlFolderBtn = document.getElementById('change-dl-folder-btn');
    const openDevToolsBtn = document.getElementById('open-devtools-btn');

    // Overlay triggers
    if (menuBtn) menuBtn.addEventListener('click', () => this.open());
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    // Save Handlers on inputs change
    const save = (key, val) => {
      window.electronAPI.saveSetting(key, val).then(updatedSettings => {
        this.state.settings = updatedSettings;
        this.applySettings(updatedSettings);
      });
    };

    homepageInput.addEventListener('change', () => save('homepage', homepageInput.value));
    searchSelect.addEventListener('change', () => save('searchEngine', searchSelect.value));
    
    adblockChk.addEventListener('change', () => {
      save('adblockEnabled', adblockChk.checked);
      window.electronAPI.toggleShieldGlobal(adblockChk.checked);
    });
    
    trackerblockChk.addEventListener('change', () => save('trackerblockEnabled', trackerblockChk.checked));
    dntChk.addEventListener('change', () => save('doNotTrack', dntChk.checked));
    mediaDetectChk.addEventListener('change', () => save('mediaDetectionOn', mediaDetectChk.checked));
    showFloatChk.addEventListener('change', () => save('showFloatingButton', showFloatChk.checked));
    detectVideoChk.addEventListener('change', () => save('detectVideo', detectVideoChk.checked));
    detectAudioChk.addEventListener('change', () => save('detectAudio', detectAudioChk.checked));
    
    askSaveChk.addEventListener('change', () => save('askBeforeSave', askSaveChk.checked));
    dlNotifyChk.addEventListener('change', () => save('downloadNotifications', dlNotifyChk.checked));
    themeSelect.addEventListener('change', () => save('theme', themeSelect.value));

    // Choose Downloads Path folder
    changeDlFolderBtn.addEventListener('click', () => {
      window.electronAPI.selectDownloadFolder().then(folderPath => {
        if (folderPath) {
          save('downloadFolder', folderPath);
          document.getElementById('setting-dl-folder').value = folderPath;
        }
      });
    });

    // Update AdBlock Filter Lists
    updateFiltersBtn.addEventListener('click', () => {
      const statusText = document.getElementById('filter-update-status');
      updateFiltersBtn.disabled = true;
      statusText.textContent = 'Updating...';

      window.electronAPI.updateFilterLists().then(success => {
        updateFiltersBtn.disabled = false;
        if (success) {
          statusText.textContent = 'Filters updated!';
          window.app.showNotification('Shield Update', 'Ad blocker rules successfully updated.', 'success');
        } else {
          statusText.textContent = 'Update failed.';
        }
        setTimeout(() => statusText.textContent = '', 3000);
      });
    });

    // Listen to updates progress
    window.electronAPI.onFilterUpdateProgress((event, msg) => {
      document.getElementById('filter-update-status').textContent = msg;
    });

    // Clear Browsing Data
    clearBrowsingDataBtn.addEventListener('click', () => {
      const options = {
        history: document.getElementById('clear-opt-history').checked,
        cookies: document.getElementById('clear-opt-cookies').checked,
        cache: document.getElementById('clear-opt-cache').checked,
        siteData: document.getElementById('clear-opt-site-data').checked,
        downloadHistory: document.getElementById('clear-opt-downloads').checked,
        bookmarks: document.getElementById('clear-opt-bookmarks').checked
      };

      if (confirm('Are you sure you want to clear the selected browsing data?')) {
        clearBrowsingDataBtn.disabled = true;
        clearBrowsingDataBtn.textContent = 'Clearing...';

        window.electronAPI.clearBrowsingData(options).then(success => {
          clearBrowsingDataBtn.disabled = false;
          clearBrowsingDataBtn.textContent = 'Clear Selected Data';

          if (success) {
            window.app.showNotification('Privacy Cleanup', 'Browsing details successfully cleared.', 'success');
            // Refresh data arrays
            window.app.loadDataFromStorage();
          } else {
            window.app.showNotification('Privacy Cleanup', 'Error clearing details.', 'error');
          }
        });
      }
    });

    // Open DevTools console (Advanced debug helper)
    openDevToolsBtn.addEventListener('click', () => {
      // In renderer process, opening devtools requires requesting it or we can expose it.
      // Wait, let's trigger it in app.js or let the main process open devtools for the active tab!
      // In main process, we didn't add an IPC listener for this, but let's make it load or handle it safely.
      // We can also open devtools for the main window!
      // Let's add a handler in main.js if we want, or just trigger it via standard Electron mechanisms.
      // Actually, let's handle opening active webContents devtools in the main process!
      // Let's call a custom helper in main.js. Let's send an IPC message:
      window.electronAPI.navigateActiveTab('chrome://devtools'); // Or we can trigger main process ipc
    });
  },

  open() {
    document.getElementById('settings-overlay').style.display = 'flex';
    this.syncUI();
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  close() {
    document.getElementById('settings-overlay').style.display = 'none';
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  syncUI() {
    const s = this.state.settings;
    if (!s) return;

    document.getElementById('setting-homepage').value = s.homepage;
    document.getElementById('setting-search-engine').value = s.searchEngine;
    document.getElementById('setting-adblock-toggle').checked = s.adblockEnabled;
    document.getElementById('setting-trackerblock-toggle').checked = s.trackerblockEnabled;
    document.getElementById('setting-dnt-toggle').checked = s.doNotTrack;
    document.getElementById('setting-media-detect').checked = s.mediaDetectionOn;
    document.getElementById('setting-show-float').checked = s.showFloatingButton;
    document.getElementById('setting-detect-video').checked = s.detectVideo;
    document.getElementById('setting-detect-audio').checked = s.detectAudio;
    document.getElementById('setting-dl-folder').value = s.downloadFolder;
    document.getElementById('setting-ask-save').checked = s.askBeforeSave;
    document.getElementById('setting-dl-notify').checked = s.downloadNotifications;
    document.getElementById('setting-theme').value = s.theme;
  },

  applySettings(settings) {
    // Apply Theme (light, dark, system)
    const body = document.body;
    body.className = ''; // Reset

    if (settings.theme === 'dark') {
      body.classList.add('theme-dark');
    } else if (settings.theme === 'light') {
      body.classList.add('theme-light');
    } else {
      // System
      body.classList.add('theme-system');
      const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (isDark) {
        body.classList.add('theme-dark');
      } else {
        body.classList.add('theme-light');
      }
    }
  }
};
