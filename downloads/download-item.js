class DownloadItemModel {
  constructor({ id, filename, url, mimeType = '', totalBytes = 0, savePath = '' }) {
    this.id = id || 'dl-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    this.filename = filename;
    this.url = url;
    this.mimeType = mimeType;
    this.totalBytes = totalBytes;
    this.receivedBytes = 0;
    this.progress = 0; // 0 to 100
    this.speed = 0; // Bytes per second
    this.state = 'progressing'; // progressing, paused, completed, cancelled, interrupted
    this.savePath = savePath;
    this.startTime = Date.now();
    this.lastTime = Date.now();
    this.lastBytes = 0;
    this.canResume = false;
  }

  updateProgress(receivedBytes, totalBytes) {
    this.receivedBytes = receivedBytes;
    if (totalBytes > 0) {
      this.totalBytes = totalBytes;
      this.progress = Math.round((receivedBytes / totalBytes) * 100);
    } else {
      this.progress = 0;
    }

    const now = Date.now();
    const timeElapsed = (now - this.lastTime) / 1000; // in seconds
    
    if (timeElapsed >= 0.5) { // update speed every 500ms
      const bytesDownloaded = receivedBytes - this.lastBytes;
      this.speed = Math.round(bytesDownloaded / timeElapsed);
      this.lastTime = now;
      this.lastBytes = receivedBytes;
    }
  }

  toJSON() {
    return {
      id: this.id,
      filename: this.filename,
      url: this.url,
      mimeType: this.mimeType,
      totalBytes: this.totalBytes,
      receivedBytes: this.receivedBytes,
      progress: this.progress,
      speed: this.speed,
      state: this.state,
      savePath: this.savePath,
      startTime: this.startTime,
      canResume: this.canResume
    };
  }
}

module.exports = DownloadItemModel;
