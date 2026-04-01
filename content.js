"use strict";

// ── State ─────────────────────────────────────────
let channels    = [];
let keywords    = [];
let mode        = "hide"; // "hide" | "blur"
let blockShorts = false;

const ATTR       = "data-focustube-processed";
const BLUR_CLASS = "focustube-blurred";
const OVERLAY_CLASS = "focustube-overlay";
const WATCH_OVERLAY_ID = "focustube-watch-overlay";

// ── Selectors ─────────────────────────────────────

// Feed / search / sidebar video cards
const VIDEO_SELECTORS = [
  "ytd-rich-item-renderer",        // Homepage grid items (rich grid)
  "ytd-rich-grid-media",           // Inner media inside rich grid row
  "ytd-video-renderer",            // Search results / subscription feed
  "ytd-compact-video-renderer",    // Sidebar / "Up next" recommendations
  "ytd-grid-video-renderer",       // Channel page grid
].join(", ");

// Containers that hold homepage grid items — used as observer targets
const HOMEPAGE_CONTAINERS = [
  "ytd-rich-grid-renderer #contents",
  "ytd-section-list-renderer #contents",
];

const SHORTS_SHELF_SELECTORS = [
  "ytd-rich-shelf-renderer",
  "ytd-reel-shelf-renderer",
].join(", ");

// Watch page selectors
const WATCH_TITLE_SELECTORS = [
  "h1.ytd-watch-metadata yt-formatted-string",          // New watch layout
  "h1.ytd-video-primary-info-renderer yt-formatted-string", // Classic layout
  "#title h1 yt-formatted-string",
  "#title h1",
  "ytd-watch-metadata #title",
];

const WATCH_CHANNEL_SELECTORS = [
  "ytd-video-owner-renderer ytd-channel-name yt-formatted-string#text a",
  "ytd-video-owner-renderer ytd-channel-name yt-formatted-string#text",
  "#upload-info ytd-channel-name yt-formatted-string#text a",
  "#upload-info ytd-channel-name yt-formatted-string#text",
  "#upload-info .ytd-channel-name a",
  "#owner #channel-name a",
  "#owner #channel-name yt-formatted-string#text",
];

// ── Inject styles ─────────────────────────────────
function injectStyles() {
  if (document.getElementById("focustube-styles")) return;

  const style = document.createElement("style");
  style.id = "focustube-styles";
  style.textContent = `
    /* ── Feed card: blur mode ── */
    .${BLUR_CLASS} {
      position: relative !important;
      filter: blur(8px) grayscale(0.5) !important;
      opacity: 0.4 !important;
      pointer-events: none !important;
      user-select: none !important;
      transition: filter 0.3s;
    }
    .${OVERLAY_CLASS} {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10;
      pointer-events: none;
    }
    .${OVERLAY_CLASS}::after {
      content: "Distraction Blocked";
      background: rgba(233, 69, 96, 0.85);
      color: #fff;
      padding: 6px 14px;
      border-radius: 4px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.3px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    /* ── Watch page: full-page overlay ── */
    #${WATCH_OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(15, 15, 23, 0.97);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 18px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    #${WATCH_OVERLAY_ID} .ft-shield {
      width: 72px;
      height: 72px;
      border-radius: 50%;
      background: rgba(233, 69, 96, 0.15);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 36px;
    }
    #${WATCH_OVERLAY_ID} .ft-title {
      color: #e94560;
      font-size: 22px;
      font-weight: 700;
    }
    #${WATCH_OVERLAY_ID} .ft-reason {
      color: #ccc;
      font-size: 15px;
      max-width: 480px;
      text-align: center;
      line-height: 1.5;
    }
    #${WATCH_OVERLAY_ID} .ft-match {
      display: inline-block;
      background: rgba(233, 69, 96, 0.2);
      color: #e94560;
      padding: 2px 10px;
      border-radius: 4px;
      font-weight: 600;
    }
    #${WATCH_OVERLAY_ID} .ft-back-btn {
      margin-top: 8px;
      background: #e94560;
      color: #fff;
      border: none;
      padding: 10px 28px;
      border-radius: 6px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.2s;
    }
    #${WATCH_OVERLAY_ID} .ft-back-btn:hover {
      background: #d63350;
    }
  `;
  document.head.appendChild(style);
}

// ── Storage ───────────────────────────────────────
function loadSettings() {
  return browser.storage.local
    .get({ channels: [], keywords: [], mode: "hide", blockShorts: false })
    .then((stored) => {
      channels    = stored.channels.map((c) => c.toLowerCase());
      keywords    = stored.keywords.map((k) => k.toLowerCase());
      mode        = stored.mode;
      blockShorts = stored.blockShorts;
    });
}

