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
let goalSyncBaseline; // профили, которые сервер мог получить до неудачной синхронизации
let recovery = false;
let resources = [];
const removals = new Map();
const pending = (kind, name) => removals.has(kind + "/" + name);
const iconURLs = new Map();
const iconFiles = new Map();
const downloadButtons = document.querySelectorAll("[data-download]");
const musicTransition = new MusicTransition($("musicPreview"));
[$("iconGap").min, $("iconGap").max] = RotatorConfig.limits.iconGap;

const preview = new Rotator($("preview"), item => {
  $("position").textContent = item ? (preview.index + 1) + " / " + preview.queue.length : "Нет надписей";
  $("play").classList.toggle("playing", preview.playing);
  $("play").setAttribute("aria-label", preview.playing ? "Пауза" : "Запустить ротацию");
  showWarning();
}, name => iconURLs.get(name));
$("preview").addEventListener("iconfit", showWarning);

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

function updateStatus() {
  const changed = dirty();
  $("undo").disabled = !changed || busy;
  $("save").disabled = busy || !project || (!changed && !recovery);
  $("save").title = project ? "" : "Сначала подключите папку data";
  $("scan").disabled = busy || !project;
  for (const button of downloadButtons) {
    button.disabled = busy || !project;
    button.title = project ? "" : "Сначала подключите папку data";
  }
  if (recovery) message("Не удалось прочитать config.json. Восстановите копию или сохраните текущие настройки.", true);
  else if (removals.size) message("Файлов к удалению при сохранении · " + removals.size);
  else if (changed) message(project ? "Есть несохранённые изменения" : "Черновик · подключите папку для сохранения");
  else message(project ? "Все изменения сохранены" : "Демонстрационный режим");
}

function updateMusicPreviewFont() {
  const name = RotatorConfig.musicFontName(draft);
  const select = field("musicFont");
  select.disabled = !draft.separateMusicFont;
  select.value = name;
  const family = loadedFonts.get(name);
  $("musicPreview").style.fontFamily = family ? family + ', "Segoe UI", sans-serif' : "";
  fitMusicCaption($("musicPreview"));
}

function showMusicStyleFields(values) {
  for (const [key, value] of Object.entries(values)) {
    const input = field(key);
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
    const swatch = input.nextElementSibling;
    if (input.type === "color" && swatch?.classList.contains("color-swatch")) {
      swatch.style.setProperty("--swatch", value);
      swatch.textContent = value;
    }
  }
}

$("copyMusicStyle").onclick = () => {
  const appearance = RotatorConfig.musicStyleFromRotator(draft);
  Object.assign(draft, appearance);
  showMusicStyleFields(appearance);
  updatePreview();
};

$("previewMusicTransition").onclick = () => {
  musicTransition.show(musicTransition.target, draft, { replay: true });
};

window.addEventListener("resize", () => fitMusicCaption($("musicPreview")));

