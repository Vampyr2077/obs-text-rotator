"use strict";

let previewGoal;
let readProfileGoal;
// Подтверждённые сервером удаления: их ключи уже стёрты, повторять запрос нельзя.
const deletedGoals = new Set();

function readGoalLink(input) {
  input.setCustomValidity("");
  if (!input.value.trim() && !input.required) return { goalId: "", url: "" };
  try {
    const url = input.value.trim();
    return { ...parseWidgetUrl(url), url };
  } catch {
    input.setCustomValidity("Вставьте полную ссылку на виджет сбора DonationAlerts с токеном.");
    input.reportValidity();
    return null;
  }
}

function goalDataPath(goalId) {
  return DA_API_BASE ? "" : "data/goals/" + goalId + ".json";
}

async function fetchGoalData(link, profile) {
  if (DA_API_BASE) return connectRemoteGoal(profile, link);
  return { data: validateGoal(await getWidgetGoal(link.token, link.goalId)), readKey: "" };
}

function rememberGoalLink(profile, link) {
  if (DA_API_BASE) return;
  const key = "rotator-da-link-" + profile.id + "-" + profile.goalId;
  try {
    if (link.url) sessionStorage.setItem(key, link.url);
    else sessionStorage.removeItem(key);
  } catch {
    $("goalConnectionStatus").textContent = "Браузер не смог запомнить ссылку.";
  }
}

async function syncSavedGoals(config, removed = [], previous, retry = false) {
  if (DA_API_BASE) {
    const active = new Set(config.barProfiles.filter(profile => profile.readKey).map(profile => profile.id));
    const deleted = new Set(removed.filter(profile => profile.remote).map(profile => profile.id));
    for (const profile of previous?.barProfiles ?? []) {
      if (profile.readKey && !active.has(profile.id)) deleted.add(profile.id);
    }
    const errors = [];
    for (const profile of config.barProfiles) {
      const before = previous?.barProfiles.find(item => item.id === profile.id);
      if (profile.readKey && (retry || before?.readKey !== profile.readKey || before.goalId !== profile.goalId ||
          before.style.barSyncSeconds !== profile.style.barSyncSeconds)) {
        await syncRemoteGoal(profile).catch(error => errors.push(error.message));
      }
    }
    for (const id of deleted) {
      if (active.has(id) || deletedGoals.has(id)) continue;
      await syncRemoteGoal({ id }, true).then(() => deletedGoals.add(id), error => errors.push(error.message));
    }
    if (errors.length) throw Error([...new Set(errors)].join(" "));
    return;
  }
  if (!DA_API_BASE && location.origin !== DA_EDITOR) {
    if (removed.length) throw Error("Откройте редактор через «Открыть редактор DA.cmd» для удаления HTML.");
    return;
  }
  const links = [];
  for (const profile of config.barProfiles) {
    const url = sessionStorage.getItem("rotator-da-link-" + profile.id + "-" + profile.goalId);
    if (url) links.push(parseWidgetUrl(url));
  }
  const result = await postGoalRequest("/goal-sync", { links, removed });
  return result.warning;
}

function loadGoalLink(profile) {
  const input = $("goalWidgetUrl");
  input.setCustomValidity("");
  input.value = "";
  if (!DA_API_BASE) {
    try {
      input.value = sessionStorage.getItem("rotator-da-link-" + profile.id + "-" + profile.goalId) || "";
    } catch {}
  }
  $("goalId").textContent = profile.goalId ? "ID сбора · " + profile.goalId : "";
}

$("goalWidgetUrl").oninput = () => $("goalWidgetUrl").setCustomValidity("");
$("goalWidgetUrl").onchange = () => {
  const link = readGoalLink($("goalWidgetUrl"));
  if (!link) return;
  const profile = activeProfile();
  if (DA_API_BASE) {
    $("fetchGoalStatus").textContent = "";
    return;
  }
  rememberGoalLink(profile, { url: "" });
  if (profile.goalId !== link.goalId) {
    profile.file = "";
    readProfileGoal(profile);
  }
  profile.goalId = link.goalId;
  rememberGoalLink(profile, link);
  $("goalId").textContent = link.goalId ? "ID сбора · " + link.goalId : "";
  $("fetchGoalStatus").textContent = "";
  updateStatus();
};

