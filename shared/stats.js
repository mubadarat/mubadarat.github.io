"use strict";

// Counts visits and cards: a number per day, nothing about the visitor.
const STATS_URL = "https://mkhasson97.com/mubadarat/count.php";
const STATS_HOST = "mubadarat.github.io"; // trying the site locally isn't counted

// A short code for a ready quote, so its text needn't be sent (FNV-1a).
function quoteCode(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function count(initiative, event, quote = "") {
  if (location.hostname !== STATS_HOST) return;
  // text/plain needs no extra request; a failure must never disturb the visitor
  fetch(STATS_URL, {
    method: "POST",
    body: JSON.stringify({ i: initiative, e: event, q: quote }),
    keepalive: true,
    credentials: "omit",
  }).catch(() => {});
}

// Once per visit, not on every reload.
function countVisit(initiative) {
  const key = `visited-${initiative}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // storage is blocked: count it anyway
  }
  count(initiative, "visit");
}
