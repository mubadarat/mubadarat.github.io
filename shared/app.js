"use strict";

// Draws the card of one initiative. Its folder's config.js says where things go.
const CONFIG = window.INITIATIVE;
const { size: SIZE, photo: PHOTO, name: NAME, role: ROLE, quote: QUOTE } = CONFIG;
const QUOTES = SETTINGS.quotes;
const EXPORT_SCALE = 1.5; // keeps the text sharp: 1881 px for a 1254 px template

document.getElementById("app").outerHTML = `
<main class="maker">
  <section class="preview" aria-label="معاينة البطاقة">
    <canvas id="card" width="1254" height="1254" role="img" aria-label="معاينة بطاقتك"></canvas>
  </section>

  <form id="form" novalidate>
    <fieldset>
      <legend>صورتك</legend>
      <div class="photo">
        <canvas id="crop" width="440" height="440" aria-label="اسحب الصورة لضبط موضعها" hidden></canvas>
        <div class="photo-controls">
          <label class="button secondary" for="file" id="fileLabel">اختر صورة</label>
          <input id="file" type="file" accept="image/*">
          <div id="zoomRow" hidden>
            <label for="zoom">التكبير</label>
            <input id="zoom" type="range" min="1" max="4" step="0.01" value="1">
          </div>
          <p class="hint" id="photoHint">يمكنك المتابعة من دون صورة.</p>
        </div>
      </div>
      <p class="error" id="photoError" role="alert" hidden></p>
    </fieldset>

    <fieldset>
      <legend>اسمك</legend>
      <label for="name">الاسم كما يظهر على البطاقة</label>
      <input id="name" type="text" maxlength="40" autocomplete="name" aria-describedby="nameError">
      <p class="error" id="nameError" role="alert" hidden>اكتب اسمك ليظهر على البطاقة.</p>
      <div id="roleRow">
        <label for="role">الصفة أو العمل (اختياري)</label>
        <textarea id="role" rows="2" maxlength="90"></textarea>
      </div>
    </fieldset>

    <fieldset>
      <legend>كلمتك</legend>
      <div id="quotes"></div>
      <label class="option" id="ownOption">
        <input type="radio" name="quote" value="own" id="ownRadio">
        <span>أكتب كلمتي بنفسي</span>
      </label>
      <div id="ownRow">
      <label for="own" class="sr">نص كلمتك</label>
      <textarea id="own" rows="5" maxlength="450" placeholder="اكتب نصك هنا" aria-describedby="count textError"></textarea>
      <p class="hint"><span id="count">0</span> من 450 حرفًا</p>
      </div>
      <p class="error" id="textError" role="alert" hidden>اكتب كلمتك، أو اختر إحدى العبارات الجاهزة.</p>
    </fieldset>

    <p class="privacy">صورتك واسمك وكلمتك تبقى على جهازك، ولا تُرسل إلى أي مكان. نعدّ الزيارات والبطاقات والحفظ والمشاركة والعبارات المختارة بأرقام مجمّعة، بلا أسماء ولا صور.</p>
    <div class="submit"><button class="button" type="submit">جهّز بطاقتي</button></div>
  </form>
</main>

<dialog id="result" aria-labelledby="resultTitle">
  <h2 id="resultTitle">بطاقتك جاهزة</h2>
  <img id="resultImg" alt="بطاقتك النهائية">
  <p class="hint" id="saveHint">إذا لم يعمل زر الحفظ، فاضغط مطوّلًا على الصورة واختر حفظها.</p>
  <div class="actions">
    <a class="button" id="save" download>حفظ الصورة</a>
    <button class="button secondary" id="share" type="button" hidden>مشاركة</button>
    <button class="button plain" id="close" type="button">رجوع للتعديل</button>
  </div>
</dialog>`;

