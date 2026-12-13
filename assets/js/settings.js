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
let recovery = false;
let resources = [];
let iconURLs = [];

const preview = new Rotator($("preview"), item => {
  const index = draft.items.indexOf(item);
  $("position").textContent = index < 0 ? "Нет надписей" : (index + 1) + " / " + draft.items.length;
  $("play").classList.toggle("playing", preview.playing);
  $("play").setAttribute("aria-label", preview.playing ? "Пауза" : "Запустить ротацию");
  showWarning();
});

function showWarning() {
  $("warning").textContent = $("preview").dataset.clipped === "true"
    ? `Текст выходит за границы ${draft.width} × ${draft.height}. Уменьшите шрифт или сократите надпись.` : "";
}
document.addEventListener("rotatorfont", showWarning);
document.addEventListener("rotatorfonterror", event => {
  $("warning").textContent = `Не удалось загрузить шрифт «${event.detail.name}». Проверьте файл в data/fonts.`;
});

function message(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

function dirty() {
  return JSON.stringify(saved) !== JSON.stringify(draft);
}

function updateStatus() {
  const changed = dirty();
  $("undo").disabled = !changed || busy;
  $("save").disabled = busy || !project || (!changed && !recovery);
  $("scan").disabled = busy || !project;
  if (recovery) message("Не удалось прочитать config.json. Восстановите копию или сохраните текущие настройки.", true);
  else if (changed) message(project ? "Есть несохранённые изменения" : "Черновик · подключите папку для сохранения");
  else message(project ? "Все изменения сохранены" : "Демонстрационный режим");
}

function updatePreview() {
  const wasPlaying = preview.playing;
  const current = preview.queue?.[preview.index];
  const currentSelection = current ? draft.items.findIndex(item => item.id === current.id) : selected;
  preview.start(draft, wasPlaying, currentSelection >= 0 ? currentSelection : selected, true, false);
  $("previewSize").textContent = `${draft.width} × ${draft.height} px`;
  const multiple = preview.queue.length > 1;
  for (const id of ["play", "previous", "next"]) $(id).disabled = !multiple;
  field("direction").disabled = draft.animation !== "slide";
  field("motionDurationMs").disabled = field("animateFirst").disabled = draft.animation === "none";
  field("subtitleFont").disabled = !draft.separateSubtitleFont;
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
    row.append(select, up, down, duplicate, remove);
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
  $("enabled").checked = item?.enabled ?? false;
  renderList();
  updatePreview();
}

function renderFonts() {
  for (const key of ["titleFont", "subtitleFont"]) {
    const select = field(key);
    select.replaceChildren(new Option("Системный · Segoe UI", ""));
    for (const name of resources) select.add(new Option(name, name));
    if (draft[key] && !resources.includes(draft[key])) select.add(new Option("Файл отсутствует · " + draft[key], draft[key]));
    select.value = draft[key];
  }
}

function loadDraft(config) {
  draft = structuredClone(config);
  renderFonts();
  for (const input of controls) {
    const value = draft[input.dataset.key];
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
  }
  refreshAllColors();
  selectItem(0);
}

function openTab(id) {
  for (const button of document.querySelectorAll("[data-tab]")) {
    const active = button.dataset.tab === id;
    button.setAttribute("aria-pressed", active);
    $(button.dataset.tab).hidden = !active;
  }
  $("rotatorPane").hidden = id === "bar";
  $("barPane").hidden = id !== "bar";
}

for (const tab of document.querySelectorAll("[data-tab]")) tab.onclick = () => openTab(tab.dataset.tab);
for (const input of controls) {
  const key = input.dataset.key;
  if (input.type === "number") {
    [input.min, input.max] = RotatorConfig.limits[key];
    input.step = /^(width|height|bar(Width|Height|Radius|Glow))$/.test(key) ? "1" : "any";
    input.required = true;
  }
  const commitControl = () => {
    if (input.type === "number" || input.type === "range") draft[key] = input.valueAsNumber;
    else if (input.type === "checkbox") draft[key] = input.checked;
    else if (key === "autoFit") draft[key] = input.value === "true";
    else draft[key] = input.value;
    if (input.validity.valid) updatePreview();
    else {
      updateStatus();
      message(`Проверьте введённое значение поля «${key}».`, true);
    }
  };
  if (input.tagName === "SELECT") input.addEventListener("change", commitControl);
  else input.addEventListener("input", commitControl);
}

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
    updatePreview();
  };
}

