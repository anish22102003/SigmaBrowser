class SettingsModel {
  constructor(storageManager) {
    this.sm = storageManager;
  }
  get() { 
    return this.sm.getSettings(); 
  }
  save(key, value) { 
    return this.sm.saveSetting(key, value); 
  }
}
module.exports = SettingsModel;
