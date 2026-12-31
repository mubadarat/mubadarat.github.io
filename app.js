"use strict";

// Every coordinate is in template pixels (1254 x 1254).
const SIZE = 1254;
const EXPORT_SCALE = 1.5; // 1881 px: keeps the text sharp
const INK = "#123a5a";
const GREEN = "#456340";
const PHOTO = { x: 230.5, y: 592, r: 171, bottom: 182, cut: 763 };
const LEAVES = { x: 56, y: 596 };
const NAME = { x: 219.5, y: 799, width: 296 };
const ROLE = { x: 219.5, top: 912, width: 336 };
const QUOTE = {
  x: 824, y: 717, width: 660, top: 528, bottom: 982,
  // the two quote marks take the corners, so lines beside them are shorter
  markTop: 526, markBottom: 908, narrow: 490,
};

const $ = (id) => document.getElementById(id);
const card = $("card");
const crop = $("crop");
const state = { photo: null, zoom: 1, dx: 0, dy: 0, quote: 0 };
let template, leaves;

/* ---------- text ---------- */

const font = (size, weight) => `${weight} ${size}px Vazirmatn, Tahoma, sans-serif`;

function breakWord(ctx, word, width) {
  const parts = [];
  let part = "";
  for (const ch of word) {
    if (part && ctx.measureText(part + ch).width > width) {
      parts.push(part);
      part = "";
    }
    part += ch;
  }
  parts.push(part);
  return parts;
}

// widthAt(i) is the room line i has.
function wrap(ctx, text, widthAt) {
  const lines = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width <= widthAt(lines.length)) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      const parts = breakWord(ctx, word, widthAt(lines.length));
      line = parts.pop();
      lines.push(...parts);
    }
    if (line) lines.push(line);
  }
  return lines;
}

function layoutQuote(ctx, text, source) {
  for (let size = 56; ; size -= 1) {
    const step = size * 1.56;
    const extra = source ? size * 1.5 : 0;
    ctx.font = font(size, 600);

    const fit = (scale) => {
      // the block is centred, so its position depends on how many lines it has
      for (let count = 1; count < 120; count += 1) {
        const top = QUOTE.y - (count * step + extra) / 2;
        const widthAt = (i) => {
          const y = top + i * step;
          const beside = y < QUOTE.markTop || y + step > QUOTE.markBottom;
          return (beside ? QUOTE.narrow : QUOTE.width) * scale;
        };
        const lines = wrap(ctx, text, widthAt);
        if (lines.length <= count) return { lines, top };
      }
      return null;
    };

    const full = fit(1);
    const height = full ? full.lines.length * step + extra : Infinity;
    if (height > QUOTE.bottom - QUOTE.top) {
      // too many short lines: run them together rather than leave the frame
      if (size <= 20 && text.includes("\n")) return layoutQuote(ctx, text.replace(/\s+/g, " "), source);
      if (size > 6) continue;
    }

    // narrow the lines while their number stays the same, so the last isn't a lone word
    let best = full;
    for (let scale = 0.97; scale > 0.6; scale -= 0.03) {
      const tighter = fit(scale);
      if (!tighter || tighter.lines.length > full.lines.length) break;
      best = tighter;
    }
    return { size, step, lines: best.lines, top: QUOTE.y - (best.lines.length * step + extra) / 2 };
  }
}

function drawLines(ctx, lines, x, top, step, size) {
  lines.forEach((line, i) => ctx.fillText(line, x, top + step * (i + 0.5) + size * 0.32));
}

/* ---------- card ---------- */

function photoPath(ctx) {
  ctx.beginPath();
  ctx.ellipse(PHOTO.x, PHOTO.y, PHOTO.r, PHOTO.r, 0, Math.PI, 0);
  ctx.ellipse(PHOTO.x, PHOTO.y, PHOTO.r, PHOTO.bottom, 0, 0, Math.PI);
  ctx.closePath();
}

// Draws the photo to cover a square of the given half-size, with the user's pan and zoom.
function drawPhoto(ctx, x, y, half) {
  const { photo, zoom, dx, dy } = state;
  const scale = (2 * half / Math.min(photo.width, photo.height)) * zoom;
  const w = photo.width * scale;
  const h = photo.height * scale;
  ctx.drawImage(photo, x - w / 2 + dx * half, y - h / 2 + dy * half, w, h);
}

