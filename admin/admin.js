"use strict";

// Reads and writes data.js in the site's repository through GitHub's API.
const REPO = "https://api.github.com/repos/mubadarat/mubadarat.github.io";
const FILE = `${REPO}/contents/data.js`;
const KEY = "mubadarat-admin-token";
const PREFIX = "window.SITE = ";

const $ = (id) => document.getElementById(id);
let token = "";
let author = null;
let data; // what the form shows
let saved; // the same as last read or written, as text
let sha; // version of data.js the edits are based on
let busy = false;

/* ---------- GitHub ---------- */

class ApiError extends Error {
  constructor(status) {
    super(`GitHub answered ${status}`);
    this.status = status;
  }
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

function decode(base64) {
  const bytes = Uint8Array.from(atob(base64.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  const text = new TextDecoder().decode(bytes).trim();
  return JSON.parse(text.slice(PREFIX.length).replace(/;$/, ""));
}

function encode(value) {
  const bytes = new TextEncoder().encode(`${PREFIX}${JSON.stringify(value, null, 2)};\n`);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function explain(error) {
  if (error.status === 401) return "المفتاح غير صحيح أو انتهت مدته. أنشئ مفتاحًا جديدًا.";
  if (error.status === 403 || error.status === 404) return "هذا المفتاح لا يملك صلاحية التعديل على الموقع. تأكد من اختيار المستودع وصلاحية Contents: Read and write.";
  if (error.status === 409 || error.status === 422) return "تغيّرت الإعدادات من جهاز آخر بعد أن فتحت الصفحة. انسخ تعديلاتك، ثم أعد فتح الصفحة.";
  if (error.status) return `لم يستجب GitHub كما يجب (${error.status}). حاول بعد قليل.`;
  return "تعذّر الاتصال بـ GitHub. تحقق من الإنترنت ثم حاول مجددًا.";
}

/* ---------- form ---------- */

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function changed() {
  const dirty = JSON.stringify(data) !== saved;
  $("saveButton").disabled = busy || !dirty;
  if (dirty && !busy) say("");
}

function say(text, kind = "") {
  $("message").textContent = text;
  $("message").className = kind;
}

let ids = 0;
function field(label, input, target, key, hint) {
  input.id = `f${(ids += 1)}`;
  input.value = target[key];
  input.addEventListener("input", () => {
    target[key] = input.value;
    changed();
  });
  const nodes = [el("label", { htmlFor: input.id, textContent: label }), input];
  if (hint) {
    const note = el("p", { className: "hint", id: `${input.id}h`, textContent: hint });
    input.setAttribute("aria-describedby", note.id);
    nodes.push(note);
  }
  return nodes;
}

function check(label, target, key) {
  const input = el("input", { type: "checkbox", checked: target[key] });
  input.addEventListener("change", () => {
    target[key] = input.checked;
    changed();
  });
  return el("label", { className: "check" }, input, label);
}

function button(text, action, props = {}) {
  const node = el("button", { type: "button", className: "link", textContent: text, ...props });
  node.addEventListener("click", action);
  return node;
}

function swap(list, a, b) {
  [list[a], list[b]] = [list[b], list[a]];
}

function stateText(item) {
  if (isClosed(item)) return "منتهية";
  return item.status === "visible" ? "ظاهرة" : "مخفية";
}

function drawQuotes(box, quotes) {
  box.replaceChildren(...quotes.map((quote, i) => {
    const move = (to) => () => {
      swap(quotes, i, to);
      drawQuotes(box, quotes);
      changed();
    };
    return el("div", { className: "quote" },
      ...field(`العبارة ${i + 1}`, el("textarea", { rows: 3, maxLength: 450 }), quote, "text"),
      ...field("المصدر (اختياري)", el("input", { type: "text", maxLength: 80 }), quote, "source"),
      el("div", { className: "tools" },
        button("نقل لأعلى", move(i - 1), { disabled: i === 0 }),
        button("نقل لأسفل", move(i + 1), { disabled: i === quotes.length - 1 }),
        button("حذف العبارة", () => {
          quotes.splice(i, 1);
          drawQuotes(box, quotes);
          changed();
        }, { className: "link danger" })));
  }));
}

function drawItem(item, i) {
  const state = el("span");
  const showState = () => {
    state.textContent = stateText(item);
    state.className = isListed(item) ? "state on" : "state";
  };
  showState();

  const status = el("select", {},
    el("option", { value: "visible", textContent: "ظاهرة في الصفحة الرئيسية" }),
    el("option", { value: "hidden", textContent: "مخفية، ويعمل رابطها المباشر" }),
    el("option", { value: "closed", textContent: "منتهية، ولا يمكن صنع بطاقات جديدة" }));
  const endDate = el("input", { type: "date" });
  const name = el("span", { textContent: item.title });
  const title = el("input", { type: "text", maxLength: 60 });

  const quotes = el("div");
  drawQuotes(quotes, item.quotes);

  const box = el("details", { className: "item", open: data.initiatives.length === 1 },
    el("summary", {}, name, state),
    el("div", { className: "fields" },
      ...field("الحالة", status, item, "status"),
      ...field("تنتهي بعد يوم (اختياري)", endDate, item, "endDate", "بعد هذا اليوم تُغلق المبادرة وتختفي من الصفحة الرئيسية تلقائيًا."),
      ...field("رسالة الإغلاق (اختياري)", el("textarea", { rows: 2, maxLength: 200, placeholder: "انتهت هذه المبادرة. شكرًا لكل من شارك فيها." }), item, "closedMessage"),
      ...field("الاسم", title, item, "title"),
      ...field("الوصف في الصفحة الرئيسية", el("textarea", { rows: 2, maxLength: 160 }), item, "description"),
      el("h3", { textContent: "ما يستطيع الزائر كتابته" }),
      check("كتابة كلمته بنفسه", item, "ownText"),
      check("إضافة الصفة أو العمل", item, "role"),
      el("h3", { textContent: "العبارات الجاهزة" }),
      quotes,
      button("إضافة عبارة", () => {
        item.quotes.push({ text: "", source: "" });
        drawQuotes(quotes, item.quotes);
        quotes.lastElementChild.querySelector("textarea").focus();
        changed();
      }),
      el("div", { className: "links" },
        el("a", { href: `../${item.id}/`, target: "_blank", textContent: "فتح صفحة المبادرة" }),
        ...(data.initiatives.length > 1 ? [
          button("تقديم في الترتيب", () => reorder(i, i - 1), { disabled: i === 0 }),
          button("تأخير في الترتيب", () => reorder(i, i + 1), { disabled: i === data.initiatives.length - 1 }),
        ] : []))));

  status.addEventListener("input", showState);
  endDate.addEventListener("input", showState);
  title.addEventListener("input", () => { name.textContent = item.title; });
  return box;
}

function reorder(from, to) {
  swap(data.initiatives, from, to);
  drawItems();
  changed();
}

function drawItems() {
  $("items").replaceChildren(...data.initiatives.map(drawItem));
}

function problem() {
  if (!data.title.trim()) return "اكتب عنوان الصفحة الرئيسية.";
  for (const item of data.initiatives) {
    if (!item.title.trim()) return "اكتب اسمًا لكل مبادرة.";
    if (item.quotes.some((quote) => !quote.text.trim())) return `في «${item.title}» عبارة فارغة. اكتبها أو احذفها.`;
    if (!item.ownText && !item.quotes.length) return `أضف عبارة جاهزة إلى «${item.title}»، أو اسمح للزائر بكتابة كلمته.`;
  }
  return "";
}

/* ---------- actions ---------- */

async function load() {
  const file = await api(FILE);
  data = decode(file.content);
  sha = file.sha;
  saved = JSON.stringify(data);
  for (const [id, key] of [["siteTitle", "title"], ["siteDescription", "description"]]) {
    $(id).value = data[key];
    $(id).oninput = () => {
      data[key] = $(id).value;
      changed();
    };
  }
  drawItems();
  $("login").hidden = true;
  $("panel").hidden = false;
  $("who").textContent = "تظهر التعديلات على الموقع خلال دقائق من حفظها.";
  changed();
}

function forget() {
  token = "";
  author = null;
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
}

async function enter() {
  $("enter").disabled = true;
  $("loginError").hidden = true;
  try {
    const repo = await api(REPO);
    if (!repo.permissions?.push) throw new ApiError(403);
    // Without an author, GitHub signs the public commit with the owner's real email.
    const user = await api("https://api.github.com/user");
    author = { name: user.login, email: `${user.id}+${user.login}@users.noreply.github.com` };
    await load();
    return true;
  } catch (error) {
    if (error.status === 401) forget();
    $("loginError").textContent = explain(error);
    $("loginError").hidden = false;
    return false;
  } finally {
    $("enter").disabled = false;
  }
}

$("login").addEventListener("submit", async (event) => {
  event.preventDefault();
  token = $("token").value.trim();
  if (await enter()) {
    ($("remember").checked ? localStorage : sessionStorage).setItem(KEY, token);
    $("token").value = "";
  }
});

$("panel").addEventListener("submit", async (event) => {
  event.preventDefault();
  const wrong = problem();
  if (wrong) return say(wrong, "bad");
  busy = true;
  changed();
  say("جارٍ الحفظ…");
  const sent = JSON.stringify(data);
  try {
    const result = await api(FILE, {
      method: "PUT",
      body: JSON.stringify({
        message: "Update settings from the admin panel",
        content: encode(JSON.parse(sent)),
        sha,
        branch: "main",
        author,
        committer: author,
      }),
    });
    sha = result.content.sha;
    saved = sent;
    say("حُفظت التعديلات. تظهر على الموقع خلال دقيقة أو اثنتين، وقد تتأخر حتى 10 دقائق عند من زاره قبل قليل.", "good");
  } catch (error) {
    say(explain(error), "bad");
  } finally {
    busy = false;
    $("saveButton").disabled = JSON.stringify(data) === saved;
  }
});

$("logout").addEventListener("click", () => {
  if (JSON.stringify(data) !== saved && !confirm("لديك تعديلات لم تُحفظ. هل تخرج من دونها؟")) return;
  saved = JSON.stringify(data);
  forget();
  location.reload();
});

window.addEventListener("beforeunload", (event) => {
  if (data && JSON.stringify(data) !== saved) event.preventDefault();
});

token = localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || "";
if (token) enter();
