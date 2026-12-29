"use strict";

const $ = id => document.getElementById(id);
const controls = [...document.querySelectorAll("[data-key]")];
const field = key => controls.find(input => input.dataset.key === key);
const permission = { mode: "readwrite" };
let project;
let remembered;
let saved = RotatorConfig.defaults();
let draft = structuredClone(saved);
let selected = 0;
let busy = false;
let pendingGoalSync = false;
let goalSyncBaseline;
let recovery = false;
let selectedPresetId = "";
let resources = [];
const removals = new Map();
let fontFiles = new Map();
let iconURLs = new Map();
window.rotatorIconURLs = iconURLs;

const preview = new Rotator($("preview"), item => {
  const index = draft.items.indexOf(item);
  $("position").textContent = index < 0 ? "Нет надписей" : (index + 1) + " / " + draft.items.length;
  $("play").classList.toggle("playing", preview.playing);
  $("play").setAttribute("aria-label", preview.playing ? "Пауза" : "Запустить ротацию");
  showWarning();
});

const musicTransition = new MusicTransition($("musicPreview"));

function showWarning() {
  $("warning").textContent = $("preview").dataset.clipped === "true"
    ? `Текст выходит за границы ${draft.width} × ${draft.height}. Уменьшите шрифт или сократите надпись.` : "";
}
document.addEventListener("rotatorfont", showWarning);
document.addEventListener("rotatorfont", updateMusicPreviewFont);
document.addEventListener("rotatorfonterror", event => {
  $("warning").textContent = `Не удалось загрузить шрифт «${event.detail.name}». Проверьте файл в data/fonts.`;
});

