"use strict";

const DA_ORIGIN = "https://www.donationalerts.com";

async function requestGoal({ goalId, token }, cache = new Map()) {
  async function get(stage, path, headers = {}) {
    let response;
    try {
      response = await fetch(DA_ORIGIN + "/api/v1/" + path, {
        headers, credentials: "omit", cache: "no-store", redirect: "error",
        referrerPolicy: "no-referrer", signal: AbortSignal.timeout(12000)
      });
    } catch (error) {
      const reason = error.name === "TimeoutError"
        ? "DA не ответил за 12 секунд."
        : "Сервер не смог связаться с DonationAlerts.";
      throw Error(stage + " — " + reason);
    }
    if (!response.ok) {
      throw Object.assign(Error(stage + " — HTTP " + response.status + "."), { daStatus: response.status });
    }
    try {
      return (await response.json()).data;
    } catch {
      throw Error(stage + " — ответ DA не удалось прочитать как JSON.");
    }
  }
  async function authorize() {
    const auth = await get("Авторизация", "token/widget?" + new URLSearchParams({ token }));
    if (!auth?.token) throw Error("DonationAlerts не выдал токен доступа.");
    cache.set(token, auth.token);
    return auth.token;
  }
  const read = bearer => get("Чтение сбора", "donationgoal/" + goalId, { Authorization: "Bearer " + bearer });
  const cached = cache.get(token);
  const goal = await read(cached ?? await authorize()).catch(async error => {
    if (!cached || ![401, 403].includes(error.daStatus)) throw error;
    cache.delete(token); // сохранённый токен доступа устарел
    return read(await authorize());
  });
  if (String(goal?.id) !== goalId) throw Error("DonationAlerts вернул другой ID сбора.");
  return {
    id: goal.id, title: goal.title, currency: goal.currency,
    raised_amount: goal.raised_amount, goal_amount: goal.goal_amount,
    start_amount: goal.start_amount, is_active: goal.is_active,
    started_at: goal.started_at, expires_at: goal.expires_at,
    started_at_ts: goal.started_at_ts, expires_at_ts: goal.expires_at_ts
  };
}

function validWidgetToken(token) {
  return Boolean(token) && !/[\s?&]/.test(token) && !token.startsWith("token=");
}

const DA_EDITOR = "http://127.0.0.1:38741";

function parseWidgetUrl(value) {
  const url = new URL(value.trim());
  const match = url.pathname.match(/^\/widget\/goal\/([1-9]\d*)\/?$/);
  const token = url.searchParams.get("token");
  if (url.origin !== DA_ORIGIN || url.username || url.password || !match ||
      url.searchParams.getAll("token").length !== 1 || !validWidgetToken(token)) {
    throw Error("Некорректная ссылка на виджет сбора.");
  }
  return { goalId: match[1], token };
}

async function postGoalRequest(path, payload, manageKey) {
  if (!DA_API_BASE && location.origin !== DA_EDITOR) throw Error("Откройте редактор через локальный сервер DA.");
  const endpoint = goalApiUrl(path);
  const headers = { "Content-Type": "application/json" };
  if (manageKey) headers.Authorization = "Bearer " + manageKey;
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST", headers, credentials: "omit",
      body: JSON.stringify(payload), signal: AbortSignal.timeout(28000),
      redirect: "error", cache: "no-store", referrerPolicy: "no-referrer"
    });
  } catch {
    throw Error(DA_API_BASE ? "Сервер DA недоступен. Проверьте адрес и подключение."
      : "Запустите «Открыть редактор DA.cmd» и повторите запрос в открывшемся редакторе.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw Error(!DA_API_BASE && result?.error ? result.error : "Ошибка сервера DA · HTTP " + response.status);
  if (!result) throw Error("Сервер DA вернул некорректный ответ.");
  return result;
}

async function getWidgetGoal(token, goalId) {
  if (!/^[1-9]\d*$/.test(goalId)) throw Error("Введите ID сбора.");
  if (!validWidgetToken(token)) throw Error("Проверьте ссылку на виджет сбора.");
  return (await postGoalRequest("/goal-data", { goalId, token })).data;
}

function goalKeyName(profileId) {
  return "da-management:" + goalApiUrl("") + ":" + profileId;
}

async function getManagementKey(profileId) {
  const key = await storedEntry(goalKeyName(profileId));
  if (!key) throw Error("Нет ключа управления. Откройте редактор в браузере, где создана полоска.");
  return key;
}

async function connectRemoteGoal(profile, link) {
  const key = profile.readKey ? await getManagementKey(profile.id) : undefined;
  const result = await postGoalRequest("/goal-data", {
    profileId: profile.id, goalId: link.goalId, token: link.token, invite: DA_ACCESS_CODE
  }, key);
  const data = validateGoal(result.data);
  if (String(data.id) !== link.goalId) throw Error("Сервер вернул другой сбор.");
  const readKey = result.readKey ?? profile.readKey;
  const manageKey = result.manageKey ?? key;
  const valid = value => typeof value === "string" && /^[A-Za-z0-9_-]{43,128}$/.test(value);
  if (!valid(readKey) || !valid(manageKey) || readKey === manageKey) {
    throw Error("Сервер не выдал два независимых ключа доступа.");
  }
  await storedEntry(goalKeyName(profile.id), manageKey);
  return { data, readKey };
}

async function syncRemoteGoal(profile, remove = false) {
  const key = await getManagementKey(profile.id);
  const payload = remove
    ? { profileId: profile.id, action: "delete" }
    : { profileId: profile.id, action: "sync", seconds: profile.style.barSyncSeconds, goalId: profile.goalId };
  const result = await postGoalRequest("/goal-sync", payload, key);
  if (result.ok !== true) throw Error("Сервер не подтвердил изменение полоски.");
  if (remove) await storedEntry(goalKeyName(profile.id), null);
}

if (typeof module !== "undefined") module.exports = { requestGoal, DA_EDITOR, validWidgetToken };
