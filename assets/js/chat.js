"use strict";

const params = new URLSearchParams(location.search);
const demo = params.has("demo");
if (demo) document.documentElement.style.colorScheme = "dark"; // иначе iframe в редакторе белый
let settings = RotatorConfig.defaults();
let channel = "";
let socket;
const chat = document.getElementById("chat");

// Позиции смайлов Twitch считаются в символах Unicode, а не в UTF-16.
function body(text, emotes) {
  const chars = Array.from(text), spots = [], out = [];
  for (const part of (emotes || "").split("/").filter(Boolean)) {
    const [id, ranges] = part.split(":");
    for (const range of ranges.split(",")) spots.push([...range.split("-").map(Number), id]);
  }
  let at = 0;
  for (const [from, to, id] of spots.sort((a, b) => a[0] - b[0])) {
    out.push(chars.slice(at, from).join(""));
    const img = new Image();
    img.src = "https://static-cdn.jtvnw.net/emoticons/v2/" + encodeURIComponent(id) + "/default/dark/2.0";
    img.alt = chars.slice(from, to + 1).join("");
    out.push(img);
    at = to + 1;
  }
  out.push(chars.slice(at).join(""));
  return out;
}

const avatarCache = new Map();

function badgeFlags(tags) {
  const badges = Object.fromEntries((tags.badges || "").split(",").filter(Boolean).map(item => {
    const [name, version] = item.split("/");
    return [name, version || "1"];
  }));
  return {
    broadcaster: Boolean(badges.broadcaster),
    moderator: Boolean(badges.moderator),
    vip: Boolean(badges.vip),
    subscriber: Boolean(badges.subscriber || badges.founder),
    founder: Boolean(badges.founder),
    // Keep the subscriber tenure available for future styling / tooltips.
    months: Number((tags["badge-info"] || "").match(/(?:^|,)subscriber\/(\d+)/)?.[1] || 0)
  };
}

function makeAvatar(login, displayName) {
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  const fallback = document.createElement("span");
  fallback.className = "avatar-fallback";
  fallback.textContent = Array.from(displayName || login || "?")[0].toUpperCase();
  avatar.append(fallback);

  // Anonymous Twitch IRC does not include profile images. Resolve them through
  // a public avatar proxy; if unavailable, the decorative initials remain.
  const key = (login || "").toLowerCase();
  if (key && avatarCache.get(key) !== false) {
    const img = document.createElement("img");
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.src = "https://unavatar.io/twitch/" + encodeURIComponent(key);
    img.addEventListener("load", () => {
      avatar.classList.add("has-image");
      avatarCache.set(key, true);
    }, { once: true });
    img.addEventListener("error", () => {
      avatarCache.set(key, false);
      img.remove();
    }, { once: true });
    avatar.append(img);
  }
  return avatar;
}

// Значки нарисованы в SVG: символы вроде ♛ и ⚔ выглядят по-разному на разных системах.
const ICONS = {
  broadcaster: '<path d="M2 7l5 5 5-9 5 9 5-5-2 12H4zM4 21h16v2H4z"/>',
  moderator: '<g id="s"><path d="M3 2l4 1 11 12-2 2L4 6zM14 19l6-6 1.5 1.5-2 2 3 3-2.5 2.5-3-3-1.5 1.5z"/></g><use href="#s" transform="matrix(-1 0 0 1 24 0)"/>',
  vip: '<path d="M7 3h10l5 6-10 13L2 9zM4.5 9H9l3 9 3-9h4.5L16 5H8z" fill-rule="evenodd"/>',
  subscriber: '<path d="M12 2c3 5 9 7 9 12a4.5 4.5 0 0 1-8 3l2 5H9l2-5a4.5 4.5 0 0 1-8-3c0-5 6-7 9-12z"/>',
  viewer: '<path d="M3 8h14v3a7 7 0 0 1-14 0zM17 9h2a3 3 0 0 1 0 6h-3v-2h3a1 1 0 0 0 0-2h-2zM2 20h16v2H2zM7 2h2v4H7zM11 2h2v4h-2z"/>'
};
const LABELS = { broadcaster: "Владелец канала", moderator: "Модератор", vip: "VIP", subscriber: "Подписчик", viewer: "Зритель" };
const WING = '<path d="M29 4C18 0 6 4 1 16c5-3 8-2 9 2 3-4 7-4 8 1 3-4 7-3 11 1z"/>';