function drawSilhouette(ctx) {
  ctx.fillStyle = "#e4e4e4";
  ctx.fillRect(PHOTO.x - 190, PHOTO.y - 190, 380, 380);
  ctx.fillStyle = "#b9bfc2";
  ctx.beginPath();
  ctx.arc(PHOTO.x, 555, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(PHOTO.x, 772, 112, 128, 0, 0, Math.PI * 2);
  ctx.fill();
}

function currentQuote() {
  if (state.quote === "own") return { text: $("own").value.trim() };
  return window.QUOTES[state.quote];
}

function drawCard(canvas, scale) {
  canvas.width = canvas.height = SIZE * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(template, 0, 0, SIZE, SIZE);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, PHOTO.cut);
  ctx.clip();
  photoPath(ctx);
  ctx.clip();
  if (state.photo) drawPhoto(ctx, PHOTO.x, PHOTO.y + 3, PHOTO.bottom);
  else drawSilhouette(ctx);
  ctx.restore();
  ctx.drawImage(leaves, LEAVES.x, LEAVES.y);

  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.fillStyle = INK;

  const name = $("name").value.trim().replace(/\s+/g, " ");
  if (name) {
    let size = 36;
    do ctx.font = font(size, 700);
    while (ctx.measureText(name).width > NAME.width && --size > 20);
    const lines = wrap(ctx, name, () => NAME.width).slice(0, 2);
    const step = size * 1.3;
    drawLines(ctx, lines, NAME.x, NAME.y - (lines.length * step) / 2, step, size);
  }

  const role = $("role").value.trim();
  if (role) {
    const typed = role.split("\n").filter((line) => line.trim()).length;
    const layout = (size) => {
      ctx.font = font(size, 600);
      return wrap(ctx, role, () => ROLE.width);
    };
    // slightly smaller type is better than one word alone on a line
    let size = 24;
    while (size > 19 && layout(size).length > typed) size -= 0.5;
    if (layout(size).length > typed) size = 22;
    while (size > 14 && layout(size).length * size * 1.45 > 100) size -= 0.5;
    const lines = layout(size);
    drawLines(ctx, lines, ROLE.x, ROLE.top, size * 1.45, size);
  }

  const { text, source } = currentQuote();
  if (text) {
    const q = layoutQuote(ctx, text, source);
    ctx.font = font(q.size, 600);
    drawLines(ctx, q.lines, QUOTE.x, q.top, q.step, q.size);
    if (source) {
      const small = Math.max(20, q.size * 0.55);
      ctx.font = font(small, 500);
      ctx.fillStyle = GREEN;
      drawLines(ctx, [source], QUOTE.x, q.top + q.lines.length * q.step + q.size * 0.3, q.size * 1.2, small);
    }
  }
}

function drawCrop() {
  const ctx = crop.getContext("2d");
  ctx.fillStyle = "#e4e4e4";
  ctx.fillRect(0, 0, crop.width, crop.height);
  drawPhoto(ctx, crop.width / 2, crop.height / 2, crop.width / 2);
}

let queued = false;
function refresh() {
  if (queued || !template) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    drawCard(card, 1);
    if (state.photo) drawCrop();
  });
}

/* ---------- photo ---------- */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function clampPhoto() {
  const { photo } = state;
  const short = Math.min(photo.width, photo.height);
  state.zoom = Math.min(4, Math.max(1, state.zoom));
  const maxX = (photo.width / short) * state.zoom - 1;
  const maxY = (photo.height / short) * state.zoom - 1;
  state.dx = Math.min(maxX, Math.max(-maxX, state.dx));
  state.dy = Math.min(maxY, Math.max(-maxY, state.dy));
  $("zoom").value = state.zoom;
}

function setZoom(zoom) {
  const before = state.zoom;
  state.zoom = Math.min(4, Math.max(1, zoom));
  // keep whatever is in the middle of the circle in the middle
  state.dx *= state.zoom / before;
  state.dy *= state.zoom / before;
  clampPhoto();
  refresh();
}

$("file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const error = $("photoError");
  error.hidden = true;
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    // phone photos are huge; a smaller copy keeps dragging smooth
    const shrink = Math.min(1, 1600 / Math.min(img.naturalWidth, img.naturalHeight), 3200 / Math.max(img.naturalWidth, img.naturalHeight));
    const copy = document.createElement("canvas");
    copy.width = Math.max(1, Math.round(img.naturalWidth * shrink));
    copy.height = Math.max(1, Math.round(img.naturalHeight * shrink));
    const ctx = copy.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, copy.width, copy.height);
    // in a portrait photo the face is usually above the middle
    Object.assign(state, { photo: copy, zoom: 1, dx: 0, dy: Math.max(0, copy.height / copy.width - 1) * 0.4 });
    clampPhoto();
    crop.hidden = $("zoomRow").hidden = false;
    $("fileLabel").textContent = "تغيير الصورة";
    $("photoHint").textContent = "اسحب الصورة داخل الدائرة لضبط موضعها.";
    refresh();
  } catch {
    error.textContent = "تعذّر فتح هذه الصورة. جرّب صورة بصيغة JPG أو PNG.";
    error.hidden = false;
  } finally {
    URL.revokeObjectURL(url);
  }
});

