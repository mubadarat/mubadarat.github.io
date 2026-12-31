"use strict";

// Opens the card maker of this folder's initiative, or says that it has ended.
const SETTINGS = window.SITE.initiatives.find((item) => item.id === window.INITIATIVE.id);

document.title = `${SETTINGS.title} | اصنع بطاقتك`;
if (isClosed(SETTINGS)) {
  document.querySelector("h1").textContent = SETTINGS.title;
  document.querySelector("header p").textContent = SETTINGS.closedMessage || "انتهت هذه المبادرة. شكرًا لكل من شارك فيها.";
  const main = document.createElement("main");
  const link = document.createElement("a");
  link.className = "button";
  link.href = "../";
  link.textContent = "عرض المبادرات الأخرى";
  main.className = "closed";
  main.append(link);
  document.getElementById("app").replaceWith(main);
} else {
  document.querySelector("h1").textContent = `اصنع بطاقتك في ${SETTINGS.title}`;
  countVisit(SETTINGS.id);
  const script = document.createElement("script");
  script.src = "../shared/app.js";
  document.body.append(script);
}
