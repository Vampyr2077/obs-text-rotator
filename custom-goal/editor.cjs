"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { requestGoal, DA_EDITOR, validWidgetToken } = require("./donation-alerts.js");
const { validateGoal } = require("./goal.js");
const { randomUUID } = require("node:crypto");
const address = new URL(DA_EDITOR);
const root = path.resolve(__dirname, "..");
const jobs = new Map();
const tokens = new Map();

async function saveGoal(goalId, data, job) {
  const folder = path.join(root, "data", "goals");
  await fs.mkdir(folder, { recursive: true });
  const temporary = path.join(folder, randomUUID() + ".tmp");
  try {
    await fs.writeFile(temporary, JSON.stringify({ data }, null, 2), { flag: "wx" });
    if (!job || jobs.get(goalId) === job) {
      await fs.rename(temporary, path.join(folder, goalId + ".json"));
    }
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

function scheduleGoal(goalId, seconds) {
  const job = { seconds };
  jobs.set(goalId, job);
  async function poll() {
    try {
      const data = validateGoal(await requestGoal({ goalId, token: tokens.get(goalId) }));
      if (jobs.get(goalId) !== job) return;
      const target = path.join(root, "data", "goals", goalId + ".json");
      const previous = await fs.readFile(target, "utf8").catch(() => "");
      if (previous !== JSON.stringify({ data }, null, 2)) await saveGoal(goalId, data, job);
    } catch {
      console.warn("Не удалось обновить сбор " + goalId + ". Повторим через " + seconds + " сек.");
    } finally {
      if (jobs.get(goalId) === job) job.timer = setTimeout(poll, seconds * 1000);
    }
  }
  job.timer = setTimeout(poll, seconds * 1000);
}

async function syncGoals({ links, removed }) {
  const config = JSON.parse(await fs.readFile(path.join(root, "data", "config.json"), "utf8"));
  const profiles = config.barProfiles ?? [];
  const intervals = new Map();
  for (const profile of profiles) {
    const id = profile.goalId;
    if (!/^[1-9]\d*$/.test(id) || profile.file !== "data/goals/" + id + ".json") continue;
    const seconds = profile.style?.barSyncSeconds ?? 5;
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400) continue;
    intervals.set(id, Math.min(intervals.get(id) ?? seconds, seconds));
  }
  for (const { goalId, token } of links) {
    if (intervals.has(goalId) && typeof token === "string" && validWidgetToken(token)) tokens.set(goalId, token);
  }
  for (const [id, job] of jobs) {
    if (intervals.get(id) === job.seconds) continue;
    clearTimeout(job.timer);
    jobs.delete(id);
    if (!intervals.has(id)) tokens.delete(id);
  }
  for (const [id, seconds] of intervals) {
    if (tokens.has(id) && !jobs.has(id)) scheduleGoal(id, seconds);
  }
  const warnings = [];
  for (const { number, id } of removed) {
    if (!Number.isSafeInteger(number) || number < 1 || typeof id !== "string" || !/^[a-z0-9-]+$/.test(id)) continue;
    if (profiles.some(profile => profile.number === number || profile.id === id)) continue;
    const filename = "goal-" + number + ".html";
    const target = path.join(root, filename);
    try {
      const html = await fs.readFile(target, "utf8");
      if (!html.includes('data-profile="' + id + '"') || !html.includes('src="custom-goal/overlay.js')) {
        warnings.push("Файл " + filename + " принадлежит другому профилю.");
        continue;
      }
      await fs.unlink(target);
    } catch (error) {
      if (error.code !== "ENOENT") warnings.push("Не удалось удалить " + filename + ".");
    }
  }
  return { warning: warnings.join(" ") };
}

async function handle(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== address.host) return res.writeHead(403).end();
  if (req.method === "GET" && req.url === "/project-path") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.end(path.join(root, "data"));
  }
  if (req.method === "POST" && ["/goal-data", "/goal-sync"].includes(req.url)) {
    if (req.headers.origin !== DA_EDITOR || req.headers["content-type"] !== "application/json") {
      return res.writeHead(403).end();
    }
    let text = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 8192) return res.writeHead(413).end();
    }
    const payload = JSON.parse(text);
    if (req.url === "/goal-sync") {
      res.setHeader("Content-Type", "application/json");
      try {
        return res.end(JSON.stringify(await syncGoals(payload)));
      } catch {
        return res.writeHead(500).end(JSON.stringify({ error: "Не удалось обновить синхронизацию с DA." }));
      }
    }
    const { goalId, token } = payload;
    if (typeof goalId !== "string" || !/^[1-9]\d*$/.test(goalId) || typeof token !== "string" || !validWidgetToken(token)) {
      return res.writeHead(400).end();
    }
    res.setHeader("Content-Type", "application/json");
    try {
      const data = validateGoal(await requestGoal({ goalId, token }));
      await saveGoal(goalId, data);
      if (jobs.has(goalId)) tokens.set(goalId, token);
      res.end(JSON.stringify({ data }));
    } catch (error) {
      const message = error.code ? "Не удалось записать JSON в data/goals." :
        /^(Авторизация|Чтение сбора) — /.test(error.message) ? error.message :
        "Не удалось получить данные сбора. Проверьте токен и ID.";
      res.writeHead(502).end(JSON.stringify({ error: message }));
    }
    return;
  }
  const file = decodeURIComponent(req.url.split("?")[0]);
  if (req.method !== "GET" || !/^\/(settings\.html|assets\/(js|css)\/[\w-]+\.(js|css)|custom-goal\/(goal|preview|donation-alerts)\.js|data\/goals\/[1-9]\d*\.json)$/.test(file)) {
    return res.writeHead(404).end();
  }
  const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
  const content = await fs.readFile(path.join(root, file));
  res.setHeader("Content-Type", types[path.extname(file)] + "; charset=utf-8");
  res.end(content);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => res.writeHead(400).end());
});
server.on("error", error => {
  if (error.code === "EADDRINUSE" && process.argv.includes("--open")) {
    require("node:child_process").execFile("explorer.exe", [DA_EDITOR + "/settings.html"]);
  } else console.error(error.message);
});
server.listen(Number(address.port), address.hostname, () => {
  console.log(DA_EDITOR + "/settings.html");
  if (process.argv.includes("--open") && process.platform === "win32") {
    require("node:child_process").execFile("explorer.exe", [DA_EDITOR + "/settings.html"]);
  }
});
