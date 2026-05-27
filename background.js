chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    vocabNotes: [],
    vocabStats: {
      totalWords: 0,
      totalVideos: 0
    }
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.vocabNotes) {
    const pendingNotes = changes.vocabNotes.newValue;
    if (pendingNotes && pendingNotes.length > 0) {
      chrome.action.setBadgeText({ text: String(pendingNotes.length) });
      chrome.action.setBadgeBackgroundColor({ color: "#667eea" });
    } else {
      chrome.action.setBadgeText({ text: "" });
    }
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "addNotes") {
    chrome.storage.local.get("vocabNotes", (result) => {
      const notes = result.vocabNotes || [];
      const newNotes = [...notes, ...request.notes];
      chrome.storage.local.set({ vocabNotes: newNotes });
      sendResponse({ success: true, count: request.notes.length });
    });
    return true;
  }

  if (request.action === "getStats") {
    chrome.storage.local.get("vocabStats", (result) => {
      sendResponse(result.vocabStats || { totalWords: 0, totalVideos: 0 });
    });
    return true;
  }
});
