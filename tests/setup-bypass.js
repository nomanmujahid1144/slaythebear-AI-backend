const originalFetch = global.fetch || globalThis.fetch;
if (originalFetch) {
  const bypassFetch = function (url, options = {}) {
    options.headers = options.headers || {};
    if (options.headers instanceof Headers) {
      options.headers.set('x-bypass-rate-limit', 'true');
    } else if (Array.isArray(options.headers)) {
      options.headers.push(['x-bypass-rate-limit', 'true']);
    } else {
      options.headers['x-bypass-rate-limit'] = 'true';
    }
    return originalFetch(url, options);
  };
  global.fetch = bypassFetch;
  globalThis.fetch = bypassFetch;
}
