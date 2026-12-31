"use strict";

document.title = window.SITE.title;
document.querySelector("h1").textContent = window.SITE.title;
document.getElementById("intro").textContent = window.SITE.description;

const listed = window.SITE.initiatives.filter(isListed);
document.getElementById("empty").hidden = listed.length > 0;

for (const item of listed) {
  const link = document.createElement("a");
  link.href = `${item.id}/`;
  const image = document.createElement("img");
  Object.assign(image, { src: `${item.id}/preview.jpg`, width: 1200, height: 630, alt: "" });
  const title = document.createElement("h2");
  title.textContent = item.title;
  const text = document.createElement("p");
  text.textContent = item.description;
  link.append(image, title, text);
  const row = document.createElement("li");
  row.append(link);
  document.getElementById("list").append(row);
}
