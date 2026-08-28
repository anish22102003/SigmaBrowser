const fs = require('fs');
const path = require('path');

class BlockStatsManager {
  constructor(storageDir) {
    this.filePath = path.join(storageDir, 'block-stats.json');
    this.stats = {
      today: {
        date: this._getTodayDateString(),
        ads: 0,
        trackers: 0,
        requests: 0
      },
      total: {
        ads: 0,
        trackers: 0,
        requests: 0
      }
    };
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const data = fs.readFileSync(this.filePath, 'utf-8');
        const loaded = JSON.parse(data);
        if (loaded.total) this.stats.total = loaded.total;
        
        const todayStr = this._getTodayDateString();
        if (loaded.today && loaded.today.date === todayStr) {
          this.stats.today = loaded.today;
        } else {
          // Reset today's count for a new day
          this.stats.today = {
            date: todayStr,
            ads: 0,
            trackers: 0,
            requests: 0
          };
        }
      }
    } catch (e) {
      console.error('Failed to load blocker statistics:', e);
    }
  }

  save() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(this.stats, null, 2), 'utf-8');
    } catch (e) {
      console.error('Failed to save blocker statistics:', e);
    }
  }

  increment(type = 'requests') {
    // Check if day changed
    const todayStr = this._getTodayDateString();
    if (this.stats.today.date !== todayStr) {
      this.stats.today = {
        date: todayStr,
        ads: 0,
        trackers: 0,
        requests: 0
      };
    }

    if (type === 'ads') {
      this.stats.today.ads++;
      this.stats.total.ads++;
    } else if (type === 'trackers') {
      this.stats.today.trackers++;
      this.stats.total.trackers++;
    }
    
    // Increment total requests blocked regardless
    this.stats.today.requests++;
    this.stats.total.requests++;
    
    this.save();
  }

  getStats() {
    // Return a copy
    return JSON.parse(JSON.stringify(this.stats));
  }

  _getTodayDateString() {
    const d = new Date();
    return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
  }
}

module.exports = BlockStatsManager;