function updatePreview(index = draft.items.indexOf(preview.queue?.[preview.index])) {
  preview.start(draft, Boolean(preview.playing), index >= 0 ? index : selected, false);
  $("previewSize").textContent = `${draft.width} × ${draft.height} px`;
  $("obsResolution").textContent = `Для двукратного запаса по разрешению задайте в свойствах источника «Браузер» ${draft.width * 2} × ${draft.height * 2} px. Размер макета оставьте прежним.`;
  field("paddingX").max = Math.floor((draft.width - 40) / 2);
  field("paddingY").max = Math.floor((draft.height - 24) / 2);
  const multiple = preview.queue.length > 1;
  for (const id of ["play", "previous", "next"]) $(id).disabled = !multiple;
  field("direction").disabled = draft.animation !== "slide";
  field("motionDurationMs").disabled = field("animateFirst").disabled = draft.animation === "none";
  field("musicDirection").disabled = draft.musicAnimation !== "slide";
  field("musicMotionDurationMs").disabled = field("musicAnimateFirst").disabled =
    $("previewMusicTransition").disabled = draft.musicAnimation === "none";
  field("subtitleFont").disabled = !draft.separateSubtitleFont;
  updateMusicPreviewFont();
  $("musicBackgroundOpacityField").hidden = draft.musicBackgroundType === "none";
  for (const group of $("musicBackgroundStyle").querySelectorAll("[data-music-background]")) {
    group.hidden = group.dataset.musicBackground !== draft.musicBackgroundType;
  }
  paintMusicCaption($("musicPreview"), draft);
  $("durationSeconds").placeholder = "Общий · " + draft.intervalSeconds;
  $("iconGap").placeholder = "Общий · " + draft.iconGap;
  $("iconGap").disabled = !$("icon").value;
  $("itemTint").hidden = !$("icon").value || /\.webm$/i.test($("icon").value);
  $("itemSwatch").hidden = $("iconMode").value !== "custom";
  $("defaultSwatch").hidden = draft.iconMode !== "custom";
  $("backgroundSettings").hidden = !draft.backgroundEnabled;
  for (const group of document.querySelectorAll("[data-background]")) {
    group.hidden = group.dataset.background !== draft.backgroundType;
  }
  $("backgroundAlpha").value = draft.backgroundOpacity;
  for (const slider of $("backgroundSettings").querySelectorAll('input[type="range"]')) {
    slider.nextElementSibling.value = slider.value + (slider.dataset.key === "gradientAngle" ? "°" : "%");
  }
  updateStatus();
  document.dispatchEvent(new Event("draftchanged"));
}

$("backgroundAlpha").oninput = event => {
  const opacity = field("backgroundOpacity");
  opacity.value = event.target.value;
  opacity.dispatchEvent(new Event("input"));
};

function action(text, label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.onclick = handler;
  return button;
}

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
      renderList();
      $("list").children[index].querySelector(".visibility").focus({ preventScroll: true });
      if (item.enabled && index === selected) updatePreview(index);
      else updatePreview();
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
  renderIcons();
  $("iconGap").value = item?.iconGap ?? "";
  $("iconMode").value = item?.iconMode || "";
  $("iconColor").value = item?.iconColor ?? draft.iconColor;
  refreshAllColors();
  $("durationSeconds").value = item?.durationSeconds ?? "";
  renderList();
  updatePreview(selected);
}

function mediaThumbnail(file, url) {
  const media = /\.webm$/i.test(file) ? document.createElement("video") : new Image();
  media.setAttribute("aria-hidden", "true");
  if (media.tagName === "VIDEO") {
    media.muted = true;
    media.playsInline = true;
    media.preload = "metadata";
  } else media.alt = "";
  media.src = url;
  return media;
}

function renderIcons() {
  const name = draft.items[selected]?.icon || "";
  const select = $("icon");
  for (const option of [...select.options]) option.remove();
  select.add(new Option("Без иконки", ""));
  const label = file => draft.iconNames[file] || file;
  const files = [...iconURLs.keys()].filter(file => !pending("icons", file)).sort((a, b) => label(a).localeCompare(label(b), "ru"));
  const counts = new Map();
  for (const file of files) counts.set(label(file), (counts.get(label(file)) || 0) + 1);
  for (const file of files) {
    const title = label(file);
    const duplicate = counts.get(title) > 1;
    const option = new Option(duplicate ? title + " · " + file : title, file);
    option.title = file;
    option.prepend(mediaThumbnail(file, iconURLs.get(file)));
    select.add(option);
  }
  if (name && !iconURLs.has(name)) select.add(new Option("Файл отсутствует · " + label(name), name));
  select.value = name;
}

