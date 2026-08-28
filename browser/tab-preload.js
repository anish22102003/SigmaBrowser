const { ipcRenderer } = require('electron');

// Track elements we've already set up listeners for
const observedElements = new WeakSet();

function setupMediaListeners(el) {
  if (observedElements.has(el)) return;
  observedElements.add(el);

  // Monitor loading events and changes
  const events = ['loadedmetadata', 'canplay', 'play', 'durationchange', 'emptied'];
  
  const reportMedia = () => {
    const src = el.currentSrc || el.src;
    if (!src || src.startsWith('blob:')) {
      if (src && src.startsWith('blob:')) {
        ipcRenderer.send('media-element-detected', {
          url: src,
          width: el.videoWidth || 0,
          height: el.videoHeight || 0,
          duration: el.duration || 0,
          type: el.tagName.toLowerCase(),
          isBlob: true,
          isProtected: true,
          reason: 'Blob media cannot be downloaded directly'
        });
      }
      return;
    }

    ipcRenderer.send('media-element-detected', {
      url: src,
      width: el.videoWidth || 0,
      height: el.videoHeight || 0,
      duration: el.duration || 0,
      type: el.tagName.toLowerCase(),
      isBlob: false,
      isProtected: false
    });
  };

  events.forEach(evt => el.addEventListener(evt, reportMedia));
  
  // Initial report
  if (el.readyState >= 1) {
    reportMedia();
  }
}

// Intercept DRM requests (Encrypted Media Extensions)
try {
  if (navigator.requestMediaKeySystemAccess) {
    const originalRequestMediaKeySystemAccess = navigator.requestMediaKeySystemAccess;
    navigator.requestMediaKeySystemAccess = function(keySystem, configs) {
      ipcRenderer.send('drm-keysystem-requested', { keySystem });
      return originalRequestMediaKeySystemAccess.apply(this, arguments);
    };
  }
} catch (e) {
  console.error('Error intercepting requestMediaKeySystemAccess:', e);
}

// Monitor the DOM for new audio/video tags
function scanDOM() {
  try {
    const mediaElements = document.querySelectorAll('video, audio');
    mediaElements.forEach(el => setupMediaListeners(el));
  } catch (e) {
    console.error('Error scanning DOM:', e);
  }
}

// Run scanner
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    scanDOM();
    setupMutationObserver();
  });
} else {
  scanDOM();
  setupMutationObserver();
}

function setupMutationObserver() {
  try {
    const observer = new MutationObserver((mutations) => {
      let checkNeeded = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes.length) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              if (node.tagName === 'VIDEO' || node.tagName === 'AUDIO' || node.querySelector('video, audio')) {
                checkNeeded = true;
                break;
              }
            }
          }
        }
        if (checkNeeded) break;
      }
      if (checkNeeded) {
        scanDOM();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  } catch (e) {
    console.error('Error setting up MutationObserver:', e);
  }
}
