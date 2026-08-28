window.MediaPopupComponent = {
  init(state) {
    this.state = state;
    const btn = document.getElementById('floating-download-btn');

    if (btn) {
      btn.addEventListener('click', (e) => {
        // Prevent click if dragging finished
        if (this.isDragging) return;
        
        // Open media sheet selector panel
        window.MediaSheetComponent.open(this.state);
      });

      // Implement drag capabilities
      this.setupDragging(btn);
    }

    // Toolbar Media Downloader Button Click
    const toolbarBtn = document.getElementById('media-detect-btn');
    if (toolbarBtn) {
      toolbarBtn.addEventListener('click', () => {
        window.MediaSheetComponent.open(this.state);
      });
    }
  },

  update(activeTab) {
    const btn = document.getElementById('floating-download-btn');
    const badge = document.getElementById('media-badge-count');
    const toolbarBtn = document.getElementById('media-detect-btn');
    const toolbarBadge = document.getElementById('media-badge-count-toolbar');
    
    if (!btn || !badge) return;

    const settings = this.state.settings;
    const enabled = settings.mediaDetectionOn;

    const hasMedia = activeTab && activeTab.mediaList && activeTab.mediaList.length > 0;
    const isHome = !activeTab || activeTab.url === 'home' || activeTab.url === 'about:blank';

    // 1. Update Floating Red Button
    if (enabled && hasMedia && !isHome && settings.showFloatingButton) {
      btn.style.display = 'flex';
      badge.textContent = activeTab.mediaList.length;
    } else {
      btn.style.display = 'none';
    }

    // 2. Update Toolbar Downloader Button
    if (toolbarBtn) {
      if (isHome) {
        toolbarBtn.classList.add('hide');
      } else {
        toolbarBtn.classList.remove('hide');
        if (enabled && hasMedia) {
          toolbarBtn.style.opacity = '1';
          toolbarBtn.style.cursor = 'pointer';
          if (toolbarBadge) {
            toolbarBadge.classList.remove('hide');
            toolbarBadge.textContent = activeTab.mediaList.length;
          }
        } else {
          toolbarBtn.style.opacity = '0.5';
          if (toolbarBadge) {
            toolbarBadge.classList.add('hide');
          }
        }
      }
    }
  },

  setupDragging(el) {
    let posX = 0, posY = 0, mouseX = 0, mouseY = 0;
    this.isDragging = false;

    const dragMouseDown = (e) => {
      e = e || window.event;
      e.preventDefault();
      
      this.isDragging = false;
      
      // Get the mouse cursor position at startup
      mouseX = e.clientX || e.touches[0].clientX;
      mouseY = e.clientY || e.touches[0].clientY;
      
      document.addEventListener('mouseup', closeDragElement);
      document.addEventListener('mousemove', elementDrag);
      document.addEventListener('touchend', closeDragElement);
      document.addEventListener('touchmove', elementDrag);
    };

    const elementDrag = (e) => {
      e = e || window.event;
      this.isDragging = true;

      const clientX = e.clientX || (e.touches && e.touches[0].clientX);
      const clientY = e.clientY || (e.touches && e.touches[0].clientY);

      if (!clientX || !clientY) return;

      // Calculate the new cursor position:
      posX = mouseX - clientX;
      posY = mouseY - clientY;
      mouseX = clientX;
      mouseY = clientY;

      // Set the element's new position (constraining it inside window boundaries)
      const newLeft = el.offsetLeft - posX;
      const newTop = el.offsetTop - posY;

      const maxLeft = window.innerWidth - el.offsetWidth - 10;
      const maxTop = window.innerHeight - el.offsetHeight - 10;

      el.style.left = `${Math.max(10, Math.min(newLeft, maxLeft))}px`;
      el.style.top = `${Math.max(10, Math.min(newTop, maxTop))}px`;
      
      // Remove right/bottom constraints
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    };

    const closeDragElement = () => {
      // Stop moving when mouse button is released
      document.removeEventListener('mouseup', closeDragElement);
      document.removeEventListener('mousemove', elementDrag);
      document.removeEventListener('touchend', closeDragElement);
      document.removeEventListener('touchmove', elementDrag);
      
      // Reset dragging flag slightly later to prevent click triggers
      setTimeout(() => {
        this.isDragging = false;
      }, 50);
    };

    el.addEventListener('mousedown', dragMouseDown);
    el.addEventListener('touchstart', dragMouseDown, { passive: false });
  }
};