const $ = (id) => document.getElementById(id);
const card = $("card");
const crop = $("crop");
const state = { photo: null, zoom: 1, dx: 0, dy: 0, quote: 0 };
let template, overlay;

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
  for (let size = QUOTE.size; ; size -= 1) {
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
  const { x, y, r } = PHOTO;
  const u = r / 171;
  ctx.fillStyle = "#e4e4e4";
  ctx.fillRect(x - 190 * u, y - 190 * u, 380 * u, 380 * u);
  ctx.fillStyle = "#b9bfc2";
  ctx.beginPath();
  ctx.arc(x, y - 37 * u, 58 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + 180 * u, 112 * u, 128 * u, 0, 0, Math.PI * 2);
  ctx.fill();
}

function currentQuote() {
  if (state.quote === "own") return { text: $("own").value.trim() };
  return QUOTES[state.quote];
}

function drawCard(canvas, scale) {
  canvas.width = canvas.height = SIZE * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(template, 0, 0, SIZE, SIZE);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, PHOTO.cut ?? SIZE);
  ctx.clip();
  photoPath(ctx);
  ctx.clip();
  if (state.photo) drawPhoto(ctx, PHOTO.x, PHOTO.y + (PHOTO.shift ?? 0), PHOTO.bottom);
  else drawSilhouette(ctx);
  ctx.restore();
  if (overlay) ctx.drawImage(overlay, CONFIG.overlay.x, CONFIG.overlay.y);

  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.fillStyle = CONFIG.ink;

  const name = $("name").value.trim().replace(/\s+/g, " ");
  if (name) {
    let size = NAME.size;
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
    let size = ROLE.size;
    while (size > ROLE.size - 5 && layout(size).length > typed) size -= 0.5;
    if (layout(size).length > typed) size = ROLE.size - 2;
    while (size > 14 && layout(size).length * size * 1.45 > ROLE.height) size -= 0.5;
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
      ctx.fillStyle = CONFIG.accent;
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

QUOTES.forEach((quote, i) => {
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

// what the admin panel turned off
$("roleRow").hidden = !SETTINGS.role;
$("ownRow").hidden = $("ownOption").hidden = !SETTINGS.ownText;
if (!QUOTES.length) {
  state.quote = "own";
  $("ownRadio").checked = true;
  $("ownOption").hidden = true;
}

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
let countedCard;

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
  resultFile = new File([bytes], CONFIG.fileName, { type: "image/jpeg" });
  if ($("save").href.startsWith("blob:")) URL.revokeObjectURL($("save").href);
  $("save").href = URL.createObjectURL(resultFile);
  $("save").download = CONFIG.fileName;
  $("resultImg").src = url;
  $("share").hidden = !navigator.canShare?.({ files: [resultFile] });
  // on iPhone a download lands in Files; the share sheet can save to Photos
  if (/iPhone|iPad/.test(navigator.userAgent) && !$("share").hidden) {
    $("saveHint").textContent = "لحفظها في ألبوم الصور، اضغط «مشاركة» ثم «حفظ الصورة».";
  }
  dialog.showModal();

  // going back for a small fix isn't a new card
  const made = `${$("name").value.trim()}\n${currentQuote().text}`;
  if (made !== countedCard) {
    countedCard = made;
    count(SETTINGS.id, "card", state.quote === "own" ? "own" : quoteCode(currentQuote().text));
  }
});

$("save").addEventListener("click", () => count(SETTINGS.id, "save"));
$("share").addEventListener("click", async () => {
  try {
    await navigator.share({ files: [resultFile] });
    count(SETTINGS.id, "share");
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
    [template, overlay] = await Promise.all([
      loadImage(CONFIG.template),
      CONFIG.overlay && loadImage(CONFIG.overlay.src),
      fonts,
    ]);
    refresh();
  } catch {
    const error = $("photoError");
    error.textContent = "تعذّر تحميل قالب البطاقة. تحقق من الاتصال ثم أعد فتح الصفحة.";
    error.hidden = false;
  }
})();
