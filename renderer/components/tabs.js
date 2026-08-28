window.TabsComponent = {
  init() {
    const addTabBtn = document.getElementById('add-tab-btn');
    if (addTabBtn) {
      addTabBtn.addEventListener('click', () => {
        window.electronAPI.createTab('home');
      });
    }

    // Set up drag and right-click context menu options for tabs
    document.getElementById('tabs-list').addEventListener('contextmenu', (e) => {
      const chip = e.target.closest('.tab-chip');
      if (!chip) return;
      e.preventDefault();
      
      const tabId = chip.dataset.id;
      const menu = document.createElement('div');
      menu.className = 'dropdown-menu animate-pop';
      menu.style.display = 'block';
      menu.style.position = 'fixed';
      menu.style.left = `${e.clientX}px`;
      menu.style.top = `${e.clientY}px`;
      menu.style.zIndex = '9999';

      menu.innerHTML = `
        <button class="menu-item" id="ctx-duplicate">Duplicate Tab</button>
        <button class="menu-item" id="ctx-reopen">Reopen Closed Tab</button>
        <button class="menu-item text-danger" id="ctx-close">Close Tab</button>
      `;

      document.body.appendChild(menu);

      const closeMenu = () => menu.remove();
      document.addEventListener('click', closeMenu, { once: true });

      menu.querySelector('#ctx-duplicate').addEventListener('click', () => {
        window.electronAPI.createTab(chip.dataset.url);
      });
      menu.querySelector('#ctx-reopen').addEventListener('click', () => {
        window.electronAPI.createTab('home'); // Or main process queue
      });
      menu.querySelector('#ctx-close').addEventListener('click', () => {
        window.electronAPI.closeTab(tabId);
      });
    });
  },

  render(tabsMap, activeTabId) {
    const listContainer = document.getElementById('tabs-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    tabsMap.forEach((tab) => {
      const chip = document.createElement('div');
      chip.className = `tab-chip ${tab.id === activeTabId ? 'active' : ''} ${tab.isPrivate ? 'private-tab' : ''}`;
      chip.dataset.id = tab.id;
      chip.dataset.url = tab.url;
      chip.title = tab.title || 'New Tab';

      // Favicon
      const fav = document.createElement('img');
      fav.className = 'page-favicon';
      fav.src = tab.favicon || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%2364748B'><path d='M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z'/></svg>";
      
      // Title
      const titleSpan = document.createElement('span');
      titleSpan.className = 'tab-title';
      titleSpan.textContent = tab.isPrivate ? `🔒 ${tab.title || 'Private Tab'}` : (tab.title || 'New Tab');

      // Close Button
      const closeBtn = document.createElement('button');
      closeBtn.className = 'tab-close-btn';
      closeBtn.innerHTML = '✕';
      closeBtn.title = 'Close Tab';

      chip.appendChild(fav);
      chip.appendChild(titleSpan);
      chip.appendChild(closeBtn);

      // Tab Switching
      chip.addEventListener('click', (e) => {
        if (e.target !== closeBtn) {
          window.electronAPI.switchTab(tab.id);
        }
      });

      // Tab Closing
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.electronAPI.closeTab(tab.id);
      });

      listContainer.appendChild(chip);
    });
  }
};
