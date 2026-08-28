class HistoryModel {
  constructor(storageManager) {
    this.sm = storageManager;
  }
  get() { 
    return this.sm.getHistory(); 
  }
  add(item) { 
    return this.sm.addHistoryItem(item); 
  }
  delete(id) { 
    return this.sm.deleteHistoryItem(id); 
  }
  clear() { 
    return this.sm.clearHistory(); 
  }
}
module.exports = HistoryModel;
