const path = require('path');

/**
 * Formats bytes into a human-readable string (e.g. 7.27 MB).
 * @param {number} bytes 
 * @returns {string}
 */
function formatBytes(bytes) {
  if (isNaN(bytes) || bytes === null || bytes === undefined || bytes < 0) return 'Size unknown';
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Extracts a safe filename from URL or Content-Disposition.
 * @param {string} urlStr 
 * @param {string} contentDisposition 
 * @param {string} contentType 
 * @returns {string}
 */
function getSafeFilename(urlStr, contentDisposition, contentType) {
  let filename = '';

  // 1. Try Content-Disposition header
  if (contentDisposition) {
    const matches = /filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i.exec(contentDisposition);
    if (matches && matches[1]) {
      filename = decodeURIComponent(matches[1]);
    } else {
      const parts = contentDisposition.split(';');
      for (let part of parts) {
        part = part.trim();
        if (part.toLowerCase().startsWith('filename=')) {
          filename = part.substring(9).replace(/['"]/g, '');
          break;
        }
      }
    }
  }

  // 2. Try URL path segment
  if (!filename && urlStr) {
    try {
      const parsed = new URL(urlStr);
      const pathname = parsed.pathname;
      const base = path.basename(pathname);
      if (base && base.includes('.')) {
        filename = decodeURIComponent(base);
      }
    } catch (e) {
      // Invalid URL
    }
  }

  // 3. Fallback name using content type
  if (!filename) {
    const ext = getExtensionFromMime(contentType) || 'mp4';
    filename = `video-${Date.now()}.${ext}`;
  }

  // Sanitize filename to prevent directory traversal and invalid characters
  // Replace characters not allowed in Windows/Mac/Linux filenames
  filename = filename.replace(/[\\\/:\*\?"<>\|]/g, '_');
  
  // Strip control characters
  filename = filename.replace(/[\x00-\x1f\x80-\x9f]/g, '');

  // Prevent path traversal like ../ or absolute paths
  filename = path.basename(filename);

  // If sanitization empty, fallback
  if (!filename || filename === '.' || filename === '..') {
    filename = `download-${Date.now()}.mp4`;
  }

  return filename;
}

/**
 * Maps Content-Type to file extension.
 * @param {string} mimeType 
 * @returns {string}
 */
function getExtensionFromMime(mimeType) {
  if (!mimeType) return 'mp4';
  mimeType = mimeType.toLowerCase();
  
  if (mimeType.includes('video/mp4')) return 'mp4';
  if (mimeType.includes('video/webm')) return 'webm';
  if (mimeType.includes('video/ogg')) return 'ogg';
  if (mimeType.includes('video/quicktime')) return 'mov';
  if (mimeType.includes('video/x-matroska')) return 'mkv';
  if (mimeType.includes('audio/mpeg') || mimeType.includes('audio/mp3')) return 'mp3';
  if (mimeType.includes('audio/ogg')) return 'ogg';
  if (mimeType.includes('audio/wav') || mimeType.includes('audio/x-wav')) return 'wav';
  if (mimeType.includes('application/x-mpegurl') || mimeType.includes('application/vnd.apple.mpegurl')) return 'm3u8';
  
  return 'mp4';
}

/**
 * Detects format name for UI display.
 * @param {string} mimeType 
 * @param {string} url 
 * @returns {string}
 */
function getFormatDisplayName(mimeType, url) {
  if (mimeType) {
    mimeType = mimeType.toLowerCase();
    if (mimeType.includes('video/mp4')) return 'MP4';
    if (mimeType.includes('video/webm')) return 'WebM';
    if (mimeType.includes('video/ogg')) return 'OGG';
    if (mimeType.includes('video/quicktime')) return 'MOV';
    if (mimeType.includes('application/x-mpegurl') || mimeType.includes('application/vnd.apple.mpegurl')) return 'HLS Stream';
    if (mimeType.includes('audio/mpeg') || mimeType.includes('audio/mp3')) return 'MP3';
    if (mimeType.includes('audio/ogg')) return 'OGG Audio';
    if (mimeType.includes('audio/wav')) return 'WAV';
  }

  if (url) {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if (ext === '.mp4') return 'MP4';
    if (ext === '.webm') return 'WebM';
    if (ext === '.ogg') return 'OGG';
    if (ext === '.mov') return 'MOV';
    if (ext === '.m3u8') return 'HLS Stream';
    if (ext === '.mp3') return 'MP3';
  }

  return 'Unknown';
}

/**
 * Analyzes whether media content is encrypted or DRM-protected.
 * @param {string} urlStr 
 * @param {Object} headers 
 * @param {boolean} tabDrmRequested 
 * @returns {Object} { isProtected: boolean, reason: string }
 */
function checkDrmAndProtection(urlStr, headers, tabDrmRequested) {
  const url = urlStr.toLowerCase();
  
  // 1. If tab has requested DRM keys, any streaming resource loaded is highly likely DRM-protected
  if (tabDrmRequested && (url.includes('.m3u8') || url.includes('.mpd') || url.includes('.ism'))) {
    return { isProtected: true, reason: 'Protected DRM stream detected on page.' };
  }

  // 2. Scan URLs for common DRM providers/licensing requests
  if (url.includes('widevine') || url.includes('playready') || url.includes('fairplay') || url.includes('/license/')) {
    return { isProtected: true, reason: 'DRM licensing request detected.' };
  }

  // 3. Scan headers for custom DRM tags
  if (headers) {
    for (const key of Object.keys(headers)) {
      const val = String(headers[key]).toLowerCase();
      if (key.toLowerCase().includes('drm') || val.includes('widevine') || val.includes('fairplay')) {
        return { isProtected: true, reason: 'DRM protection headers detected.' };
      }
    }
  }

  return { isProtected: false, reason: '' };
}

module.exports = {
  formatBytes,
  getSafeFilename,
  getFormatDisplayName,
  checkDrmAndProtection,
  getExtensionFromMime
};
