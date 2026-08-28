const https = require('https');
const http = require('http');
const { formatBytes, getSafeFilename, getFormatDisplayName, checkDrmAndProtection } = require('./media-metadata');

class MediaDetector {
  constructor(tabManager) {
    this.tabManager = tabManager;
  }

  /**
   * Sets up network-level webRequest listeners on the session.
   * @param {Session} session 
   */
  setupWebRequestListeners(session) {
    session.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      this._handleHeadersReceived(details);
      callback({ cancel: false, responseHeaders: details.responseHeaders });
    });
  }

  /**
   * Processes intercepted response headers for media content.
   * @param {Object} details 
   */
  _handleHeadersReceived(details) {
    const { url, responseHeaders, webContentsId } = details;
    if (url && url.includes('_TPL_')) return;
    
    // 1. Map webContentsId to the owning tab
    const tab = this.tabManager.getTabByWebContentsId(webContentsId);
    if (!tab) return; // Not a page tab request

    // 2. Parse headers into a flat object
    const headers = {};
    for (const key of Object.keys(responseHeaders)) {
      headers[key.toLowerCase()] = responseHeaders[key][0];
    }

    const contentType = headers['content-type'] || '';
    const contentDisposition = headers['content-disposition'] || '';
    let contentLength = parseInt(headers['content-length']) || null;

    // Check if the content is a media resource
    const isVideoMime = contentType.startsWith('video/');
    const isAudioMime = contentType.startsWith('audio/');
    const isHlsMime = contentType.includes('application/x-mpegurl') || 
                      contentType.includes('application/vnd.apple.mpegurl');
    const hasMediaExtension = /\.(mp4|webm|ogg|mov|mp3|wav|m3u8)(\?.*)?$/i.test(url);

    if (isVideoMime || isAudioMime || isHlsMime || hasMediaExtension) {
      // It's a media resource! Check DRM and security controls first
      const drmCheck = checkDrmAndProtection(url, headers, tab.drmRequested);
      
      const mediaItem = {
        id: 'media-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        url: url,
        filename: getSafeFilename(url, contentDisposition, contentType),
        format: getFormatDisplayName(contentType, url),
        size: contentLength,
        sizeFormatted: formatBytes(contentLength),
        resolution: 'Resolution unknown',
        isProtected: drmCheck.isProtected,
        reason: drmCheck.reason
      };

      // Special HLS check
      if (url.includes('.m3u8') || isHlsMime) {
        this._processHlsStream(url, contentDisposition, contentType, tab);
      } else {
        this._addMediaToTab(tab, mediaItem);
      }
    }
  }

  /**
   * Processes HLS stream manifest, extracts quality variants, and estimates sizes.
   */
  async _processHlsStream(masterUrl, contentDisposition, contentType, tab) {
    try {
      if (masterUrl && masterUrl.includes('_TPL_')) return;
      if (!tab.processedMasterUrls) {
        tab.processedMasterUrls = new Set();
      }
      if (tab.processedMasterUrls.has(masterUrl)) return;
      tab.processedMasterUrls.add(masterUrl);

      console.log(`[MediaDetector] Starting Media Extraction Pipeline for HLS: ${masterUrl}`);

      let manifestText;
      try {
        manifestText = await this._fetchUrlText(masterUrl);
      } catch (err) {
        console.error(`[MediaDetector] Failed to fetch HLS manifest: ${masterUrl}`, err);
        return;
      }

      const lines = manifestText.split(/\r?\n/);
      const isMasterPlaylist = manifestText.includes('#EXT-X-STREAM-INF');

      if (isMasterPlaylist) {
        const variants = [];
        let currentStreamInf = null;

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (line.startsWith('#EXT-X-STREAM-INF:')) {
            currentStreamInf = line;
          } else if (line && !line.startsWith('#')) {
            if (currentStreamInf) {
              const bandwidthMatch = currentStreamInf.match(/BANDWIDTH=(\d+)/i);
              const resolutionMatch = currentStreamInf.match(/RESOLUTION=(\d+x\d+)/i);
              const bandwidth = bandwidthMatch ? parseInt(bandwidthMatch[1], 10) : null;
              const resolution = resolutionMatch ? resolutionMatch[1] : null;

              let variantUrl;
              try {
                variantUrl = new URL(line, masterUrl).toString();
              } catch (e) {
                variantUrl = line;
              }

              variants.push({
                bandwidth,
                resolution,
                url: variantUrl
              });
              currentStreamInf = null;
            }
          }
        }

        console.log(`[MediaDetector] Found ${variants.length} qualities in master playlist.`);

        if (variants.length === 0) {
          console.warn(`[MediaDetector] No variant streams found in master playlist: ${masterUrl}`);
          return;
        }

        const variantPromises = variants.map(async (variant) => {
          try {
            const playlistText = await this._fetchUrlText(variant.url);
            const playlistData = this._parseMediaPlaylist(playlistText, variant.url);

            let estimatedSize = null;
            if (variant.bandwidth && playlistData.totalDuration > 0) {
              estimatedSize = Math.round((variant.bandwidth * playlistData.totalDuration) / 8);
            }

            if ((!estimatedSize || estimatedSize <= 0) && playlistData.segments.length > 0) {
              try {
                const segmentSize = await this._getSegmentSize(playlistData.segments[0]);
                if (segmentSize > 0) {
                  estimatedSize = segmentSize * playlistData.segments.length;
                }
              } catch (segErr) {
                console.warn(`[MediaDetector] Segment size check failed for ${variant.url}: ${segErr.message}`);
              }
            }

            return {
              ...variant,
              duration: playlistData.totalDuration,
              isProtected: playlistData.isEncrypted || tab.drmRequested,
              reason: playlistData.isEncrypted ? playlistData.encryptionReason : (tab.drmRequested ? 'Protected DRM stream detected on page.' : ''),
              estimatedSize
            };
          } catch (err) {
            console.error(`[MediaDetector] Failed to process variant playlist: ${variant.url}`, err);
            return null;
          }
        });

        const resolvedVariants = (await Promise.all(variantPromises)).filter(v => v !== null);

        resolvedVariants.forEach((v) => {
          const qualityLabel = v.resolution ? this._getQualityLabel(v.resolution) : (v.bandwidth ? this._getQualityLabelFromBandwidth(v.bandwidth) : 'Source');

          let baseFilename = getSafeFilename(masterUrl, contentDisposition, contentType);
          baseFilename = baseFilename.replace(/\.m3u8$/i, '').replace(/\.mp4$/i, '');
          const filename = `${baseFilename}-${qualityLabel.toLowerCase()}.mp4`;

          const mediaItem = {
            id: 'media-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            url: v.url,
            filename: filename,
            format: 'HLS Stream',
            size: v.estimatedSize,
            sizeFormatted: formatBytes(v.estimatedSize),
            resolution: qualityLabel,
            isProtected: v.isProtected,
            reason: v.reason,
            quality: qualityLabel,
            estimatedSize: v.estimatedSize,
            duration: v.duration,
            thumbnail: '',
            streamUrl: v.url
          };

          this._addMediaToTab(tab, mediaItem);
        });

      } else {
        console.log(`[MediaDetector] HLS is a single-quality media playlist.`);
        const playlistData = this._parseMediaPlaylist(manifestText, masterUrl);

        let estimatedSize = null;
        if (playlistData.segments.length > 0) {
          try {
            const segmentSize = await this._getSegmentSize(playlistData.segments[0]);
            if (segmentSize > 0) {
              estimatedSize = segmentSize * playlistData.segments.length;
            }
          } catch (segErr) {
            console.warn(`[MediaDetector] Segment size check failed for single-quality stream: ${segErr.message}`);
          }
        }

        const qualityLabel = 'Source';
        let baseFilename = getSafeFilename(masterUrl, contentDisposition, contentType);
        baseFilename = baseFilename.replace(/\.m3u8$/i, '').replace(/\.mp4$/i, '');
        const filename = `${baseFilename}-${qualityLabel.toLowerCase()}.mp4`;

        const mediaItem = {
          id: 'media-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          url: masterUrl,
          filename: filename,
          format: 'HLS Stream',
          size: estimatedSize,
          sizeFormatted: formatBytes(estimatedSize),
          resolution: qualityLabel,
          isProtected: playlistData.isEncrypted || tab.drmRequested,
          reason: playlistData.isEncrypted ? playlistData.encryptionReason : (tab.drmRequested ? 'Protected DRM stream detected on page.' : ''),
          quality: qualityLabel,
          estimatedSize: estimatedSize,
          duration: playlistData.totalDuration,
          thumbnail: '',
          streamUrl: masterUrl
        };

        this._addMediaToTab(tab, mediaItem);
      }
    } catch (err) {
      console.error('[MediaDetector] Error processing HLS stream:', err);
    }
  }

  _fetchUrlText(urlStr) {
    return new Promise((resolve, reject) => {
      try {
        const parsed = new URL(urlStr);
        const client = parsed.protocol === 'https:' ? https : http;
        const req = client.get(urlStr, { timeout: 5000 }, (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`Failed to load: status ${res.statusCode}`));
            return;
          }
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => { resolve(body); });
        });
        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Timeout'));
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  _getSegmentSize(urlStr) {
    return new Promise((resolve, reject) => {
      try {
        const parsed = new URL(urlStr);
        const client = parsed.protocol === 'https:' ? https : http;
        const options = { method: 'HEAD', timeout: 3000 };
        const req = client.request(urlStr, options, (res) => {
          const contentLength = res.headers['content-length'];
          if (contentLength) {
            resolve(parseInt(contentLength, 10));
          } else {
            reject(new Error('No content-length header'));
          }
        });
        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Timeout'));
        });
        req.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  _parseMediaPlaylist(playlistText, playlistUrl) {
    const lines = playlistText.split(/\r?\n/);
    let totalDuration = 0;
    let isEncrypted = false;
    let encryptionReason = '';
    const segments = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('#EXTINF:')) {
        const durationMatch = line.match(/#EXTINF:([0-9.]+)/i);
        if (durationMatch) {
          totalDuration += parseFloat(durationMatch[1]);
        }
      } else if (line.startsWith('#EXT-X-KEY:')) {
        const methodMatch = line.match(/METHOD=([^,\s]+)/i);
        if (methodMatch) {
          const method = methodMatch[1].toUpperCase();
          if (method !== 'NONE') {
            isEncrypted = true;
            encryptionReason = `Encrypted HLS stream (Method: ${method})`;
          }
        }
      } else if (line && !line.startsWith('#')) {
        try {
          segments.push(new URL(line, playlistUrl).toString());
        } catch (e) {
          segments.push(line);
        }
      }
    }

    return {
      totalDuration,
      isEncrypted,
      encryptionReason,
      segments
    };
  }

  _getQualityLabel(resolution) {
    if (!resolution) return 'Source';
    const parts = resolution.split('x');
    if (parts.length === 2) {
      const height = parseInt(parts[1], 10);
      if (!isNaN(height)) {
        return `${height}P`;
      }
    }
    return resolution;
  }

  _getQualityLabelFromBandwidth(bandwidth) {
    if (bandwidth > 4000000) return '1080P';
    if (bandwidth > 2000000) return '720P';
    if (bandwidth > 1000000) return '480P';
    if (bandwidth > 500000) return '360P';
    return '240P';
  }

  /**
   * Handles media elements detected inside the DOM (via tab-preload.js).
   * @param {number} webContentsId 
   * @param {Object} data 
   */
  handleDOMMediaDetected(webContentsId, data) {
    const tab = this.tabManager.getTabByWebContentsId(webContentsId);
    if (!tab) return;

    if (data && data.url && data.url.includes('_TPL_')) return;

    if (data.url.includes('.m3u8')) {
      this._processHlsStream(data.url, '', 'application/x-mpegurl', tab);
      return;
    }

    const drmCheck = checkDrmAndProtection(data.url, null, tab.drmRequested);

    const mediaItem = {
      id: 'media-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      url: data.url,
      filename: getSafeFilename(data.url, '', data.type === 'video' ? 'video/mp4' : 'audio/mpeg'),
      format: data.type === 'video' ? 'MP4' : 'MP3',
      size: null,
      sizeFormatted: 'Size unknown',
      resolution: data.width && data.height ? `${data.width} × ${data.height}` : 'Resolution unknown',
      isProtected: drmCheck.isProtected || data.isProtected,
      reason: drmCheck.reason || data.reason || ''
    };

    this._addMediaToTab(tab, mediaItem);
  }

  /**
   * Sets tab DRM status when EME key system is requested on page.
   * @param {number} webContentsId 
   */
  handleDrmKeysystemRequested(webContentsId) {
    const tab = this.tabManager.getTabByWebContentsId(webContentsId);
    if (tab) {
      tab.drmRequested = true;
      for (const item of tab.mediaList) {
        if (item.format === 'HLS Stream' || item.url.includes('.m3u8')) {
          item.isProtected = true;
          item.reason = 'Protected DRM stream detected on page.';
        }
      }
      this._notifyRendererMediaUpdate(tab);
    }
  }

  /**
   * Safely adds a media item to the tab list (preventing duplicates).
   * @param {Object} tab 
   * @param {Object} item 
   */
  _addMediaToTab(tab, item) {
    if (tab.mediaUrls.has(item.url)) {
      const existing = tab.mediaList.find(m => m.url === item.url);
      if (existing) {
        if (existing.resolution === 'Resolution unknown' && item.resolution !== 'Resolution unknown') {
          existing.resolution = item.resolution;
        }
        if (existing.size === null && item.size !== null) {
          existing.size = item.size;
          existing.sizeFormatted = item.sizeFormatted;
        }
        if (!existing.isProtected && item.isProtected) {
          existing.isProtected = item.isProtected;
          existing.reason = item.reason;
        }
        this._notifyRendererMediaUpdate(tab);
      }
      return;
    }

    tab.mediaUrls.add(item.url);
    tab.mediaList.push(item);
    this._notifyRendererMediaUpdate(tab);
  }

  /**
   * Sends the updated media list to the UI renderer if it's the active tab.
   * @param {Object} tab 
   */
  _notifyRendererMediaUpdate(tab) {
    if (tab.id === this.tabManager.activeTabId) {
      this.tabManager.mainWindow.webContents.send('media-detected', tab.mediaList);
    }
  }

  /**
   * Asynchronously reads first few KB of an HLS manifest to check for encryption headers.
   * @param {string} m3u8Url 
   * @param {Function} callback 
   */
  _checkHlsEncryption(m3u8Url, callback) {
    try {
      const parsed = new URL(m3u8Url);
      const client = parsed.protocol === 'https:' ? https : http;
      
      const req = client.get(m3u8Url, { timeout: 3000 }, (res) => {
        if (res.statusCode !== 200) {
          callback(null);
          return;
        }

        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5000) { // First 5KB is plenty
            res.destroy(); // Cancel remaining download
          }
        });

        res.on('end', () => {
          const isEncrypted = body.includes('#EXT-X-KEY');
          callback(isEncrypted);
        });
      });

      req.on('error', () => {
        callback(null);
      });

      req.on('timeout', () => {
        req.destroy();
        callback(null);
      });
    } catch (e) {
      callback(null);
    }
  }
}

module.exports = MediaDetector;
