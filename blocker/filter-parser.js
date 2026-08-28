const fs = require('fs');

/**
 * Parses hosts-style list files into a Set of domain names.
 * Supports lines starting with IPs (0.0.0.0, 127.0.0.1) or plain domain lists.
 * Ignores comments starting with #.
 * @param {string} filePath 
 * @returns {Set<string>}
 */
function parseHostsFile(filePath) {
  const domains = new Set();
  try {
    if (!fs.existsSync(filePath)) {
      return domains;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/);

    for (let line of lines) {
      line = line.trim();
      if (!line || line.startsWith('#')) continue;

      // Split by spaces or tabs
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const domain = parts[1].toLowerCase();
        // Skip loopback resolving entries
        if (domain !== 'localhost' && domain !== '127.0.0.1' && domain !== '0.0.0.0') {
          domains.add(domain);
        }
      } else if (parts.length === 1) {
        const domain = parts[0].toLowerCase();
        if (domain.includes('.')) {
          domains.add(domain);
        }
      }
    }
  } catch (err) {
    console.error(`Error parsing hosts file ${filePath}:`, err);
  }
  return domains;
}

module.exports = { parseHostsFile };
