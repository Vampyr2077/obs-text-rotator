"use strict";

function barMarkupKey() {
  return "rotator-bar-markup" + (activeProfile().id === "1" ? "" : "-" + activeProfile().id);
}
const BAR_MIME = {ttf:"font/ttf",otf:"font/otf",woff:"font/woff",woff2:"font/woff2"};
let barFontData = null;
let barSignature = "";
let barSvgFiles = new Map();
let activeProfileId = "1";

function activeProfile() {
  return draft.barProfiles.find(profile => profile.id === activeProfileId) ?? draft.barProfiles[0];
}

function activeBar() {
  return activeProfile()?.style ?? draft;
}

function loadBarProfiles() {
  const profile = activeProfile();
  $("goalSettings").hidden = !profile;
  $("goalProfilePicker").hidden = !profile;
  $("barPane").hidden = !profile || $("bar").hidden;
  if (!profile) {
    $("goalProfile").replaceChildren();
    $("goalProfileName").setCustomValidity("");
    return;
  }
  activeProfileId = profile.id;
  const select = $("goalProfile");
  select.replaceChildren(...draft.barProfiles.map(item => new Option(item.name, item.id)));
  select.value = profile.id;
  $("goalProfileName").value = profile.name;
  $("goalProfileName").setCustomValidity("");
  const source = $("goalSource");
  if (![...source.options].some(option => option.value === profile.file)) {
    source.add(new Option(profile.file));
  }
  source.value = profile.file;
  $("goalOutput").textContent = "OBS · " + (profile.id === "1" ? "goal.html" : "goal-" + profile.id + ".html");
  $("downloadGoal").hidden = profile.id === "1";
  $("barMarkup").value = "";
  try { $("barMarkup").value = localStorage.getItem(barMarkupKey()) || ""; } catch {}
  renderBarSvgOptions();
  syncBarControls();
  readProfileGoal(profile);
}

