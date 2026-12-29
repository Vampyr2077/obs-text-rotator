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

function goalFilename(profile) {
  return "goal-" + profile.number + ".html";
}

function loadBarProfiles(goal) {
  const profile = activeProfile();
  $("goalSettings").hidden = !profile;
  $("goalProfilePicker").hidden = !profile;
  $("removeGoalProfile").hidden = !profile;
  $("barPane").hidden = !profile || $("bar").hidden;
  if (!profile) {
    $("goalProfile").replaceChildren();
    $("goalProfileName").setCustomValidity("");
    previewGoal = null;
    return;
  }
  activeProfileId = profile.id;
  const select = $("goalProfile");
  select.replaceChildren(...draft.barProfiles.map(item => new Option(item.name, item.id)));
  select.value = profile.id;
  $("goalProfileName").value = profile.name;
  $("goalProfileName").setCustomValidity("");
  loadGoalLink(profile);
  $("fetchGoalStatus").textContent = "";
  $("goalOutput").textContent = "OBS · " + goalFilename(profile);
  $("barMarkup").value = "";
  try { $("barMarkup").value = localStorage.getItem(barMarkupKey()) || ""; } catch {}
  renderBarSvgOptions();
  syncBarControls();
  readProfileGoal(profile, goal);
}

$("goalProfile").onchange = () => {
  activeProfileId = $("goalProfile").value;
  loadBarProfiles();
};

