"use strict";

// Адрес доверенного API. Пустая строка включает локальный режим.
// Адрес сервера задаётся в custom-goal/server-address.js, которого нет в git.
const DA_API_BASE = typeof DA_SERVER === "string" ? DA_SERVER : "";
const DA_ACCESS_CODE = typeof DA_INVITE === "string" ? DA_INVITE : undefined;

function goalApiUrl(route) {
  if (!DA_API_BASE) return route;
  const base = new URL(DA_API_BASE);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw Error("Укажите HTTPS-адрес сервера DA без параметров и логина.");
  }
  return base.href.replace(/\/+$/, "") + route;
}

async function loadGoal(source) {
  const response = source instanceof File ? source : await fetch(source, { cache: "no-store" });
  if (response instanceof Response && !response.ok) throw Error("HTTP " + response.status);
  return validateGoal(JSON.parse(await response.text()).data);
}

function validateGoal(data) {
  if (!Number.isFinite(data?.goal_amount) || data.goal_amount <= 0 ||
      !Number.isFinite(data.raised_amount) || data.raised_amount < 0 ||
      typeof data.title !== "string" || typeof data.currency !== "string") {
    throw Error("Некорректные данные сбора");
  }
  return data;
}

async function loadProfileGoal(profile) {
  if (DA_API_BASE) {
    if (!profile.readKey) throw Error("Подключите сбор к серверу в редакторе.");
    const response = await fetch(goalApiUrl("/goal-data/" + encodeURIComponent(profile.id)), {
      headers: { Authorization: "Bearer " + profile.readKey },
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw Error("Сервер сбора · HTTP " + response.status);
    const goal = validateGoal((await response.json()).data);
    if (String(goal.id) !== profile.goalId) throw Error("Сервер вернул другой сбор.");
    return goal;
  }
  return loadGoal(profile.file);
}

if (typeof module !== "undefined") module.exports = { validateGoal };

const BAR_TREE = [[50,0],[68,28],[58,28],[78,52],[64,52],[92,80],[58,80],[58,100],[42,100],[42,80],[8,80],[36,52],[22,52],[42,28],[32,28]];
// Высокая немецкая пивная кружка: широкая кромка, тяжёлое дно и большая ручка.
const BAR_MUG = [[18,0],[68,0],[72,3],[72,24],[81,24],[91,27],[97,34],[100,42],[100,58],[97,66],[91,73],[81,76],[72,76],[72,96],[68,100],[18,100],[14,96],[14,4]];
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
const engravedOutlines = {
  "bullet-engraved.svg": `<svg xmlns="http://www.w3.org/2000/svg" width="1373" height="334" viewBox="315 222 1373 334" preserveAspectRatio="none">
  <path fill="#111111" d="
    M347 222 H365 Q376 222 382 246
    L447 247 Q451 233 458 233 H468 L474 236
    C637 234 883 231 1024 231
    C1104 231 1166 232 1196 239
    Q1216 238 1224 248
    C1425 250 1557 271 1678 352
    C1685 357 1688 364 1688 372
    C1688 380 1684 387 1677 392
    C1557 477 1418 511 1226 516
    Q1219 527 1196 525
    Q1179 531 1148 532
    L477 542 L469 544 H459 Q453 544 448 530
    L382 531 Q378 556 366 556 H347
    C324 556 315 485 315 388
    C315 293 324 222 347 222 Z"/>
</svg>`,
  "vandal-engraved.svg": `<svg xmlns="http://www.w3.org/2000/svg" width="1790" height="478" viewBox="110 772 1790 478" preserveAspectRatio="none">
  <path fill="#111111" fill-rule="evenodd" d="
    M111 807 C186 850 264 835 303 825 L324 823
    C315 839 383 837 432 835 L578 834 L661 829 L659 832 L692 831
    Q680 846 662 853 L689 857 Q702 848 725 845 Q757 855 794 847
    Q796 843 787 836 L1391 841 L1474 831
    C1220 834 877 833 768 822 Q726 808 693 807 L670 801 L672 797
    Q788 791 936 791 L965 797 Q1130 806 1363 798 L1355 801
    L1553 800 Q1576 789 1590 776 L1655 773
    Q1633 819 1580 837 Q1588 848 1638 847 L1631 850
    Q1671 856 1696 840 Q1798 846 1900 846
    Q1871 865 1871 881 L1863 884 L1683 891 Q1651 893 1640 901
    C1619 872 1535 882 1513 920 Q1505 917 1491 919
    C1291 917 1165 918 1099 931 Q1052 941 1049 965 L1042 959
    Q1035 974 1060 1008 Q1024 997 1027 1026
    C1031 1046 1075 1068 1104 1085 C1140 1141 1213 1201 1259 1249
    L1197 1232 L1208 1241 C1136 1222 1076 1199 1030 1153
    C1003 1124 976 1125 997 1177 Q935 1111 909 1046
    Q931 1069 955 1059 Q939 1006 901 974 Q889 985 893 1007
    L859 986 Q867 962 817 939 L790 925 L802 955
    C776 934 764 955 785 984 Q746 973 759 931
    C735 960 757 997 809 1010 Q772 1019 741 1013 Q732 1003 706 1003
    Q714 1016 708 1022 C686 1043 676 1086 680 1137 L651 1120
    L676 1159 L646 1154 L577 1109 L566 1086
    C602 1081 577 1039 645 974 L649 979 Q657 969 648 926
    Q625 914 595 912 L602 907 Q574 904 530 908
    C485 919 458 942 436 964 L397 969 Q391 997 436 1007
    L465 1037 L413 1041 C339 1020 266 1085 174 1083
    Q216 1060 230 1038 C326 998 317 951 235 927
    C179 902 119 854 111 807 Z
    M1671 874 Q1687 862 1718 863 L1828 863 Q1807 872 1776 872 Z"/>
</svg>`,
  "revolver-engraved.svg": `<svg xmlns="http://www.w3.org/2000/svg" width="1256" height="498" viewBox="-675 -145 1256 498" preserveAspectRatio="none">
  <g transform="rotate(30) translate(-600 -400)">
    <path fill="#111111" fill-rule="evenodd" d="M142 533 Q191 536 229 527 L233 543 Q251 544 268 535 L285 546
  Q285 515 298 485 L280 444 L313 406 L312 379 Q315 368 330 379 L345 388
  L499 323 L501 311 Q529 299 558 287 L910 86 L947 49 L982 29 L1000 41
  L1028 34 L1050 64 L1049 102 L1031 117 L1023 140 L1049 154 L1063 170
  L1059 187 L608 437 Q601 451 600 480 Q602 488 620 482 Q609 509 543 534
  Q516 558 521 583 C532 635 509 666 447 689 Q410 703 396 689 L366 659
  Q323 692 311 752 Q303 822 364 879 C384 923 322 985 258 1008 Q204 1027 179 1013
  Q162 1000 180 977 C195 902 175 756 179 716 Q182 671 192 630 L185 605 L232 592
  L259 560 L239 562 Q227 596 209 560 Q204 552 147 542 Z
  M378 640 Q387 621 407 609 Q418 665 474 650 Q430 645 440 603 L440 565
  C477 546 524 578 508 619 C484 662 428 700 396 662 Z
  M413 603 Q424 580 434 570 L427 605 Q427 625 444 641 Q416 624 413 603 Z"/>
  </g>
</svg>`
};

const revolverInlay = 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1256" height="498" viewBox="-675 -145 1256 498" preserveAspectRatio="none">
  <g transform="rotate(30) translate(-600 -400)">
    <path fill="#f3f4fc" d="M194 632 Q265 623 299 644 Q314 664 279 678 Q247 704 246 790 L240 891 Q230 951 183 977 C195 934 177 759 181 717 Q184 671 194 632 Z
  M255 752 Q250 864 253 874 Q271 905 313 906 Q343 905 363 879 Q306 826 309 752 Q290 744 275 714 Z"/>
    <path fill="#433164" d="M301 460 Q313 497 353 533 L368 551 L322 538 Q303 513 301 460 Z
  M247 601 L277 576 L282 590 Q306 582 314 570 L363 574 L340 613 Q292 620 247 601 Z
  M282 697 Q297 676 335 682 L307 740 Q290 725 282 697 Z
  M556 300 L673 284 L596 344 L568 327 Z"/>
    <path fill="none" stroke="#8066ac" stroke-width="4" d="M259 597 L292 590 L310 609 L331 580 L350 586 M287 701 L314 695 L308 726 M570 306 L600 320 L626 293 L634 311 M593 337 L585 295 L625 318 M317 513 L338 538"/>
  </g>
</svg>`) + '") center / 100% 100% no-repeat';

function buildBarCss(c, font, svg, customOutline) {
  const outline = Object.hasOwn(engravedOutlines, c.barSvg)
    ? "data:image/svg+xml," + encodeURIComponent(engravedOutlines[c.barSvg]) : customOutline;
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
  const masked = c.barShape === "svg" && svg;
  const box = vertical && !mug && !masked
    ? ["width: var(--rt-h)", "height: var(--rt-w)", "transform: rotate(-90deg)",
       "margin: calc((var(--rt-h) - var(--rt-w)) / 2) calc((var(--rt-w) - var(--rt-h)) / 2)"]
    : ["width: var(--rt-w)", "height: var(--rt-h)"];
  const trackRules = ["box-sizing: border-box", ...box, "background: var(--rt-track)", "border-radius: " + radius, "overflow: hidden"];
  if (c.barTextInside && !mug) trackRules.push("position: relative");
  if (masked) {
    const mask = 'url("' + (outline || svg) + '") center / 100% 100% no-repeat';
    // Chromium/OBS Browser Source is more reliable with explicit mask longhands.
    // Keep the shorthand for Firefox/WebKit compatibility, then pin the image geometry.
    trackRules.push(
      "position: relative", "border-radius: 0",
      "mask: " + mask, "-webkit-mask: " + mask,
      'mask-image: url("' + (outline || svg) + '")',
      '-webkit-mask-image: url("' + (outline || svg) + '")',
      "mask-position: center", "-webkit-mask-position: center",
      "mask-size: 100% 100%", "-webkit-mask-size: 100% 100%",
      "mask-repeat: no-repeat", "-webkit-mask-repeat: no-repeat"
    );
  }
  else if (tree) trackRules.push("clip-path: " + barPolygon(vertical));
  else if (mug) trackRules.push("position: relative", "clip-path: " + barMugPolygon(false));
  else if (c.barGlow > 0) trackRules.push("box-shadow: 0 0 " + c.barGlow + "px var(--rt-fill)");
  lines.push(rule(track, trackRules));
  const fillRules = ["height: 100%", "background: linear-gradient(90deg, var(--rt-fill), var(--rt-fill-end))", "border-radius: 0"];
  if ((mug || masked) && vertical) {
    const ratio = (c.barHeight / c.barWidth).toFixed(4);
    fillRules.push("position: absolute", "left: 100%", "bottom: 0", "height: var(--rt-w)",
      "transform-origin: bottom left", "transform: rotate(-90deg) scaleX(" + ratio + ")");
  }
  lines.push(rule(fill, fillRules));
  if (masked && outline) {
    const engraving = 'url("' + svg + '") center / 100% 100% no-repeat';
    const reveal = c.barReveal;
    const remaining = "calc(100% - var(--rt-progress, 0%))";
    const clip = vertical ? "inset(" + remaining + " 0 0 0)" : "inset(0 " + remaining + " 0 0)";
    const visibility = reveal ? ["clip-path: " + clip, "transition: clip-path var(--rt-motion, 0s) ease-in-out"] : [];
    if (c.barPatternOutline && c.barPatternOutline !== c.barPatternColor) {
      // Intersect four shifted masks to expand the engraved cutouts by one pixel.
      const shifted = ["1px 0", "-1px 0", "0 1px", "0 -1px"].map(offset =>
        'url("' + svg + '") ' + offset + " / 100% 100% no-repeat"
      );
      lines.push(rule(track + "::before", [
        'content: ""', "position: absolute", "inset: 0", "z-index: 1",
        "pointer-events: none", "background: " + c.barPatternOutline,
        ...visibility,
        "mask: linear-gradient(black, black), " + shifted.join(", "),
        "mask-composite: subtract, intersect, intersect, intersect"
      ]));
    }
    const patternBackground = c.barSvg === "revolver-engraved.svg"
      ? revolverInlay + ", " + c.barPatternColor : c.barPatternColor;
    lines.push(rule(track + "::after", [
      'content: ""', "position: absolute", "inset: 0", "z-index: 1",
      "pointer-events: none", "background: " + patternBackground,
      ...visibility,
      "-webkit-mask: linear-gradient(black, black), " + engraving,
      "-webkit-mask-composite: source-out",
      "mask: linear-gradient(black, black), " + engraving,
      "mask-composite: subtract"
    ]));
  }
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
  if (!c.barTextInside) {
    textRules.push("width: var(--rt-w)",
      "max-width: none", "box-sizing: border-box", "text-align: center", "overflow-wrap: anywhere");
  }
  lines.push(rule(text, textRules));
  return lines.join("\n");
}

const BAR_BASE_CSS = '.progress-text{gap:.4em}.progress>.progress-text b{margin-inline-start:.4em}' +
    ':root{color-scheme:dark}html,body{margin:0}body{display:flex;justify-content:center;align-items:flex-start;padding:24px;font:16px "Segoe UI",sans-serif;color:#fff}' +
    ".progress-track{position:relative;background:#333}.progress-fill{height:100%;background:#888}" +
    ".progress-text{margin-bottom:8px;text-align:center}.progress-track .progress-text{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;margin:0;max-width:none;white-space:nowrap;overflow:hidden}";

function setBarProgress(fill, percent) {
  const width = Math.min(100, Math.max(0, percent)) + "%";
  if (fill.style.width) {
    fill.parentElement.style.setProperty("--rt-motion", "1s");
    fill.style.transition = "width var(--rt-motion) ease-in-out";
  }
  fill.style.width = width;
  fill.parentElement.style.setProperty("--rt-progress", width);
}

function barTemplate(config, title, total) {
  const label = '<div class="progress-text"><span>' + title + '</span><b>' + total + '</b></div>';
  const inside = config.barTextInside;
  return '<div class="progress">' + (inside ? "" : label) +
    '<div class="progress-track"><div class="progress-fill"></div>' + (inside ? label : "") + "</div></div>";
}

function goalCss(config, font, svg, customOutline) {
  return buildBarCss({
    ...config,
    barTrackSel: ".progress-track",
    barFillSel: ".progress-fill",
    barTextSel: ".progress-text"
  }, font, svg, customOutline);
}

function goalTotal(goal, amount) {
  const format = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const currency = goal.currency === "RUB" ? "₽" : goal.currency;
  return format.format(amount) + " / " + format.format(goal.goal_amount) + " " + currency;
}

function goalMarkup(config, goal, amount) {
  const text = document.createElement("span");
  text.textContent = goal.title;
  const title = text.innerHTML;
  text.textContent = goalTotal(goal, amount);
  return barTemplate(config, title, text.innerHTML);
}
