window.DownloadManagerComponent = {
  init(state) {
    this.state = state;

    const overlay = document.getElementById('dl-manager-overlay');
    const closeBtn = document.getElementById('dl-close-btn');
    const dlBtn = document.getElementById('dl-manager-btn');

    const tabProgress = document.getElementById('tab-btn-progress');
    const tabFinished = document.getElementById('tab-btn-finished');

    if (dlBtn) dlBtn.addEventListener('click', () => this.open());
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    // Tab Toggling
    tabProgress.addEventListener('click', () => this.switchSubTab('progress'));
    tabFinished.addEventListener('click', () => this.switchSubTab('finished'));
  },

  open() {
    document.getElementById('dl-manager-overlay').style.display = 'flex';
    this.render();
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  close() {
    document.getElementById('dl-manager-overlay').style.display = 'none';
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  switchSubTab(tabName) {
    const tabProgress = document.getElementById('tab-btn-progress');
    const tabFinished = document.getElementById('tab-btn-finished');
    const contentProgress = document.getElementById('dl-tab-content-progress');
    const contentFinished = document.getElementById('dl-tab-content-finished');

    if (tabName === 'progress') {
      tabProgress.classList.add('active');
      tabFinished.classList.remove('active');
      contentProgress.classList.add('active');
      contentFinished.classList.remove('active');
    } else {
      tabProgress.classList.remove('active');
      tabFinished.classList.add('active');
      contentProgress.classList.remove('active');
      contentFinished.classList.add('active');
    }
    this.render();
  },

  render() {
    this.renderProgressList();
    this.renderFinishedList();
    this.updateBadgeCount();
  },

  renderProgressList() {
    const progressList = document.getElementById('progress-downloads-list');
    if (!progressList) return;

    if (this.state.downloads.size === 0) {
      progressList.innerHTML = '<div class="empty-state">No active downloads</div>';
      return;
    }

    progressList.innerHTML = '';
    this.state.downloads.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'dl-card';

      // Speed formatting
      let speedFormatted = '0 KB/s';
      if (item.speed > 1024 * 1024) {
        speedFormatted = (item.speed / (1024 * 1024)).toFixed(2) + ' MB/s';
      } else if (item.speed > 1024) {
        speedFormatted = (item.speed / 1024).toFixed(1) + ' KB/s';
      } else if (item.speed > 0) {
        speedFormatted = item.speed + ' B/s';
      }

      // Display size ratio
      const mbReceived = (item.receivedBytes / (1024 * 1024)).toFixed(2);
      const mbTotal = (item.totalBytes / (1024 * 1024)).toFixed(2);
      
      const isUnknownSize = item.totalBytes <= 0;
      const sizeLine = isUnknownSize 
        ? `${mbReceived} MB downloaded` 
        : `${mbReceived} MB / ${mbTotal} MB`;

      const statusText = item.state === 'paused' ? 'Paused' : speedFormatted;

      card.innerHTML = `
        <div class="dl-card-header">
          <span class="dl-filename" title="${item.filename}">${item.filename}</span>
          <span class="dl-size">${sizeLine}</span>
        </div>
        <div class="dl-progress-bar-container">
          <div class="dl-progress-bar" style="width: ${item.progress}%"></div>
        </div>
        <div class="dl-card-footer">
          <span class="dl-speed-meta">${item.progress}% • ${statusText}</span>
          <div class="dl-actions">
            <button class="btn-dl-action" id="action-${item.id}-toggle">
              ${item.state === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <button class="btn-dl-action" id="action-${item.id}-cancel">Cancel</button>
          </div>
        </div>
      `;

      // Handlers
      card.querySelector(`#action-${item.id}-toggle`).addEventListener('click', () => {
        if (item.state === 'paused') {
          window.electronAPI.resumeDownload(item.id);
        } else {
          window.electronAPI.pauseDownload(item.id);
        }
      });

      card.querySelector(`#action-${item.id}-cancel`).addEventListener('click', () => {
        window.electronAPI.cancelDownload(item.id);
        this.state.downloads.delete(item.id);
        this.render();
      });

      progressList.appendChild(card);
    });
  },

  renderFinishedList() {
    const finishedList = document.getElementById('finished-downloads-list');
    if (!finishedList) return;

    if (!this.state.finishedDownloads || this.state.finishedDownloads.length === 0) {
      finishedList.innerHTML = '<div class="empty-state">No completed downloads</div>';
      return;
    }

    finishedList.innerHTML = '';
    this.state.finishedDownloads.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'dl-card';

      const mbTotal = (item.totalBytes / (1024 * 1024)).toFixed(2);
      
      card.innerHTML = `
        <div class="dl-card-header">
          <span class="dl-filename" title="${item.filename}">${item.filename}</span>
          <span class="dl-size">${mbTotal} MB</span>
        </div>
        <div class="dl-card-footer" style="margin-top: 6px;">
          <span style="color: var(--shield-green); font-weight: 500;">✓ Completed</span>
          <div class="dl-actions">
            <button class="btn-dl-action" id="finished-${item.id}-open">Open</button>
            <button class="btn-dl-action" id="finished-${item.id}-folder">Folder</button>
            <button class="btn-dl-action" id="finished-${item.id}-delete" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.2);">Delete</button>
          </div>
        </div>
      `;

      // Handlers
      card.querySelector(`#finished-${item.id}-open`).addEventListener('click', () => {
        window.electronAPI.openDownloadFile(item.savePath).then(success => {
          if (!success) window.app.showNotification('File Error', 'File could not be found or opened.', 'error');
        });
      });

      card.querySelector(`#finished-${item.id}-folder`).addEventListener('click', () => {
        // Open file folder (Share equivalent in desktop browser)
        window.electronAPI.openDownloadFile(item.savePath.replace(item.filename, ''));
      });

      card.querySelector(`#finished-${item.id}-delete`).addEventListener('click', () => {
        if (confirm(`Are you sure you want to delete ${item.filename} from disk?`)) {
          window.electronAPI.deleteDownloadFile(item.id, item.savePath).then(() => {
            this.state.finishedDownloads = this.state.finishedDownloads.filter(f => f.id !== item.id);
            this.render();
          });
        }
      });

      finishedList.appendChild(card);
    });
  },

  updateBadgeCount() {
    const badge = document.getElementById('dl-badge-count');
    if (!badge) return;

    const count = this.state.downloads.size;
    if (count > 0) {
      badge.classList.remove('hide');
      badge.textContent = count;
    } else {
      badge.classList.add('hide');
    }
  }
};
