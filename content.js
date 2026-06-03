(function() {
  "use strict";

  if (window.top !== window.self) {
    console.log("[VocabPanel] Skipping - running in iframe");
    return;
  }

  const VocabPanel = {
    panel: null,
    captions: [],
    selectedWords: new Set(),
    currentSentence: "",
    currentContext: [],
    currentVideoTime: "",
    currentVideoUrl: "",
    isVisible: false,
    loadAttempts: 0,
    maxLoadAttempts: 3,

    init() {
      console.log("[VocabPanel] Initializing...");
      this.createPanel();
      this.bindEvents();
      this.setupSnifferListener();
      this.startListening();
    },

    setupSnifferListener() {
      // Listen for the custom event from the MAIN world sniffer
      window.addEventListener("youtube-vocab-data-found", (event) => {
        const { url, body } = event.detail;
        console.log("[VocabPanel] Received subtitle data from sniffer!");
        
        YOUTUBE_UTILS.setInterceptedUrl(url);
        
        // Parse data immediately
        const result = YOUTUBE_UTILS.parseCaptions(body);
        if (result && result.length > 0) {
          this.captions = result;
          console.log("[VocabPanel] Captions updated from sniffer:", this.captions.length, "entries");
          this.updateStatus(`Captions ready (${this.captions.length} entries)`);
        }
      });
    },

    createPanel() {
      this.panel = document.createElement("div");
      this.panel.id = "youtube-vocab-panel";
      this.panel.innerHTML = `
        <div class="panel-header">
          <span class="panel-title">📚 Vocabulary Helper</span>
          <button class="panel-close">&times;</button>
        </div>
        <div class="panel-context"></div>
        <div class="panel-sentence"></div>
        <div class="panel-words"></div>
        <div class="panel-status"></div>
        <div class="panel-actions">
          <span class="word-count">Selected: <span id="selected-count">0</span></span>
          <button class="btn-clear">Clear</button>
          <button class="btn-export">Export to Anki</button>
        </div>
      `;
      document.body.appendChild(this.panel);
      console.log("[VocabPanel] Panel created");
    },

    bindEvents() {
      this.panel.querySelector(".panel-close").addEventListener("click", () => this.hide());
      this.panel.querySelector(".btn-clear").addEventListener("click", () => this.clearSelection());
      this.panel.querySelector(".btn-export").addEventListener("click", () => this.exportToAnki());
    },

    startListening() {
      console.log("[VocabPanel] Looking for video element...");
      
      // Periodically check for video element to handle SPA navigation
      setInterval(() => {
        const video = document.querySelector("video");
        if (video && !video.dataset.vocabListenerAttached) {
          console.log("[VocabPanel] New video element found, attaching listeners");
          this.attachListeners(video);
        }
      }, 2000);
    },

    attachListeners(video) {
      video.dataset.vocabListenerAttached = "true";
      video.addEventListener("pause", () => this.onVideoPause());
      video.addEventListener("play", () => this.hide());
      
      // Listen for time updates while paused to handle seeking (arrow keys, frame-by-frame)
      video.addEventListener("timeupdate", () => {
        if (this.isVisible && video.paused) {
          this.updateSubtitles(video.currentTime);
        }
      });
      
      // Reset captions when video source changes
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.type === "attributes" && mutation.attributeName === "src") {
            console.log("[VocabPanel] Video source changed, resetting captions");
            this.captions = [];
            this.loadAttempts = 0;
          }
        }
      });
      observer.observe(video, { attributes: true });

      this.updateStatus("Ready! Pause video to capture subtitles.");
    },

    async loadCaptions() {
      // If we already have captions from the sniffer, don't re-fetch
      if (this.captions.length > 0) return;

      try {
        console.log("[VocabPanel] Attempting to load captions...");
        this.updateStatus("Loading captions...");

        const result = await YOUTUBE_UTILS.fetchAndParseCaptions(true);
        if (result && result.length > 0) {
          this.captions = result;
          console.log("[VocabPanel] Captions loaded manually:", this.captions.length, "entries");
          this.updateStatus(`Captions loaded: ${this.captions.length} entries`);
        }
      } catch (e) {
        console.log("[VocabPanel] Manual load failed, waiting for sniffer...");
        this.updateStatus("Please turn CC on to sync captions");
      }
    },

    updateSubtitles(currentTime, force = false) {
      if (this.captions.length === 0) return;

      const currentCaption = YOUTUBE_UTILS.getCurrentCaption(this.captions, currentTime);

      if (!currentCaption) {
        console.log("[VocabPanel] No caption at current time");
        this.currentSentence = "";
        this.currentContext = [];
        this.render();
        this.updateStatus("No caption at this position");
        return;
      }

      // Optimization: if it's the same sentence and not forced, don't reset selection/render
      if (!force && this.currentSentence === currentCaption.text) {
        return;
      }

      console.log("[VocabPanel] Updating caption:", currentCaption.text);

      this.currentVideoTime = YOUTUBE_UTILS.formatTime(currentTime);
      const url = new URL(window.location.href);
      url.searchParams.set("t", Math.floor(currentTime));
      this.currentVideoUrl = url.toString();

      const captionIndex = this.captions.findIndex(c => c === currentCaption);
      this.currentContext = YOUTUBE_UTILS.getContext(this.captions, captionIndex, 2);
      this.currentSentence = currentCaption.text;

      this.selectedWords.clear();
      this.render();
      this.updateStatus("Subtitles updated");
    },

    async onVideoPause() {
      console.log("[VocabPanel] Video paused, loadAttempts:", this.loadAttempts);
      const video = document.querySelector("video");
      if (!video) return;

      if (this.captions.length === 0) {
        if (this.loadAttempts < this.maxLoadAttempts) {
          console.log("[VocabPanel] Retrying caption load (attempt " + (this.loadAttempts + 1) + ")");
          this.loadAttempts++;
          this.updateStatus("Loading captions...");
          await this.loadCaptions();
        }
      }

      if (this.captions.length === 0) {
        console.log("[VocabPanel] No captions available after retries");
        this.showNotification("No captions found! Make sure the video has subtitles enabled.");
        this.show();
        this.updateStatus("No captions - enable subtitles on YouTube");
        return;
      }

      // Initial update (forced) and show
      this.updateSubtitles(video.currentTime, true);
      this.show();
      this.updateStatus("Ready! Click words to select.");
    },

    render() {
      const contextEl = this.panel.querySelector(".panel-context");
      contextEl.innerHTML = this.currentContext.map((ctx, index) =>
        `<div class="context-line ${ctx.isCurrent ? "current" : ""}" data-index="${index}">${this.escapeHtml(ctx.text)}</div>`
      ).join("");

      contextEl.querySelectorAll(".context-line").forEach(lineEl => {
        lineEl.addEventListener("click", () => {
          const indexInContext = parseInt(lineEl.dataset.index);
          this.selectCaptionFromContext(indexInContext);
        });
      });

      const sentenceEl = this.panel.querySelector(".panel-sentence");
      sentenceEl.innerHTML = `<strong>Current:</strong> ${this.escapeHtml(this.currentSentence)}`;

      const wordsEl = this.panel.querySelector(".panel-words");
      const words = YOUTUBE_UTILS.extractWords(this.currentSentence);

      if (words.length === 0) {
        wordsEl.innerHTML = '<span class="no-words">No words found in this sentence</span>';
        return;
      }

      wordsEl.innerHTML = words.map(word => {
        const isSelected = this.selectedWords.has(word.toLowerCase());
        return `<span class="word ${isSelected ? "selected" : ""}" data-word="${word.toLowerCase()}">${this.escapeHtml(word)}</span>`;
      }).join(" ");

      wordsEl.querySelectorAll(".word").forEach(wordEl => {
        wordEl.addEventListener("click", () => this.toggleWord(wordEl));
      });

      this.updateCount();
    },

    selectCaptionFromContext(indexInContext) {
      const selectedCtx = this.currentContext[indexInContext];
      if (!selectedCtx || selectedCtx.isCurrent) return;

      console.log("[VocabPanel] User selected new caption from context:", selectedCtx.text);

      // Find the absolute index in this.captions to update the context properly
      const absoluteIndex = this.captions.findIndex(c => c.text === selectedCtx.text);
      if (absoluteIndex === -1) return;

      const caption = this.captions[absoluteIndex];
      
      // Update state
      this.currentSentence = caption.text;
      this.currentContext = YOUTUBE_UTILS.getContext(this.captions, absoluteIndex, 2);
      
      // Update metadata for Anki
      const currentTime = caption.start;
      this.currentVideoTime = YOUTUBE_UTILS.formatTime(currentTime);
      const url = new URL(window.location.href);
      url.searchParams.set("t", Math.floor(currentTime));
      this.currentVideoUrl = url.toString();

      this.selectedWords.clear();
      this.render();
      this.updateStatus("Context switched");
    },

    toggleWord(wordEl) {
      const word = wordEl.dataset.word;

      if (this.selectedWords.has(word)) {
        this.selectedWords.delete(word);
        wordEl.classList.remove("selected");
      } else {
        this.selectedWords.add(word);
        wordEl.classList.add("selected");
      }

      this.updateCount();
    },

    updateCount() {
      this.panel.querySelector("#selected-count").textContent = this.selectedWords.size;
    },

    updateStatus(message) {
      const statusEl = this.panel.querySelector(".panel-status");
      if (statusEl) {
        statusEl.textContent = message;
      }
    },

    clearSelection() {
      this.selectedWords.clear();
      this.panel.querySelectorAll(".word.selected").forEach(el => el.classList.remove("selected"));
      this.updateCount();
    },

    async exportToAnki() {
      if (this.selectedWords.size === 0) {
        this.showNotification("No words selected!");
        return;
      }

      const contextText = this.currentContext.map(c => c.text).join(" ");
      const notes = [];

      this.selectedWords.forEach(word => {
        notes.push(YOUTUBE_UTILS.generateAnkiNote(
          word, 
          this.currentSentence, 
          contextText, 
          this.currentVideoTime, 
          this.currentVideoUrl
        ));
      });

      try {
        const csv = YOUTUBE_UTILS.toCSV(notes);
        await navigator.clipboard.writeText(csv);
        
        chrome.runtime.sendMessage({ action: "addNotes", notes: notes }, (response) => {
          if (response && response.success) {
            this.showNotification(`Exported ${notes.length} words to clipboard and saved!`);
            this.clearSelection();
          } else {
            console.error("Failed to save notes via background");
            this.showNotification("Exported to clipboard, but failed to save locally.");
          }
        });
      } catch (e) {
        console.error("Export failed:", e);
        this.showNotification("Export failed!");
      }
    },

    show() {
      this.panel.classList.add("visible");
      this.isVisible = true;
    },

    hide() {
      this.panel.classList.remove("visible");
      this.isVisible = false;
    },

    showNotification(message) {
      const notification = document.createElement("div");
      notification.className = "vocab-notification";
      notification.textContent = message;
      document.body.appendChild(notification);

      setTimeout(() => notification.classList.add("show"), 10);
      setTimeout(() => {
        notification.classList.remove("show");
        setTimeout(() => notification.remove(), 300);
      }, 3000);
    },

    escapeHtml(text) {
      const div = document.createElement("div");
      div.textContent = text;
      return div.innerHTML;
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => VocabPanel.init());
  } else {
    VocabPanel.init();
  }
})();
