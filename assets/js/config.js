"use strict";

const RotatorConfig = (() => {
  const defaultPaddingX = 8;
  const defaultPaddingY = 3;
  const defaults = {
    version: 1, pollSeconds: 60, intervalSeconds: 6, randomOrder: false,
    musicSyncSeconds: 1, musicPauseSeconds: 10, musicBrowser: false,
    musicAnimation: "slide", musicDirection: "horizontal", musicMotionDurationMs: 520, musicAnimateFirst: true,
    separateMusicFont: false, musicFont: "",
    musicTextSize: 24, musicTextAlign: "left", musicTextColor: "#ffffff",
    musicTextWeight: 400, musicLetterSpacing: 0, musicAutoFit: false,
    musicBackgroundColor: "#111018", musicBackgroundOpacity: 0, musicCornerRadius: 0,
    musicBackgroundType: "solid", musicGradientStartColor: "#222051",
    musicGradientEndColor: "#a63c86", musicGradientAngle: 108,
    musicGlassColor: "#243653", musicGlassShine: 35, musicGlassBorder: 50,
    musicFadeColor: "#0b1229", musicFadeDirection: "both", musicFadeWidth: 18,
    musicPaddingX: defaultPaddingX, musicPaddingY: defaultPaddingY,
    width: 500, height: 90, subtitleUnderline: true, fontRevision: 0, iconGap: 12,
    cornerRadius: 0, paddingX: defaultPaddingX, paddingY: defaultPaddingY,
    iconMode: "original", iconColor: "#ffffff",
    animation: "slide", direction: "horizontal", motionDurationMs: 520, animateFirst: true,
    eyebrow: "", textAlign: "left", autoFit: true,
    accentColor: "#d8b982", textColor: "#f5e8d0", mutedColor: "#e6d6b9",
    backgroundEnabled: false, backgroundColor: "#111018", backgroundOpacity: 65,
    backgroundType: "solid", gradientStartColor: "#222051", gradientEndColor: "#a63c86", gradientAngle: 108,
    glassColor: "#243653", glassShine: 35, glassBorder: 50,
    fadeColor: "#0b1229", fadeDirection: "both", fadeWidth: 28,
    titleFont: "", subtitleFont: "", separateSubtitleFont: false,
    titleSize: 32, subtitleSize: 16, titleWeight: 600, subtitleWeight: 400, letterSpacing: 0, lineGap: 0,
    barShape: "rounded", barFill: "horizontal", barWidth: 360, barHeight: 36, barRadius: 12, barGlow: 0,
    barTrackColor: "#2a2433", barFillColor: "#d8b982", barFillEndColor: "#b8935a", barTextColor: "#f5e8d0",
    barFontFamily: "", barEmbedFont: false, barTextInside: false, barSvg: "", barPatternColor: "#0f0d12",
    barPatternOutline: "", barReveal: false, barOutlineFile: "", barSyncSeconds: 5,
    barTrackSel: ".progress-track", barFillSel: ".progress-fill", barTextSel: ".progress-text",
    items: [
      { id: "welcome", title: "Добро пожаловать на стрим", subtitle: "Приятного просмотра!", enabled: true },
      { id: "updates", title: "Следите за обновлениями", subtitle: "Новости и важные объявления", enabled: true },
      { id: "thanks", title: "Спасибо, что вы здесь", subtitle: "Ваша поддержка очень важна", enabled: true }
    ]
  };
  const limits = {
    barWidth: [20, 1920], barHeight: [8, 1080], barRadius: [0, 500], barGlow: [0, 40],
    barSyncSeconds: [1, 86400],
    pollSeconds: [1, 604800], intervalSeconds: [1, 3600], motionDurationMs: [100, 3000],
    musicSyncSeconds: [1, 60], musicPauseSeconds: [0, 60],
    musicMotionDurationMs: [100, 3000],
    musicTextSize: [10, 120], musicTextWeight: [100, 900], musicLetterSpacing: [-3, 15],
    musicBackgroundOpacity: [0, 100], musicCornerRadius: [0, 1080],
    musicGradientAngle: [0, 360],
    musicGlassShine: [0, 100], musicGlassBorder: [0, 100], musicFadeWidth: [0, 50],
    musicPaddingX: [0, 1900], musicPaddingY: [0, 1068],
    width: [100, 3840], height: [52, 2160], fontRevision: [0, Number.MAX_SAFE_INTEGER], iconGap: [0, 200],
    cornerRadius: [0, 1080], paddingX: [0, 1900], paddingY: [0, 1068],
    backgroundOpacity: [0, 100], titleSize: [10, 120], subtitleSize: [8, 72],
    gradientAngle: [0, 360], glassShine: [0, 100], glassBorder: [0, 100], fadeWidth: [0, 50],
    titleWeight: [100, 900], subtitleWeight: [100, 900], letterSpacing: [-3, 15], lineGap: [0, 100]
  };
  const choices = {
    barShape: ["rounded", "pill", "bar", "tree", "mug", "svg"], barFill: ["horizontal", "vertical"],
    backgroundType: ["solid", "gradient", "glass", "fade"],
    musicBackgroundType: ["none", "solid", "gradient", "glass", "fade"],
    musicFadeDirection: ["both", "left", "right"],
    fadeDirection: ["both", "left", "right"],
    iconMode: ["original", "title", "custom"],
    animation: ["slide", "fade", "zoom", "none"], direction: ["horizontal", "vertical"],
    musicAnimation: ["slide", "fade", "zoom", "none"], musicDirection: ["horizontal", "vertical"],
    textAlign: ["left", "center", "right"],
    musicTextAlign: ["left", "center", "right"]
  };
  function stableHash(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
  }
  function normalizeFields(raw, barOnly = false) {
    const result = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      if (key === "items" || (barOnly && !key.startsWith("bar"))) continue;
      const value = key === "musicBrowser" && "musicOtherSources" in raw
        ? raw.musicOtherSources === true && (raw.musicBrowser ?? raw.musicYouTube) === true
        : raw[key] ?? fallback;
      if (typeof value !== typeof fallback ||
          (limits[key] && (!Number.isFinite(value) || value < limits[key][0] || value > limits[key][1])) ||
          (["width", "height", "fontRevision", "barWidth", "barHeight", "barRadius", "barGlow",
            "musicSyncSeconds", "musicPauseSeconds", "barSyncSeconds"].includes(key) && !Number.isSafeInteger(value)) ||
          (choices[key] && !choices[key].includes(value)) ||
          (key.endsWith("Color") && !/^#[0-9a-f]{6}$/i.test(value))) {
        throw Error("Некорректное значение поля " + key);
      }
      result[key] = value;
    }
    if (result.barPatternOutline && !/^#[0-9a-f]{6}$/i.test(result.barPatternOutline)) {
      throw Error("Некорректный цвет контура узоров.");
    }
    if (raw.barPatternColor == null) {
      const channels = result.barTrackColor.slice(1).match(/../g);
      result.barPatternColor = "#" + channels.map(channel =>
        Math.round(parseInt(channel, 16) * 0.35).toString(16).padStart(2, "0")
      ).join("");
    }
    if (!/^[^/\\]+\.svg$/i.test(result.barSvg)) result.barSvg = "";
    result.barSvg = result.barSvg.replace(/^(bullet|vandal|revolver)-outline\.svg$/, "$1-engraved.svg");
    const outlineFile = result.barSvg.replace(/-engraved\.svg$/, "-outline.svg");
    if (outlineFile === result.barSvg || result.barOutlineFile !== outlineFile) result.barOutlineFile = "";
    for (const key of ["barTrackSel", "barFillSel", "barTextSel", "barFontFamily"]) {
      if (result[key].length > 200 || /[{};<>\\]/.test(result[key])) throw Error("Недопустимые символы в поле " + key);
    }
    return result;
  }
  function normalize(raw) {
    if (!raw || !Array.isArray(raw.items) || (raw.version != null && raw.version !== 1)) {
      throw Error("Ожидается конфигурация Text Rotator с массивом items.");
    }
    if (raw.items.length > 100) throw Error("Можно сохранить не больше 100 надписей.");
    const result = normalizeFields(raw);
    const profiles = raw.barProfiles ?? [];
    if (!Array.isArray(profiles)) throw Error("Некорректный список полосок.");
    const profileIds = new Set();
    const numbers = new Set();
    let nextNumber = 1;
    result.barProfiles = profiles.map(profile => {
      if (!profile || typeof profile.id !== "string" || !/^[a-z0-9-]+$/.test(profile.id) ||
          profileIds.has(profile.id) || typeof profile.name !== "string" || !profile.name.trim() ||
          (profile.file != null && typeof profile.file !== "string")) {
        throw Error("Некорректный профиль полоски.");
      }
      profileIds.add(profile.id);
      let number = profile.number;
      if (number == null) {
        while (numbers.has(nextNumber)) nextNumber++;
        number = nextNumber;
      }
      if (!Number.isSafeInteger(number) || number < 1 || numbers.has(number)) {
        throw Error("Некорректный номер полоски.");
      }
      numbers.add(number);
      nextNumber = Math.max(nextNumber, number + 1);
      const goalId = String(profile.goalId ?? "");
      if (goalId && !/^[1-9]\d*$/.test(goalId)) throw Error("Некорректный ID сбора.");
      const file = goalId && profile.file === "data/goals/" + goalId + ".json" ? profile.file : "";
      const readKey = profile.readKey ?? "";
      if (typeof readKey !== "string" || (readKey && !/^[A-Za-z0-9_-]{43,128}$/.test(readKey))) {
        throw Error("Некорректный ключ чтения полоски.");
      }
      return { id: profile.id, number, name: profile.name.trim(), file, goalId, readKey, style: normalizeFields(profile.style || {}, true) };
    });
    result.nextBarNumber = Number.isSafeInteger(raw.nextBarNumber)
      ? Math.max(nextNumber, raw.nextBarNumber) : nextNumber;
    if (result.barProfiles.length) Object.assign(result, result.barProfiles[0].style);
    for (const key of ["titleFont", "subtitleFont", "musicFont"]) {
      if (!/^[^/\\]+\.(ttf|woff2?|otf)$/i.test(result[key])) result[key] = "";
    }
    result.iconNames = {};
    for (const [file, name] of Object.entries(raw.iconNames ?? {})) {
      if (isIcon(file) && typeof name === "string" && name.trim()) result.iconNames[file] = name.trim().slice(0, 80);
    }
    const ids = new Set();
    result.items = raw.items.map(item => {
      if (!item || typeof item.title !== "string" || item.title.length > 500 ||
          (item.subtitle != null && (typeof item.subtitle !== "string" || item.subtitle.length > 500)) ||
          (item.enabled != null && typeof item.enabled !== "boolean")) throw Error("Проверьте формат надписей.");
      const signature = stableHash(item.title + "\u0000" + (item.subtitle ?? ""));
      let id = typeof item.id === "string" && item.id.trim() && item.id.length <= 128 ? item.id : "legacy-" + signature;
      let duplicate = 1;
      while (ids.has(id)) id = "legacy-" + signature + "-" + duplicate++;
      ids.add(id);
      const duration = item.durationSeconds ?? null;
      if (duration !== null && (!Number.isFinite(duration) || duration < 1 || duration > 3600)) {
        throw Error("Длительность надписи должна быть от 1 до 3600 секунд.");
      }
      const icon = isIcon(item.icon) ? item.icon : "";
      const iconMode = choices.iconMode.includes(item.iconMode) ? item.iconMode : "";
      const iconColor = typeof item.iconColor === "string" && /^#[0-9a-f]{6}$/i.test(item.iconColor) ? item.iconColor : null;
      const iconGap = item.iconGap ?? null;
      if (iconGap !== null && (!Number.isFinite(iconGap) || iconGap < limits.iconGap[0] || iconGap > limits.iconGap[1])) {
        throw Error("Отступ от иконки должен быть от 0 до 200 пикселей.");
      }
      return { id, title: item.title, subtitle: item.subtitle ?? "", enabled: item.enabled !== false, durationSeconds: duration, icon, iconGap, iconMode, iconColor };
    });
    if (raw.musicGlobalStyle === true) {
      const { musicFont, separateMusicFont, ...appearance } = musicStyleFromRotator(result);
      Object.assign(result, appearance);
    }
    return result;
  }
  function isIcon(file) {
    return typeof file === "string" && /^[^/\\]+\.(svg|png|webp|gif|webm)$/i.test(file);
  }
  function resourceUsage(config, kind, name) {
    const uses = [];
    if (kind === "fonts") {
      if (config.titleFont === name) {
        uses.push("Заголовки");
        if (!config.separateSubtitleFont) uses.push("Подзаголовки");
      }
      if (config.subtitleFont === name) uses.push(config.separateSubtitleFont ? "Подзаголовки" : "Отдельный шрифт подзаголовка (выключен)");
      if (config.musicFont === name) uses.push(config.separateMusicFont ? "Музыкальная плашка" : "Отдельный шрифт музыкальной плашки (выключен)");
      if (config.titleFont === name && !config.separateMusicFont) uses.push("Музыкальная плашка");
    } else {
      config.items.forEach((item, index) => {
        if (item.icon === name) uses.push(`№${index + 1} «${item.title || "Без заголовка"}»${item.enabled ? "" : " (скрыта)"}`);
      });
    }
    return uses;
  }

  function detachResource(config, kind, name) {
    if (kind === "fonts") {
      if (config.titleFont === name) config.titleFont = "";
      if (config.subtitleFont === name) config.subtitleFont = "";
      if (config.musicFont === name) config.musicFont = "";
    } else {
      for (const item of config.items) if (item.icon === name) item.icon = "";
      delete config.iconNames[name];
    }
  }
  const musicFontName = config => config.separateMusicFont ? config.musicFont : config.titleFont;
  function musicStyleFromRotator(config) {
    return {
      separateMusicFont: true,
      musicFont: config.titleFont,
      musicAnimation: config.animation,
      musicDirection: config.direction,
      musicMotionDurationMs: config.motionDurationMs,
      musicAnimateFirst: config.animateFirst,
      musicTextSize: config.titleSize,
      musicTextAlign: config.textAlign,
      musicTextColor: config.textColor,
      musicTextWeight: config.titleWeight,
      musicLetterSpacing: config.letterSpacing,
      musicAutoFit: config.autoFit,
      musicBackgroundType: config.backgroundEnabled ? config.backgroundType : "none",
      musicBackgroundColor: config.backgroundColor,
      musicBackgroundOpacity: config.backgroundOpacity,
      musicGradientStartColor: config.gradientStartColor,
      musicGradientEndColor: config.gradientEndColor,
      musicGradientAngle: config.gradientAngle,
      musicGlassColor: config.glassColor,
      musicGlassShine: config.glassShine,
      musicGlassBorder: config.glassBorder,
      musicFadeColor: config.fadeColor,
      musicFadeDirection: config.fadeDirection,
      musicFadeWidth: config.fadeWidth,
      musicCornerRadius: config.cornerRadius,
      musicPaddingX: config.paddingX,
      musicPaddingY: config.paddingY,
    };
  }
  function musicTextStyle(config) {
    return {
      fontSize: config.musicTextSize + "px",
      textAlign: config.musicTextAlign,
      color: config.musicTextColor,
      fontWeight: config.musicTextWeight,
      letterSpacing: config.musicLetterSpacing + "px",
    };
  }
  return { normalize, defaults: () => normalize(defaults), limits, resourceUsage, detachResource, isIcon, musicFontName, musicTextStyle, musicStyleFromRotator };
})();
