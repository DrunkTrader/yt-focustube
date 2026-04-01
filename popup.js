"use strict";

const DEFAULTS = {
  channels: [],
  keywords: [],
  mode: "hide",
  blockShorts: false,
  theme: "dark",
};

let currentTab = "channels";
let data = { ...DEFAULTS };

// ── DOM refs ──────────────────────────────────────
const inputField    = document.getElementById("input-field");
const addBtn        = document.getElementById("add-btn");
const listContainer = document.getElementById("list-container");
const statsEl       = document.getElementById("stats");
const modeHideBtn   = document.getElementById("mode-hide");
const modeBlurBtn   = document.getElementById("mode-blur");
const blockShortsEl = document.getElementById("block-shorts");
const tabChannels   = document.getElementById("tab-channels");
const tabKeywords   = document.getElementById("tab-keywords");
const themeToggle   = document.getElementById("theme-toggle");

// ── Storage helpers ───────────────────────────────
function load() {
  return browser.storage.local.get(DEFAULTS).then((stored) => {
    data = { ...DEFAULTS, ...stored };
  });
}

function save() {
  return browser.storage.local.set({
    channels: data.channels,
    keywords: data.keywords,
    mode: data.mode,
    blockShorts: data.blockShorts,
    theme: data.theme,
  });
}

// ── Render ────────────────────────────────────────
function render() {
  const list = currentTab === "channels" ? data.channels : data.keywords;

  // Update theme
  document.body.classList.toggle("light", data.theme === "light");
  themeToggle.textContent = data.theme === "dark" ? "🌙" : "☀️";

  // Update stats
  statsEl.textContent =
    `${data.channels.length} channel(s) · ${data.keywords.length} keyword(s) blocked`;

  // Update mode buttons
  modeHideBtn.classList.toggle("active", data.mode === "hide");
  modeBlurBtn.classList.toggle("active", data.mode === "blur");

  // Update checkbox
  blockShortsEl.checked = data.blockShorts;

  // Update placeholder
  inputField.placeholder =
    currentTab === "channels" ? "Add channel name..." : "Add keyword...";

  // Update tabs
  tabChannels.classList.toggle("active", currentTab === "channels");
  tabKeywords.classList.toggle("active", currentTab === "keywords");

  // Render list
  listContainer.innerHTML = "";

  if (list.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-msg";
    empty.textContent =
      currentTab === "channels"
        ? "No blocked channels yet."
        : "No blocked keywords yet.";
    listContainer.appendChild(empty);
    return;
  }

  for (const item of list) {
    const row = document.createElement("div");
    row.className = "list-item";

    const text = document.createElement("span");
    text.className = "item-text";
    text.textContent = item;

    const removeBtn = document.createElement("button");
    removeBtn.className = "remove-btn";
    removeBtn.textContent = "✕";
    removeBtn.title = "Remove";
    removeBtn.addEventListener("click", () => removeItem(item));

    row.appendChild(text);
    row.appendChild(removeBtn);
    listContainer.appendChild(row);
  }
}

// ── Actions ───────────────────────────────────────
function addItem() {
  const raw = inputField.value.trim();
  if (!raw) return;

  const list = currentTab === "channels" ? data.channels : data.keywords;

  // Duplicate check (case-insensitive)
  const lower = raw.toLowerCase();
  if (list.some((item) => item.toLowerCase() === lower)) {
    inputField.value = "";
    return;
  }

  list.push(raw);
  inputField.value = "";
  save().then(render);
}

function removeItem(value) {
  if (currentTab === "channels") {
    data.channels = data.channels.filter((c) => c !== value);
  } else {
    data.keywords = data.keywords.filter((k) => k !== value);
  }
  save().then(render);
}

function setMode(mode) {
  data.mode = mode;
  save().then(render);
}

function toggleShorts() {
  data.blockShorts = blockShortsEl.checked;
  save().then(render);
}

function switchTab(tab) {
  currentTab = tab;
  inputField.value = "";
  render();
}

// ── Event listeners ───────────────────────────────
addBtn.addEventListener("click", addItem);

inputField.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addItem();
});

modeHideBtn.addEventListener("click", () => setMode("hide"));
modeBlurBtn.addEventListener("click", () => setMode("blur"));

blockShortsEl.addEventListener("change", toggleShorts);

tabChannels.addEventListener("click", () => switchTab("channels"));
tabKeywords.addEventListener("click", () => switchTab("keywords"));

themeToggle.addEventListener("click", () => {
  data.theme = data.theme === "dark" ? "light" : "dark";
  save().then(render);
});

// ── Init ──────────────────────────────────────────
load().then(render);
