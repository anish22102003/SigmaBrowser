const fs = require('fs');
const path = require('path');
const https = require('https');
const { parseHostsFile } = require('./filter-parser');
const AllowlistManager = require('./allowlist');
const BlockStatsManager = require('./block-stats');

class AdBlockEngine {
  constructor(storageDir) {
    this.storageDir = storageDir;
    this.filtersDir = path.join(__dirname, 'filters');
    
    // Ensure filters directory exists
    if (!fs.existsSync(this.filtersDir)) {
      fs.mkdirSync(this.filtersDir, { recursive: true });
    }

    this.allowlist = new AllowlistManager(storageDir);
    this.stats = new BlockStatsManager(storageDir);
    
    this.blockedHosts = new Set();
    this.globalEnabled = true;
    
    // Paths
    this.bundledPath = path.join(this.filtersDir, 'hosts-mini.txt');
    this.userPath = path.join(this.filtersDir, 'user-list.txt');
    
    // Default external list URL (StevenBlack hosts - Unified hosts)
    this.defaultExternalUrl = 'https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/minus-social/hosts';

    this.loadRules();
  }

  loadRules() {
    this.blockedHosts.clear();
    
    // 1. Load Bundled Mini List
    if (fs.existsSync(this.bundledPath)) {
      const bundled = parseHostsFile(this.bundledPath);
      for (const d of bundled) this.blockedHosts.add(d);
    }
    
    // 2. Load User Downloaded List
    if (fs.existsSync(this.userPath)) {
      const user = parseHostsFile(this.userPath);
      for (const d of user) this.blockedHosts.add(d);
    }
    
    console.log(`Loaded ${this.blockedHosts.size} ad/tracker rules in AdBlockEngine.`);
  }

  /**
   * Evaluates if a request should be blocked.
   * @param {string} requestUrl 
   * @param {string} pageUrl - The URL of the page initiating the request
   * @returns {boolean} - true if the request should be blocked
   */
  shouldBlock(requestUrl, pageUrl) {
    if (!this.globalEnabled) return false;

    try {
      const reqParsed = new URL(requestUrl);
      const reqHost = reqParsed.hostname.toLowerCase();

      // Skip local or system requests
      if (reqHost === 'localhost' || reqHost.endsWith('.local') || reqParsed.protocol === 'file:') {
        return false;
      }

      // Check site-specific exception for the page initiating the request
      if (pageUrl) {
        try {
          const pageHost = new URL(pageUrl).hostname.toLowerCase();
          if (this.allowlist.isAllowed(pageHost)) {
            return false; // Blocking disabled for this site
          }
        } catch (e) {
          // Invalid page URL
        }
      }

      // Check if host matches allowlist directly
      if (this.allowlist.isAllowed(reqHost)) {
        return false;
      }

      // Fast check subdomains matching
      let parts = reqHost.split('.');
      while (parts.length >= 2) {
        let domainToCheck = parts.join('.');
        if (this.blockedHosts.has(domainToCheck)) {
          // Identify if it looks like analytics or tracker vs generic ad
          const isTracker = domainToCheck.includes('tracker') || 
                            domainToCheck.includes('telemetry') || 
                            domainToCheck.includes('analytics') || 
                            domainToCheck.includes('mixpanel') ||
                            domainToCheck.includes('segment') ||
                            domainToCheck.includes('hotjar');

          this.stats.increment(isTracker ? 'trackers' : 'ads');
          return true; // Match found - Block request
        }
        parts.shift(); // Remove left-most subdomain
      }

    } catch (err) {
      // If URL parsing fails, ignore request
    }

    return false;
  }

  toggleShieldGlobal(enabled) {
    this.globalEnabled = enabled;
  }

  toggleShieldForSite(host, enabled) {
    if (enabled) {
      this.allowlist.remove(host);
    } else {
      this.allowlist.add(host);
    }
  }

  isShieldEnabledForSite(host) {
    return !this.allowlist.isAllowed(host);
  }

  /**
   * Downloads and updates external hosts filter lists.
   * This is explicitly user-controlled.
   * @param {Function} progressCallback 
   * @returns {Promise<boolean>}
   */
  updateFilters(progressCallback) {
    return new Promise((resolve) => {
      if (progressCallback) progressCallback('Downloading updated filter rules...');
      
      const file = fs.createWriteStream(this.userPath);
      
      const request = https.get(this.defaultExternalUrl, (response) => {
        if (response.statusCode !== 200) {
          file.close();
          fs.unlink(this.userPath, () => {});
          if (progressCallback) progressCallback(`Failed to download: HTTP ${response.statusCode}`);
          resolve(false);
          return;
        }

        response.pipe(file);

        file.on('finish', () => {
          file.close(() => {
            if (progressCallback) progressCallback('Parsing rules...');
            this.loadRules();
            if (progressCallback) progressCallback(`Filters updated successfully! Total rules: ${this.blockedHosts.size}`);
            resolve(true);
          });
        });
      });

      request.on('error', (err) => {
        file.close();
        fs.unlink(this.userPath, () => {});
        if (progressCallback) progressCallback(`Network error: ${err.message}`);
        resolve(false);
      });
    });
  }
}

module.exports = AdBlockEngine;