function svg(className, box, content) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  node.setAttribute("class", className);
  node.setAttribute("viewBox", box);
  node.innerHTML = content; // только константы из этого файла
  return node;
}

function makeRoleMark(role) {
  const mark = document.createElement("span");
  mark.className = "role-mark";
  mark.title = LABELS[role];
  mark.append(svg("", "0 0 24 24", ICONS[role]));
  return mark;
}

function add(tags, login, text) {
  const action = text.match(/^\x01ACTION (.*)\x01$/);
  if (action) text = action[1];
  const flags = badgeFlags(tags);
  const el = document.createElement("div");
  const primaryRole = flags.broadcaster ? "broadcaster" : flags.moderator ? "moderator" : flags.vip ? "vip" : flags.subscriber ? "subscriber" : "viewer";
  const tone = [...(login || "")].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) % 9973, 0) % 5;
  el.className = "msg " + primaryRole + " tone" + tone;
  el.dataset.id = tags.id || "";
  el.dataset.user = login;
  el.dataset.roles = Object.entries(flags).filter(([key, value]) => ["broadcaster", "moderator", "vip", "subscriber", "founder"].includes(key) && value).map(([key]) => key).join(" ");

  const identity = document.createElement("div");
  identity.className = "identity";
  const header = document.createElement("div");
  header.className = "name";
  const display = document.createElement("span");
  display.className = "display-name";
  display.textContent = tags["display-name"] || login;
  // Все значки роли перед ником; темы без них прячут .badges.
  const badges = document.createElement("span");
  badges.className = "badges";
  for (const role of ["broadcaster", "moderator", "vip", "subscriber"].filter(name => flags[name])) {
    const badge = document.createElement("span");
    badge.className = "badge " + role;
    badge.title = LABELS[role];
    badge.append(svg("", "0 0 24 24", ICONS[role]));
    badges.append(badge);
  }
  header.append(badges, display);

  identity.append(header);

  const message = document.createElement("div");
  message.className = "text";
  const content = document.createElement("span");
  content.className = "content";
  content.append(...withExtraEmotes(body(text, tags.emotes)));
  message.append(content);
  el.append(identity, message, makeRoleMark(primaryRole));
  if (flags.broadcaster) el.append(svg("wing l", "0 0 30 26", WING), svg("wing r", "0 0 30 26", WING));
  chat.append(el);
  while (chat.children.length > settings.chatMax) chat.firstChild.remove();
  if (settings.chatFade > 0 && !demo) setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 600); }, settings.chatFade * 1000);
}

