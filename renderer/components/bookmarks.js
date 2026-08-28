window.BookmarksComponent = {
  init(state) {
    this.state = state;

    const overlay = document.getElementById('bookmarks-overlay');
    const closeBtn = document.getElementById('bookmarks-close-btn');
    const menuBtn = document.getElementById('menu-bookmarks-btn');
    const searchInput = document.getElementById('bookmarks-search');

    if (menuBtn) menuBtn.addEventListener('click', () => this.open());
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    searchInput.addEventListener('input', () => {
      this.render(searchInput.value);
    });
  },

  open() {
    document.getElementById('bookmarks-overlay').style.display = 'flex';
    document.getElementById('bookmarks-search').value = '';
    this.render();
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  close() {
    document.getElementById('bookmarks-overlay').style.display = 'none';
    if (window.app && window.app.triggerActiveTabResize) {
      window.app.triggerActiveTabResize();
    }
  },

  render(filterText = '') {
    const listContainer = document.getElementById('bookmarks-list');
    if (!listContainer) return;

    const bookmarks = this.state.bookmarks;
    const query = filterText.toLowerCase().trim();
    
    const filtered = bookmarks.filter(b => 
      b.title.toLowerCase().includes(query) || 
      b.url.toLowerCase().includes(query)
    );

    if (filtered.length === 0) {
      listContainer.innerHTML = '<div class="empty-state">No bookmarks found</div>';
      return;
    }

    listContainer.innerHTML = '';
    filtered.forEach(bm => {
      const row = document.createElement('div');
      row.className = 'item-list-row';

      const details = document.createElement('div');
      details.className = 'item-list-details';

      const title = document.createElement('span');
      title.className = 'item-list-title';
      title.textContent = bm.title;

      const url = document.createElement('span');
      url.className = 'item-list-subtitle';
      url.textContent = bm.url;

      details.appendChild(title);
      details.appendChild(url);

      const delBtn = document.createElement('button');
      delBtn.className = 'btn-dl-action';
      delBtn.style.color = '#ef4444';
      delBtn.style.borderColor = 'rgba(239,68,68,0.2)';
      delBtn.innerHTML = '✕';
      delBtn.title = 'Delete Bookmark';

      row.appendChild(details);
      row.appendChild(delBtn);

      // Nav handlers
      row.addEventListener('click', (e) => {
        if (e.target !== delBtn) {
          window.electronAPI.navigateActiveTab(bm.url);
          this.close();
        }
      });

      // Delete handlers
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.electronAPI.deleteBookmark(bm.url).then(() => {
          this.state.bookmarks = this.state.bookmarks.filter(b => b.url !== bm.url);
          this.render(filterText);
          window.app.updateActiveTabBookmarksIcon();
        });
      });

      listContainer.appendChild(row);
    });
  }
};
