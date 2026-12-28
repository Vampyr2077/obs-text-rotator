"use strict";

// Проверка без токенов и без операций записи. Node.js 22+.
async function main() {
  const input = process.argv[2];
  if (!input) throw Error("Укажите базовый HTTPS-адрес API.");
  const base = new URL(input);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw Error("Нужен HTTPS-адрес без логина, параметров и фрагмента.");
  }
  const routes = [
    ["POST", "/goal-data", "content-type"],
    ["POST", "/goal-sync", "authorization,content-type"],
    ["GET", "/goal-data/00000000-0000-4000-8000-000000000000", "authorization"]
  ];
  let failed = false;
  for (const [method, route, requested] of routes) {
    const url = base.href.replace(/\/+$/, "") + route;
    const response = await fetch(url, {
      method: "OPTIONS", redirect: "manual", signal: AbortSignal.timeout(10000),
      headers: {
        Origin: "null", "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": requested
      }
    });
    const origin = response.headers.get("access-control-allow-origin");
    const methods = (response.headers.get("access-control-allow-methods") ?? "").toUpperCase().split(/[,\s]+/);
    const headers = (response.headers.get("access-control-allow-headers") ?? "").toLowerCase().split(/[,\s]+/);
    const ok = response.ok && (origin === "*" || origin === "null") &&
      (methods.includes(method) || methods.includes("*")) &&
      requested.split(",").every(header => headers.includes(header) || (header !== "authorization" && headers.includes("*")));
    console.log(method, route, response.status, ok ? "OK" : "Проверьте CORS");
    if (!ok) failed = true;
  }
  if (failed) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.cause?.code || error.name || "Ошибка проверки");
  process.exitCode = 1;
});