$("removeGoalProfile").onclick = async () => {
  const profile = activeProfile();
  const folder = project;
  if (!folder) {
    $("fetchGoalStatus").textContent = "Подключите папку data для удаления полоски.";
    return;
  }
  const name = /^data\/goals\/([1-9]\d*\.json)$/.exec(profile.file)?.[1];
  const effect = DA_API_BASE
    ? "При сохранении синхронизация остановится. Удалите " + goalFilename(profile) + " вручную."
    : "При сохранении будут удалены " + goalFilename(profile) + (name ? " и данные сбора." : ".");
  if (!confirm("Удалить полоску «" + profile.name + "»?\n" + effect)) return;
  lockEditor(true);
  try {
    if (name && !DA_API_BASE) {
      try {
        const file = await (await folder.goals.getFileHandle(name)).getFile();
        removals.set("goals/" + name, { kind: "goals", file });
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
      }
    }
    removals.set(goalFilename(profile), {
      kind: "goalHtml", id: profile.id, number: profile.number, remote: Boolean(profile.readKey)
    });
    draft.barProfiles = draft.barProfiles.filter(item => item !== profile);
    loadBarProfiles();
  } catch {
    $("fetchGoalStatus").textContent = "Не удалось проверить файл сбора. Проверьте доступ к папке data.";
  } finally {
    lockEditor(false);
  }
};
$("goalProfileName").oninput = () => {
  const input = $("goalProfileName");
  input.setCustomValidity(input.value.trim() ? "" : "Введите название профиля.");
  activeProfile().name = input.value.trim();
  $("goalProfile").selectedOptions[0].textContent = activeProfile().name;
  updateStatus();
};
$("addGoalProfile").onclick = () => {
  $("createGoalStatus").textContent = "";
  $("newGoalUrl").value = "";
  $("newGoalUrl").setCustomValidity("");
  $("createGoal").showModal();
};
$("cancelGoal").onclick = () => $("createGoal").close();
$("createGoal").onclose = () => { $("newGoalUrl").value = ""; };
$("newGoalUrl").oninput = () => $("newGoalUrl").setCustomValidity("");
$("createGoalForm").onsubmit = async event => {
  event.preventDefault();
  const submit = $("createGoalSubmit");
  if (submit.disabled) return;
  const link = readGoalLink($("newGoalUrl"));
  if (!link) return;
  const dialog = $("createGoal");
  const input = $("newGoalUrl");
  const originalDraft = draft;
  submit.disabled = true;
  input.readOnly = true;
  $("createGoalStatus").textContent = "Получаю данные сбора…";
  const id = crypto.randomUUID();
  let result;
  try {
    result = await fetchGoalData(link, { id });
  } catch (error) {
    $("createGoalStatus").textContent = error.message;
    return;
  } finally {
    submit.disabled = false;
    input.readOnly = false;
  }
  if (!dialog.open || draft !== originalDraft || input.value.trim() !== link.url) return;
  const number = draft.nextBarNumber++;
  const profile = {
    id,
    readKey: result.readKey,
    number,
    name: "Полоска " + number,
    file: goalDataPath(link.goalId),
    goalId: link.goalId,
    style: structuredClone(activeProfile()?.style ?? Object.fromEntries(
      Object.entries(draft).filter(([key]) => key.startsWith("bar") && key !== "barProfiles")
    ))
  };
  profile.style.barSyncSeconds = 5;
  draft.barProfiles.push(profile);
  rememberGoalLink(profile, link);
  activeProfileId = profile.id;
  loadBarProfiles(result.data);
  updateStatus();
  dialog.close();
};
$("downloadGoal").onclick = () => {
  const profile = activeProfile();
  // Make the downloaded overlay self-contained with respect to its appearance.
  // OBS must not depend on a possibly stale data/config.json for SVG selection.
  const encode = value => btoa(unescape(encodeURIComponent(value || "")));
  const svgSource = barSvgFiles.get(profile.style.barSvg)?.source || "";
  const outlineSource = barSvgFiles.get(profile.style.barOutlineFile)?.source || "";
  const html = '<!doctype html><html lang="ru" data-profile="' + profile.id +
    '" data-style="' + encode(JSON.stringify(profile.style)) +
    '" data-svg="' + encode(svgSource) + '" data-outline="' + encode(outlineSource) +
    '"><meta charset="utf-8"><title>Сбор донатов</title><script defer src="assets/js/config.js"></script><script defer src="custom-goal/server-address.js"></script><script defer src="custom-goal/goal.js"></script><script defer src="custom-goal/overlay.js"></script><body></body></html>';
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  link.download = goalFilename(profile);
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
      source,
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
  if ($("barMarkup").value.trim()) return $("barMarkup").value;
  const title = $("barSample").value === "long"
    ? "Сбор на новый игровой микрофон и звуковую карту для стрима, спасибо всем!" : "Сбор на микрофон";
  return barTemplate(activeBar(), title, sampleTotal());
}
function sampleTotal() {
  return goalTotal({ goal_amount: 20000, currency: "₴" }, $("barPercent").valueAsNumber * 200);
}
function applyBarPercent() {
  const percent = $("barPercent").valueAsNumber;
  const fromGoal = $("barSample").value === "goal" && previewGoal;
  $("barPercentOut").textContent = fromGoal
    ? Number(($("goalAmount").valueAsNumber / previewGoal.goal_amount * 100).toFixed(2))
    : percent;
  const doc = $("barFrame").contentDocument;
  if (!doc) return;
  const total = doc.querySelector(".progress-text b");
  if (total && fromGoal) total.textContent = goalTotal(previewGoal, $("goalAmount").valueAsNumber);
  else if (total && !$("barMarkup").value.trim()) total.textContent = sampleTotal();
  try {
    const selector = fromGoal ? ".progress-fill" : barSelector(activeBar().barFillSel, ".progress-fill");
    doc.querySelectorAll(selector).forEach(element => setBarProgress(element, percent));
  } catch {}
}
function refreshBar(force = false) {
  if (!activeProfile()) return;
  const keys = Object.keys(activeBar());
  const signature = JSON.stringify([keys.map(key => activeBar()[key]), draft.titleFont, barFontData?.name, $("barSample").value, $("goalAmount").value, $("barMarkup").value]);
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
  $("barSample").value = "short";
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
