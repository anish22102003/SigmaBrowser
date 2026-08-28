window.ToolbarComponent = {
  init(state) {
    this.state = state;
    
    const urlInput = document.getElementById('url-input');
    const backBtn = document.getElementById('back-btn');
    const forwardBtn = document.getElementById('forward-btn');
    const reloadBtn = document.getElementById('reload-btn');
    const homeBtn = document.getElementById('home-btn');
    const bookmarkBtn = document.getElementById('bookmark-btn');

    // 1. URL Navigation
    const handleNavigation = (val) => {
      if (!val) return;
      window.electronAPI.navigateActiveTab(val);
      urlInput.blur();
    };

    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        handleNavigation(urlInput.value);
      }
    });

    urlInput.addEventListener('focus', () => {
      urlInput.select();
    });

    // 2. Navigation Click Handlers
    backBtn.addEventListener('click', () => window.electronAPI.goBack());
    forwardBtn.addEventListener('click', () => window.electronAPI.goForward());
    reloadBtn.addEventListener('click', () => window.electronAPI.reload());
    homeBtn.addEventListener('click', () => window.electronAPI.goHome());

    // 3. Bookmarks Toggle
    bookmarkBtn.addEventListener('click', () => {
      const activeTab = this.state.tabs.get(this.state.activeTabId);
      if (!activeTab || activeTab.url === 'home' || activeTab.url === 'about:blank') return;

      const isBookmarked = this.state.bookmarks.some(b => b.url === activeTab.url);
      if (isBookmarked) {
        window.electronAPI.deleteBookmark(activeTab.url);
      } else {
        window.electronAPI.addBookmark({
          title: activeTab.title,
          url: activeTab.url
        });
      }
    });

    // 4. Menu & Shield Toggle triggers
    document.getElementById('menu-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = document.getElementById('dropdown-menu');
      const isVisible = menu.style.display === 'block';
      
      // Close shield popover
      document.getElementById('shield-popover').style.display = 'none';
      menu.style.display = isVisible ? 'none' : 'block';
      
      if (window.app && window.app.triggerActiveTabResize) {
        window.app.triggerActiveTabResize();
      }
    });

    document.getElementById('shield-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = document.getElementById('shield-popover');
      const isVisible = pop.style.display === 'block';

      // Close menu
      document.getElementById('dropdown-menu').style.display = 'none';
      pop.style.display = isVisible ? 'none' : 'block';
      
      if (!isVisible) {
        window.ShieldComponent.updateUI(this.state);
      }

      if (window.app && window.app.triggerActiveTabResize) {
        window.app.triggerActiveTabResize();
      }
    });

    // Close overlays on click outside
    document.addEventListener('click', () => {
      const menu = document.getElementById('dropdown-menu');
      const pop = document.getElementById('shield-popover');
      let needsResize = menu.style.display === 'block' || pop.style.display === 'block';
      
      menu.style.display = 'none';
      pop.style.display = 'none';
      
      if (needsResize && window.app && window.app.triggerActiveTabResize) {
        window.app.triggerActiveTabResize();
      }
    });
  },

  update(activeTab, bookmarks) {
    if (!activeTab) return;

    const urlInput = document.getElementById('url-input');
    const backBtn = document.getElementById('back-btn');
    const forwardBtn = document.getElementById('forward-btn');
    const sslIndicator = document.getElementById('ssl-indicator');
    const secureIcon = document.getElementById('secure-icon');
    const insecureIcon = document.getElementById('insecure-icon');
    const pageFavicon = document.getElementById('page-favicon');
    
    const bookmarkIconEmpty = document.getElementById('bookmark-icon-empty');
    const bookmarkIconFilled = document.getElementById('bookmark-icon-filled');

    // 1. Sync navigation controls enabled/disabled state
    backBtn.disabled = !activeTab.canGoBack;
    forwardBtn.disabled = !activeTab.canGoForward;

    // 2. Sync input text and favicon
    const isHome = activeTab.url === 'home' || activeTab.url === 'about:blank';
    urlInput.value = isHome ? '' : activeTab.url;
    
    pageFavicon.src = activeTab.favicon || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%2364748B'><path d='M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z'/></svg>";

    // 3. Sync SSL status indicators
    if (isHome) {
      sslIndicator.style.display = 'none';
    } else {
      sslIndicator.style.display = 'flex';
      const isHttps = activeTab.url.startsWith('https://');
      if (isHttps) {
        secureIcon.style.display = 'block';
        insecureIcon.style.display = 'none';
        sslIndicator.title = 'Connection is secure (HTTPS)';
      } else {
        secureIcon.style.display = 'none';
        insecureIcon.style.display = 'block';
        sslIndicator.title = 'Connection is not secure (HTTP)';
      }
    }

    // 4. Sync bookmark icons
    const isBookmarked = bookmarks.some(b => b.url === activeTab.url);
    if (isBookmarked && !isHome) {
      bookmarkIconEmpty.style.display = 'none';
      bookmarkIconFilled.style.display = 'block';
    } else {
      bookmarkIconEmpty.style.display = 'block';
      bookmarkIconFilled.style.display = 'none';
    }

    // 5. Update Address Loading Bar
    const progressOverlay = document.getElementById('loading-progress-bar');
    if (activeTab.loading) {
      progressOverlay.style.opacity = '1';
      progressOverlay.style.width = `${(activeTab.progress || 0.1) * 100}%`;
    } else {
      progressOverlay.style.width = '100%';
      setTimeout(() => {
        if (!activeTab.loading) {
          progressOverlay.style.opacity = '0';
          progressOverlay.style.width = '0%';
        }
      }, 300);
    }
  }
};