function renderFonts() {
  for (const key of ["titleFont", "subtitleFont", "musicFont"]) {
    const select = field(key);
    select.replaceChildren(new Option("Системный · Segoe UI", ""));
    for (const file of resources) {
      if (!pending("fonts", file.name)) select.add(new Option(file.name, file.name));
    }
    const names = key === "musicFont" ? new Set([draft.musicFont, draft.titleFont]) : [draft[key]];
    for (const name of names) {
      if (name && !resources.some(file => file.name === name)) select.add(new Option("Файл отсутствует · " + name, name));
    }
    select.value = draft[key];
  }
}

function loadDraft(config) {
  removals.clear();
  draft = structuredClone(config);
  loadBarProfiles();
  renderFonts();
  for (const input of controls) {
    if (input.dataset.key.startsWith("bar")) continue;
    const value = draft[input.dataset.key];
    if (input.type === "checkbox") input.checked = value;
    else if (input.dataset.key === "backgroundType" && !draft.backgroundEnabled) input.value = "none";
    else input.value = value;
  }
  renderResourceLists();
  selectItem(0);
}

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
  const track = age >= 0 && age < 5000 && typeof state.title === "string" && state.title.trim()
    ? [state.artist, state.title].filter(value => typeof value === "string" && value.trim()).join(" — ")
    : "";
  if ($("musicStatus").textContent !== status) $("musicStatus").textContent = status;
  $("musicTrack").textContent = track;
  musicTransition.show(track || "Исполнитель — Название трека", draft);
  $("musicUpdated").textContent = Number.isFinite(state?.updatedAt)
    ? "Последнее обновление: " + new Date(state.updatedAt).toLocaleTimeString("ru-RU")
    : "";
  musicTimer = setTimeout(refreshMusic, 1000);
}

