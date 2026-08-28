window.HistoryComponent = {
  init(state) {
    this.state = state;

    const overlay = document.getElementById('history-overlay');
    const closeBtn = document.getElementById('history-close-btn');
    const menuBtn = document.getElementById('menu-history-btn');
    const searchInput = document.getElementById('history-search');
    const clearAllBtn = document.getElementById('clear-all-history-btn');

    if (menuBtn) menuBtn.addEventListener('click', () => this.open());
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    searchInput.addEventListener('input', () => {
      this.render(searchInput.value);
    });

    clearAllBtn.addEventListener('click', () => {
      if (confirm('Clear entire browsing history? This action is permanent.')) {
        window.electronAPI.clearHistory().then(() => {
          this.state.history = [];
          this.render();
        });
      }
    });
  },

  open() {
    document.getElementById('history-overlay').style.display = 'flex';
    document.getElementById('history-search').value = '';
    this.render();
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  close() {
    document.getElementById('history-overlay').style.display = 'none';
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  render(filterText = '') {
    const listContainer = document.getElementById('history-list');
    if (!listContainer) return;

    const history = this.state.history;
    const query = filterText.toLowerCase().trim();

    const filtered = history.filter(h => 
      h.title.toLowerCase().includes(query) || 
      h.url.toLowerCase().includes(query)
    );

    if (filtered.length === 0) {
      listContainer.innerHTML = '<div class="empty-state">No history records found</div>';
      return;
    }

    listContainer.innerHTML = '';
    
    // Group history entries by Date (Today, Yesterday, Older)
    let lastDateStr = '';

    filtered.forEach(item => {
      const date = new Date(item.time);
      const dateStr = date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

      if (dateStr !== lastDateStr) {
        lastDateStr = dateStr;
        const dateHeader = document.createElement('div');
        dateHeader.className = 'setting-title';
        dateHeader.style.padding = '8px 4px';
        dateHeader.style.marginTop = '12px';
        dateHeader.style.color = 'var(--text-muted)';
        dateHeader.style.borderBottom = '1px solid var(--border-color)';
        dateHeader.textContent = dateStr;
        listContainer.appendChild(dateHeader);
      }

      const row = document.createElement('div');
      row.className = 'item-list-row';
      row.style.marginTop = '6px';

      const details = document.createElement('div');
      details.className = 'item-list-details';

      const title = document.createElement('span');
      title.className = 'item-list-title';
      title.textContent = item.title;

      const url = document.createElement('span');
      url.className = 'item-list-subtitle';
      
      const timeStr = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      url.textContent = `${timeStr} • ${item.url}`;

      details.appendChild(title);
      details.appendChild(url);

      const delBtn = document.createElement('button');
      delBtn.className = 'btn-dl-action';
      delBtn.style.color = '#ef4444';
      delBtn.style.borderColor = 'rgba(239,68,68,0.2)';
      delBtn.innerHTML = '✕';
      delBtn.title = 'Delete History Item';

      row.appendChild(details);
      row.appendChild(delBtn);

      // Nav handlers
      row.addEventListener('click', (e) => {
        if (e.target !== delBtn) {
          window.electronAPI.navigateActiveTab(item.url);
          this.close();
        }
      });

      // Delete handlers
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.electronAPI.deleteHistoryItem(item.id).then(() => {
          this.state.history = this.state.history.filter(h => h.id !== item.id);
          this.render(filterText);
        });
      });

      listContainer.appendChild(row);
    });
  }
};