function message(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

function dirty() {
  return pendingGoalSync || removals.size > 0 || JSON.stringify(saved) !== JSON.stringify(draft);
}

function syncBackgroundControls() {
  const seasonal = draft.seasonProfile !== "none";
  const custom = !seasonal || draft.seasonBackgroundCustom;
  const seasonNames = { winter: "зимний", spring: "весенний", summer: "летний", autumn: "осенний" };
  field("seasonBackgroundCustom").checked = draft.seasonBackgroundCustom;
  $("seasonBackgroundOverride").hidden = !seasonal;
  $("seasonBackgroundNote").hidden = !seasonal || custom;
  $("seasonBackgroundNote").textContent = `Используется фон ${seasonNames[draft.seasonProfile] || "сезонного"} профиля. Включите настройку, чтобы изменить его.`;
  $("backgroundTypeRow").hidden = !custom;
  const type = draft.backgroundType;
  $("backgroundSettings").hidden = !custom || type === "none";
  for (const group of document.querySelectorAll("[data-background]")) group.hidden = !custom || group.dataset.background !== type;
  const opacity = $("backgroundAlpha");
  opacity.value = draft.backgroundOpacity;
  opacity.disabled = !custom || type === "none";
  opacity.nextElementSibling.textContent = draft.backgroundOpacity + "%";
  field("backgroundOpacity").value = draft.backgroundOpacity;
}

function syncRangeOutputs() {
  const suffix = { gradientAngle: "°", glassShine: "%", glassBorder: "%", fadeWidth: "%", backgroundOpacity: "%", idleMotionSpeed: "%", idleMotionIntensity: "%" };
  for (const input of controls) {
    if (input.type !== "range") continue;
    const output = input.nextElementSibling;
    if (output?.tagName === "OUTPUT") output.textContent = input.value + (suffix[input.dataset.key] || "");
  }
}

function updateStatus() {
  const changed = dirty();
  $("undo").disabled = !changed || busy;
  $("save").disabled = busy || !project || (!changed && !recovery);
  $("save").title = project ? "" : "Сначала подключите папку data";
  $("scan").disabled = busy || !project;
  $("pendingResources").hidden = !removals.size;
  $("pendingResources").textContent = removals.size ? "К удалению при сохранении — " + [...removals.keys()].join(", ") : "";
  if (recovery) message("Не удалось прочитать config.json. Восстановите копию или сохраните текущие настройки.", true);
  else if (removals.size) message("Файлов к удалению при сохранении · " + removals.size);
  else if (changed) message(project ? "Есть несохранённые изменения" : "Черновик · подключите папку для сохранения");
  else message(project ? "Все изменения сохранены" : "Демонстрационный режим");
}

function updateMusicPreviewFont() {
  const name = RotatorConfig.musicFontName(draft);
  const select = field("musicFont");
  if (!select) return;
  select.disabled = !draft.separateMusicFont;
  select.value = name;
  const family = loadedFonts.get(name);
  $("musicPreview").style.fontFamily = family ? family + ', "Segoe UI", sans-serif' : "";
  fitMusicCaption($("musicPreview"));
}

function refreshMusicPreview() {
  updateMusicPreviewFont();
  paintMusicCaption($("musicPreview"), draft);
}

$("copyChatStyle").onclick = () => {
  // Тот же расчёт, что у музыки: учитывает сезонную палитру.
  const style = RotatorConfig.musicStyleFromRotator(draft);
  Object.assign(draft, {
    chatTheme: "simple", chatFont: draft.titleFont, chatSeason: style.musicSeasonProfile,
    chatBackgroundColor: style.musicBackgroundColor, chatTextColor: style.musicTextColor, chatAccentColor: style.musicTextColor,
    chatRadius: Math.min(60, draft.cornerRadius), chatOpacity: style.musicBackgroundType === "none" ? 0 : style.musicBackgroundOpacity
  });
  for (const input of document.querySelectorAll('[data-key^="chat"]')) input.value = draft[input.dataset.key];
  refreshAllColors();
  updatePreview();
};

$("copyMusicStyle").onclick = () => {
  const appearance = RotatorConfig.musicStyleFromRotator(draft);
  Object.assign(draft, appearance);
  for (const [key, value] of Object.entries(appearance)) {
    const input = field(key);
    if (!input) continue;
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
  }
  refreshAllColors();
  updatePreview();
};

$("previewMusicTransition").onclick = () => {
  musicTransition.show(musicTransition.target, draft, { replay: true });
};
window.addEventListener("resize", () => fitMusicCaption($("musicPreview")));

let musicTimer;
let musicRead = 0;
async function refreshMusic() {
  clearTimeout(musicTimer);
  const read = ++musicRead;
  if ($("music").hidden) return;
  let state;
  let status = "Подключите папку data, чтобы проверить трекер.";
  if (project) {
    try {
      state = JSON.parse(await readFile(project.handle, "now-playing.json"));
      if (!Number.isFinite(state?.updatedAt)) throw new Error("Missing timestamp");
      const age = Date.now() - state.updatedAt;
      if (age < 0 || age >= 5000) status = "Трекер не обновляет данные.";
      else if (state.status === "Playing") status = "Идёт воспроизведение.";
      else if (state.status === "Paused") status = "На паузе.";
      else status = "Трекер работает. Воспроизведение остановлено.";
    } catch (error) {
      status = error.name === "NotFoundError"
        ? "Трекер ещё не передал данные."
        : "Не удалось прочитать данные трекера.";
    }
  }
  if (read !== musicRead) return;
  const age = Date.now() - state?.updatedAt;
  const track = age >= 0 && age < 5000 && typeof state?.title === "string" && state.title.trim()
    ? [state.artist, state.title].filter(value => typeof value === "string" && value.trim()).join(" — ")
    : "";
  $("musicStatus").textContent = status;
  $("musicTrack").textContent = track;
  musicTransition.show(track || "Исполнитель — Название трека", draft);
  $("musicUpdated").textContent = Number.isFinite(state?.updatedAt)
    ? "Последнее обновление: " + new Date(state.updatedAt).toLocaleTimeString("ru-RU")
    : "";
  musicTimer = setTimeout(refreshMusic, 1000);
}

function updatePreview(index) {
  syncBackgroundControls();
  syncRangeOutputs();
  const seasonalColors = draft.seasonProfile !== "none";
  for (const key of ["textColor", "mutedColor", "accentColor", "iconColor"]) {
    const input = field(key);
    input.disabled = seasonalColors;
    if (input.nextElementSibling?.classList.contains("color-swatch")) input.nextElementSibling.disabled = seasonalColors;
  }
  const wasPlaying = preview.playing;
  const current = preview.queue?.[preview.index];
  const currentSelection = current ? draft.items.findIndex(item => item.id === current.id) : -1;
  // Hidden rows are skipped while playing (as in OBS), but stay visible while editing.
  preview.start(draft, wasPlaying, index ?? (currentSelection >= 0 ? currentSelection : selected), !wasPlaying, false);
  $("previewSize").textContent = `${draft.width} × ${draft.height} px`;
  $("obsResolution").textContent = `Для двукратного запаса по разрешению задайте в свойствах источника «Браузер» ${draft.width * 2} × ${draft.height * 2} px. Размер макета оставьте прежним.`;
  const hasIcon = Boolean(draft.items[selected]?.icon);
  $("iconGap").disabled = !hasIcon;
  $("iconGap").placeholder = "Общий · " + draft.iconGap;
  $("itemTint").hidden = !hasIcon;
  $("itemSwatch").hidden = $("iconMode").value !== "custom";
  $("defaultSwatch").hidden = draft.iconMode !== "custom";
  const multiple = preview.queue.length > 1;
  for (const id of ["play", "previous", "next"]) $(id).disabled = !multiple;
  field("direction").disabled = draft.animation !== "slide";
  field("motionDurationMs").disabled = field("animateFirst").disabled = draft.animation === "none";
  const hasItemMotion = draft.items.some(item => item.idleMotion && item.idleMotion !== "none");
  field("idleMotionSpeed").disabled = field("idleMotionIntensity").disabled = draft.idleMotion === "none" && !hasItemMotion;
  field("subtitleFont").disabled = !draft.separateSubtitleFont;
  refreshMusicPreview();
  field("musicDirection").disabled = draft.musicAnimation !== "slide";
  field("musicMotionDurationMs").disabled = field("musicAnimateFirst").disabled =
    $("previewMusicTransition").disabled = draft.musicAnimation === "none";
  field("musicIdleMotionSpeed").disabled = field("musicIdleMotionIntensity").disabled = draft.musicIdleMotion === "none";
  $("musicBackgroundOpacityField").hidden = draft.musicBackgroundType === "none";
  for (const group of $("musicBackgroundStyle").querySelectorAll("[data-music-background]")) {
    group.hidden = group.dataset.musicBackground !== draft.musicBackgroundType;
  }
  $("durationSeconds").placeholder = "Общий · " + draft.intervalSeconds;
  updateStatus();
  document.dispatchEvent(new Event("draftchanged"));
}

function action(text, label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.onclick = handler;
  return button;
}

function syncPresetButtons() {
  const selectedPreset = draft.profiles.find(profile => profile.id === selectedPresetId);
  $("profileSelect").disabled = busy;
  $("presetName").disabled = busy;
  $("presetSave").disabled = busy;
  $("presetUpdate").disabled = busy || !selectedPreset;
  $("presetDelete").disabled = busy || !selectedPreset;
}

function renderPresets() {
  const select = $("profileSelect");
  select.replaceChildren(new Option("Сохранённая конфигурация", ""));
  for (const profile of draft.profiles) select.add(new Option(profile.name, profile.id));
  select.value = selectedPresetId;
  const active = draft.profiles.find(profile => profile.id === selectedPresetId);
  $("presetName").value = active?.name || "";
  syncPresetButtons();
}

function presetSettings() {
  try {
    return RotatorConfig.normalizeSettings(structuredClone(draft));
  } catch (error) {
    $("presetStatus").textContent = error.message;
    return null;
  }
}

function validPresetName(name, excludeId = "") {
  const clean = name.trim();
  if (!clean || clean.length > 40) return "Укажите название пресета длиной до 40 символов.";
  if (draft.profiles.some(profile => profile.id !== excludeId && profile.name.toLocaleLowerCase("ru") === clean.toLocaleLowerCase("ru"))) {
    return "Пресет с таким названием уже существует.";
  }
  return "";
}

$("profileSelect").onchange = () => {
  const id = $("profileSelect").value;
  if (!id) {
    if (dirty() && !confirm("Загрузить сохранённую конфигурацию и заменить текущие несохранённые настройки?")) return renderPresets();
    selectedPresetId = "";
    loadDraft(saved);
    updatePreview();
    renderPresets();
    return;
  }
  const profile = draft.profiles.find(item => item.id === id);
  if (!profile) return renderPresets();
  if (dirty() && !confirm("Заменить текущие несохранённые настройки пресетом «" + profile.name + "»?")) return renderPresets();
  // Icon labels belong to the files, not to a preset.
  loadDraft({ ...structuredClone(profile.settings), iconNames: { ...profile.settings.iconNames, ...draft.iconNames }, profiles: structuredClone(draft.profiles) }, id);
  updatePreview();
  message("Пресет «" + profile.name + "» загружен. Для применения в OBS нажмите «Сохранить».");
};

$("presetSave").onclick = () => {
  const name = $("presetName").value.trim();
  const problem = validPresetName(name);
  if (problem) return $("presetStatus").textContent = problem;
  const id = crypto.randomUUID ? crypto.randomUUID() : "preset-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  const settings = presetSettings();
  if (!settings) return;
  draft.profiles.push({ id, name, settings });
  selectedPresetId = id;
  renderPresets();
  $("presetStatus").textContent = "Пресет сохранён в черновике. Нажмите «Сохранить», чтобы записать его в data/config.json.";
  updateStatus();
};

$("presetUpdate").onclick = () => {
  const profile = draft.profiles.find(item => item.id === selectedPresetId);
  if (!profile) return;
  const name = $("presetName").value.trim();
  const problem = validPresetName(name, profile.id);
  if (problem) return $("presetStatus").textContent = problem;
  const settings = presetSettings();
  if (!settings) return;
  profile.name = name;
  profile.settings = settings;
  renderPresets();
  $("presetStatus").textContent = "Пресет обновлён в черновике. Нажмите «Сохранить», чтобы записать его в data/config.json.";
  updateStatus();
};

$("presetDelete").onclick = () => {
  const profile = draft.profiles.find(item => item.id === selectedPresetId);
  if (!profile || !confirm("Удалить пресет «" + profile.name + "»?")) return;
  draft.profiles = draft.profiles.filter(item => item.id !== profile.id);
  selectedPresetId = "";
  renderPresets();
  $("presetStatus").textContent = "Пресет удалён из черновика. Нажмите «Сохранить», чтобы записать изменение.";
  updateStatus();
};

function newItemId() {
  return crypto.randomUUID ? crypto.randomUUID() : "item-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

function renderList() {
  $("list").replaceChildren();
  $("count").textContent = draft.items.length;
  draft.items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = index === selected ? "item selected" : "item";
    const name = item.title || "Без заголовка";
    const select = action(name, name, () => selectItem(index));
    select.className = item.enabled ? "select" : "select off";
    const visibility = action("", item.enabled ? "Скрыть надпись" : "Показать надпись", () => {
      item.enabled = !item.enabled;
      if (index === selected) $("enabled").checked = item.enabled;
      renderList();
      $("list").children[index].querySelector(".visibility").focus({ preventScroll: true });
      updatePreview(selected);
    });
    visibility.className = "visibility";
    visibility.innerHTML = item.enabled
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9 5q7-2 13 7l-3 4M5 8l-3 4q6 10 15 6M10 10a3 3 0 0 0 4 4"/></svg>';
    const up = action("↑", "Переместить вверх", () => move(index, -1));
    const down = action("↓", "Переместить вниз", () => move(index, 1));
    up.disabled = index === 0;
    down.disabled = index === draft.items.length - 1;
    const remove = action("×", "Удалить надпись", () => {
      draft.items.splice(index, 1);
      selectItem(index < selected ? selected - 1 : selected);
    });
    const duplicate = action("⧉", "Дублировать надпись", () => {
      if (draft.items.length >= 100) return message("Можно добавить не больше 100 надписей.", true);
      const copy = structuredClone(item);
      copy.id = newItemId();
      draft.items.splice(index + 1, 0, copy);
      selectItem(index + 1);
    });
    row.append(select, visibility, up, down, duplicate, remove);
    $("list").append(row);
  });
}

