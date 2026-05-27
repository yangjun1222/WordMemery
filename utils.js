const YOUTUBE_UTILS = {
  captionCache: null,
  lastFetchTime: 0,
  CACHE_DURATION: 30000,
  interceptedUrl: null,

  setInterceptedUrl(url) {
    if (this.interceptedUrl === url) return;
    console.log("[VocabPanel] Using intercepted 'Golden URL' for captions");
    this.interceptedUrl = url;
    // Clear cache when a new URL is intercepted
    this.captionCache = null;
  },

  getVideoId() {
    const url = new URL(window.location.href);
    return url.searchParams.get("v");
  },

  async getCaptionUrl() {
    console.log("[VocabPanel] getCaptionUrl called");

    // Strategy 1: Use the intercepted URL if we have one
    if (this.interceptedUrl) {
      console.log("[VocabPanel] Returning intercepted URL");
      return this.interceptedUrl;
    }

    const videoId = this.getVideoId();
    if (!videoId) {
      console.log("[VocabPanel] No video ID found");
      return null;
    }
    console.log("[VocabPanel] Video ID:", videoId);

    const methods = [
      this.getCaptionFromPlayerResponse.bind(this),
      this.getCaptionFromTimedtextAPI.bind(this),
      this.getCaptionFromEmbedPage.bind(this)
    ];

    for (const method of methods) {
      try {
        const url = await method(videoId);
        if (url) {
          console.log("[VocabPanel] Found caption URL:", url);
          return url;
        }
      } catch (e) {
        console.log("[VocabPanel] Method failed:", e.message);
      }
    }

    console.log("[VocabPanel] All caption methods failed");
    return null;
  },

  async getCaptionFromPlayerResponse(videoId) {
    const scripts = document.querySelectorAll("script");
    for (const script of scripts) {
      const content = script.innerHTML;
      if (content.includes("ytInitialPlayerResponse")) {
        try {
          // Look for the JSON object assigned to ytInitialPlayerResponse
          const match = content.match(/ytInitialPlayerResponse\s*=\s*({.+?});/s) || 
                        content.match(/ytInitialPlayerResponse\s*=\s*({.+?})$/ms);
          if (match) {
            const data = JSON.parse(match[1]);
            const tracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks;
            if (tracks && tracks.length > 0) {
              // Prefer English tracks, otherwise take the first one
              const enTrack = tracks.find(t => t.languageCode === "en") || 
                              tracks.find(t => t.languageCode.startsWith("en")) || 
                              tracks[0];
              return enTrack.baseUrl;
            }
          }
        } catch (e) {
          console.log("[VocabPanel] Failed to parse ytInitialPlayerResponse:", e);
        }
      }
      
      // Fallback to searching for captionTracks directly
      if (content.includes("captionTracks")) {
        const match = content.match(/"captionTracks"\s*:\s*\[(.*?)\]/);
        if (match) {
          try {
            const tracks = JSON.parse("[" + match[1] + "]");
            if (tracks && tracks[0] && tracks[0].baseUrl) {
              return tracks[0].baseUrl;
            }
          } catch (e) {}
        }
      }
    }
    return null;
  },

  async getCaptionFromTimedtextAPI(videoId) {
    const langs = ["en", "en-US", "en-GB"];
    for (const lang of langs) {
      const url = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}`;
      try {
        const response = await fetch(url);
        if (response.ok) {
          const text = await response.text();
          if (text && text.includes("<")) {
            return url;
          }
        }
      } catch (e) {}
    }
    return null;
  },

  async getCaptionFromEmbedPage(videoId) {
    const embedUrl = `https://www.youtube.com/watch?v=${videoId}&disable_polymer=true`;
    try {
      const response = await fetch(embedUrl);
      const html = await response.text();
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      const scripts = doc.querySelectorAll("script");
      for (const script of scripts) {
        if (script.innerHTML.includes("captionTracks")) {
          const match = script.innerHTML.match(/"captionTracks"\s*:\s*\[(.*?)\]/);
          if (match) {
            try {
              const json = JSON.parse("{" + match[0] + "}");
              if (json.captionTracks && json.captionTracks[0] && json.captionTracks[0].baseUrl) {
                return json.captionTracks[0].baseUrl;
              }
            } catch (e) {}
          }
        }
      }
    } catch (e) {}
    return null;
  },

  async fetchAndParseCaptions(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && this.captionCache && (now - this.lastFetchTime) < this.CACHE_DURATION) {
      return this.captionCache;
    }

    const url = await this.getCaptionUrl();
    if (!url) {
      throw new Error("No caption URL found");
    }

    console.log("[VocabPanel] Fetching caption URL:", url);

    try {
      const response = await fetch(url);
      const xml = await response.text();
      console.log("[VocabPanel] XML response length:", xml.length);
      console.log("[VocabPanel] XML preview:", xml.substring(0, 500));

      const captions = this.parseXMLCaptions(xml);

      this.captionCache = captions;
      this.lastFetchTime = now;

      return captions;
    } catch (e) {
      console.error("Failed to fetch captions:", e);
      throw e;
    }
  },

  parseCaptions(data) {
    if (!data) return [];
    
    // Auto-detect format
    if (data.trim().startsWith("{")) {
      console.log("[VocabPanel] Parsing JSON captions");
      return this.parseJSONCaptions(data);
    } else {
      console.log("[VocabPanel] Parsing XML captions");
      return this.parseXMLCaptions(data);
    }
  },

  parseJSONCaptions(jsonString) {
    try {
      const data = JSON.parse(jsonString);
      if (!data.events) return [];

      const captions = [];
      data.events.forEach(event => {
        if (!event.segs) return;
        
        const start = (event.tStartMs || 0) / 1000;
        const dur = (event.dDurationMs || 0) / 1000;
        const text = event.segs.map(s => s.utf8).join("").replace(/\n/g, " ").trim();

        if (text) {
          captions.push({ start, dur, text });
        }
      });
      return captions.sort((a, b) => a.start - b.start);
    } catch (e) {
      console.error("Failed to parse JSON captions:", e);
      return [];
    }
  },

  parseXMLCaptions(xml) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xml, "text/xml");
    const textNodes = xmlDoc.getElementsByTagName("text");
    const captions = [];

    for (const node of textNodes) {
      const start = parseFloat(node.getAttribute("start")) || 0;
      const dur = parseFloat(node.getAttribute("dur")) || 0;
      const text = (node.textContent || "").replace(/&amp;/g, "&")
                                           .replace(/&lt;/g, "<")
                                           .replace(/&gt;/g, ">")
                                           .replace(/&quot;/g, '"')
                                           .replace(/&#39;/g, "'")
                                           .replace(/\n/g, " ")
                                           .trim();

      if (text) {
        captions.push({ start, dur, text });
      }
    }

    return captions.sort((a, b) => a.start - b.start);
  },

  getCurrentCaption(captions, currentTime) {
    for (const cap of captions) {
      if (currentTime >= cap.start && currentTime <= cap.start + cap.dur) {
        return cap;
      }
    }
    return null;
  },

  getContext(captions, currentIndex, range = 2) {
    const context = [];
    const start = Math.max(0, currentIndex - range);
    const end = Math.min(captions.length - 1, currentIndex + range);

    for (let i = start; i <= end; i++) {
      context.push({
        text: captions[i].text,
        isCurrent: i === currentIndex
      });
    }

    return context;
  },

  tokenize(text) {
    const tokens = [];
    const regex = /([a-zA-Z]+(?:'[a-zA-Z]+)?)|([^\sa-zA-Z]+)|(\s+)/g;
    let match;

    while ((match = regex.exec(text)) !== null) {
      const word = match[1];
      const punctuation = match[2];
      const whitespace = match[3];

      if (word) {
        tokens.push({ type: "word", text: word.toLowerCase(), original: match[0] });
      } else if (punctuation) {
        tokens.push({ type: "punctuation", text: punctuation });
      }
    }

    return tokens;
  },

  extractWords(text) {
    return text.match(/\b[a-zA-Z]+(?:'[a-zA-Z]+)?\b/g) || [];
  },

  formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  },

  generateAnkiNote(word, sentence, context, videoTime, videoUrl) {
    return {
      word: word,
      sentence: sentence,
      context: context,
      videoTime: videoTime,
      videoUrl: videoUrl,
      timestamp: Date.now()
    };
  },

  toCSV(notes) {
    const header = "word,sentence,video_time,video_url";
    const rows = notes.map(note =>
      `"${note.word}","${note.sentence}","${note.videoTime}","${note.videoUrl}"`
    );
    return [header, ...rows].join("\n");
  },

  toTSV(notes) {
    const header = "word\tsentence\tvideo_time\tvideo_url";
    const rows = notes.map(note =>
      `${note.word}\t${note.sentence}\t${note.videoTime}\t${note.videoUrl}`
    );
    return [header, ...rows].join("\n");
  }
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = YOUTUBE_UTILS;
}