$("add").onclick = () => {
  if (draft.items.length >= 100) return message("Можно добавить не больше 100 надписей.", true);
  draft.items.push({ id: newItemId(), title: "Новая надпись", subtitle: "", enabled: true, durationSeconds: null });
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
  } else preview.start(draft, true, draft.items.findIndex(item => item.id === preview.queue[preview.index]?.id), true);
};
for (const [id, delta] of [["previous", -1], ["next", 1]]) {
  $(id).onclick = () => {
    preview.stop();
    preview.step(delta);
  };
}

async function scanResources() {
  const fonts = [];
  const icons = [];
  for await (const entry of project.fonts.values()) {
    if (entry.kind === "file" && /\.(woff2?|otf|ttf)$/i.test(entry.name)) fonts.push(await entry.getFile());
  }
  for await (const entry of project.icons.values()) {
    if (entry.kind === "file" && /\.(png|svg|webp)$/i.test(entry.name)) icons.push(await entry.getFile());
  }
  for (const url of iconURLs) URL.revokeObjectURL(url);
  iconURLs = [];
  for (const face of document.fonts) {
    if (face.family.startsWith("RotatorFont")) document.fonts.delete(face);
  }
  loadedFonts.clear();
  loadedFontFaces.clear();
  window.rotatorFontRevision = draft.fontRevision;
  resources = fonts.map(file => file.name).sort();
  $("fontList").replaceChildren();
  $("iconList").replaceChildren();
  for (const file of fonts) {
    prepareFont(file.name, file);
    const line = document.createElement("div");
    line.textContent = file.name + " · Пример текста";
    line.style.fontFamily = loadedFonts.get(file.name) + ", sans-serif";
    $("fontList").append(line);
  }
  for (const file of icons) {
    const row = document.createElement("div");
    row.className = "row";
    const image = new Image();
    image.alt = "";
    image.src = URL.createObjectURL(file);
    iconURLs.push(image.src);
    row.append(image, file.name);
    $("iconList").append(row);
  }
  renderFonts();
  updatePreview();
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
    if (recovery) openTab("preferences");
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
$("scan").onclick = () => {
  draft.fontRevision = Math.max(Date.now(), draft.fontRevision + 1);
  updateStatus();
  scanResources().catch(error => message("Не удалось обновить ресурсы: " + error.message, true));
};

$("save").onclick = async () => {
  const invalid = controls.find(input => !input.validity.valid) ||
    ($("durationSeconds").value !== "" && !$("durationSeconds").validity.valid ? $("durationSeconds") : null);
  if (invalid) {
    openTab(invalid.closest("section").id);
    invalid.reportValidity();
    return;
  }
  const problem = draft.items.findIndex(item => item.durationSeconds !== null &&
    (!Number.isFinite(item.durationSeconds) || item.durationSeconds < 1 || item.durationSeconds > 3600));
  if (problem >= 0) {
    openTab("messages");
    selectItem(problem);
    $("durationSeconds").reportValidity();
    return;
  }
  lockEditor(true);
  let result;
  let failed = false;
  try {
    const config = RotatorConfig.normalize(draft);
    result = await project.save(config);
    saved = config;
    recovery = false;
    await showHistory().catch(() => { result = "Сохранено. Список копий недоступен."; });
  } catch (error) {
    failed = true;
    result = error.message;
    if (error.name === "NotAllowedError") {
      $("setup").hidden = false;
      $("reconnect").hidden = false;
    }
  } finally {
    lockEditor(false);
    if (result) message(result, failed);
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