browser.storage.onChanged.addListener((changes) => {
  if (changes.channels)    channels    = (changes.channels.newValue || []).map((c) => c.toLowerCase());
  if (changes.keywords)    keywords    = (changes.keywords.newValue || []).map((k) => k.toLowerCase());
  if (changes.mode)        mode        = changes.mode.newValue || "hide";
  if (changes.blockShorts) blockShorts = changes.blockShorts.newValue ?? false;

  resetAllElements();
  removeWatchOverlay();
  scanPage();
  checkWatchPage();
});

// ══════════════════════════════════════════════════
//  FEED / SEARCH / SIDEBAR — VIDEO CARD FILTERING
// ══════════════════════════════════════════════════

/**
 * Extract channel name from a video renderer element.
 * Walks multiple selector strategies to handle YouTube's varying DOM.
 */
function getChannelName(el) {
  const selectors = [
    // Homepage rich grid items
    "ytd-channel-name yt-formatted-string#text a",
    "ytd-channel-name #text a",
    "ytd-channel-name yt-formatted-string#text",
    "ytd-channel-name #text",
    // Search / sidebar
    ".ytd-channel-name a",
    ".ytd-channel-name yt-formatted-string",
    // Fallback: any channel-name descendant
    "#channel-name yt-formatted-string#text a",
    "#channel-name yt-formatted-string#text",
    "#channel-name a",
    "#channel-name yt-formatted-string",
    // Byline (compact renderers)
    "#byline a",
    "#metadata #byline-container #channel-name a",
  ];

  for (const sel of selectors) {
    const node = el.querySelector(sel);
    if (node) {
      const text = (node.textContent || "").trim();
      if (text) return text;
    }
  }
  return "";
}

/**
 * Extract video title from a video renderer element.
 * Checks text content, then falls back to the title attribute.
 */
function getVideoTitle(el) {
  const selectors = [
    "#video-title",
    "a#video-title-link",
    "h3 a#video-title",
    "#video-title-link yt-formatted-string",
    "span#video-title",
  ];

  for (const sel of selectors) {
    const node = el.querySelector(sel);
    if (node) {
      const text = (node.textContent || "").trim();
      if (text) return text;
      const attr = node.getAttribute("title");
      if (attr) return attr.trim();
    }
  }
  return "";
}

/**
 * Determine if a card should be blocked. Returns the matched term or null.
 */
function getBlockReason(channelText, titleText) {
  const ch = channelText.toLowerCase();
  const ti = titleText.toLowerCase();

  for (const c of channels) {
    if (ch && (ch === c || ch.includes(c))) return { type: "channel", value: c };
  }
  for (const kw of keywords) {
    if (ti && ti.includes(kw)) return { type: "keyword", value: kw };
  }
  return null;
}

function shouldBlock(el) {
  return getBlockReason(getChannelName(el), getVideoTitle(el)) !== null;
}

/** Apply hiding / blurring to a feed card. */
function blockElement(el) {
  if (mode === "hide") {
    el.style.display = "none";
    el.classList.remove(BLUR_CLASS);
    const ov = el.querySelector(`.${OVERLAY_CLASS}`);
    if (ov) ov.remove();
  } else {
    el.style.display = "";
    el.style.position = "relative";
    el.classList.add(BLUR_CLASS);
    if (!el.querySelector(`.${OVERLAY_CLASS}`)) {
      const ov = document.createElement("div");
      ov.className = OVERLAY_CLASS;
      el.appendChild(ov);
    }
  }
}

/** Restore an element to its unblocked state. */
function unblockElement(el) {
  el.style.display = "";
  el.style.position = "";
  el.classList.remove(BLUR_CLASS);
  const ov = el.querySelector(`.${OVERLAY_CLASS}`);
  if (ov) ov.remove();
}

/** Clear processed markers so a full rescan works cleanly. */
function resetAllElements() {
  const processed = document.querySelectorAll(`[${ATTR}]`);
  for (const el of processed) {
    unblockElement(el);
    el.removeAttribute(ATTR);
  }
}

// ── Shorts shelf ──────────────────────────────────
function handleShortsShelf() {
  const shelves = document.querySelectorAll(SHORTS_SHELF_SELECTORS);
  for (const shelf of shelves) {
    const titleEl = shelf.querySelector(
      "#title, [id='title'], .title, h2, span#title"
    );
    const text = (titleEl?.textContent || "").toLowerCase();
    if (text.includes("shorts")) {
      shelf.style.display = blockShorts ? "none" : "";
    }
  }
}

// ── Feed scan ─────────────────────────────────────
function processElement(el) {
  if (el.hasAttribute(ATTR)) return;
  el.setAttribute(ATTR, "1");
  if (shouldBlock(el)) blockElement(el);
}

function scanFeed() {
  if (channels.length === 0 && keywords.length === 0) return;

  const videos = document.querySelectorAll(VIDEO_SELECTORS);
  for (const el of videos) {
    processElement(el);
  }
}

function scanPage() {
  scanFeed();
  if (blockShorts) handleShortsShelf();
}

// ══════════════════════════════════════════════════
//  WATCH PAGE — FALLBACK INTERCEPTION
// ══════════════════════════════════════════════════

