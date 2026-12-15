"use strict";

// Генератор CSS для виджета цели DonationAlerts.
const BAR_TREE = [[50,0],[68,28],[58,28],[78,52],[64,52],[92,80],[58,80],[58,100],[42,100],[42,80],[8,80],[36,52],[22,52],[42,28],[32,28]];
// Высокая немецкая пивная кружка: широкая кромка, тяжёлое дно и большая ручка.
const BAR_MUG = [[18,0],[68,0],[72,3],[72,24],[81,24],[91,27],[97,34],[100,42],[100,58],[97,66],[91,73],[81,76],[72,76],[72,96],[68,100],[18,100],[14,96],[14,4]];
const BAR_MARKUP_KEY = "rotator-bar-markup";
const BAR_MIME = {ttf:"font/ttf",otf:"font/otf",woff:"font/woff",woff2:"font/woff2"};
let barFontData = null;
let barSignature = "";

function barSelector(value, fallback) {
  const text = String(value || "").trim();
  return text && !/[{};<>\\]/.test(text) ? text : fallback;
}
function barPolygon(rotated) {
  return "polygon(" + BAR_TREE.map(([x,y]) => rotated ? (100-y)+"% "+x+"%" : x+"% "+y+"%").join(", ") + ")";
}
function barMugPolygon(rotated) {
  return "polygon(" + BAR_MUG.map(([x,y]) => rotated ? (100-y)+"% "+x+"%" : x+"% "+y+"%").join(", ") + ")";
}
function buildBarCss(c, font) {
  const track = barSelector(c.barTrackSel, ".progress-track");
  const fill = barSelector(c.barFillSel, ".progress-fill");
  const text = barSelector(c.barTextSel, ".progress-text");
  const vertical = c.barFill === "vertical";
  const tree = c.barShape === "tree";
  const mug = c.barShape === "mug";
  const radius = tree || mug || c.barShape === "bar" ? "0" : c.barShape === "pill" ? "9999px" : c.barRadius + "px";
  const system = String(c.barFontFamily || "").trim();
  const family = font ? '"RotatorBarFont", sans-serif' : system ? '"' + system + '", sans-serif' : "";
  const rule = (selector, declarations) => selector + " {\n  " + declarations.map(line => line + " !important;").join("\n  ") + "\n}";
  const lines = [
    "/* Text Rotator · донат-полоска. Вставьте в «Пользовательский CSS» источника OBS. */",
    "body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }",
    ":root { --rt-w: " + c.barWidth + "px; --rt-h: " + c.barHeight + "px; --rt-track: " + c.barTrackColor +
      "; --rt-fill: " + c.barFillColor + "; --rt-fill-end: " + c.barFillEndColor + "; --rt-text: " + c.barTextColor + "; }"
  ];
  if (font) lines.push('@font-face { font-family: "RotatorBarFont"; src: url("' + font.url + '"); }');
  const box = mug
    ? ["width: var(--rt-h)", "height: var(--rt-w)"]
    : vertical
    ? ["width: var(--rt-h)", "height: var(--rt-w)", "transform: rotate(-90deg)",
       "margin: calc((var(--rt-h) - var(--rt-w)) / 2) calc((var(--rt-w) - var(--rt-h)) / 2)"]
    : ["width: var(--rt-w)", "height: var(--rt-h)"];
  const trackRules = ["box-sizing: border-box", ...box, "background: var(--rt-track)", "border-radius: " + radius, "overflow: hidden"];
  if (c.barTextInside && !mug) trackRules.push("position: relative");
  if (tree) trackRules.push("clip-path: " + barPolygon(vertical));
  else if (mug) trackRules.push("position: relative", "clip-path: " + barMugPolygon(false));
  else if (c.barGlow > 0) trackRules.push("box-shadow: 0 0 " + c.barGlow + "px var(--rt-fill)");
  lines.push(rule(track, trackRules));
  const fillRules = ["height: 100%", "background: linear-gradient(90deg, var(--rt-fill), var(--rt-fill-end))", "border-radius: 0"];
  if (mug && vertical) {
    const ratio = (c.barWidth / c.barHeight).toFixed(4);
    fillRules.push("position: absolute", "left: 100%", "bottom: 0", "height: var(--rt-h)",
      "transform-origin: bottom left", "transform: rotate(-90deg) scaleX(" + ratio + ")");
  }
  lines.push(rule(fill, fillRules));
  if (mug) {
    const hole = ["left: 79%", "top: 32%", "width: 13%", "height: 36%"];
    lines.push(rule(track + "::after", ["content: \"\"", "position: absolute", ...hole,
      "background: var(--rt-track)", "border-radius: 9999px", "pointer-events: none"]));
  }
  const textRules = ["color: var(--rt-text)"];
  if (family) textRules.push("font-family: " + family);
  if (c.barTextInside) {
    if (mug) textRules.push(
      "position: absolute", "z-index: 2", "left: 17%", "top: 7%", "width: 52%", "height: 86%",
      "display: flex", "flex-direction: column", "align-items: center", "justify-content: center",
      "box-sizing: border-box", "margin: 0", "max-width: none", "padding: 4%",
      "font-size: clamp(8px, 4vw, 22px)", "line-height: 1.12", "text-align: center",
      "white-space: normal", "overflow: hidden", "overflow-wrap: anywhere", "word-break: normal"
    );
    else if (tree) {
      const area = vertical
        ? ["left: 20%", "top: 32%", "width: 22%", "height: 36%"]
        : ["left: 32%", "top: 58%", "width: 36%", "height: 22%"];
      textRules.push("position: absolute", "z-index: 2", ...area,
        "display: flex", "flex-direction: column", "align-items: center", "justify-content: center", "box-sizing: border-box",
        "margin: 0", "max-width: none", "padding: 2%", "font-size: clamp(8px, 2.5vw, 14px)",
        "line-height: 1.1", "white-space: normal", "overflow: hidden", "overflow-wrap: anywhere", "text-align: center");
      if (vertical) textRules.push("transform: rotate(90deg)");
    }
    else {
      textRules.push("position: absolute", "z-index: 2", "inset: 4%", "display: flex", "align-items: center",
        "justify-content: center", "box-sizing: border-box", "margin: 0", "max-width: none", "padding: 2%",
        "font-size: clamp(8px, 3vw, 22px)", "line-height: 1.12", "white-space: normal", "overflow: hidden",
        "overflow-wrap: anywhere", "text-align: center");
      if (vertical) textRules.push("transform: rotate(90deg)");
    }
  }
  lines.push(rule(text, textRules));
  return lines.join("\n");
}
function barFont() {
  return draft.barEmbedFont && draft.titleFont && barFontData?.name === draft.titleFont ? barFontData : null;
}
async function loadBarFont() {
  const name = draft.titleFont;
  if (!draft.barEmbedFont || !name) { barFontData = null; updateBarFontNote(); refreshBar(true); return; }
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
  else if (!draft.barEmbedFont) note.textContent = "";
  else if (!draft.titleFont) note.textContent = "У ротатора выбран системный шрифт: встраивать нечего.";
  else if (barFontData?.name === draft.titleFont) {
    const kb = Math.round(barFontData.size * 4 / 3 / 1024);
    note.textContent = "Шрифт встроен в CSS: около " + kb + " КБ." + (kb > 300 ? " Это очень длинный код: проще установить шрифт в Windows и указать его имя выше." : "") +
      " Если страница DonationAlerts запрещает шрифты из data:, он не применится.";
  } else note.textContent = "Читаю шрифт…";
}
function barMarkup() {
  let custom = "";
  try { custom = localStorage.getItem(BAR_MARKUP_KEY) || ""; } catch {}
  if (custom.trim()) return custom;
  const long = $("barSample").value === "long";
  const title = long ? "Сбор на новый игровой микрофон и звуковую карту для стрима, спасибо всем!" : "Сбор на микрофон";
  const label = '<div class="progress-text"><span>' + title + "</span> <b>12 400 / 20 000 ₴</b></div>";
  const inside = draft.barTextInside;
  return '<div class="progress">' + (inside ? "" : label) + '<div class="progress-track"><div class="progress-fill"></div>' + (inside ? label : "") + "</div></div>";
}
function applyBarPercent() {
  const percent = Number($("barPercent").value);
  $("barPercentOut").textContent = percent;
  const doc = $("barFrame").contentDocument;
  if (!doc) return;
  try {
    if (draft.barShape === "mug") {
      const trackSelector = barSelector(draft.barTrackSel, ".progress-track");
      const fillSelector = barSelector(draft.barFillSel, ".progress-fill");
      const direction = draft.barFill === "vertical" ? "to top" : "to right";
      const size = draft.barFill === "vertical" ? "100% " + percent + "%" : percent + "% 100%";
      const position = draft.barFill === "vertical" ? "bottom" : "left";
      doc.querySelectorAll(trackSelector).forEach(element => {
        element.style.setProperty("background",
          "linear-gradient(" + direction + ", var(--rt-fill), var(--rt-fill-end)) " + position + " / " + size + " no-repeat, var(--rt-track)", "important");
      });
      doc.querySelectorAll(fillSelector).forEach(element => element.style.setProperty("visibility", "hidden", "important"));
      return;
    }
    doc.querySelectorAll(barSelector(draft.barFillSel, ".progress-fill")).forEach(element => {
      element.style.width = percent + "%";
    });
  } catch {}
}
function refreshBar(force = false) {
  if (!$("barFrame")) return;
  const keys = Object.keys(draft).filter(key => key.startsWith("bar"));
  const signature = JSON.stringify([keys.map(key => draft[key]), draft.titleFont, barFontData?.name, $("barSample").value, $("barMarkup").value]);
  if (!force && signature === barSignature) return;
  barSignature = signature;
  $("barCss").value = buildBarCss(draft, barFont());
  const mug = draft.barShape === "mug";
  const trackWidth = mug ? draft.barHeight : draft.barWidth;
  const trackHeight = mug ? draft.barWidth : draft.barHeight;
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
    ':root{color-scheme:dark}html,body{margin:0}body{display:flex;justify-content:center;align-items:flex-start;padding:24px;font:16px "Segoe UI",sans-serif;color:#fff}' +
    ".progress-track{position:relative;background:#333}.progress-fill{height:100%;background:#888}" +
    ".progress-text{margin-bottom:8px;max-width:280px;text-align:center}.progress-track .progress-text{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;margin:0;max-width:none;white-space:nowrap;overflow:hidden}" +
    "</style><style>" + $("barCss").value + "</style>" + barMarkup();
}
function syncBarControls() {
  for (const input of controls.filter(item => item.dataset.key.startsWith("bar"))) {
    const value = draft[input.dataset.key];
    if (input.type === "checkbox") input.checked = value;
    else input.value = value;
  }
  refreshAllColors();
}
document.addEventListener("draftchanged", () => {
  loadBarFont();
  refreshBar();
});
document.querySelector('[data-tab="bar"]').addEventListener("click", () => {
  loadBarFont();
  refreshBar(true);
});
$("barPercent").addEventListener("input", applyBarPercent);
$("barSample").addEventListener("change", () => refreshBar(true));
$("barFromRotator").onclick = () => {
  Object.assign(draft, {
    barTrackColor: draft.backgroundColor, barFillColor: draft.accentColor, barFillEndColor: draft.mutedColor,
    barTextColor: draft.textColor, barEmbedFont: Boolean(draft.titleFont)
  });
  syncBarControls();
  updateStatus();
  loadBarFont();
  refreshBar(true);
};
try { $("barMarkup").value = localStorage.getItem(BAR_MARKUP_KEY) || ""; } catch {}
$("barMarkup").addEventListener("input", () => {
  try { localStorage.setItem(BAR_MARKUP_KEY, $("barMarkup").value); } catch {}
  refreshBar(true);
});
$("barMarkupClear").onclick = () => {
  $("barMarkup").value = "";
  try { localStorage.removeItem(BAR_MARKUP_KEY); } catch {}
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