function move(index, offset) {
  const [item] = draft.items.splice(index, 1);
  draft.items.splice(index + offset, 0, item);
  selectItem(index + offset);
}

function selectItem(index) {
  selected = Math.min(Math.max(0, index), draft.items.length - 1);
  const item = draft.items[selected];
  $("fields").hidden = !item;
  $("title").value = item?.title ?? "";
  $("subtitle").value = item?.subtitle ?? "";
  $("durationSeconds").value = item?.durationSeconds ?? "";
  $("itemIdleMotion").value = item?.idleMotion ?? "";
  $("enabled").checked = item?.enabled ?? false;
  $("iconGap").value = item?.iconGap ?? "";
  $("iconMode").value = item?.iconMode ?? "";
  $("iconColor").value = item?.iconColor ?? draft.iconColor;
  refreshAllColors();
  renderIcons();
  renderList();
  updatePreview(selected);
}

function renderIcons() {
  const name = draft.items[selected]?.icon || "";
  const select = $("icon");
  for (const option of [...select.options]) option.remove();
  select.add(new Option("Без иконки", ""));
  const label = file => draft.iconNames[file] || file;
  const files = [...iconURLs.keys()].filter(file => !removals.has("icons/" + file)).sort((a, b) => label(a).localeCompare(label(b), "ru"));
  const counts = new Map();
  for (const file of files) counts.set(label(file), (counts.get(label(file)) || 0) + 1);
  for (const file of files) {
    const title = label(file);
    const duplicate = counts.get(title) > 1;
    const option = new Option(duplicate ? title + " · " + file : title, file);
    option.title = file;
    if (!/\.webm$/i.test(file)) {
      const thumb = new Image();
      thumb.alt = "";
      thumb.src = iconURLs.get(file);
      option.prepend(thumb);
    }
    select.add(option);
  }
  if (name && !iconURLs.has(name)) select.add(new Option("Файл отсутствует · " + label(name), name));
  select.value = name;
}

