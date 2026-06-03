(function() {
  "use strict";

  const STORAGE_KEY = "vocabNotes";
  const STATS_KEY = "vocabStats";

  const App = {
    elements: {},

    init() {
      this.cacheElements();
      this.bindEvents();
      this.loadData();
    },

    cacheElements() {
      this.elements = {
        totalWords: document.getElementById("total-words"),
        totalVideos: document.getElementById("total-videos"),
        pendingList: document.getElementById("pending-list"),
        btnExportAll: document.getElementById("btn-export-all"),
        btnClearAll: document.getElementById("btn-clear-all"),
        exportMethod: document.getElementById("export-method"),
        ankiSettings: document.getElementById("anki-settings"),
        ankiDeck: document.getElementById("anki-deck")
      };
    },

    bindEvents() {
      this.elements.btnExportAll.addEventListener("click", () => this.exportAll());
      this.elements.btnClearAll.addEventListener("click", () => this.clearAll());
      this.elements.exportMethod.addEventListener("change", (e) => {
        const method = e.target.value;
        this.elements.ankiSettings.classList.toggle("hidden", method !== "ankiconnect");
        chrome.storage.local.set({ exportMethod: method });
      });
      this.elements.ankiDeck.addEventListener("input", (e) => {
        chrome.storage.local.set({ ankiDeck: e.target.value });
      });
    },

    async loadData() {
      try {
        const result = await chrome.storage.local.get([STORAGE_KEY, STATS_KEY, "exportMethod", "ankiDeck"]);
        const notes = result[STORAGE_KEY] || [];
        const stats = result[STATS_KEY] || { totalWords: 0, totalVideos: 0, uniqueVideos: new Set() };
        
        const method = result.exportMethod || "csv";
        this.elements.exportMethod.value = method;
        this.elements.ankiSettings.classList.toggle("hidden", method !== "ankiconnect");
        this.elements.ankiDeck.value = result.ankiDeck || "YouTubeVocab";

        this.renderStats(stats);
        this.renderPendingList(notes);
      } catch (e) {
        console.error("Failed to load data:", e);
      }
    },

    renderStats(stats) {
      this.elements.totalWords.textContent = stats.totalWords || 0;
      this.elements.totalVideos.textContent = stats.totalVideos || 0;
    },

    renderPendingList(notes) {
      if (!notes || notes.length === 0) {
        this.elements.pendingList.innerHTML = '<p class="empty-state">No pending words</p>';
        return;
      }

      this.elements.pendingList.innerHTML = notes.map((note, index) => `
        <div class="pending-item" data-index="${index}">
          <div>
            <div class="word">${this.escapeHtml(note.word)}</div>
            <div class="sentence">${this.escapeHtml(note.sentence)}</div>
          </div>
          <button class="delete-btn" data-index="${index}">&times;</button>
        </div>
      `).join("");

      this.elements.pendingList.querySelectorAll(".delete-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
          const index = parseInt(e.target.dataset.index);
          this.deleteNote(index);
        });
      });
    },

    async deleteNote(index) {
      try {
        const result = await chrome.storage.local.get(STORAGE_KEY);
        const notes = result[STORAGE_KEY] || [];
        notes.splice(index, 1);
        await chrome.storage.local.set({ [STORAGE_KEY]: notes });
        this.renderPendingList(notes);
      } catch (e) {
        console.error("Failed to delete note:", e);
      }
    },

    async exportAll() {
      try {
        const result = await chrome.storage.local.get([STORAGE_KEY, STATS_KEY, "exportMethod", "ankiDeck"]);
        const notes = result[STORAGE_KEY] || [];
        const method = result.exportMethod || "csv";

        if (notes.length === 0) {
          this.showMessage("No words to export!");
          return;
        }

        if (method === "ankiconnect") {
          await this.exportToAnkiConnect(notes, result.ankiDeck || "YouTubeVocab");
        } else {
          await this.exportToCSV(notes);
        }

        const stats = result[STATS_KEY] || { totalWords: 0, totalVideos: 0 };
        stats.totalWords += notes.length;

        // Reset notes and update stats
        await chrome.storage.local.set({
          [STORAGE_KEY]: [],
          [STATS_KEY]: stats
        });

        this.renderStats(stats);
        this.renderPendingList([]);
      } catch (e) {
        console.error("Export failed:", e);
        this.showMessage(e.message || "Export failed!");
      }
    },

    async exportToCSV(notes) {
      const csv = this.generateCSV(notes);
      await navigator.clipboard.writeText(csv);
      this.showMessage(`Exported ${notes.length} words to clipboard!`);
    },

    async exportToAnkiConnect(notes, deckName) {
      this.showMessage("Syncing to Anki...");
      
      const ankiNotes = notes.map(note => ({
        deckName: deckName,
        modelName: "Basic",
        fields: {
          Front: `<b>${note.word}</b><br><br>${note.sentence}`,
          Back: `${note.videoTime} - <a href="${note.videoUrl}">Source</a>`
        },
        options: {
          allowDuplicate: false
        },
        tags: ["youtube-vocab"]
      }));

      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ 
          action: "ankiConnectRequest", 
          request: {
            action: "addNotes",
            version: 6,
            params: { notes: ankiNotes }
          }
        }, (response) => {
          if (response && response.success) {
            this.showMessage(`Synced ${notes.length} words to Anki!`);
            resolve();
          } else {
            const errorMsg = response ? response.error : "Unknown error";
            reject(new Error("AnkiConnect error: " + errorMsg + ". Make sure Anki is open and AnkiConnect is installed."));
          }
        });
      });
    },

    async clearAll() {
      if (!confirm("Clear all pending words?")) return;

      try {
        const result = await chrome.storage.local.get(STORAGE_KEY);
        const notes = result[STORAGE_KEY] || [];

        await chrome.storage.local.set({ [STORAGE_KEY]: [] });
        this.renderPendingList([]);
        this.showMessage("Cleared!");
      } catch (e) {
        console.error("Clear failed:", e);
      }
    },

    generateCSV(notes) {
      const header = "word,sentence,video_time,video_url";
      const rows = notes.map(note =>
        `"${note.word}","${note.sentence}","${note.videoTime}","${note.videoUrl}"`
      );
      return [header, ...rows].join("\n");
    },

    showMessage(msg) {
      const existing = document.querySelector(".toast-message");
      if (existing) existing.remove();

      const toast = document.createElement("div");
      toast.className = "toast-message";
      toast.textContent = msg;
      document.body.appendChild(toast);

      setTimeout(() => toast.classList.add("show"), 10);
      setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 300);
      }, 2000);
    },

    escapeHtml(text) {
      if (!text) return "";
      const div = document.createElement("div");
      div.textContent = text;
      return div.innerHTML;
    }
  };

  document.addEventListener("DOMContentLoaded", () => App.init());
})();
