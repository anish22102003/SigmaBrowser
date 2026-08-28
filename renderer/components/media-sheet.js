window.MediaSheetComponent = {
  init(state) {
    this.state = state;
    this.selectedMediaUrls = new Set();
    this.renamedFiles = new Map(); // url -> customName

    const closeBtn = document.getElementById('media-sheet-close');
    const dlBtn = document.getElementById('media-sheet-download');
    const selectAllBtn = document.getElementById('sheet-select-all-btn');

    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    if (dlBtn) dlBtn.addEventListener('click', () => this.downloadSelected());
    
    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        const activeTab = this.state.tabs.get(this.state.activeTabId);
        if (!activeTab) return;

        const downloadableList = activeTab.mediaList.filter(m => !m.isProtected);
        const allSelected = downloadableList.every(m => this.selectedMediaUrls.has(m.url));

        if (allSelected) {
          downloadableList.forEach(m => this.selectedMediaUrls.delete(m.url));
        } else {
          downloadableList.forEach(m => this.selectedMediaUrls.add(m.url));
        }
        
        this.renderItems(activeTab.mediaList);
        this.updateDownloadButtonState();
      });
    }

    // Close on overlay dim click
    document.getElementById('media-sheet-overlay').addEventListener('click', (e) => {
      if (e.target === document.getElementById('media-sheet-overlay')) {
        this.close();
      }
    });
  },

  open(state) {
    this.state = state;
    const overlay = document.getElementById('media-sheet-overlay');
    const sheet = document.getElementById('media-sheet');
    
    const activeTab = this.state.tabs.get(this.state.activeTabId);
    if (!activeTab || !activeTab.mediaList || activeTab.mediaList.length === 0) {
      window.app.showNotification('Notification', 'No media detected on this page.', 'error');
      return;
    }

    this.selectedMediaUrls.clear();
    this.renamedFiles.clear();

    overlay.style.display = 'flex';
    // Force reflow for transitions
    sheet.offsetHeight;
    sheet.classList.add('open');

    this.renderItems(activeTab.mediaList);
    this.updateDownloadButtonState();

    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  close() {
    const overlay = document.getElementById('media-sheet-overlay');
    const sheet = document.getElementById('media-sheet');
    sheet.classList.remove('open');
    setTimeout(() => {
      overlay.style.display = 'none';
      if (window.app && window.app.triggerActiveTabResize) {
        window.app.triggerActiveTabResize();
      }
    }, 300);
  },

  renderItems(mediaList) {
    const listContainer = document.getElementById('media-sheet-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    // Group media files by base filename (stripping common resolution tokens)
    const grouped = this.groupMediaList(mediaList);

    if (grouped.length === 0) {
      listContainer.innerHTML = '<div class="empty-state">No downloadable media detected</div>';
      return;
    }

    grouped.forEach(group => {
      const card = document.createElement('div');
      card.className = 'media-item-card';

      // Pick active representation (defaults to first representation)
      let activeRep = group.representations[0];
      
      // Icon
      const iconContainer = document.createElement('div');
      iconContainer.className = `media-icon-container ${activeRep.isProtected ? 'protected' : ''}`;
      iconContainer.innerHTML = activeRep.isProtected 
        ? `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M18,8H17V6A5,5 0 0,0 7,6V8H6A2,2 0 0,0 4,10V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V10A2,2 0 0,0 18,8M9,6A3,3 0 0,1 15,6V8H9V6M18,20H6V10H18V20M11,14A1,1 0 1,1 12,15A1,1 0 0,1 11,14Z"/></svg>`
        : `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M17,10.5V7A1,1 0 0,0 16,6H4A1,1 0 0,0 3,7V17A1,1 0 0,0 4,18H16A1,1 0 0,0 17,17V13.5L21,17.5V6.5L17,10.5Z"/></svg>`;

      // Details container
      const details = document.createElement('div');
      details.className = 'media-details';

      // Header row
      const detailsRow = document.createElement('div');
      detailsRow.className = 'media-details-row';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'media-name';
      nameSpan.textContent = group.title;
      detailsRow.appendChild(nameSpan);
      details.appendChild(detailsRow);

      // Metadata line
      const metaLine = document.createElement('div');
      metaLine.className = 'media-meta-line';

      const formatSpan = document.createElement('span');
      formatSpan.textContent = activeRep.format;
      metaLine.appendChild(formatSpan);

      const sizeSpan = document.createElement('span');
      sizeSpan.textContent = activeRep.sizeFormatted;
      metaLine.appendChild(sizeSpan);

      const resSpan = document.createElement('span');
      resSpan.textContent = activeRep.resolution;
      metaLine.appendChild(resSpan);
      
      details.appendChild(metaLine);

      // Checkbox or Protected warning
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'media-item-checkbox';

      if (activeRep.isProtected) {
        chk.disabled = true;
        const warning = document.createElement('span');
        warning.className = 'protected-label';
        warning.textContent = 'Protected media cannot be downloaded.';
        warning.style.color = '#ef4444';
        warning.style.fontSize = '11px';
        warning.style.marginTop = '4px';
        details.appendChild(warning);
      } else {
        chk.checked = this.selectedMediaUrls.has(activeRep.url);
        chk.addEventListener('change', () => {
          if (chk.checked) {
            this.selectedMediaUrls.add(activeRep.url);
          } else {
            this.selectedMediaUrls.delete(activeRep.url);
          }
          this.updateDownloadButtonState();
        });

        // Add Rename trigger
        const renameBtn = document.createElement('button');
        renameBtn.className = 'btn-rename';
        renameBtn.textContent = '[Rename]';
        
        const renameInput = document.createElement('input');
        renameInput.type = 'text';
        renameInput.className = 'media-rename-input';
        renameInput.value = group.filename;
        
        renameBtn.addEventListener('click', () => {
          renameInput.classList.toggle('active');
          if (renameInput.classList.contains('active')) {
            renameInput.focus();
          }
        });

        renameInput.addEventListener('change', () => {
          let customName = renameInput.value.trim();
          if (customName) {
            // Apply naming maps
            this.renamedFiles.set(activeRep.url, customName);
            nameSpan.textContent = customName;
          }
        });

        details.appendChild(renameBtn);
        details.appendChild(renameInput);
      }

      // Quality dropdown selector if multiple qualities are grouped
      if (group.representations.length > 1) {
        const select = document.createElement('select');
        select.className = 'setting-select';
        select.style.width = '80px';
        select.style.padding = '2px';
        select.style.fontSize = '11px';
        select.style.marginTop = '6px';

        group.representations.forEach(rep => {
          const opt = document.createElement('option');
          opt.value = rep.url;
          const qualityText = String(rep.quality || 'Source').toUpperCase();
          opt.textContent = `${qualityText} — ${rep.sizeFormatted}`;
          if (rep.url === activeRep.url) opt.selected = true;
          select.appendChild(opt);
        });

        select.addEventListener('change', () => {
          const selectedUrl = select.value;
          const newRep = group.representations.find(r => r.url === selectedUrl);
          
          if (newRep) {
            // Update selection mapping if checked
            if (this.selectedMediaUrls.delete(activeRep.url)) {
              this.selectedMediaUrls.add(selectedUrl);
            }
            activeRep = newRep;
            
            // Re-render sub properties
            formatSpan.textContent = activeRep.format;
            sizeSpan.textContent = activeRep.sizeFormatted;
            resSpan.textContent = activeRep.quality;
            
            this.updateDownloadButtonState();
          }
        });

        details.appendChild(select);
      }

      card.appendChild(chk);
      card.appendChild(iconContainer);
      card.appendChild(details);
      listContainer.appendChild(card);
    });
  },

  updateDownloadButtonState() {
    const dlBtn = document.getElementById('media-sheet-download');
    if (!dlBtn) return;

    if (this.selectedMediaUrls.size > 0) {
      dlBtn.classList.remove('btn-disabled');
      dlBtn.disabled = false;
      dlBtn.textContent = `↓ Download (${this.selectedMediaUrls.size}) Selected`;
    } else {
      dlBtn.classList.add('btn-disabled');
      dlBtn.disabled = true;
      dlBtn.textContent = '↓ Download Selected';
    }
  },

  downloadSelected() {
    if (this.selectedMediaUrls.size === 0) return;
    
    const activeTab = this.state.tabs.get(this.state.activeTabId);
    if (!activeTab) return;

    this.selectedMediaUrls.forEach(url => {
      // Find representation info
      const item = activeTab.mediaList.find(m => m.url === url);
      if (item) {
        const customFilename = this.renamedFiles.get(url) || item.filename;
        // Trigger download inside main process
        window.electronAPI.startDownload(url, customFilename, item.duration, item.size);
      }
    });

    this.close();
    
    // Automatically open Download manager progress tab to show user status
    setTimeout(() => {
      window.DownloadManagerComponent.open();
    }, 300);
  },

  /**
   * Helper to group files by stripping quality tokens.
   */
  groupMediaList(list) {
    if (!list) return [];
    const groups = new Map();

    for (const item of list) {
      // Basic quality extraction
      const ext = item.filename.split('.').pop();
      let base = item.filename.replace(new RegExp(`\\.${ext}$`), '');
      
      const qRegex = /[-_]?\b(2160p|1080p|720p|480p|360p|240p|144p|2160|1080|720|480|360)\b[-_]?/i;
      const match = qRegex.exec(base);
      
      let quality = item.resolution !== 'Resolution unknown' ? item.resolution : 'Unknown';
      if (match) {
        if (quality === 'Unknown') quality = match[1] + (match[1].endsWith('p') ? '' : 'p');
        base = base.replace(qRegex, '').trim();
      }

      base = base.replace(/[-_]+$/, '').trim() || 'video';

      const rep = {
        url: item.url,
        quality: quality,
        size: item.size,
        sizeFormatted: item.sizeFormatted,
        format: item.format,
        resolution: item.resolution,
        isProtected: item.isProtected,
        reason: item.reason
      };

      if (groups.has(base)) {
        const group = groups.get(base);
        if (!group.representations.some(r => r.url === item.url)) {
          group.representations.push(rep);
        }
      } else {
        groups.set(base, {
          title: base,
          filename: item.filename,
          representations: [rep]
        });
      }
    }

    return Array.from(groups.values());
  }
};