function renderFonts() {
  for (const key of ["titleFont", "subtitleFont", "musicFont", "chatFont"]) {
    const select = field(key);
    select.replaceChildren(new Option("Системный · Segoe UI", ""));
    for (const name of resources) if (!removals.has("fonts/" + name)) select.add(new Option(name, name));
    for (const name of new Set(key === "musicFont" ? [draft.musicFont, draft.titleFont] : [draft[key]])) {
      if (name && !resources.includes(name)) select.add(new Option("Файл отсутствует · " + name, name));
    }
    select.value = draft[key];
  }
}

function loadDraft(config, presetId = "") {
  const restoreFiles = removals.size > 0;
  removals.clear();
  draft = structuredClone(config);
  if (!Array.isArray(draft.profiles)) draft.profiles = [];
  selectedPresetId = presetId;
  renderFonts();
  for (const input of controls) {
    const value = draft[input.dataset.key];
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
  }
  refreshAllColors();
  renderPresets();
  selectItem(0);
  if (typeof loadBarProfiles === "function") loadBarProfiles();
  if (restoreFiles && project) scanResources().catch(error => message("Не удалось обновить ресурсы: " + error.message, true));
}

// The preview is the real chat page with sample messages and the unsaved draft in its address.
function updateChatPreview() {
  if ($("chatPane").hidden) return;
  const query = new URLSearchParams({ demo: 1, theme: draft.chatTheme, font: draft.chatFont, radius: draft.chatRadius, opacity: draft.chatOpacity, season: draft.chatSeason, max: draft.chatMax, size: draft.chatSize,
    bg: draft.chatBackgroundColor, accent: draft.chatAccentColor, color: draft.chatTextColor });
  const source = "chat.html?" + query;
  const frame = $("chatPreview");
  const post = () => frame.contentWindow.postMessage({ chatCss: draft.chatCss }, "*");
  frame.onload = post;
  if (frame.getAttribute("src") !== source) frame.setAttribute("src", source);
  else post();
}
document.addEventListener("draftchanged", updateChatPreview);

const rotatorTabs = ["messages", "rotation", "appearance", "fonts"];
let rotatorSection = "messages";
$("rotatorTab").onclick = () => openTab(rotatorSection);

function openTab(id) {
  for (const button of document.querySelectorAll("[data-tab]")) {
    const active = button.dataset.tab === id;
    button.setAttribute("aria-pressed", active);
    $(button.dataset.tab).hidden = !active;
  }
  const showRotator = id !== "music" && id !== "chat" && id !== "bar";
  const returning = $("rotatorPane").hidden && showRotator;
  $("rotatorPane").hidden = !showRotator;
  $("barPane").hidden = id !== "bar" || !draft.barProfiles?.length;
  $("musicPane").hidden = id !== "music";
  $("chatPane").hidden = id !== "chat";
  updateChatPreview();
  const inRotator = rotatorTabs.includes(id);
  if (inRotator) rotatorSection = id;
  $("subnav").hidden = !inRotator;
  $("rotatorTab").setAttribute("aria-pressed", inRotator);
  if (id === "music") fitMusicCaption($("musicPreview"));
  refreshMusic();
  if (returning) {
    preview.fit();
    showWarning();
  }
}