function handle(line) {
  const m = line.match(/^(?:@(\S+) )?(?::(\S+) )?(\S+)(?: #\S+)?(?: :(.*))?$/);
  if (!m) return;
  const [, rawTags = "", prefix = "", command, text = ""] = m;
  const tags = Object.fromEntries(rawTags.split(";").map(t => {
    const i = t.indexOf("=");
    return [t.slice(0, i), t.slice(i + 1).replace(/\\s/g, " ")];
  }));
  if (tags["room-id"]) loadEmotes(tags["room-id"]);
  const remove = test => [...chat.children].filter(test).forEach(el => el.remove());
  if (command === "PRIVMSG") add(tags, prefix.split("!")[0], text);
  else if (command === "CLEARMSG") remove(el => el.dataset.id === tags["target-msg-id"]);
  else if (command === "CLEARCHAT") remove(el => !text || el.dataset.user === text);
}

let delay = 1000;
let retry;
function connect() {
  clearTimeout(retry);
  if (socket) { socket.onclose = null; socket.close(); socket = null; }
  if (!channel) return;
  socket = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
  const ws = socket;
  ws.onopen = () => {
    ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
    ws.send("NICK justinfan" + Math.floor(Math.random() * 80000 + 1000)); // анонимный вход, токен не нужен
    ws.send("JOIN #" + channel);
    delay = 1000;
  };
  ws.onmessage = event => {
    for (const line of event.data.split("\r\n")) {
      if (line.startsWith("PING")) ws.send("PONG :tmi.twitch.tv");
      else if (line.startsWith(":tmi.twitch.tv RECONNECT")) ws.close();
      else if (line) handle(line);
    }
  };
  ws.onclose = () => { retry = setTimeout(connect, delay); delay = Math.min(delay * 2, 30000); };
}

// Параметры адреса (?channel=, ?max=, ?fade=, ?size=) важнее сохранённых настроек.
function apply(config) {
  const keys = { theme: "chatTheme", channel: "chatChannel", max: "chatMax", fade: "chatFade", size: "chatSize",
    font: "chatFont", radius: "chatRadius", opacity: "chatOpacity", season: "chatSeason", bg: "chatBackgroundColor", accent: "chatAccentColor", color: "chatTextColor" };
  const merged = { ...config };
  for (const [name, key] of Object.entries(keys)) {
    if (params.has(name)) merged[key] = typeof config[key] === "number" ? Number(params.get(name)) : params.get(name);
  }
  try { settings = RotatorConfig.normalize(merged); } catch { return; }
  const theme = "assets/themes/" + settings.chatTheme + ".css";
  const link = document.getElementById("theme");
  if (link.getAttribute("href") !== theme) link.setAttribute("href", theme);
  // Свой CSS идёт после темы и поэтому перекрывает её.
  document.getElementById("custom").textContent = settings.chatCss;
  const style = document.documentElement.style;
  style.setProperty("--size", settings.chatSize + "px");
  // Пока значение стандартное, у темы остаётся своя палитра.
  const defaults = RotatorConfig.defaults();
  const vars = { "--bg": ["chatBackgroundColor", ""], "--accent": ["chatAccentColor", ""], "--ivory": ["chatTextColor", ""],
    "--radius": ["chatRadius", "px"], "--opacity": ["chatOpacity", "%"] };
  for (const [name, [key, unit]] of Object.entries(vars)) {
    if (settings[key] === defaults[key]) style.removeProperty(name);
    else style.setProperty(name, settings[key] + unit);
  }
  const font = settings.chatFont;
  document.getElementById("font").textContent = font
    ? '@font-face{font-family:ChatFont;src:url("data/fonts/' + encodeURIComponent(font) + '")}' : "";
  if (font) style.setProperty("--chat-font", "ChatFont");
  else style.removeProperty("--chat-font");
  const season = document.getElementById("season");
  if (season.dataset.season !== settings.chatSeason) {
    season.style.setProperty("--season-fall", innerHeight + 24 + "px");
    paintSeason(season, season.firstElementChild, settings.chatSeason);
  }
  while (chat.children.length > settings.chatMax) chat.firstChild.remove();
  if (!demo && settings.chatChannel !== channel) {
    channel = settings.chatChannel;
    chat.replaceChildren();
    connect();
  }
}

async function refresh() {
  try {
    const response = await fetch("data/config.json", { cache: "no-store" });
    if (response.ok) apply(RotatorConfig.normalize(await response.json()));
  } catch {
    // Остаёмся на последних настройках.
  }
  setTimeout(refresh, 3000);
}

if (demo) window.addEventListener("message", event => {
  if (event.source === parent && typeof event.data?.chatCss === "string") apply({ ...settings, chatCss: event.data.chatCss });
});
apply(settings);
if (demo) {
  add({ "display-name": "Vampyr", badges: "broadcaster/1,subscriber/12" }, "vampyr", "Дело открыто. Добро пожаловать!");
  add({ "display-name": "Инспектор", badges: "moderator/1,subscriber/6" }, "mod", "Улики собраны 🔍");
  add({ "display-name": "Lady_Violet", badges: "vip/1,subscriber/3" }, "lady_violet", "Вечер обещает быть интересным.");
  add({ "display-name": "viewer_221b" }, "viewer", "Привет! Отличный стрим");
} else refresh();