function isWatchPage() {
  return location.pathname === "/watch";
}

/**
 * Query the first non-empty text from a list of selectors.
 */
function queryText(selectors, root) {
  const base = root || document;
  for (const sel of selectors) {
    const node = base.querySelector(sel);
    if (node) {
      const t = (node.textContent || "").trim();
      if (t) return t;
    }
  }
  return "";
}

/**
 * On a /watch page, check the video title & channel against the blocklist.
 * If matched, overlay the entire page.
 */
function checkWatchPage() {
  if (!isWatchPage()) {
    removeWatchOverlay();
    return;
  }
  if (channels.length === 0 && keywords.length === 0) return;

  const title   = queryText(WATCH_TITLE_SELECTORS);
  const channel = queryText(WATCH_CHANNEL_SELECTORS);

  const reason = getBlockReason(channel, title);
  if (reason) {
    showWatchOverlay(reason);
  } else {
    removeWatchOverlay();
  }
}

function showWatchOverlay(reason) {
  if (document.getElementById(WATCH_OVERLAY_ID)) return;

  // Hide the player & primary content to stop playback
  const player = document.querySelector("#movie_player video");
  if (player) player.pause();

  const label = reason.type === "channel" ? "channel" : "keyword";
  const overlay = document.createElement("div");
  overlay.id = WATCH_OVERLAY_ID;
  overlay.innerHTML =
    `<div class="ft-shield">\u{1F6E1}</div>` +
    `<div class="ft-title">Blocked by FocusTube</div>` +
    `<div class="ft-reason">` +
      `This video is blocked by you because it matches the ${label}:<br>` +
      `<span class="ft-match">${escapeHTML(reason.value)}</span>` +
    `</div>` +
    `<button class="ft-back-btn">Go Back</button>`;

  overlay.querySelector(".ft-back-btn").addEventListener("click", () => {
    if (history.length > 1) {
      history.back();
    } else {
      location.href = "https://www.youtube.com";
    }
  });

  document.body.appendChild(overlay);
}

function removeWatchOverlay() {
  const existing = document.getElementById(WATCH_OVERLAY_ID);
  if (existing) existing.remove();
}

function escapeHTML(str) {
  const el = document.createElement("span");
  el.textContent = str;
  return el.innerHTML;
}

// ══════════════════════════════════════════════════
//  MUTATION OBSERVER — DEBOUNCED
// ══════════════════════════════════════════════════
let debounceTimer = null;

function debouncedScan() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    scanPage();
    if (isWatchPage()) checkWatchPage();
  }, 300);
}

function startObserver() {
  // Prefer tighter observation targets for performance
  const targets = [];

  for (const sel of HOMEPAGE_CONTAINERS) {
    const el = document.querySelector(sel);
    if (el) targets.push(el);
  }

  // Search results container
  const searchContainer = document.querySelector(
    "ytd-section-list-renderer[page-subtype='search'] #contents"
  );
  if (searchContainer) targets.push(searchContainer);

  // Sidebar recommendations
  const sidebar = document.querySelector(
    "ytd-watch-next-secondary-results-renderer #items"
  );
  if (sidebar) targets.push(sidebar);

  // Fallback: observe the whole app shell
  if (targets.length === 0) {
    const appShell =
      document.querySelector("ytd-app") ||
      document.querySelector("#content") ||
      document.body;
    targets.push(appShell);
  }

  const config = { childList: true, subtree: true };
  for (const target of targets) {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes.length > 0) {
          debouncedScan();
          return;
        }
      }
    });
    observer.observe(target, config);
  }

  // Always keep one broad observer as safety net—YouTube may restructure
  const root = document.querySelector("ytd-app") || document.body;
  if (!targets.includes(root)) {
    const fallbackObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes.length > 0) {
          debouncedScan();
          return;
        }
      }
    });
    fallbackObserver.observe(root, config);
  }
}

// ── SPA navigation handling ───────────────────────
document.addEventListener("yt-navigate-finish", () => {
  // Small delay lets YouTube finish rendering the new page
  setTimeout(() => {
    resetAllElements();
    removeWatchOverlay();
    scanPage();
    checkWatchPage();
    // Re-attach observers because container nodes may have been replaced
    startObserver();
  }, 600);
});

window.addEventListener("popstate", () => {
  setTimeout(() => {
    resetAllElements();
    removeWatchOverlay();
    scanPage();
    checkWatchPage();
  }, 600);
});

// ── yt-navigate-start: early pause for watch pages ─
document.addEventListener("yt-navigate-start", (e) => {
  const url = e?.detail?.url || "";
  if (url.includes("/watch")) {
    // Will be checked properly on yt-navigate-finish;
    // schedule an early check in case finish fires late
    setTimeout(checkWatchPage, 1200);
  }
});

// ── Init ──────────────────────────────────────────
function init() {
  injectStyles();

  loadSettings().then(() => {
    scanPage();
    checkWatchPage();
    startObserver();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