for (const tab of document.querySelectorAll("[data-tab]")) tab.onclick = () => openTab(tab.dataset.tab);
for (const input of controls) {
  const key = input.dataset.key;
  if (input.type === "number") {
    [input.min, input.max] = RotatorConfig.limits[key];
    input.step = /^(width|height|music(Sync|Pause)Seconds|bar(Width|Height|Radius|Glow|SyncSeconds))$/.test(key) ? "1" : "any";
    input.required = true;
  }
  const commitControl = () => {
    const previousSeason = key === "seasonProfile" ? draft.seasonProfile : "none";
    const target = key.startsWith("bar") && typeof activeBar === "function" && activeProfile()
      ? activeBar() : draft;
    if (input.type === "number" || input.type === "range") target[key] = input.valueAsNumber;
    else if (input.type === "checkbox") target[key] = input.checked;
    else if (key === "autoFit" || key === "musicAutoFit") target[key] = input.value === "true";
    else target[key] = input.value;
    if (key === "seasonProfile" && previousSeason !== "none") {
      const oldPreset = RotatorConfig.seasonProfiles[previousSeason];
      const wasLegacyColorPreset = oldPreset && ["textColor", "mutedColor", "accentColor", "iconColor"].every(field => draft[field] === oldPreset[field]);
      if (wasLegacyColorPreset) {
        const defaults = RotatorConfig.defaults();
        for (const field of ["textColor", "mutedColor", "accentColor", "iconColor"]) draft[field] = defaults[field];
        const backgroundFields = ["backgroundType", "backgroundColor", "backgroundEnabled", "backgroundOpacity"];
        if (backgroundFields.every(field => draft[field] === oldPreset[field])) {
          for (const field of backgroundFields) draft[field] = defaults[field];
        }
        for (const control of controls) {
          if (control.dataset.key.startsWith("bar")) continue;
          const value = draft[control.dataset.key];
          if (value == null) continue;
          if (control.type === "checkbox") control.checked = value;
          else control.value = value;
        }
        refreshAllColors();
      }
    }
    if (key === "barShape" || key === "barSvg") {
      if (key === "barSvg") updateSvgOutline(target);
      renderBarSvgOptions();
      if (activeBar().barShape === "svg") fitBarSvg();
    }
    if (key === "seasonProfile") draft.seasonBackgroundCustom = false;
    if (key === "seasonBackgroundCustom" && draft.seasonBackgroundCustom && draft.seasonProfile !== "none") {
      const preset = RotatorConfig.seasonProfiles[draft.seasonProfile];
      for (const field of ["backgroundType", "backgroundColor", "backgroundEnabled", "backgroundOpacity", "gradientStartColor", "gradientEndColor", "gradientAngle", "glassColor", "glassShine", "glassBorder", "fadeColor", "fadeDirection", "fadeWidth"]) {
        if (Object.hasOwn(preset, field)) draft[field] = preset[field];
      }
      for (const control of controls) {
        if (control.dataset.key.startsWith("bar")) continue;
        const value = draft[control.dataset.key];
        if (value == null) continue;
        if (control.type === "checkbox") control.checked = value;
        else control.value = value;
      }
      refreshAllColors();
    }
    if (key === "backgroundType") draft.backgroundEnabled = draft.backgroundType !== "none";
    else if (["backgroundColor", "gradientStartColor", "gradientEndColor", "gradientAngle", "glassColor", "glassShine", "glassBorder", "fadeColor", "fadeDirection", "fadeWidth", "backgroundOpacity"].includes(key) && draft.backgroundType !== "none") {
      draft.backgroundEnabled = true;
    }
    if (input.validity.valid) updatePreview();
    else {
      updateStatus();
      message(`Проверьте введённое значение поля «${key}».`, true);
    }
  };
  if (input.tagName === "SELECT") input.addEventListener("change", commitControl);
  else input.addEventListener("input", commitControl);
}

const backgroundAlpha = $("backgroundAlpha");
backgroundAlpha.min = "0";
backgroundAlpha.max = "100";
backgroundAlpha.oninput = () => {
  draft.backgroundOpacity = backgroundAlpha.valueAsNumber;
  draft.backgroundEnabled = draft.backgroundType !== "none";
  updatePreview();
};

for (const key of ["title", "subtitle", "enabled", "durationSeconds"]) {
  const input = $(key);
  input.oninput = () => {
    const item = draft.items[selected];
    if (key === "durationSeconds" && input.value !== "" && !input.validity.valid) {
      updateStatus();
      message("Длительность должна быть от 1 до 3600 секунд.", true);
      return;
    }
    if (key === "enabled") item.enabled = input.checked;
    else if (key === "durationSeconds") item.durationSeconds = input.value === "" ? null : input.valueAsNumber;
    else item[key] = input.value;
    renderList();
    updatePreview(selected);
  };
}

$("itemIdleMotion").onchange = () => {
  const item = draft.items[selected];
  if (!item) return;
  if ($("itemIdleMotion").value) item.idleMotion = $("itemIdleMotion").value;
  else delete item.idleMotion;
  updatePreview(selected);
};

for (const [id, key] of [["icon", "icon"], ["iconGap", "iconGap"], ["iconMode", "iconMode"], ["iconColor", "iconColor"]]) {
  $(id).addEventListener(id === "icon" || id === "iconMode" ? "change" : "input", () => {
    const item = draft.items[selected];
    if (!item) return;
    const input = $(id);
    if (key === "icon") {
      if (input.value) item.icon = input.value;
      else delete item.icon;
    } else if (key === "iconMode") {
      if (input.value) item.iconMode = input.value;
      else delete item.iconMode;
    } else if (key === "iconGap" && input.value === "" && input.validity.valid) {
      delete item.iconGap;
    } else if (input.validity.valid && (key !== "iconGap" || (input.valueAsNumber >= 0 && input.valueAsNumber <= 200))) {
      item[key] = key === "iconGap" ? input.valueAsNumber : input.value;
    } else {
      updateStatus();
      message(key === "iconGap" ? "Отступ должен быть от 0 до 200 px." : "Проверьте значение цвета иконки.", true);
      return;
    }
    updatePreview(selected);
  });
}

