class BookmarksModel {
  constructor(storageManager) {
    this.sm = storageManager;
  }
  get() { 
    return this.sm.getBookmarks(); 
  }
  add(bookmark) { 
    return this.sm.addBookmark(bookmark); 
  }
  delete(url) { 
    return this.sm.deleteBookmark(url); 
  }
}
module.exports = BookmarksModel;