{
  const status = document.getElementById("goalStatus");
  const button = $("fetchGoal");
  const fetchStatus = $("fetchGoalStatus");
  if (!DA_API_BASE && location.origin !== DA_EDITOR) {
    button.disabled = true;
    $("goalConnectionStatus").textContent = "Для получения данных запустите «Открыть редактор DA.cmd».";
  }

  const amount = $("goalAmount");
  const slider = $("barPercent");
  const sample = $("barSample");
  function update() {
    if (!amount.validity.valid || !previewGoal) return;
    sample.value = "goal";
    slider.value = amount.valueAsNumber / previewGoal.goal_amount * 100;
    if (!$("bar").hidden) refreshBar(true);
  }

  function reset() {
    amount.value = previewGoal.raised_amount;
    update();
  }

  let request = 0;
  button.onclick = async () => {
    const profile = activeProfile();
    const link = readGoalLink($("goalWidgetUrl"));
    if (!link) return;
    const { goalId } = link;
    if (!goalId && !(DA_API_BASE && profile.readKey)) {
      fetchStatus.textContent = "Вставьте ссылку на виджет сбора.";
      return;
    }
    const current = ++request;
    button.disabled = true;
    fetchStatus.textContent = "Получаю данные…";
    try {
      const result = goalId ? await fetchGoalData(link, profile) : { data: await loadProfileGoal(profile) };
      if (current !== request || activeProfile() !== profile) return;
      if (goalId) {
        profile.goalId = goalId;
        profile.readKey = result.readKey;
        profile.file = goalDataPath(goalId);
        $("goalId").textContent = "ID сбора · " + goalId;
        if (DA_API_BASE) $("goalWidgetUrl").value = "";
      }
      showGoal(result.data);
      updateStatus();
      fetchStatus.textContent = "Данные получены. Нажмите «Сохранить» для OBS.";
      if (!DA_API_BASE && saved.barProfiles.some(item => item.id === profile.id && item.file === profile.file)) {
        await syncSavedGoals(saved);
      }
    } catch (error) {
      if (current === request && activeProfile() === profile) {
        fetchStatus.textContent = error.message;
      }
    } finally {
      if (current === request) button.disabled = false;
    }
  };
  function showGoal(goal) {
    previewGoal = goal;
    sample.querySelector('[value="goal"]').hidden = false;
    $("goalCurrency").textContent = goal.currency;
    $("goalControls").hidden = false;
    status.textContent = goal.title + " · Цель — " + goal.goal_amount.toLocaleString("ru-RU") + " " + goal.currency;
    reset();
  }

  async function read(source) {
    const current = ++request;
    try {
      const local = !DA_API_BASE && location.protocol === "file:" &&
        source.file.startsWith("data/goals/") && project?.goals;
      const goal = local
        ? await loadGoal(await (await project.goals.getFileHandle(source.file.split("/").pop())).getFile())
        : await loadProfileGoal(source);
      if (current === request && activeProfile() === source) showGoal(goal);
    } catch {
      if (current === request && activeProfile() === source) status.textContent = DA_API_BASE
        ? "Не удалось получить данные с сервера. Проверьте подключение и ключ чтения."
        : "Нажмите «Получить данные» для загрузки сбора.";
    }
  }

  amount.oninput = update;
  $("goalReset").onclick = reset;
  readProfileGoal = (profile, goal) => {
    request++;
    button.disabled = !DA_API_BASE && location.origin !== DA_EDITOR;
    if (!profile) {
      previewGoal = null;
      return;
    }
    if (goal) {
      showGoal(goal);
      return;
    }
    previewGoal = null;
    sample.querySelector('[value="goal"]').hidden = true;
    sample.value = "short";
    slider.value = 62;
    $("goalControls").hidden = true;
    const connected = DA_API_BASE ? profile.readKey : profile.file;
    status.textContent = connected ? "Загружаю данные сбора…" : "Вставьте ссылку и нажмите «Получить данные».";
    if (!$("bar").hidden) refreshBar(true);
    if (connected) read(profile);
  };
}