$("add").onclick = () => {
  if (draft.items.length >= 100) return message("Можно добавить не больше 100 надписей.", true);
  draft.items.push({ id: newItemId(), title: "Новая надпись", subtitle: "", enabled: true, durationSeconds: null });
  selectItem(draft.items.length - 1);
  $("title").select();
};
$("undo").onclick = () => loadDraft(saved);
$("reset").onclick = () => {
  if (confirm("Заменить черновик стандартными настройками? Личные пресеты останутся.")) loadDraft({ ...RotatorConfig.defaults(), profiles: draft.profiles });
};
$("play").onclick = () => {
  if (preview.playing) {
    preview.stop();
    preview.show(preview.queue[preview.index]);
  } else preview.start(draft, true, draft.items.findIndex(item => item.id === preview.queue[preview.index]?.id));
};
for (const [id, delta] of [["previous", -1], ["next", 1]]) {
  $(id).onclick = () => {
    preview.stop();
    preview.step(delta);
  };
}

async function scanResources() {
  await scanBarSvg();
  const fonts = [];
  const icons = [];
  for await (const entry of project.fonts.values()) {
    if (entry.kind === "file" && /\.(woff2?|otf|ttf)$/i.test(entry.name)) fonts.push(await entry.getFile());
  }
  for await (const entry of project.icons.values()) {
    if (entry.kind === "file" && /\.(png|svg|webp|gif|webm)$/i.test(entry.name)) icons.push(await entry.getFile());
  }
  for (const url of iconURLs.values()) URL.revokeObjectURL(url);
  iconURLs = new Map();
  window.rotatorIconURLs = iconURLs;
  for (const face of document.fonts) {
    if (face.family.startsWith("RotatorFont")) document.fonts.delete(face);
  }
  loadedFonts.clear();
  loadedFontFaces.clear();
  window.rotatorFontRevision = draft.fontRevision;
  resources = fonts.map(file => file.name).sort();
  fontFiles = new Map(fonts.map(file => [file.name, file]));
  $("fontList").replaceChildren();
  $("iconList").replaceChildren();
  for (const file of fonts) {
    if (removals.has("fonts/" + file.name)) continue;
    prepareFont(file.name, file);
    const line = document.createElement("div");
    line.textContent = file.name + " · Пример текста";
    line.style.fontFamily = loadedFonts.get(file.name) + ", sans-serif";
    const row = document.createElement("div");
    row.className = "row";
    row.append(line, removalButton("fonts", file));
    $("fontList").append(row);
  }
  for (const file of icons) {
    if (removals.has("icons/" + file.name)) continue;
    const url = URL.createObjectURL(file);
    iconURLs.set(file.name, url);
    const row = document.createElement("div");
    row.className = "row";
    const image = /\.webm$/i.test(file.name) ? document.createElement("video") : new Image();
    image.setAttribute("aria-hidden", "true");
    image.src = url;
    if (image instanceof HTMLVideoElement) {
      image.muted = true;
      image.loop = true;
      image.autoplay = true;
      image.playsInline = true;
    }
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.maxLength = 80;
    input.placeholder = "Название иконки";
    input.value = draft.iconNames[file.name] || "";
    input.oninput = () => {
      const name = input.value.trim();
      if (name) draft.iconNames[file.name] = name;
      else delete draft.iconNames[file.name];
      renderIcons();
      updateStatus();
    };
    label.append(file.name, input);
    row.append(image, label, removalButton("icons", file));
    $("iconList").append(row);
  }
  renderFonts();
  renderIcons();
  updatePreview();
}

function removalButton(kind, file) {
  const button = action("Удалить", "Удалить " + file.name, () => confirmResourceRemoval(kind, file));
  button.className = "remove-file";
  return button;
}

function confirmResourceRemoval(kind, file) {
  const dialog = $("removeResource");
  const uses = RotatorConfig.resourceUsage(draft, kind, file.name);
  $("removeTitle").textContent = kind === "fonts" ? "Удалить шрифт?" : "Удалить иконку?";
  $("removeFile").textContent = kind === "icons" && draft.iconNames[file.name] ? draft.iconNames[file.name] + " · " + file.name : file.name;
  $("removeEffect").textContent = uses.length
    ? (kind === "fonts" ? "Вместо него будет использоваться системный шрифт. " : "Привязки к иконке будут сняты. ") + "Используется: " + uses.join(", ")
    : "Файл будет удалён при сохранении.";
  $("resourceUsage").textContent = "Резервные копии сохраняют конфигурацию, но не сами файлы.";
  $("cancelRemoval").onclick = () => dialog.close();
  $("confirmRemoval").onclick = () => {
    removals.set(kind + "/" + file.name, { kind, file });
    RotatorConfig.detachResource(draft, kind, file.name);
    dialog.close();
    renderFonts(); renderIcons();
    scanResources().catch(error => message("Не удалось обновить ресурсы: " + error.message, true));
    updateStatus();
  };
  dialog.showModal();
}

async function showHistory() {
  $("history").replaceChildren();
  const names = await project.history();
  if (!names.length) $("history").textContent = "Пока нет сохранённых копий";
  for (const name of names) {
    const date = new Date(Number(name.slice(7, 20))).toLocaleString("ru-RU");
    const button = action("Восстановить · " + date, "Восстановить " + date, async () => {
      try {
        const previous = RotatorConfig.normalize(JSON.parse(await readFile(project.backups, name)));
        loadDraft(previous);
        message("Копия открыта в редакторе. Для применения нажмите «Сохранить».");
      } catch (error) { message(error.message, true); }
    });
    $("history").append(button);
  }
}

