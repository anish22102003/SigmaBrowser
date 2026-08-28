const fs = require('fs');
const path = require('path');

class AllowlistManager {
  constructor(storageDir) {
    this.filePath = path.join(storageDir, 'adblock-allowlist.json');
    this.allowedHosts = new Set();
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const data = fs.readFileSync(this.filePath, 'utf-8');
        const list = JSON.parse(data);
        this.allowedHosts = new Set(list);
      }
    } catch (e) {
      console.error('Failed to load adblock allowlist:', e);
    }
  }

  save() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify([...this.allowedHosts], null, 2), 'utf-8');
    } catch (e) {
      console.error('Failed to save adblock allowlist:', e);
    }
  }

  add(host) {
    if (!host) return;
    const cleanHost = host.toLowerCase().trim();
    this.allowedHosts.add(cleanHost);
    this.save();
  }

  remove(host) {
    if (!host) return;
    const cleanHost = host.toLowerCase().trim();
    if (this.allowedHosts.delete(cleanHost)) {
      this.save();
    }
  }

  isAllowed(host) {
    if (!host) return false;
    const cleanHost = host.toLowerCase().trim();
    
    // Check exact match
    if (this.allowedHosts.has(cleanHost)) {
      return true;
    }

    // Check parent domains (e.g., if google.com is allowed, adservice.google.com is allowed)
    for (const allowed of this.allowedHosts) {
      if (cleanHost.endsWith('.' + allowed)) {
        return true;
      }
    }

    return false;
  }

  getAll() {
    return [...this.allowedHosts];
  }
}

module.exports = AllowlistManager;
