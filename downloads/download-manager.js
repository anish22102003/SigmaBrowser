const { app, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const DownloadItemModel = require('./download-item');

class DownloadManager {
  constructor(mainWindow, storageManager) {
    this.mainWindow = mainWindow;
    this.storageManager = storageManager;
    this.activeDownloads = new Map();
    this.renameQueue = new Map();

    this.registerSession(this.mainWindow.webContents.session);
  }

  _checkFolderWritable(folder) {
    try {
      if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
      }
      const testFile = path.join(folder, `.test_write_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
      return true;
    } catch (err) {
      console.warn(`[DownloadManager] Folder not writable: ${folder}. Error: ${err.message}`);
      return false;
    }
  }

  _resolveSaveFolder() {
    const settings = this.storageManager.getSettings();
    let saveFolder = settings.downloadFolder || path.join(app.getPath('downloads'), 'SIGMA Browser');

    if (!this._checkFolderWritable(saveFolder)) {
      console.log(`[DownloadManager] Custom download folder not writable: ${saveFolder}. Trying system downloads folder...`);
      saveFolder = app.getPath('downloads');
      if (!this._checkFolderWritable(saveFolder)) {
        console.log(`[DownloadManager] System downloads folder not writable: ${saveFolder}. Trying workspace folder...`);
        saveFolder = path.join(app.getAppPath(), 'Downloads_Output');
        if (!this._checkFolderWritable(saveFolder)) {
          console.log(`[DownloadManager] Workspace folder not writable: ${saveFolder}. Trying userData downloads folder...`);
          saveFolder = path.join(app.getPath('userData'), 'Downloads');
          if (!this._checkFolderWritable(saveFolder)) {
            console.log(`[DownloadManager] userData downloads folder not writable: ${saveFolder}. Falling back to temp folder...`);
            saveFolder = app.getPath('temp');
          }
        }
      }
    }
    return saveFolder;
  }

  registerSession(session) {
    if (!session || session._hasDownloadListener) return;
    session._hasDownloadListener = true;
    const isDefault = session === require('electron').session.defaultSession;
    console.log(`[DownloadManager] Registering will-download listener on session partition: ${isDefault ? 'default' : 'custom'}`);

    session.on('will-download', (event, item, webContents) => {
      const url = item.getURL();
      console.log(`[DownloadManager] will-download event fired for URL: ${url}`);

      try {
        let filename = this.renameQueue.get(url) || item.getFilename();
        console.log(`[DownloadManager] Custom filename queued? ${this.renameQueue.has(url)}, Resolved name: ${filename}`);
        this.renameQueue.delete(url);

        filename = filename.replace(/[\\\/:\*\?"<>\|]/g, '_').replace(/[\x00-\x1f\x80-\x9f]/g, '');
        filename = path.basename(filename);

        const settings = this.storageManager.getSettings();
        let saveFolder = this._resolveSaveFolder();

        let savePath = path.join(saveFolder, filename);
        savePath = this._getUniqueSavePath(savePath);
        filename = path.basename(savePath);
        console.log(`[DownloadManager] Determined final save path: ${savePath}`);

        if (settings.askBeforeSave) {
          event.preventDefault();

          const selectedPath = dialog.showSaveDialogSync(this.mainWindow, {
            title: 'Save File',
            defaultPath: savePath,
            buttonLabel: 'Download'
          });

          if (selectedPath) {
            item.setSavePath(selectedPath);
            savePath = selectedPath;
            filename = path.basename(savePath);
          } else {
            console.log('[DownloadManager] Save dialog was cancelled.');
            item.cancel();
            return;
          }
        } else {
          console.log(`[DownloadManager] Calling item.setSavePath(${savePath})`);
          item.setSavePath(savePath);
        }

        const downloadId = 'dl-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const model = new DownloadItemModel({
          id: downloadId,
          filename: filename,
          url: url,
          mimeType: item.getMimeType(),
          totalBytes: item.getTotalBytes(),
          savePath: savePath
        });

        model.canResume = item.canResume();

        this.activeDownloads.set(downloadId, {
          model: model,
          electronItem: item
        });

        console.log(`[DownloadManager] Created activeDownload ${downloadId}. Sending download-started.`);
        this.mainWindow.webContents.send('download-started', model.toJSON());

        item.on('updated', (evt, state) => {
          model.canResume = item.canResume();
          const reason = typeof item.getLastReasonInterrupted === 'function' ? item.getLastReasonInterrupted() : 'unknown';
          console.log(`[DownloadManager] item.on('updated') fired. state: ${state}, receivedBytes: ${item.getReceivedBytes()}, totalBytes: ${item.getTotalBytes()}, interruptReason: ${reason}`);

          if (state === 'interrupted') {
            model.state = 'interrupted';
            this.mainWindow.webContents.send('download-failed', { id: downloadId, error: `Download interrupted. Reason: ${reason}` });
          } else if (state === 'progressing') {
            if (item.isPaused()) {
              model.state = 'paused';
            } else {
              model.state = 'progressing';
            }
            model.updateProgress(item.getReceivedBytes(), item.getTotalBytes());
            this.mainWindow.webContents.send('download-progress', model.toJSON());
          }
        });

        item.on('done', (evt, state) => {
          const reason = typeof item.getLastReasonInterrupted === 'function' ? item.getLastReasonInterrupted() : 'unknown';
          console.log(`[DownloadManager] item.on('done') fired. state: ${state}, interruptReason: ${reason}`);
          if (state === 'completed') {
            model.state = 'completed';
            model.progress = 100;
            model.receivedBytes = model.totalBytes;

            this.storageManager.addCompletedDownload(model.toJSON());
            this.mainWindow.webContents.send('download-completed', model.toJSON());
          } else if (state === 'cancelled') {
            model.state = 'cancelled';
            this.mainWindow.webContents.send('download-failed', { id: downloadId, error: 'Download cancelled.' });
          } else {
            model.state = 'interrupted';
            this.mainWindow.webContents.send('download-failed', { id: downloadId, error: `Download failed. Reason: ${reason}` });
          }

          this.activeDownloads.delete(downloadId);
        });
      } catch (handlerErr) {
        console.error('[DownloadManager] Uncaught error inside will-download handler:', handlerErr);
      }
    });
  }

  queueDownload(url, customFilename, sess) {
    const downloadSession = sess || this.mainWindow.webContents.session;
    console.log(`[DownloadManager] queueDownload called. URL: ${url}, CustomName: ${customFilename}`);
    this.renameQueue.set(url, customFilename);
    downloadSession.downloadURL(url);
  }

  /**
   * Downloads a non-DRM HLS (.m3u8) or DASH (.mpd) stream by muxing it with ffmpeg.
   * DRM-protected streams never reach this method.
   */
  downloadStream(manifestUrl, customFilename, duration = 0, estimatedSize = 0) {
    const downloadId = 'dl-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    let filename = (customFilename || 'stream-' + Date.now()).replace(/[\\\/:\*\?"<>\|]/g, '_');
    if (!/\.mp4$/i.test(filename)) filename += '.mp4';

    const saveFolder = this._resolveSaveFolder();
    const savePath = this._getUniqueSavePath(path.join(saveFolder, filename));

    console.log(`[DownloadManager] downloadStream starting. manifest: ${manifestUrl}, savePath: ${savePath}`);

    const model = new DownloadItemModel({
      id: downloadId,
      filename: path.basename(savePath),
      url: manifestUrl,
      mimeType: 'video/mp4',
      totalBytes: estimatedSize || 0,
      savePath: savePath
    });
    model.canResume = false;

    this.activeDownloads.set(downloadId, { model, electronItem: null, ffmpegProc: null });
    this.mainWindow.webContents.send('download-started', model.toJSON());

    const args = ['-y', '-i', manifestUrl, '-c', 'copy', savePath];
    const proc = execFile(ffmpegPath, args, (error) => {
      if (error) {
        console.error(`[DownloadManager] ffmpeg error for ${downloadId}:`, error);
      }
    });

    const entry = this.activeDownloads.get(downloadId);
    if (entry) entry.ffmpegProc = proc;

    proc.stderr.on('data', (chunk) => {
      const chunkStr = chunk.toString();
      console.log(`[ffmpeg ${downloadId}] ${chunkStr.trim()}`);

      if (duration && duration > 0) {
        // Parse time=HH:MM:SS
        const timeMatch = chunkStr.match(/time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})/);
        if (timeMatch) {
          const hours = parseInt(timeMatch[1], 10);
          const minutes = parseInt(timeMatch[2], 10);
          const seconds = parseInt(timeMatch[3], 10);
          const currentSeconds = hours * 3600 + minutes * 60 + seconds;
          
          const progress = Math.min(99, Math.round((currentSeconds / duration) * 100));
          const receivedBytes = estimatedSize ? Math.round((currentSeconds / duration) * estimatedSize) : 0;
          
          model.updateProgress(receivedBytes, estimatedSize || 0);
          model.progress = progress;
          this.mainWindow.webContents.send('download-progress', model.toJSON());
        }
      }
    });

    proc.on('exit', (code, signal) => {
      console.log(`[DownloadManager] ffmpeg exited for ${downloadId}. code: ${code}, signal: ${signal}`);
      this.activeDownloads.delete(downloadId);

      if (code === 0 && fs.existsSync(savePath)) {
        model.state = 'completed';
        model.progress = 100;
        this.storageManager.addCompletedDownload(model.toJSON());
        this.mainWindow.webContents.send('download-completed', model.toJSON());
      } else {
        model.state = 'interrupted';
        this.mainWindow.webContents.send('download-failed', {
          id: downloadId,
          error: `Stream download failed. ffmpeg exit code: ${code}, signal: ${signal}`
        });
      }
    });

    return downloadId;
  }

  pauseDownload(id) {
    const dl = this.activeDownloads.get(id);
    if (dl && dl.electronItem) {
      dl.electronItem.pause();
      dl.model.state = 'paused';
      this.mainWindow.webContents.send('download-progress', dl.model.toJSON());
    }
  }

  resumeDownload(id) {
    const dl = this.activeDownloads.get(id);
    if (dl && dl.electronItem) {
      if (dl.electronItem.canResume()) {
        dl.electronItem.resume();
        dl.model.state = 'progressing';
        this.mainWindow.webContents.send('download-progress', dl.model.toJSON());
      } else {
        this.mainWindow.webContents.send('download-failed', { id: id, error: 'Resume unavailable. Server does not support range requests.' });
      }
    }
  }

  cancelDownload(id) {
    const dl = this.activeDownloads.get(id);
    if (!dl) return;
    if (dl.electronItem) {
      dl.electronItem.cancel();
    }
    if (dl.ffmpegProc) {
      dl.ffmpegProc.kill();
    }
    this.activeDownloads.delete(id);
  }

  openFile(filePath) {
    if (fs.existsSync(filePath)) {
      shell.openPath(filePath).catch(err => {
        console.error('Failed to open file:', err);
      });
      return true;
    }
    return false;
  }

  deleteFile(id, filePath) {
    try {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      this.storageManager.deleteCompletedDownload(id);
      return true;
    } catch (e) {
      console.error('Failed to delete download file:', e);
      return false;
    }
  }

  selectFolder() {
    const result = dialog.showOpenDialogSync(this.mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Select Downloads Folder'
    });
    return result ? result[0] : null;
  }

  _getUniqueSavePath(targetPath) {
    let savePath = targetPath;
    let ext = path.extname(targetPath);
    let base = path.join(path.dirname(targetPath), path.basename(targetPath, ext));

    let counter = 1;
    while (fs.existsSync(savePath)) {
      savePath = `${base} (${counter})${ext}`;
      counter++;
    }
    return savePath;
  }
}

module.exports = DownloadManager;