function lockEditor(value) {
  busy = value;
  document.querySelector(".controls").inert = value;
  syncPresetButtons();
  for (const id of ["choose", "reconnect", "connection"]) $(id).disabled = value;
  updateStatus();
}

async function connect(handle) {
  lockEditor(true);
  try {
    const folder = new ProjectFolder(handle);
    const config = await folder.connect();
    const keep = dirty() && confirm("Оставить текущий черновик поверх настроек подключённой папки? Нажмите «Отмена», чтобы загрузить файл.");
    project = folder;
    saved = config || RotatorConfig.defaults();
    recovery = !config;
    remembered = handle;
    $("connection").classList.add("connected");
    $("connection").querySelector("span").textContent = "Папка подключена";
    $("setup").hidden = true;
    $("setupMessage").textContent = "";
    $("reconnect").hidden = true;
    loadDraft(keep ? draft : saved);
    if (!DA_API_BASE) syncSavedGoals(saved).catch(error => { $("goalConnectionStatus").textContent = error.message; });
    if (recovery) openTab("preferences");
    else if (!$("music").hidden) refreshMusic();
    await rememberedFolder(handle).catch(() => {});
    await Promise.all([scanResources(), showHistory()]);
  } finally { lockEditor(false); }
}

async function openFolder(handle) {
  try {
    if (!handle) handle = await window.showDirectoryPicker(permission);
    else if (await handle.requestPermission(permission) !== "granted") throw Error("Предоставьте доступ на чтение и запись.");
    await connect(handle);
  } catch (error) {
    $("setup").hidden = false;
    $("setupMessage").textContent = error.name === "AbortError" ? "Выбор папки отменён." : error.message;
  }
}

$("connection").onclick = () => {
  $("setup").hidden = project && !$("setup").hidden;
  if (!$("setup").hidden) $("setup").scrollIntoView();
};
$("choose").onclick = () => openFolder();
$("reconnect").onclick = () => openFolder(remembered);
$("copyPath").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("path").value);
    $("setupMessage").textContent = "Путь скопирован.";
  } catch {
    $("path").select();
    $("setupMessage").textContent = "Нажмите Ctrl+C, чтобы скопировать выделенный путь.";
  }
};
const downloadDialog = $("download");
const downloadUrl = $("downloadUrl");
const localIcon = $("localIcon");
const localIconInput = $("localIconFile");
let localIconFile;
function selectLocalIcon(file) {
  localIconFile = file;
  if (file) downloadUrl.value = "";
  downloadUrl.required = !file;
  $("localIconName").textContent = file?.name || "или перетащите файл сюда";
  $("downloadStatus").textContent = "";
}
$("chooseLocalIcon").onclick = () => localIconInput.click();
localIconInput.onchange = () => {
  if (localIconInput.files[0]) selectLocalIcon(localIconInput.files[0]);
  localIconInput.value = "";
};
downloadUrl.oninput = () => selectLocalIcon(null);
downloadDialog.ondragover = event => {
  if (localIcon.hidden) return;
  event.preventDefault();
  const canDrop = !busy && event.dataTransfer.types.includes("Files");
  event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
  localIcon.toggleAttribute("data-dragging", canDrop);
};
downloadDialog.ondragleave = event => {
  if (!downloadDialog.contains(event.relatedTarget)) localIcon.removeAttribute("data-dragging");
};
downloadDialog.ondrop = event => {
  if (localIcon.hidden) return;
  event.preventDefault();
  localIcon.removeAttribute("data-dragging");
  if (busy) return;
  if (event.dataTransfer.files.length === 1) selectLocalIcon(event.dataTransfer.files[0]);
  else $("downloadStatus").textContent = "Перетащите один файл из Проводника или вставьте прямую ссылку.";
};
for (const button of document.querySelectorAll("[data-download]")) {
  button.onclick = () => {
    const fonts = button.dataset.download === "fonts";
    downloadDialog.dataset.kind = button.dataset.download;
    $("downloadTitle").textContent = button.textContent;
    $("downloadLabel").textContent = fonts ? "Ссылка на шрифт в Google Fonts" : "Прямая ссылка на PNG, WebP, SVG, GIF или WebM";
    downloadUrl.placeholder = fonts ? "https://fonts.google.com/specimen/Roboto" : "https://example.com/icon.png";
    downloadUrl.value = "";
    localIcon.hidden = fonts;
    localIcon.removeAttribute("data-dragging");
    selectLocalIcon(null);
    $("downloadNameRow").hidden = fonts;
    $("downloadName").value = "";
    $("downloadStatus").textContent = "";
    downloadDialog.showModal();
  };
}
$("cancelDownload").onclick = () => downloadDialog.close();
downloadDialog.oncancel = event => { if (busy) event.preventDefault(); };
$("downloadForm").onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget;
  const status = $("downloadStatus");
  const file = localIconFile;
  const kind = downloadDialog.dataset.kind;
  status.textContent = file ? "Проверяем файл…" : "Загружаем и проверяем файл…";
  lockEditor(true);
  for (const control of form.elements) control.disabled = true;
  let filename;
  try {
    const signal = AbortSignal.timeout(30000);
    const resource = file ? await prepareIcon(file, file.name) : await downloadResource(kind, downloadUrl.value, signal);
    filename = await saveResource(kind, resource, signal);
    const name = $("downloadName").value.trim();
    if (kind === "icons" && name) draft.iconNames[filename] = name;
    await scanResources();
    status.textContent = "";
    downloadDialog.close();
  } catch (error) {
    status.textContent = filename ? "Файл сохранён. Обновите список на вкладке «Ресурсы»."
      : error.name === "TimeoutError" ? "Загрузка не завершилась за 30 секунд."
      : !file && error instanceof TypeError ? "Проверьте ссылку и подключение. Если сайт блокирует загрузку (CORS), скачайте файл и выберите его здесь."
      : error.message;
  } finally {
    for (const control of form.elements) control.disabled = false;
    lockEditor(false);
    if (!downloadDialog.open) message("Загружено · " + filename + (dirty() ? " · Есть несохранённые изменения" : ""));
  }
};

