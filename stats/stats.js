"use strict";

const $ = (id) => document.getElementById(id);
const EVENTS = { visit: "زيارات", card: "بطاقات", save: "حفظ", share: "مشاركة" };
const number = new Intl.NumberFormat("en-US");
const dayName = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { day: "numeric", month: "long", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { month: "long", year: "numeric", timeZone: "UTC" });
const KEY = "mubadarat-stats-token";
const setupCode = new URLSearchParams(location.hash.slice(1)).get("setup");
let token = localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || "";
let answer;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const parse = (day) => new Date(`${day}T00:00:00Z`);
const format = (date) => date.toISOString().slice(0, 10);

/* ---------- numbers ---------- */

// One entry per day, or per month for long periods, with the empty ones included.
function buckets(daily, today, days) {
  const first = days ? new Date(parse(today) - (days - 1) * 864e5) : parse(daily[0]?.[0] ?? today);
  const byMonth = (parse(today) - first) / 864e5 > 92;
  const key = (day) => (byMonth ? day.slice(0, 7) : day);
  const map = new Map();
  for (let date = first; date <= parse(today); date = new Date(+date + 864e5)) {
    const day = format(date);
    if (map.has(key(day))) continue;
    map.set(key(day), { name: (byMonth ? monthName : dayName).format(date), visit: 0, card: 0, save: 0, share: 0 });
  }
  for (const [day, , event, n] of daily) {
    const bucket = map.get(key(day));
    if (bucket) bucket[event] += n;
  }
  return { list: [...map.values()], byMonth };
}

// The top of the axis: a round number that halves cleanly.
function niceMax(value) {
  if (value <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 6, 8, 10].find((n) => n * power >= value);
  return Math.max(2, step * power);
}

/* ---------- drawing ---------- */

