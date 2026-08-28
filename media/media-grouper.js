const path = require('path');

/**
 * Normalizes a filename to find a base key for grouping.
 * Strips quality indicators (1080p, 720p, etc.) and file extensions.
 * @param {string} filename 
 * @returns {Object} { baseName: string, quality: string }
 */
function parseFilenameQuality(filename) {
  const ext = path.extname(filename);
  let base = path.basename(filename, ext);
  
  // Regex to match quality indicators (e.g., _1080p, -720p, 480p, _1080, etc.)
  const qualityRegex = /[-_]?\b(2160p|1080p|720p|480p|360p|240p|144p|2k|4k|2160|1080|720|480|360)\b[-_]?/i;
  
  const match = qualityRegex.exec(base);
  let quality = 'Unknown';
  
  if (match) {
    quality = match[1].toLowerCase();
    // Normalize format
    if (!quality.endsWith('p') && !['2k', '4k'].includes(quality)) {
      quality = quality + 'p';
    }
    // Strip from base name
    base = base.replace(qualityRegex, '').trim();
  }

  // Clean trailing dashes/underscores
  base = base.replace(/[-_]+$/, '').trim();
  
  if (!base) {
    base = 'video';
  }

  return { baseName: base, quality };
}

/**
 * Groups detected media items by their base filename.
 * If multiple qualities exist for the same base name, they are grouped under one parent item.
 * @param {Array<Object>} mediaList 
 * @returns {Array<Object>}
 */
function groupMediaItems(mediaList) {
  if (!mediaList || mediaList.length === 0) return [];

  const groups = new Map(); // baseName -> GroupedItem

  for (const item of mediaList) {
    const { baseName, quality: parsedQuality } = parseFilenameQuality(item.filename);
    const quality = item.resolution || parsedQuality;
    
    // Create representation object
    const rep = {
      url: item.url,
      quality: quality,
      size: item.size,
      sizeFormatted: item.sizeFormatted,
      format: item.format,
      isProtected: item.isProtected,
      reason: item.reason
    };

    if (groups.has(baseName)) {
      const group = groups.get(baseName);
      
      // Prevent duplicate URLs in representations
      if (!group.representations.some(r => r.url === item.url)) {
        group.representations.push(rep);
        
        // Sort representations by quality (highest first)
        group.representations.sort((a, b) => {
          const qA = parseInt(a.quality) || 0;
          const qB = parseInt(b.quality) || 0;
          return qB - qA;
        });
      }
    } else {
      groups.set(baseName, {
        id: item.id || `group-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: baseName,
        filename: item.filename, // representative filename
        format: item.format,
        representations: [rep]
      });
    }
  }

  return Array.from(groups.values());
}

module.exports = {
  groupMediaItems,
  parseFilenameQuality
};