$("scan").onclick = () => {
  draft.fontRevision = Math.max(Date.now(), draft.fontRevision + 1);
  updateStatus();
  scanResources().catch(error => message("Не удалось обновить ресурсы: " + error.message, true));
};

function showSaveError(input) {
  const section = input.closest("section");
  if (section) openTab(section.id);
  for (let parent = input.parentElement; parent && parent !== section; parent = parent.parentElement) {
    if (parent.tagName === "DETAILS") parent.open = true;
  }
  const name = input.getAttribute("aria-label") || input.closest("label")?.textContent.trim() || input.dataset.key;
  message(`Не удалось сохранить. ${name} — ${input.validationMessage}`, true);
  input.reportValidity();
}

$("save").onclick = async () => {
  const hasProfiles = draft.barProfiles.length > 0;
  const settingsInputs = hasProfiles ? controls : controls.filter(input => !input.dataset.key.startsWith("bar"));
  const profileInputs = hasProfiles ? [$("goalProfileName"), $("goalWidgetUrl")] : [];
  const invalid = [...settingsInputs, ...profileInputs, $("durationSeconds")].find(input => !input.validity.valid);
  if (invalid) return showSaveError(invalid);
  const problem = draft.items.findIndex(item => item.durationSeconds !== null &&
    (!Number.isFinite(item.durationSeconds) || item.durationSeconds < 1 || item.durationSeconds > 3600));
  if (problem >= 0) {
    openTab("messages");
    selectItem(problem);
    return showSaveError($("durationSeconds"));
  }
  lockEditor(true);
  message("Сохраняю настройки…");
  let result;
  let failed = false;
  let written = false;
  try {
    const config = RotatorConfig.normalize(draft);
    const retry = pendingGoalSync;
    if (!retry) goalSyncBaseline = saved;
    const files = [...removals.values()];
    const html = files.filter(item => item.kind === "goalHtml");
    result = await project.save(config, files.filter(item => item.kind !== "goalHtml"));
    written = true;
    saved = config;
    draft = structuredClone(config);
    recovery = false;
    if (files.length) {
      removals.clear();
      for (const item of html) removals.set("goal-" + item.number + ".html", item);
    }
    pendingGoalSync = Boolean(DA_API_BASE);
    if (pendingGoalSync) message("Настройки сохранены. Проверяю синхронизацию с сервером…");
    const warning = await syncSavedGoals(config, html, goalSyncBaseline, retry).catch(error => {
      const ids = new Set(config.barProfiles.map(profile => profile.id));
      goalSyncBaseline = { barProfiles: [...config.barProfiles,
        ...goalSyncBaseline.barProfiles.filter(profile => !ids.has(profile.id))] };
      throw error;
    });
    pendingGoalSync = false;
    removals.clear();
    if (warning) result = warning;
    if (files.length) {
      await scanResources().catch(() => { result = result || "Сохранено. Обновите список ресурсов."; });
    }
    await showHistory().catch(() => { result = result || "Сохранено. Список копий недоступен."; });
    failed = Boolean(result);
  } catch (error) {
    failed = true;
    result = written && pendingGoalSync
      ? "Настройки сохранены локально. Ошибка синхронизации — " + error.message
      : error.message;
    if (error.name === "NotAllowedError") {
      $("setup").hidden = false;
      $("reconnect").hidden = false;
    }
  } finally {
    lockEditor(false);
    message(result || "Настройки сохранены.", failed);
  }
};

$("import").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  try {
    const config = RotatorConfig.normalize(JSON.parse(await file.text()));
    loadDraft(config);
    message("JSON открыт в редакторе. Для применения сохраните изменения.");
  } catch (error) { message("Ошибка импорта. " + error.message, true); }
  $("file").value = "";
};
$("export").onclick = () => {
  try {
    const text = JSON.stringify(RotatorConfig.normalize(draft), null, 2);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = "config.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) { message(error.message, true); }
};

window.addEventListener("beforeunload", event => {
  if (dirty()) {
    event.preventDefault();
    event.returnValue = true;
  }
});

async function initialize() {
  const dataURL = new URL("data/", location.href);
  const path = decodeURIComponent(dataURL.pathname);
  $("path").value = dataURL.hostname
    ? "\\\\" + dataURL.hostname + path.replaceAll("/", "\\")
    : /^\/[a-z]:\//i.test(path) ? path.slice(1).replaceAll("/", "\\") : path;
  loadDraft(saved);
  if (!window.showDirectoryPicker) {
    $("choose").disabled = true;
    $("setupMessage").textContent = "Откройте settings.html в настольном Chrome или Edge.";
    return;
  }
  try {
    remembered = await rememberedFolder();
    if (!remembered || project) return;
    if (await remembered.queryPermission(permission) === "granted") await connect(remembered);
    else $("reconnect").hidden = false;
  } catch (error) { $("setupMessage").textContent = error.message; }
}
initialize();
