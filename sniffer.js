(function() {
  "use strict";

  const log = (msg) => console.log("[VocabSniffer] " + msg);

  function notifyExtension(url, body) {
    // Send both the URL and the actual data body to the content script
    window.dispatchEvent(new CustomEvent("youtube-vocab-data-found", { 
      detail: { url, body } 
    }));
  }

  // Intercept XMLHttpRequest (YouTube's primary method)
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    this._url = url;
    return originalOpen.apply(this, arguments);
  };

  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function() {
    this.addEventListener('load', () => {
      if (this._url && this._url.includes("youtube.com/api/timedtext")) {
        log("Intercepted XHR Data for: " + (this._url.match(/v=([^&]+)/)?.[1] || "unknown"));
        notifyExtension(this._url, this.responseText);
      }
    });
    return originalSend.apply(this, arguments);
  };

  // Intercept fetch (backup method)
  const originalFetch = window.fetch;
  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    const url = typeof args[0] === "string" ? args[0] : args[0].url;

    if (url && url.includes("youtube.com/api/timedtext")) {
      log("Intercepted Fetch Data");
      const clone = response.clone();
      clone.text().then(body => notifyExtension(url, body));
    }
    return response;
  };

  log("Advanced Data Sniffer active.");
})();
