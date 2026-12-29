"use strict";

// Тестовый сервер сборов DonationAlerts. Node.js 20+, без зависимостей.
// Слушает только 127.0.0.1: HTTPS обеспечивает обратный прокси.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { requestGoal, validWidgetToken } = require("../custom-goal/donation-alerts.js");
const { validateGoal } = require("../custom-goal/goal.js");

const MIN_SECONDS = 10;
const MAX_PROFILES = 50;
const MAX_REGISTRATIONS = 4;
const UNCONFIRMED_MS = 60 * 60 * 1000;

const newKey = () => crypto.randomBytes(32).toString("base64url");
const hash = key => crypto.createHash("sha256").update(key).digest("hex");

function fail(status, message) {
  return Object.assign(Error(message), { status });
}

function createApp({ file, fetchGoal, invites = [], now = Date.now, log = console.warn }) {
  const accessTokens = new Map(); // токен виджета -> токен доступа DA
  fetchGoal ??= goal => requestGoal(goal, accessTokens);
  let profiles = new Map();
  try {
    profiles = new Map(Object.entries(JSON.parse(fs.readFileSync(file, "utf8"))));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const schedule = new Map(); // id -> { next, busy, failures }
  let registrations = 0;

  function save() {
    fs.writeFileSync(file + ".tmp", JSON.stringify(Object.fromEntries(profiles)), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  }

  function allowed(request, expected) {
    const key = /^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(request.headers.authorization ?? "")?.[1];
    return Boolean(key && expected) && crypto.timingSafeEqual(Buffer.from(hash(key)), Buffer.from(expected));
  }

  function expire() {
    let changed = false;
    for (const [id, profile] of profiles) {
      if (!profile.deleted && !profile.active && now() - profile.created > UNCONFIRMED_MS) {
        profiles.delete(id);
        changed = true;
      }
    }
    if (changed) save();
  }

  async function fetchChecked(goalId, token) {
    const data = validateGoal(await fetchGoal({ goalId, token }));
    if (String(data.id) !== goalId) throw Error("Другой ID сбора");
    return data;
  }

  async function register(request, { profileId, goalId, token, invite }) {
    if (typeof goalId !== "string" || !/^[1-9]\d{0,19}$/.test(goalId) ||
        typeof token !== "string" || token.length > 512 || !validWidgetToken(token)) {
      throw fail(400, "Проверьте ссылку на виджет");
    }
    expire();
    const check = () => {
      const profile = profiles.get(profileId);
      if (profile && (profile.deleted || !allowed(request, profile.manageHash))) throw fail(403, "Нет доступа");
      // Код нужен только новой полоске: у существующей уже есть ключ управления.
      if (!profile && invites.length && !invites.includes(invite)) throw fail(403, "Неверный код приглашения");
      if (!profile && [...profiles.values()].filter(item => !item.deleted).length >= MAX_PROFILES) {
        throw fail(429, "Достигнут лимит профилей");
      }
      return profile;
    };
    check();
    if (registrations >= MAX_REGISTRATIONS) throw fail(429, "Сервер занят, повторите позже");
    registrations++;
    let data;
    try {
      data = await fetchChecked(goalId, token);
    } catch (error) {
      throw fail(502, error.message);
    } finally {
      registrations--;
    }
    const profile = check(); // состояние могло измениться, пока отвечал DA
    if (profile) {
      // Другой сбор включается только после sync, то есть после «Сохранить».
      if (profile.goalId === goalId) {
        Object.assign(profile, { token, data });
        delete profile.pending;
      } else profile.pending = { goalId, token, data };
      save();
      return { data };
    }
    const readKey = newKey();
    const manageKey = newKey();
    profiles.set(profileId, {
      goalId, token, data, readHash: hash(readKey), manageHash: hash(manageKey),
      active: false, seconds: 5, created: now()
    });
    save();
    return { data, readKey, manageKey };
  }

  function sync(request, { profileId, action, seconds, goalId }) {
    const profile = profiles.get(profileId);
    if (!profile || !allowed(request, profile.manageHash)) throw fail(403, "Нет доступа");
    if (action === "delete") {
      // Остаётся только хэш ключа, чтобы повторный delete тоже был успешным.
      profiles.set(profileId, { deleted: true, manageHash: profile.manageHash });
      schedule.delete(profileId);
    } else if (action === "sync") {
      if (profile.deleted) throw fail(403, "Нет доступа");
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) throw fail(400, "Неверный интервал");
      if (profile.pending && profile.pending.goalId === goalId) {
        Object.assign(profile, profile.pending);
        delete profile.pending;
      } else if (goalId !== undefined && goalId !== profile.goalId) {
        throw fail(409, "Подключите сбор заново");
      }
      Object.assign(profile, { active: true, seconds: Math.max(seconds, MIN_SECONDS) });
      schedule.delete(profileId);
    } else throw fail(400, "Неизвестное действие");
    save();
    return { ok: true };
  }

  async function refresh(id) {
    const profile = profiles.get(id);
    const state = schedule.get(id) ?? { next: 0, failures: 0 };
    schedule.set(id, state);
    if (state.busy || state.next > now()) return;
    state.busy = true;
    const { goalId, token } = profile;
    let wait = Math.max(profile.seconds, MIN_SECONDS) * 1000;
    try {
      const data = await fetchChecked(goalId, token);
      state.failures = 0;
      // Пока шёл запрос, профиль могли удалить или перепривязать.
      if (profiles.get(id) === profile && profile.token === token && profile.goalId === goalId &&
          JSON.stringify(profile.data) !== JSON.stringify(data)) {
        profile.data = data;
        save();
      }
    } catch (error) {
      // Последняя корректная сумма остаётся; при повторных ошибках запросы реже.
      wait = Math.max(wait, Math.min(300000, 5000 * 2 ** Math.min(state.failures++, 6)));
      log("Сбор " + goalId + ": " + error.message);
    } finally {
      state.busy = false;
      state.next = now() + wait;
    }
  }

  function tick() {
    expire();
    return Promise.all([...profiles].filter(([, profile]) => profile.active).map(([id]) =>
      refresh(id).catch(error => log("Ошибка обновления: " + error.message))));
  }

  async function readBody(request) {
    let text = "";
    for await (const chunk of request) {
      text += chunk;
      if (text.length > 4096) throw fail(413, "Слишком большой запрос");
    }
    let body;
    try { body = JSON.parse(text); } catch { throw fail(400, "Нужен JSON"); }
    if (!/^[A-Za-z0-9-]{1,64}$/.test(body?.profileId)) throw fail(400, "Неверный ID профиля");
    return body;
  }

  async function handle(request, response) {
    const headers = {
      "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8"
    };
    const send = (status, body) => response.writeHead(status, headers).end(body && JSON.stringify(body));
    try {
      if (request.method === "OPTIONS") {
        headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
        headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        return send(204);
      }
      const read = request.method === "GET" && /^\/goal-data\/([A-Za-z0-9-]{1,64})$/.exec(request.url);
      if (read) {
        const profile = profiles.get(read[1]);
        if (!profile || profile.deleted || !allowed(request, profile.readHash)) throw fail(401, "Нет доступа");
        return send(200, { data: profile.data });
      }
      if (request.method === "POST" && request.url === "/goal-data") {
        return send(200, await register(request, await readBody(request)));
      }
      if (request.method === "POST" && request.url === "/goal-sync") {
        return send(200, sync(request, await readBody(request)));
      }
      throw fail(404, "Нет такого маршрута");
    } catch (error) {
      if (!error.status) log("Внутренняя ошибка: " + error.message);
      send(error.status ?? 500, { error: error.status ? error.message : "Ошибка сервера" });
    }
  }

  return { handle, tick };
}

if (require.main === module) {
  const directory = process.env.STATE_DIRECTORY || path.join(__dirname, "state");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const invites = (process.env.INVITE_CODES ?? "").split(",").map(code => code.trim()).filter(Boolean);
  const app = createApp({ file: path.join(directory, "profiles.json"), invites });
  const port = Number(process.env.PORT) || 38742;
  http.createServer(app.handle).listen(port, "127.0.0.1", () => console.log("DA API: 127.0.0.1:" + port));
  setInterval(app.tick, 1000);
}

module.exports = { createApp };