function openTab(id) {
  for (const button of document.querySelectorAll("[data-tab]")) {
    const active = button.dataset.tab === id;
    button.setAttribute("aria-pressed", active);
    $(button.dataset.tab).hidden = !active;
  }
  const showRotator = id !== "bar" && id !== "music";
  const returning = $("rotatorPane").hidden && showRotator;
  $("rotatorPane").hidden = !showRotator;
  $("barPane").hidden = id !== "bar" || !draft.barProfiles.length;
  $("musicPane").hidden = id !== "music";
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
    const target = key.startsWith("bar") ? activeBar() : draft;
    if (input.type === "number" || input.type === "range") target[key] = input.valueAsNumber;
    else if (input.type === "checkbox") target[key] = input.checked;
    else if (key === "autoFit" || key === "musicAutoFit") draft[key] = input.value === "true";
    else if (key === "backgroundType") {
      // Keep the last style in JSON even when the background is turned off.
      draft.backgroundEnabled = input.value !== "none";
      if (draft.backgroundEnabled) draft.backgroundType = input.value;
    }
    else if (key === "barPatternOutline" && input.value === target.barPatternColor) target[key] = "";
    else target[key] = input.value;
    if (key === "barShape" || key === "barSvg") {
      if (key === "barSvg") updateSvgOutline(target);
      renderBarSvgOptions();
      if (activeBar().barShape === "svg") fitBarSvg();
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

for (const key of ["title", "subtitle", "durationSeconds", "icon", "iconGap", "iconMode", "iconColor"]) {
  const input = $(key);
  input.oninput = () => {
    const item = draft.items[selected];
    if (input.type === "number" && !input.validity.valid) {
      updateStatus();
      message(key === "iconGap" ? "Отступ должен быть от 0 до 200 пикселей." : "Длительность должна быть от 1 до 3600 секунд.", true);
      return;
    }
    if (input.type === "number") item[key] = input.value === "" ? null : input.valueAsNumber;
    else item[key] = input.value;
    if (key === "iconMode" && item.iconMode === "custom" && !item.iconColor) {
      item.iconColor = draft.iconColor;
      $("iconColor").value = item.iconColor;
      refreshAllColors();
    }
    renderList();
    updatePreview(selected);
  };
}

$("add").onclick = () => {
  if (draft.items.length >= 100) return message("Можно добавить не больше 100 надписей.", true);
  draft.items.push({ id: newItemId(), title: "Новая надпись", subtitle: "", enabled: true, durationSeconds: null, icon: "", iconGap: null, iconMode: "", iconColor: null });
  selectItem(draft.items.length - 1);
  $("title").select();
};
$("undo").onclick = () => loadDraft(saved);
$("reset").onclick = () => {
  if (confirm("Заменить черновик стандартными настройками?")) loadDraft(RotatorConfig.defaults());
};
$("play").onclick = () => {
  if (preview.playing) {
    preview.stop();
    preview.show(preview.queue[preview.index]);
  } else preview.start(draft, true, draft.items.indexOf(preview.queue[preview.index]));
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
    if (entry.kind === "file" && RotatorConfig.isIcon(entry.name)) icons.push(await entry.getFile());
  }
  for (const url of iconURLs.values()) URL.revokeObjectURL(url);
  iconURLs.clear();
  iconFiles.clear();
  for (const face of document.fonts) {
    if (face.family.startsWith("RotatorFont")) document.fonts.delete(face);
  }
  loadedFonts.clear();
  loadedFontFaces.clear();
  window.rotatorFontRevision = draft.fontRevision;
  resources = fonts.sort((a, b) => a.name.localeCompare(b.name));
  for (const file of fonts) prepareFont(file.name, file);
  for (const file of icons) {
    iconFiles.set(file.name, file);
    iconURLs.set(file.name, URL.createObjectURL(file));
  }
  renderResourceLists();
  renderFonts();
  renderIcons();
  updatePreview();
}

function renderResourceLists() {
  $("pendingResources").hidden = !removals.size;
  $("pendingResources").textContent = "К удалению при сохранении — " + [...removals.keys()].join(", ");
  $("fontList").replaceChildren();
  for (const file of resources) {
    if (pending("fonts", file.name)) continue;
    const row = document.createElement("div");
    row.className = "row";
    const line = document.createElement("span");
    line.textContent = file.name + " · Пример текста";
    line.style.fontFamily = loadedFonts.get(file.name) + ", sans-serif";
    row.append(line, removalButton("fonts", file));
    $("fontList").append(row);
  }
  $("iconList").replaceChildren();
  for (const [file, url] of iconURLs) {
    if (pending("icons", file)) continue;
    const row = document.createElement("div");
    row.className = "row";
    const image = mediaThumbnail(file, url);
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.maxLength = 80;
    input.placeholder = "Название иконки";
    input.value = draft.iconNames[file] || "";
    input.oninput = () => {
      const name = input.value.trim();
      if (name) draft.iconNames[file] = name;
      else delete draft.iconNames[file];
      renderIcons();
      updateStatus();
    };
    label.append(file, input);
    row.append(image, label, removalButton("icons", iconFiles.get(file)));
    $("iconList").append(row);
  }
}

function removalButton(kind, file) {
  const button = action("Удалить", "Удалить " + file.name, () => confirmResourceRemoval(kind, file));
  button.className = "remove-file";
  return button;
}

async function confirmResourceRemoval(kind, file) {
  const dialog = $("removeResource");
  const { name } = file;
  const fonts = kind === "fonts";
  const usage = config => RotatorConfig.resourceUsage(config, kind, name);
  const current = usage(draft);
  const stored = usage(saved);
  const warnings = [];
  if (current.length && JSON.stringify(current) === JSON.stringify(stored)) {
    warnings.push("В черновике и сохранённых настройках — " + current.join(", "));
  } else {
    if (current.length) warnings.push("В черновике — " + current.join(", "));
    if (stored.length) warnings.push("В сохранённых настройках — " + stored.join(", "));
  }
  if (recovery) warnings.push("Не удалось проверить сохранённые настройки.");
  $("removeTitle").textContent = fonts ? "Удалить шрифт?" : "Удалить иконку?";
  $("removeFile").textContent = !fonts && draft.iconNames[name] ? draft.iconNames[name] + " · " + name : name;
  $("removeEffect").textContent = !current.length && !stored.length ? "" : fonts
    ? "Вместо удалённого шрифта будет использоваться системный."
    : "Надписи останутся в списке. Привязки к этой иконке будут сняты.";
  $("resourceUsage").textContent = "Проверяем резервные копии…";
  $("confirmRemoval").disabled = true;
  $("cancelRemoval").onclick = () => dialog.close();
  const applyRemoval = () => {
    removals.set(kind + "/" + name, { kind, file });
    RotatorConfig.detachResource(draft, kind, name);
    dialog.close();
    renderResourceLists();
    renderFonts();
    renderIcons();
    updatePreview();
  };
  $("confirmRemoval").onclick = applyRemoval;
  dialog.showModal();
  let matches = 0;
  let incomplete = false;
  try {
    for (const backup of await project.history()) {
      try {
        const config = RotatorConfig.normalize(JSON.parse(await readFile(project.backups, backup)));
        if (usage(config).length) matches++;
      } catch { incomplete = true; }
    }
  } catch { incomplete = true; }
  if (!dialog.open || $("confirmRemoval").onclick !== applyRemoval) return;
  if (matches) warnings.push("Резервных копий с этим файлом — " + matches);
  if (incomplete) warnings.push("Часть резервных копий проверить не удалось.");
  $("resourceUsage").textContent = warnings.join("\n\n");
  $("confirmRemoval").disabled = false;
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
const downloadStatus = $("downloadStatus");
const cancelDownload = $("cancelDownload");
let localIconFile;
let pressedOnDownloadBackdrop = false;

function selectLocalIcon(file) {
  localIconFile = file;
  if (file) downloadUrl.value = "";
  downloadUrl.required = !file;
  $("localIconName").textContent = file?.name || "или перетащите файл сюда";
  downloadStatus.textContent = "";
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
  const files = event.dataTransfer.files;
  if (files.length === 1) selectLocalIcon(files[0]);
  else downloadStatus.textContent = "Перетащите один файл из Проводника или вставьте прямую ссылку.";
};

for (const button of downloadButtons) {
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
    $("downloadName").autofocus = !fonts;
    downloadUrl.autofocus = fonts;
    pressedOnDownloadBackdrop = false;
    downloadDialog.showModal();
  };
}
function isDownloadBackdrop(event) {
  if (localIcon.hidden || event.target !== downloadDialog) return false;
  const { left, right, top, bottom } = downloadDialog.getBoundingClientRect();
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
}

cancelDownload.onclick = () => downloadDialog.close();
downloadDialog.onpointerdown = event => {
  pressedOnDownloadBackdrop = isDownloadBackdrop(event);
};
downloadDialog.onclick = event => {
  if (pressedOnDownloadBackdrop && isDownloadBackdrop(event)) cancelDownload.click();
};
downloadDialog.oncancel = event => { if (busy) event.preventDefault(); };
$("downloadForm").onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget;
  const file = localIconFile;
  const kind = downloadDialog.dataset.kind;
  downloadStatus.textContent = file ? "Проверяем файл…" : "Загружаем и проверяем файл…";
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
    downloadStatus.textContent = "";
    downloadDialog.close();
  } catch (error) {
    downloadStatus.textContent = filename ? "Файл сохранён. Обновите список на вкладке «Ресурсы»."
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
  const invalid = [...settingsInputs, ...profileInputs, $("durationSeconds"), $("iconGap")].find(input => !input.validity.valid);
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
  if (!DA_API_BASE && location.origin === DA_EDITOR) {
    fetch("/project-path").then(response => response.text()).then(value => {
      $("path").value = value;
    }).catch(() => {});
  }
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
document.addEventListener("DOMContentLoaded", initialize, { once: true });
