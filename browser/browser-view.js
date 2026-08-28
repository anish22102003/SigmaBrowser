const { WebContentsView } = require('electron');
const path = require('path');

/**
 * Creates a configured WebContentsView for a browser tab.
 * @param {boolean} isPrivate - Whether this tab is in Private Browsing mode
 * @param {function} onManifestDetected - callback fired when a non-DRM HLS/DASH manifest is seen
 * @returns {WebContentsView}
 */
function createBrowserView(isPrivate = false, onManifestDetected) {
  const preloadPath = path.join(__dirname, 'tab-preload.js');

  const partition = isPrivate ? `private-session-${Date.now()}` : 'persist:sigma-session';

  const view = new WebContentsView({
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      partition: partition
    }
  });

  // Sniff for non-DRM streaming manifests (HLS .m3u8 / DASH .mpd)
  const ses = view.webContents.session;
  const manifestExtRegex = /\.(m3u8|mpd)(\?.*)?$/i;

  ses.webRequest.onCompleted({ urls: ['*://*/*'] }, (details) => {
    try {
      if (details.resourceType !== 'xhr' && details.resourceType !== 'other') return;
      if (details.statusCode !== 200) return;
      if (!manifestExtRegex.test(details.url)) return;

      console.log(`[BrowserView] Detected streaming manifest: ${details.url}`);

      if (typeof onManifestDetected === 'function') {
        onManifestDetected({
          url: details.url,
          type: details.url.includes('.m3u8') ? 'hls' : 'dash',
          webContentsId: view.webContents.id
        });
      }
    } catch (e) {
      console.error('[BrowserView] Error in manifest sniffer:', e);
    }
  });

  return view;
}

module.exports = { createBrowserView };