function drawChart(box, list, event) {
  const max = niceMax(Math.max(...list.map((item) => item[event])));
  const lines = [0, max / 2, max].map((value) => {
    const line = el("div", { className: value ? "line" : "line base" }, el("span", { textContent: number.format(value) }));
    line.style.bottom = `${(value / max) * 100}%`;
    return line;
  });

  const labelled = new Set([0, list.length - 1]);
  if (list.length > 6) labelled.add(Math.floor((list.length - 1) / 2));
  const slots = list.map((item, i) => {
    const slot = el("div", { className: "slot" });
    if (item[event]) {
      const bar = el("i");
      bar.style.height = `max(2px, ${(item[event] / max) * 100}%)`;
      slot.append(bar);
    }
    if (labelled.has(i) || list.length <= 6) slot.append(el("b", { textContent: item.name }));
    return slot;
  });

  const tip = el("div", { className: "tip", hidden: true });
  tip.setAttribute("role", "status");
  const columns = el("div", { className: "columns" }, ...slots);
  const plot = el("div", { className: "plot" }, ...lines, columns, tip);
  box.replaceChildren(plot);

  // the first and last labels stay; one that would touch a neighbour goes
  const labels = [...plot.querySelectorAll(".slot b")];
  const touch = (a, b) => a.getBoundingClientRect().left < b.getBoundingClientRect().right + 8;
  let previous = labels[0];
  for (const label of labels.slice(1, -1)) {
    if (touch(previous, label) || touch(label, labels.at(-1))) label.remove();
    else previous = label;
  }

  let current = -1;
  const select = (i) => {
    slots[current]?.classList.remove("on");
    current = i;
    tip.hidden = i < 0;
    if (i < 0) return;
    slots[i].classList.add("on");
    tip.replaceChildren(el("strong", { textContent: number.format(list[i][event]) }), ` · ${list[i].name}`);
    const middle = slots[i].offsetLeft + slots[i].offsetWidth / 2;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(plot.clientWidth - half, Math.max(half, middle))}px`;
  };
  columns.onpointermove = columns.onpointerdown = (event) => {
    const { left, width } = columns.getBoundingClientRect();
    const fromRight = 1 - (event.clientX - left) / width; // time runs right to left
    select(Math.min(list.length - 1, Math.max(0, Math.floor(fromRight * list.length))));
  };
  columns.onpointerleave = () => select(-1);
  box.onblur = () => select(-1);
  box.onkeydown = (event) => {
    const step = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    select(current < 0 ? list.length - 1 : Math.min(list.length - 1, Math.max(0, current + step)));
  };
}

function drawRanking(quotes) {
  const names = new Map([["own", "كلمة كتبها الزائر بنفسه"]]);
  for (const item of window.SITE.initiatives) {
    for (const quote of item.quotes) names.set(quoteCode(quote.text), quote.text);
  }
  const totals = new Map();
  for (const [, code, n] of quotes) {
    const name = names.get(code) ?? "عبارات حُذفت أو عُدّلت";
    totals.set(name, (totals.get(name) ?? 0) + n);
  }
  const sorted = [...totals].sort((a, b) => b[1] - a[1]);
  $("ranking").replaceChildren(...sorted.map(([name, n]) => {
    const bar = el("i");
    bar.style.width = `${(n / sorted[0][1]) * 100}%`;
    return el("li", {}, el("span", { textContent: name }), el("strong", { textContent: number.format(n) }), el("div", { className: "track" }, bar));
  }));
  $("noQuotes").hidden = sorted.length > 0;
}

function draw() {
  const chosen = $("initiative").value;
  const mine = (row, i) => !chosen || row[i] === chosen;
  const daily = answer.daily.filter((row) => mine(row, 1));
  const { list, byMonth } = buckets(daily, answer.today, answer.days);

  $("tiles").replaceChildren(...Object.entries(EVENTS).map(([event, label]) => el("div", {},
    el("dd", { textContent: number.format(list.reduce((sum, item) => sum + item[event], 0)) }),
    el("dt", { textContent: label }))));

  const each = byMonth ? "كل شهر" : "كل يوم";
  $("visitTitle").textContent = `الزيارات ${each}`;
  $("cardTitle").textContent = `البطاقات ${each}`;
  $("dayHead").textContent = byMonth ? "الشهر" : "اليوم";
  drawChart($("visitChart"), list, "visit");
  drawChart($("cardChart"), list, "card");
  drawRanking(answer.quotes.filter((row) => mine(row, 0)));

  $("rows").replaceChildren(...[...list].reverse().map((item) => el("tr", {},
    el("th", { scope: "row", textContent: item.name }),
    ...Object.keys(EVENTS).map((event) => el("td", { textContent: number.format(item[event]) })))));
}

/* ---------- signing in ---------- */

async function ask(body) {
  const response = await fetch(STATS_URL, {
    method: "POST",
    body: JSON.stringify(body),
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw Object.assign(new Error("refused"), { status: response.status });
  return response.json();
}

function forget() {
  token = "";
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
}

function showLogin(message = "") {
  $("numbers").hidden = true;
  $("login").hidden = false;
  $("setupNote").hidden = $("again").hidden = !setupCode;
  $("password2").required = Boolean(setupCode);
  if (setupCode) $("password").autocomplete = "new-password";
  $("enter").textContent = setupCode ? "حفظ كلمة السر" : "دخول";
  $("loginError").textContent = message;
  $("loginError").hidden = !message;
}

function explain(status) {
  if (status === 401) return setupCode ? "انتهت صلاحية هذا الرابط أو استُخدم من قبل." : "كلمة السر غير صحيحة.";
  if (status === 429) return "محاولات كثيرة. حاول بعد 10 دقائق.";
  if (status === 400) return "كلمة السر أقصر أو أطول من المسموح.";
  return "تعذّر الاتصال. تحقق من الإنترنت وحاول مجددًا.";
}

// ٥٠ and 50 are the same password, whichever keyboard typed it
const typed = (id) => $(id).value.normalize("NFC").replace(/[٠-٩۰-۹]/g, (digit) => digit.charCodeAt(0) & 15);

$("login").addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = typed("password");
  if (setupCode && [...password].length < 8) return showLogin("كلمة السر أقل من 8 أحرف.");
  if (setupCode && password !== typed("password2")) return showLogin("الكلمتان غير متطابقتين.");
  $("enter").disabled = true;
  try {
    ({ token } = await ask(setupCode ? { code: setupCode, new: password } : { password }));
    $("password").value = $("password2").value = "";
    ($("remember").checked ? localStorage : sessionStorage).setItem(KEY, token);
    if (setupCode) location.replace(location.pathname); // the code is used up
    else start();
  } catch (error) {
    showLogin(explain(error.status));
    $("password").focus();
  }
  $("enter").disabled = false;
});

$("lock").addEventListener("click", () => {
  forget();
  location.reload();
});

/* ---------- loading ---------- */

function start() {
  $("login").hidden = true;
  $("numbers").hidden = false;
  load();
}

let request = 0;
async function load() {
  const mine = (request += 1);
  const days = Number($("period").value);
  $("error").hidden = true;
  $("report").classList.add("waiting");
  try {
    const data = await ask({ token, days });
    if (mine !== request) return; // a later choice is on its way
    answer = { ...data, days };
    $("report").hidden = false;
    draw();
  } catch (error) {
    if (mine !== request) return;
    if (error.status === 401) {
      forget();
      return showLogin("تغيّرت كلمة السر. أدخل الجديدة.");
    }
    $("error").hidden = false;
    $("report").hidden = true;
  }
  $("loading").hidden = true;
  $("report").classList.remove("waiting");
}

for (const item of window.SITE.initiatives) {
  $("initiative").append(el("option", { value: item.id, textContent: item.title }));
}
$("period").addEventListener("change", load);
$("initiative").addEventListener("change", () => answer && draw());
$("retry").addEventListener("click", load);

if (token && !setupCode) start();
else showLogin();