$("goalProfile").onchange = () => {
  activeProfileId = $("goalProfile").value;
  loadBarProfiles();
};
$("goalProfileName").oninput = () => {
  const input = $("goalProfileName");
  input.setCustomValidity(input.value.trim() ? "" : "Введите название профиля.");
  activeProfile().name = input.value.trim();
  $("goalProfile").selectedOptions[0].textContent = activeProfile().name;
  updateStatus();
};
$("goalSource").onchange = () => {
  activeProfile().file = $("goalSource").value;
  readProfileGoal(activeProfile());
  updateStatus();
};
$("addGoalProfile").onclick = () => {
  $("newGoalFile").value = "goal.json";
  $("createGoal").showModal();
};
$("cancelGoal").onclick = () => $("createGoal").close();
$("createGoalForm").onsubmit = event => {
  event.preventDefault();
  const first = !draft.barProfiles.length;
  const profile = {
    id: first ? "1" : crypto.randomUUID(),
    name: "Полоска " + (draft.barProfiles.length + 1),
    file: $("newGoalFile").value,
    style: structuredClone(activeProfile()?.style ?? Object.fromEntries(
      Object.entries(draft).filter(([key]) => key.startsWith("bar") && key !== "barProfiles")
    ))
  };
  draft.barProfiles.push(profile);
  activeProfileId = profile.id;
  loadBarProfiles();
  updateStatus();
  $("createGoal").close();
};
$("downloadGoal").onclick = () => {
  const id = activeProfile().id;
  const html = '<!doctype html><html lang="ru" data-profile="' + id +
    '"><meta charset="utf-8"><title>Сбор донатов</title><script defer src="assets/js/config.js"></script><script defer src="custom-goal/goal.js"></script><script defer src="custom-goal/overlay.js"></script><body></body></html>';
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  link.download = "goal-" + id + ".html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

async function scanBarSvg() {
  const files = new Map();
  for await (const entry of project.svg.values()) {
    if (entry.kind !== "file" || !/\.svg$/i.test(entry.name)) continue;
    const source = await (await entry.getFile()).text();
    const root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    if (root.localName !== "svg") continue;
    const box = root.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
    const width = box?.[2] || parseFloat(root.getAttribute("width"));
    const height = box?.[3] || parseFloat(root.getAttribute("height"));
    files.set(entry.name, {
      ratio: width / height,
      url: "data:image/svg+xml," + encodeURIComponent(source).replaceAll("'", "%27")
    });
  }
  barSvgFiles = files;
  for (const profile of draft.barProfiles) updateSvgOutline(profile.style);
  renderBarSvgOptions();
  updateStatus();
  if (!$("bar").hidden) refreshBar(true);
}

function updateSvgOutline(style) {
  const name = style.barSvg.replace(/-engraved\.svg$/, "-outline.svg");
  style.barOutlineFile = !Object.hasOwn(engravedOutlines, style.barSvg) &&
    name !== style.barSvg && barSvgFiles.has(name) ? name : "";
}

function renderBarSvgOptions() {
  $("barSvgOptions").hidden = activeBar().barShape !== "svg";
  $("barPatternOptions").hidden = activeBar().barShape !== "svg";
  const hasPatterns = Object.hasOwn(engravedOutlines, activeBar().barSvg) || Boolean(activeBar().barOutlineFile);
  $("barRevealOption").hidden = !hasPatterns;
  const select = field("barSvg");
  select.replaceChildren(new Option("Выберите файл", ""));
  for (const name of [...barSvgFiles.keys()].sort()) {
    if (name.endsWith("-outline.svg") && barSvgFiles.has(name.replace(/-outline\.svg$/, "-engraved.svg"))) continue;
    select.add(new Option(name, name));
  }
  if (activeBar().barSvg && !barSvgFiles.has(activeBar().barSvg)) {
    select.add(new Option("Файл отсутствует · " + activeBar().barSvg, activeBar().barSvg));
  }
  select.value = activeBar().barSvg;
  $("barSvgNote").textContent = !project ? "Подключите папку данных." :
    !barSvgFiles.size ? "Поместите SVG в data/svg и обновите список." : "";
}

function fitBarSvg() {
  const ratio = barSvgFiles.get(activeBar().barSvg)?.ratio;
  if (!Number.isFinite(ratio) || ratio <= 0) return;
  const [min, max] = RotatorConfig.limits.barHeight;
  activeBar().barHeight = Math.max(min, Math.min(max, Math.round(activeBar().barWidth / ratio)));
  field("barHeight").value = activeBar().barHeight;
}

$("barSvgRefresh").onclick = async () => {
  if (!project) return;
  try {
    await scanBarSvg();
  } catch (error) {
    $("barSvgNote").textContent = "Не удалось обновить список SVG. " + error.message;
  }
};

function barFont() {
  return activeBar().barEmbedFont && draft.titleFont && barFontData?.name === draft.titleFont ? barFontData : null;
}
async function loadBarFont() {
  const name = draft.titleFont;
  if (!activeBar().barEmbedFont || !name) { barFontData = null; updateBarFontNote(); return; }
  if (barFontData?.name === name) { updateBarFontNote(); return; }
  if (!project) { barFontData = null; updateBarFontNote("Подключите папку данных, чтобы встроить шрифт."); return; }
  try {
    const file = await (await project.fonts.getFileHandle(name)).getFile();
    const mime = BAR_MIME[name.split(".").pop().toLowerCase()] || "font/ttf";
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve("data:" + mime + ";base64," + String(reader.result).split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    if (draft.titleFont !== name) return;
    barFontData = {name,url,size:file.size};
  } catch {
    barFontData = null;
    updateBarFontNote("Не удалось прочитать файл шрифта.");
    refreshBar(true);
    return;
  }
  updateBarFontNote();
  refreshBar(true);
}
function updateBarFontNote(error) {
  const note = $("barFontNote");
  if (!note) return;
  if (error) note.textContent = error;
  else if (!activeBar().barEmbedFont) note.textContent = "";
  else if (!draft.titleFont) note.textContent = "У ротатора выбран системный шрифт: встраивать нечего.";
  else if (barFontData?.name === draft.titleFont) {
    const kb = Math.round(barFontData.size * 4 / 3 / 1024);
    note.textContent = "Шрифт встроен в CSS: около " + kb + " КБ." + (kb > 300 ? " Это очень длинный код: проще установить шрифт в Windows и указать его имя выше." : "") +
      " Если страница DonationAlerts запрещает шрифты из data:, он не применится.";
  } else note.textContent = "Читаю шрифт…";
}
function barMarkup() {
  if ($("barSample").value === "goal" && previewGoal) {
    return goalMarkup(activeBar(), previewGoal, $("goalAmount").valueAsNumber);
  }
  let custom = "";
  try { custom = localStorage.getItem(barMarkupKey()) || ""; } catch {}
  if (custom.trim()) return custom;
  const long = $("barSample").value === "long";
  const title = long ? "Сбор на новый игровой микрофон и звуковую карту для стрима, спасибо всем!" : "Сбор на микрофон";
  return barTemplate(draft, title, sampleTotal());
}
function sampleTotal() {
  const amount = $("barPercent").valueAsNumber * 200;
  return goalTotal({ goal_amount: 20000, currency: "₴" }, amount);
}
function applyBarPercent() {
  const percent = Number($("barPercent").value);
  const fromGoal = $("barSample").value === "goal" && previewGoal;
  $("barPercentOut").textContent = fromGoal
    ? Number(($("goalAmount").valueAsNumber / previewGoal.goal_amount * 100).toFixed(2))
    : percent;
  const doc = $("barFrame").contentDocument;
  if (!doc) return;
  const total = doc.querySelector(".progress-text b");
  if (total && fromGoal) {
    total.textContent = goalTotal(previewGoal, $("goalAmount").valueAsNumber);
  } else if (total && !$("barMarkup").value.trim()) {
    total.textContent = sampleTotal();
  }
  try {
    const selector = fromGoal ? ".progress-fill" : barSelector(activeBar().barFillSel, ".progress-fill");
    doc.querySelectorAll(selector).forEach(element => {
      setBarProgress(element, percent);
    });
  } catch {}
}
function refreshBar(force = false) {
  if (!activeProfile()) return;
  const keys = Object.keys(activeBar());
  const signature = JSON.stringify([keys.map(key => activeBar()[key]), draft.titleFont, barFontData?.name, $("barSample").value, $("barMarkup").value, $("goalAmount").value]);
  if (!force && signature === barSignature) return;
  barSignature = signature;
  const svg = barSvgFiles.get(activeBar().barSvg)?.url;
  const outline = barSvgFiles.get(activeBar().barOutlineFile)?.url;
  $("barCss").value = buildBarCss(activeBar(), barFont(), svg, outline);
  const css = $("barSample").value === "goal" ? goalCss(activeBar(), barFont(), svg, outline) : $("barCss").value;
  const mug = activeBar().barShape === "mug";
  const trackWidth = activeBar().barWidth;
  const trackHeight = activeBar().barHeight;
  $("barSize").textContent = mug
    ? trackWidth + " × " + trackHeight + " px · кружка стоит вертикально"
    : trackWidth + " × " + trackHeight + " px";
  const naturalWidth = Math.max(180, trackWidth + 48);
  const naturalHeight = Math.max(150, trackHeight + 96);
  const frame = $("barFrame");
  frame.style.width = naturalWidth + "px";
  frame.style.height = naturalHeight + "px";
  const scale = Math.min(1, ($("barStage").clientWidth || naturalWidth) / naturalWidth);
  frame.style.transform = "scale(" + scale + ")";
  $("barStage").style.height = Math.ceil(naturalHeight * scale) + "px";
  frame.onload = applyBarPercent;
  frame.srcdoc = '<!doctype html><meta charset="utf-8"><style>' +
    BAR_BASE_CSS + "</style><style>" + css + "</style>" + barMarkup();
}
function syncBarControls() {
  for (const input of controls.filter(item => item.dataset.key.startsWith("bar"))) {
    const value = input.dataset.key === "barPatternOutline"
      ? activeBar().barPatternOutline || activeBar().barPatternColor
      : activeBar()[input.dataset.key];
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
  }
  refreshAllColors();
}
document.addEventListener("draftchanged", () => {
  if ($("bar").hidden || !activeProfile()) return;
  if (!activeBar().barPatternOutline) {
    const input = field("barPatternOutline");
    input.value = activeBar().barPatternColor;
    input.nextElementSibling.style.setProperty("--swatch", input.value);
    input.nextElementSibling.textContent = input.value;
  }
  loadBarFont();
  refreshBar();
});
document.querySelector('[data-tab="bar"]').addEventListener("click", () => {
  loadBarFont();
  refreshBar(true);
});
$("barPercent").addEventListener("input", () => {
  if ($("barSample").value === "goal" && previewGoal) {
    $("goalAmount").value = (previewGoal.goal_amount * $("barPercent").valueAsNumber / 100).toFixed(2);
  }
  applyBarPercent();
});
$("barSample").addEventListener("change", () => refreshBar(true));
$("barFromRotator").onclick = () => {
  Object.assign(activeBar(), {
    barTrackColor: draft.backgroundColor, barFillColor: draft.accentColor, barFillEndColor: draft.mutedColor,
    barTextColor: draft.textColor, barEmbedFont: Boolean(draft.titleFont)
  });
  syncBarControls();
  updateStatus();
  loadBarFont();
  refreshBar(true);
};

$("barMarkup").addEventListener("input", () => {
  if ($("barSample").value === "goal") $("barSample").value = "short";
  try { localStorage.setItem(barMarkupKey(), $("barMarkup").value); } catch {}
  refreshBar(true);
});
$("barMarkupClear").onclick = () => {
  $("barSample").value = "short";
  $("barMarkup").value = "";
  try { localStorage.removeItem(barMarkupKey()); } catch {}
  refreshBar(true);
};
$("barCopy").onclick = async () => {
  const status = $("barCopyStatus");
  try {
    await navigator.clipboard.writeText($("barCss").value);
    status.textContent = "Скопировано. Вставьте в «Пользовательский CSS» источника.";
  } catch {
    $("barCss").select();
    status.textContent = document.execCommand("copy") ? "Скопировано." : "Выделите текст и нажмите Ctrl+C.";
  }
};
