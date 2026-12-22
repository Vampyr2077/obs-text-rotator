"use strict";

const RotatorConfig = (() => {
  const defaults = {
    version: 1, pollSeconds: 60, intervalSeconds: 6, randomOrder: false,
    width: 500, height: 90, subtitleUnderline: true, fontRevision: 0, seasonProfile: "none", seasonBackgroundCustom: false,
    idleMotion: "none", idleMotionSpeed: 100, idleMotionIntensity: 100,
    animation: "slide", direction: "horizontal", motionDurationMs: 520, animateFirst: true,
    eyebrow: "", textAlign: "left", autoFit: true, iconMode: "original", iconColor: "#f5e8d0", iconGap: 12,
    backgroundType: "none", gradientStartColor: "#111018", gradientEndColor: "#272333", gradientAngle: 135,
    glassColor: "#111018", glassShine: 35, glassBorder: 18, fadeColor: "#111018", fadeDirection: "both", fadeWidth: 18,
    cornerRadius: 8, paddingX: 12, paddingY: 6, lineGap: 4,
    accentColor: "#d8b982", textColor: "#f5e8d0", mutedColor: "#e6d6b9",
    backgroundEnabled: false, backgroundColor: "#111018", backgroundOpacity: 65,
    titleFont: "", subtitleFont: "", separateSubtitleFont: false,
    titleSize: 32, subtitleSize: 16, titleWeight: 600, subtitleWeight: 400, letterSpacing: 0,
    barShape: "rounded", barFill: "horizontal", barWidth: 360, barHeight: 36, barRadius: 12, barGlow: 0,
    barTrackColor: "#2a2433", barFillColor: "#d8b982", barFillEndColor: "#b8935a", barTextColor: "#f5e8d0",
    barFontFamily: "", barEmbedFont: false, barTextInside: false,
    barTrackSel: ".progress-track", barFillSel: ".progress-fill", barTextSel: ".progress-text",
    items: [
      { id: "welcome", title: "Добро пожаловать на стрим", subtitle: "Приятного просмотра!", enabled: true },
      { id: "updates", title: "Следите за обновлениями", subtitle: "Новости и важные объявления", enabled: true },
      { id: "thanks", title: "Спасибо, что вы здесь", subtitle: "Ваша поддержка очень важна", enabled: true }
    ]
  };
  const limits = {
    pollSeconds: [1, 604800], intervalSeconds: [1, 3600], motionDurationMs: [100, 3000],
    idleMotionSpeed: [50, 200], idleMotionIntensity: [0, 300],
    width: [100, 3840], height: [52, 2160], fontRevision: [0, Number.MAX_SAFE_INTEGER],
    backgroundOpacity: [0, 100], titleSize: [10, 120], subtitleSize: [8, 72],
    titleWeight: [100, 900], subtitleWeight: [100, 900], letterSpacing: [-3, 15], iconGap: [0, 200],
    gradientAngle: [0, 360], glassShine: [0, 100], glassBorder: [0, 100], fadeWidth: [0, 50],
    cornerRadius: [0, 500], paddingX: [0, 300], paddingY: [0, 300], lineGap: [-10, 100],
    barWidth: [20, 1920], barHeight: [8, 1080], barRadius: [0, 500], barGlow: [0, 40]
  };
  // The background fields also describe the palette that was applied by an earlier editor build.
  // They are kept so the editor can restore old saved configs when a season is turned off.
  const seasonProfiles = {
    winter: { textColor: "#e9f4ff", mutedColor: "#b9d9f3", accentColor: "#9cdbff", iconColor: "#e9f4ff", backgroundType: "solid", backgroundColor: "#101c2c", backgroundEnabled: true, backgroundOpacity: 53 },
    spring: { textColor: "#fff1f7", mutedColor: "#f4cce0", accentColor: "#ff9ec8", iconColor: "#fff1f7", backgroundType: "solid", backgroundColor: "#281826", backgroundEnabled: true, backgroundOpacity: 53 },
    summer: { textColor: "#fff6d8", mutedColor: "#ffe5a6", accentColor: "#ffd166", iconColor: "#fff6d8", backgroundType: "solid", backgroundColor: "#261b10", backgroundEnabled: true, backgroundOpacity: 53 },
    autumn: { textColor: "#fff0d5", mutedColor: "#f3c38a", accentColor: "#e68a45", iconColor: "#fff0d5", backgroundType: "solid", backgroundColor: "#28170f", backgroundEnabled: true, backgroundOpacity: 53 }
  };
  const choices = {
    barShape: ["rounded", "pill", "bar", "tree", "mug"], barFill: ["horizontal", "vertical"],
    backgroundType: ["none", "solid", "gradient", "glass", "fade"],
    fadeDirection: ["both", "left", "right"],
    iconMode: ["original", "title", "custom"],
    idleMotion: ["none", "float", "wave"], animation: ["slide", "fade", "zoom", "none"], direction: ["horizontal", "vertical"],
    textAlign: ["left", "center", "right"], seasonProfile: ["none", "winter", "spring", "summer", "autumn"],
    barShape: ["rounded", "pill", "bar", "tree", "mug"], barFill: ["horizontal", "vertical"]
  };
  function stableHash(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
  }
  function normalize(raw, includeProfiles = true) {
    if (!raw || !Array.isArray(raw.items) || (raw.version != null && raw.version !== 1)) {
      throw Error("Ожидается конфигурация Text Rotator с массивом items.");
    }
    if (raw.items.length > 100) throw Error("Можно сохранить не больше 100 надписей.");
    const result = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      if (key === "items") continue;
      const value = raw[key] ?? fallback;
      if (typeof value !== typeof fallback ||
          (limits[key] && (!Number.isFinite(value) || value < limits[key][0] || value > limits[key][1])) ||
          (["width", "height", "fontRevision", "barWidth", "barHeight", "barRadius", "barGlow"].includes(key) && !Number.isSafeInteger(value)) ||
          (choices[key] && !choices[key].includes(value)) ||
          (key.endsWith("Color") && !/^#[0-9a-f]{6}$/i.test(value))) {
        throw Error("Некорректное значение поля " + key);
      }
      result[key] = value;
    }
    // Earlier configs used a separate flag to hide the otherwise selected solid background.
    if (raw.backgroundType === "solid" && raw.backgroundEnabled === false) result.backgroundType = "none";
    if (result.seasonProfile === "none") {
      const legacyPalette = Object.values(seasonProfiles).find(preset =>
        ["textColor", "mutedColor", "accentColor", "iconColor"].every(key => result[key] === preset[key]));
      if (legacyPalette) {
        for (const key of ["textColor", "mutedColor", "accentColor", "iconColor"]) result[key] = defaults[key];
        const backgroundKeys = ["backgroundType", "backgroundColor", "backgroundEnabled", "backgroundOpacity"];
        if (backgroundKeys.every(key => result[key] === legacyPalette[key])) {
          for (const key of backgroundKeys) result[key] = defaults[key];
        }
      }
    }
    for (const key of ["titleFont", "subtitleFont"]) {
      if (!/^[^/\\]+\.(ttf|woff2?|otf)$/i.test(result[key])) result[key] = "";
    }
    for (const key of ["barTrackSel", "barFillSel", "barTextSel", "barFontFamily"]) {
      if (result[key].length > 200 || /[{};<>\\]/.test(result[key])) throw Error("Недопустимые символы в поле " + key);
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
      const normalized = { id, title: item.title, subtitle: item.subtitle ?? "", enabled: item.enabled !== false, durationSeconds: duration };
      if (item.idleMotion != null) {
        if (!["none", "float", "wave"].includes(item.idleMotion)) throw Error("Некорректное движение надписи.");
        normalized.idleMotion = item.idleMotion;
      }
      if (item.icon != null) {
        if (!isIcon(item.icon)) throw Error("Проверьте имя файла иконки надписи.");
        normalized.icon = item.icon;
      }
      if (item.iconMode != null) {
        if (!["original", "title", "custom"].includes(item.iconMode)) throw Error("Некорректный режим окраски иконки.");
        normalized.iconMode = item.iconMode;
      }
      if (item.iconColor != null) {
        if (!/^#[0-9a-f]{6}$/i.test(item.iconColor)) throw Error("Некорректный цвет иконки.");
        normalized.iconColor = item.iconColor;
      }
      if (item.iconGap != null) {
        if (!Number.isFinite(item.iconGap) || item.iconGap < 0 || item.iconGap > 200) throw Error("Отступ иконки должен быть от 0 до 200 px.");
        normalized.iconGap = item.iconGap;
      }
      return normalized;
    });
    result.iconNames = raw.iconNames && typeof raw.iconNames === "object" && !Array.isArray(raw.iconNames) ? { ...raw.iconNames } : {};
    if (includeProfiles) {
      const profiles = raw.profiles ?? [];
      if (!Array.isArray(profiles)) throw Error("Проверьте список личных пресетов.");
      const ids = new Set();
      const names = new Set();
      result.profiles = profiles.map(profile => {
        if (!profile || typeof profile.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(profile.id) ||
            typeof profile.name !== "string" || !profile.name.trim() || profile.name.trim().length > 40 ||
            !profile.settings || typeof profile.settings !== "object" || Array.isArray(profile.settings)) {
          throw Error("Проверьте формат личного пресета.");
        }
        const name = profile.name.trim();
        const foldedName = name.toLocaleLowerCase("ru");
        if (ids.has(profile.id) || names.has(foldedName)) throw Error("Имена и идентификаторы пресетов должны быть уникальными.");
        ids.add(profile.id);
        names.add(foldedName);
        return { id: profile.id, name, settings: normalize(profile.settings, false) };
      });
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
    } else {
      for (const item of config.items) if (item.icon === name) item.icon = "";
      delete config.iconNames[name];
    }
  }
  return { normalize, normalizeSettings: raw => normalize(raw, false), defaults: () => normalize(defaults), limits, seasonProfiles, resourceUsage, detachResource };
})();