$("zoom").addEventListener("input", (event) => setZoom(Number(event.target.value)));

const pointers = new Map();
const spread = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
crop.addEventListener("pointerdown", (event) => {
  crop.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
crop.addEventListener("pointermove", (event) => {
  const last = pointers.get(event.pointerId);
  if (!last) return;
  const before = pointers.size === 2 ? spread() : 0;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (before) return setZoom(state.zoom * (spread() / before));
  if (pointers.size > 1) return;
  const half = crop.clientWidth / 2;
  state.dx += (event.clientX - last.x) / half;
  state.dy += (event.clientY - last.y) / half;
  clampPhoto();
  refresh();
});
for (const type of ["pointerup", "pointercancel"]) {
  crop.addEventListener(type, (event) => pointers.delete(event.pointerId));
}

/* ---------- form ---------- */

window.QUOTES.forEach((quote, i) => {
  const label = document.createElement("label");
  label.className = "option";
  const input = document.createElement("input");
  Object.assign(input, { type: "radio", name: "quote", value: String(i), checked: i === 0 });
  const text = document.createElement("span");
  text.textContent = quote.text;
  if (quote.source) {
    const source = document.createElement("small");
    source.textContent = quote.source;
    text.append(source);
  }
  label.append(input, text);
  $("quotes").append(label);
});

function showError(field, error, show) {
  error.hidden = !show;
  field.setAttribute("aria-invalid", String(show));
}

$("form").addEventListener("change", (event) => {
  if (event.target.name !== "quote") return;
  state.quote = event.target.value === "own" ? "own" : Number(event.target.value);
  showError($("own"), $("textError"), false);
  if (state.quote === "own") $("own").focus();
  refresh();
});

$("own").addEventListener("input", () => {
  $("count").textContent = $("own").value.length;
  $("ownRadio").checked = true;
  state.quote = "own";
  showError($("own"), $("textError"), false);
  refresh();
});
$("name").addEventListener("input", () => {
  showError($("name"), $("nameError"), false);
  refresh();
});
$("role").addEventListener("input", refresh);

/* ---------- result ---------- */

const dialog = $("result");
let resultFile;

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!template) return;
  const noName = !$("name").value.trim();
  const noText = !currentQuote().text;
  showError($("name"), $("nameError"), noName);
  showError($("own"), $("textError"), noText);
  if (noName || noText) {
    const field = noName ? $("name") : $("own");
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
    return;
  }

  const canvas = document.createElement("canvas");
  drawCard(canvas, EXPORT_SCALE);
  // a data: URL, because in-app browsers often can't save a blob: image
  const url = canvas.toDataURL("image/jpeg", 0.92);
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0));
  resultFile = new File([bytes], "tabayyanu-card.jpg", { type: "image/jpeg" });
  if ($("save").href.startsWith("blob:")) URL.revokeObjectURL($("save").href);
  $("save").href = URL.createObjectURL(resultFile);
  $("resultImg").src = url;
  $("share").hidden = !navigator.canShare?.({ files: [resultFile] });
  // on iPhone a download lands in Files; the share sheet can save to Photos
  if (/iPhone|iPad/.test(navigator.userAgent) && !$("share").hidden) {
    $("saveHint").textContent = "لحفظها في ألبوم الصور، اضغط «مشاركة» ثم «حفظ الصورة».";
  }
  dialog.showModal();
});

$("share").addEventListener("click", async () => {
  try {
    await navigator.share({ files: [resultFile] });
  } catch (error) {
    if (error.name !== "AbortError") $("share").hidden = true;
  }
});
$("close").addEventListener("click", () => dialog.close());

/* ---------- start ---------- */

(async () => {
  const fonts = Promise.all([
    document.fonts.load(font(40, 600), "تبينوا"),
    document.fonts.load(font(40, 600), "abc 123"),
  ]).catch(() => {}); // without the font, the card still works with a system one
  try {
    [template, leaves] = await Promise.all([
      loadImage("assets/template.jpg"),
      loadImage("assets/leaves.png"),
      fonts,
    ]);
    refresh();
  } catch {
    const error = $("photoError");
    error.textContent = "تعذّر تحميل قالب البطاقة. تحقق من الاتصال ثم أعد فتح الصفحة.";
    error.hidden = false;
  }
})();
