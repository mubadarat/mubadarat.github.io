"use strict";

// Helpers for data.js, used by the home page, the card pages and the admin panel.

function today() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// An initiative stays open through its end date.
function isClosed(item) {
  return item.status === "closed" || Boolean(item.endDate && today() > item.endDate);
}

function isListed(item) {
  return item.status === "visible" && !isClosed(item);
}
