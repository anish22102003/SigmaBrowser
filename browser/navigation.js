const urlRegex = /^(https?:\/\/)?(localhost|([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,})(\/[^\s]*)?$/;

/**
 * Resolves address bar input to a valid URL.
 * If input is a URL, returns it (prepending https:// if missing).
 * Otherwise, formats it as a search query.
 * @param {string} input 
 * @param {string} searchEngine 
 * @returns {string}
 */
function resolveURL(input, searchEngine = 'Google') {
  input = input.trim();
  if (!input) return 'about:blank';

  const lowerInput = input.toLowerCase();
  if (lowerInput === 'home' || lowerInput === 'about:blank') {
    return lowerInput;
  }

  // Check if it's already a URL with protocol
  if (/^(https?|file|about):/i.test(input)) {
    return input;
  }

  // Check if it matches url pattern
  if (urlRegex.test(input)) {
    return 'https://' + input;
  }

  // Default search engines
  let searchUrl = 'https://www.google.com/search?q=';
  if (searchEngine === 'Bing') {
    searchUrl = 'https://www.bing.com/search?q=';
  } else if (searchEngine === 'Yahoo') {
    searchUrl = 'https://search.yahoo.com/search?p=';
  } else if (searchEngine === 'DuckDuckGo') {
    searchUrl = 'https://duckduckgo.com/?q=';
  }

  return searchUrl + encodeURIComponent(input);
}

module.exports = { resolveURL };
