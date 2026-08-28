window.ShieldComponent = {
  init(state) {
    this.state = state;

    const siteToggle = document.getElementById('shield-site-toggle');
    const globalToggle = document.getElementById('shield-global-toggle');

    siteToggle.addEventListener('click', () => {
      const activeTab = this.state.tabs.get(this.state.activeTabId);
      if (!activeTab || activeTab.url === 'home' || activeTab.url === 'about:blank') return;

      try {
        const host = new URL(activeTab.url).hostname;
        
        window.electronAPI.isShieldEnabledForSite(host).then(isCurrentlyBlocked => {
          // Toggle exception
          window.electronAPI.toggleShield(host, !isCurrentlyBlocked);
          
          // Re-read settings
          window.electronAPI.getSettings().then(s => {
            this.state.settings = s;
            this.updateUI(this.state);
          });
        });
      } catch (e) {
        console.error('Failed to toggle shield for site:', e);
      }
    });

    globalToggle.addEventListener('click', () => {
      const isEnabled = this.state.settings.adblockEnabled;
      window.electronAPI.toggleShieldGlobal(!isEnabled).then(() => {
        window.electronAPI.getSettings().then(s => {
          this.state.settings = s;
          this.updateUI(this.state);
        });
      });
    });
  },

  async updateUI(state) {
    this.state = state;
    
    const adsCount = document.getElementById('shield-ads-count');
    const trackersCount = document.getElementById('shield-trackers-count');
    const requestsCount = document.getElementById('shield-requests-count');
    const statusBadge = document.getElementById('shield-status-badge');
    const siteToggle = document.getElementById('shield-site-toggle');
    const globalToggle = document.getElementById('shield-global-toggle');

    // Update Counters
    const stats = this.state.stats;
    adsCount.textContent = stats.today.ads;
    trackersCount.textContent = stats.today.trackers;
    requestsCount.textContent = stats.today.requests;

    // Sync status badges
    const activeTab = this.state.tabs.get(this.state.activeTabId);
    let isShieldActive = this.state.settings.adblockEnabled;
    let isSiteEnabled = true;

    if (activeTab && activeTab.url !== 'home' && activeTab.url !== 'about:blank') {
      try {
        const host = new URL(activeTab.url).hostname;
        isSiteEnabled = await window.electronAPI.isShieldEnabledForSite(host);
        if (!isSiteEnabled) {
          isShieldActive = false;
        }
      } catch(e) {}
    }

    if (isShieldActive) {
      statusBadge.textContent = 'PROTECTION ON';
      statusBadge.className = 'badge shield-status-badge';
      statusBadge.style.backgroundColor = 'rgba(16, 185, 129, 0.15)';
      statusBadge.style.color = 'var(--shield-green)';
    } else {
      statusBadge.textContent = 'PROTECTION OFF';
      statusBadge.className = 'badge shield-status-badge disabled';
      statusBadge.style.backgroundColor = 'rgba(239, 68, 68, 0.15)';
      statusBadge.style.color = 'var(--accent-color)';
    }

    // Toggle Labels
    globalToggle.textContent = this.state.settings.adblockEnabled ? 'Turn Off Globally' : 'Turn On Globally';
    
    if (activeTab && activeTab.url !== 'home' && activeTab.url !== 'about:blank') {
      try {
        siteToggle.style.display = 'block';
        siteToggle.textContent = isSiteEnabled ? 'Disable for this site' : 'Enable for this site';
      } catch (e) {
        siteToggle.style.display = 'none';
      }
    } else {
      siteToggle.style.display = 'none';
    }

    // Also update home page statistics dashboard in real-time
    const homeAds = document.getElementById('stats-ads-blocked');
    const homeTrackers = document.getElementById('stats-trackers-blocked');
    const homeTotal = document.getElementById('stats-total-blocked');

    if (homeAds) homeAds.textContent = stats.today.ads;
    if (homeTrackers) homeTrackers.textContent = stats.today.trackers;
    if (homeTotal) homeTotal.textContent = stats.total.requests;
  }
};
