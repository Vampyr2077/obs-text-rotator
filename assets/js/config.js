"use strict";

const RotatorConfig = (() => {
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
    musicPaddingX: 8, musicPaddingY: 3,
    musicSeasonProfile: "none", musicIdleMotion: "none", musicIdleMotionSpeed: 100, musicIdleMotionIntensity: 100,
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
    chatTheme: "simple", chatFont: "", chatRadius: 10, chatOpacity: 90, chatSeason: "none", chatCss: "", chatChannel: "", chatMax: 8, chatFade: 30, chatSize: 20,
    chatBackgroundColor: "#17171c", chatAccentColor: "#a9b1c6", chatTextColor: "#f2f2f5",
    barShape: "rounded", barFill: "horizontal", barWidth: 360, barHeight: 36, barRadius: 12, barGlow: 0,
    barTrackColor: "#2a2433", barFillColor: "#d8b982", barFillEndColor: "#b8935a", barTextColor: "#f5e8d0",
    barFontFamily: "", barEmbedFont: false, barTextInside: false, barSvg: "", barPatternColor: "#0f0d12",
    barPatternOutline: "", barReveal: false, barOutlineFile: "", barSyncSeconds: 5,
    barTrackSel: ".progress-track", barFillSel: ".progress-fill", barTextSel: ".progress-text",
    barProfiles: [], nextBarNumber: 1,
    items: [
      { id: "welcome", title: "Добро пожаловать на стрим", subtitle: "Приятного просмотра!", enabled: true },
      { id: "updates", title: "Следите за обновлениями", subtitle: "Новости и важные объявления", enabled: true },
      { id: "thanks", title: "Спасибо, что вы здесь", subtitle: "Ваша поддержка очень важна", enabled: true }
    ]
  };
  const limits = {
    pollSeconds: [1, 604800], intervalSeconds: [1, 3600], motionDurationMs: [100, 3000],
    musicSyncSeconds: [1, 60], musicPauseSeconds: [0, 60], musicMotionDurationMs: [100, 3000],
    musicTextSize: [10, 120], musicTextWeight: [100, 900], musicLetterSpacing: [-3, 15],
    musicBackgroundOpacity: [0, 100], musicCornerRadius: [0, 1080], musicGradientAngle: [0, 360],
    musicGlassShine: [0, 100], musicGlassBorder: [0, 100], musicFadeWidth: [0, 50],
    musicPaddingX: [0, 1900], musicPaddingY: [0, 1068],
    idleMotionSpeed: [50, 200], idleMotionIntensity: [0, 300],
    musicIdleMotionSpeed: [50, 200], musicIdleMotionIntensity: [0, 300],
    width: [100, 3840], height: [52, 2160], fontRevision: [0, Number.MAX_SAFE_INTEGER],
    backgroundOpacity: [0, 100], titleSize: [10, 120], subtitleSize: [8, 72],
    titleWeight: [100, 900], subtitleWeight: [100, 900], letterSpacing: [-3, 15], iconGap: [0, 200],
    gradientAngle: [0, 360], glassShine: [0, 100], glassBorder: [0, 100], fadeWidth: [0, 50],
    cornerRadius: [0, 1080], paddingX: [0, 1900], paddingY: [0, 1068], lineGap: [-10, 100],
    barWidth: [20, 1920], barHeight: [8, 1080], barRadius: [0, 500], barGlow: [0, 40], barSyncSeconds: [1, 86400]
  };
  // The background fields also describe the palette that was applied by an earlier editor build.
  // They are kept so the editor can restore old saved configs when a season is turned off.
  const seasonProfiles = {
    winter: { textColor: "#e9f4ff", mutedColor: "#b9d9f3", accentColor: "#9cdbff", iconColor: "#e9f4ff", backgroundType: "solid", backgroundColor: "#101c2c", backgroundEnabled: true, backgroundOpacity: 53 },
    spring: { textColor: "#fff1f7", mutedColor: "#f4cce0", accentColor: "#ff9ec8", iconColor: "#fff1f7", backgroundType: "solid", backgroundColor: "#281826", backgroundEnabled: true, backgroundOpacity: 53 },
    summer: { textColor: "#fff6d8", mutedColor: "#ffe5a6", accentColor: "#ffd166", iconColor: "#fff6d8", backgroundType: "solid", backgroundColor: "#261b10", backgroundEnabled: true, backgroundOpacity: 53 },
    autumn: { textColor: "#fff0d5", mutedColor: "#f3c38a", accentColor: "#e68a45", iconColor: "#fff0d5", backgroundType: "solid", backgroundColor: "#28170f", backgroundEnabled: true, backgroundOpacity: 53 }
  };
  Object.assign(limits, { chatMax: [1, 30], chatFade: [0, 600], chatSize: [10, 60], chatRadius: [0, 60], chatOpacity: [0, 100] });
  const choices = {
    chatTheme: ["simple", "sp-frame", "sp-flow", "sp-lily", "goth", "neon"],
    chatSeason: ["none", "winter", "spring", "summer", "autumn"],
    backgroundType: ["none", "solid", "gradient", "glass", "fade"],
    fadeDirection: ["both", "left", "right"],
    iconMode: ["original", "title", "custom"],
    idleMotion: ["none", "float", "wave"], animation: ["slide", "fade", "zoom", "none"], direction: ["horizontal", "vertical"],
    textAlign: ["left", "center", "right"],
    musicBackgroundType: ["none", "solid", "gradient", "glass", "fade"],
    musicFadeDirection: ["both", "left", "right"],
    musicAnimation: ["slide", "fade", "zoom", "none"], musicDirection: ["horizontal", "vertical"],
    musicTextAlign: ["left", "center", "right"],
    barShape: ["rounded", "pill", "bar", "tree", "mug", "svg"], barFill: ["horizontal", "vertical"], seasonProfile: ["none", "winter", "spring", "summer", "autumn"],
    musicSeasonProfile: ["none", "winter", "spring", "summer", "autumn"], musicIdleMotion: ["none", "float", "wave"],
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
      const value = key === "musicBrowser" && "musicOtherSources" in raw
        ? raw.musicOtherSources === true && (raw.musicBrowser ?? raw.musicYouTube) === true
        : raw[key] ?? fallback;
      if (typeof value !== typeof fallback ||
          (limits[key] && (!Number.isFinite(value) || value < limits[key][0] || value > limits[key][1])) ||
          (["width", "height", "fontRevision", "musicSyncSeconds", "musicPauseSeconds", "barWidth", "barHeight", "barRadius", "barGlow", "barSyncSeconds"].includes(key) && !Number.isSafeInteger(value)) ||
          (choices[key] && !choices[key].includes(value)) ||
          (key.endsWith("Color") && !/^#[0-9a-f]{6}$/i.test(value))) {
        throw Error("Некорректное значение поля " + key);
      }
      result[key] = value;
    }
    // The first chat theme was navy; move untouched defaults to the current palette.
    if (result.chatBackgroundColor === "#101b36" && result.chatAccentColor === "#c9a45c") {
      for (const key of ["chatBackgroundColor", "chatAccentColor", "chatTextColor"]) result[key] = defaults[key];
    }
    if (["#4a1424", "#1e1218"].includes(result.chatBackgroundColor) && result.chatAccentColor === "#c2a06a") {
      for (const key of ["chatBackgroundColor", "chatAccentColor", "chatTextColor"]) result[key] = defaults[key];
    }
    if (!/^[^/\\]+\.(ttf|woff2?|otf)$/i.test(result.chatFont)) result.chatFont = "";
    result.chatCss = result.chatCss.slice(0, 20000);
    // Accept a bare nick or a pasted twitch.tv link.
    const channel = result.chatChannel.trim().replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//i, "").replace(/^#|[/?].*$/g, "").toLowerCase();
    result.chatChannel = /^[a-z0-9_]{1,25}$/.test(channel) ? channel : "";
    const normalizeBarStyle = rawStyle => {
      const style = {};
      const keys = Object.keys(defaults).filter(key => key.startsWith("bar") && key !== "barProfiles");
      for (const key of keys) {
        const fallback = defaults[key];
        const value = rawStyle[key] ?? fallback;
        if (typeof value !== typeof fallback ||
            (limits[key] && (!Number.isFinite(value) || value < limits[key][0] || value > limits[key][1])) ||
            (choices[key] && !choices[key].includes(value)) ||
            (key.endsWith("Color") && !/^#[0-9a-f]{6}$/i.test(value))) {
          throw Error("Некорректное значение поля " + key);
        }
        style[key] = value;
      }
      if (style.barPatternOutline && !/^#[0-9a-f]{6}$/i.test(style.barPatternOutline)) throw Error("Некорректный цвет контура узоров.");
      if (!/^[^/\\]+\.svg$/i.test(style.barSvg)) style.barSvg = "";
      style.barSvg = style.barSvg.replace(/^(bullet|vandal|revolver)-outline\.svg$/, "$1-engraved.svg");
      const outline = style.barSvg.replace(/-engraved\.svg$/, "-outline.svg");
      if (outline === style.barSvg || style.barOutlineFile !== outline) style.barOutlineFile = "";
      for (const key of ["barTrackSel", "barFillSel", "barTextSel", "barFontFamily"]) {
        if (style[key].length > 200 || /[{};<>\\]/.test(style[key])) throw Error("Недопустимые символы в поле " + key);
      }
      return style;
    };
    const barProfiles = raw.barProfiles ?? [];
    if (!Array.isArray(barProfiles)) throw Error("Некорректный список полосок.");
    const profileIds = new Set(), numbers = new Set();
    let nextNumber = 1;
    result.barProfiles = barProfiles.map(profile => {
      if (!profile || typeof profile.id !== "string" || !/^[a-z0-9-]+$/i.test(profile.id) ||
          profileIds.has(profile.id)) throw Error("Некорректный профиль полоски.");
      profileIds.add(profile.id);
      const style = normalizeBarStyle(profile.style || {});
      if (!includeProfiles) return { id: profile.id, style };
      if (typeof profile.name !== "string" || !profile.name.trim()) throw Error("Некорректный профиль полоски.");
      const number = profile.number ?? nextNumber;
      if (!Number.isSafeInteger(number) || number < 1 || numbers.has(number)) throw Error("Некорректный номер полоски.");
      numbers.add(number); nextNumber = Math.max(nextNumber, number + 1);
      const goalId = String(profile.goalId ?? "");
      if (goalId && !/^[1-9]\d*$/.test(goalId)) throw Error("Некорректный ID сбора.");
      const file = goalId && profile.file === "data/goals/" + goalId + ".json" ? profile.file : "";
      const readKey = profile.readKey ?? "";
      if (typeof readKey !== "string" || (readKey && !/^[A-Za-z0-9_-]{43,128}$/.test(readKey))) throw Error("Некорректный ключ чтения полоски.");
      return { id: profile.id, number, name: profile.name.trim(), file, goalId, readKey, style };
    });
    result.nextBarNumber = Number.isSafeInteger(raw.nextBarNumber) ? Math.max(nextNumber, raw.nextBarNumber) : nextNumber;
    if (result.barProfiles.length) Object.assign(result, result.barProfiles[0].style);
    else Object.assign(result, normalizeBarStyle(raw));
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
    for (const key of ["titleFont", "subtitleFont", "musicFont"]) {
      if (!/^[^/\\]+\.(ttf|woff2?|otf)$/i.test(result[key])) result[key] = "";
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
      // Older configs store "" for "no icon" and "inherit"; unsafe names are dropped, not fatal.
      if (isIcon(item.icon)) normalized.icon = item.icon;
      if (item.iconMode != null && item.iconMode !== "") {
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
    if (raw.musicGlobalStyle === true) {
      const { musicFont, separateMusicFont, ...appearance } = musicStyleFromRotator(result);
      Object.assign(result, appearance);
    }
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
  function applyPreset(current, settings) {
    const styles = new Map(settings.barProfiles.map(profile => [profile.id, profile.style]));
    const barProfiles = current.barProfiles.map(profile => {
      const style = styles.get(profile.id);
      if (!style) return profile;
      return { ...profile, style: { ...style, barSyncSeconds: profile.style.barSyncSeconds } };
    });
    return normalize({
      ...settings, barProfiles, nextBarNumber: current.nextBarNumber,
      iconNames: { ...settings.iconNames, ...current.iconNames }, profiles: current.profiles
    });
  }
  function isIcon(file) {
    return typeof file === "string" && /^[^/\\]+\.(svg|png|webp|gif|webm)$/i.test(file);
  }
  function ownUsage(config, kind, name) {
    const uses = [];
    if (kind === "fonts" && config.chatFont === name) uses.push("Шрифт чата");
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

  function ownDetach(config, kind, name) {
    if (kind === "fonts" && config.chatFont === name) config.chatFont = "";
    if (kind === "fonts") {
      if (config.titleFont === name) config.titleFont = "";
      if (config.subtitleFont === name) config.subtitleFont = "";
      if (config.musicFont === name) config.musicFont = "";
    } else {
      for (const item of config.items) if (item.icon === name) delete item.icon;
      delete config.iconNames?.[name];
    }
  }
  // Presets hold their own copies of fonts and icons, so they count as users too.
  function resourceUsage(config, kind, name) {
    return ownUsage(config, kind, name).concat((config.profiles || []).flatMap(profile =>
      ownUsage(profile.settings, kind, name).map(use => `Пресет «${profile.name}»: ${use}`)));
  }
  function detachResource(config, kind, name) {
    ownDetach(config, kind, name);
    for (const profile of config.profiles || []) ownDetach(profile.settings, kind, name);
  }
  const musicFontName = config => config.separateMusicFont ? config.musicFont : config.titleFont;
  function musicTextStyle(config) {
    return {
      fontSize: config.musicTextSize + "px",
      textAlign: config.musicTextAlign,
      color: config.musicTextColor,
      fontWeight: config.musicTextWeight,
      letterSpacing: config.musicLetterSpacing + "px",
    };
  }
  function musicStyleFromRotator(source) {
    // Copy what is actually on screen: a season overrides colors and, unless customized, the background.
    const season = seasonProfiles[source.seasonProfile];
    let config = source;
    if (season) {
      const { textColor } = season;
      config = { ...source, ...(source.seasonBackgroundCustom ? {} : season), textColor };
    }
    return {
      separateMusicFont: true, musicFont: config.titleFont,
      musicSeasonProfile: config.seasonProfile, musicIdleMotion: config.idleMotion,
      musicIdleMotionSpeed: config.idleMotionSpeed, musicIdleMotionIntensity: config.idleMotionIntensity,
      musicAnimation: config.animation, musicDirection: config.direction,
      musicMotionDurationMs: config.motionDurationMs, musicAnimateFirst: config.animateFirst,
      musicTextSize: config.titleSize, musicTextAlign: config.textAlign,
      musicTextColor: config.textColor, musicTextWeight: config.titleWeight,
      musicLetterSpacing: config.letterSpacing, musicAutoFit: config.autoFit,
      musicBackgroundType: config.backgroundEnabled ? config.backgroundType : "none",
      musicBackgroundColor: config.backgroundColor, musicBackgroundOpacity: config.backgroundOpacity,
      musicGradientStartColor: config.gradientStartColor, musicGradientEndColor: config.gradientEndColor,
      musicGradientAngle: config.gradientAngle, musicGlassColor: config.glassColor,
      musicGlassShine: config.glassShine, musicGlassBorder: config.glassBorder,
      musicFadeColor: config.fadeColor, musicFadeDirection: config.fadeDirection,
      musicFadeWidth: config.fadeWidth, musicCornerRadius: config.cornerRadius,
      musicPaddingX: config.paddingX, musicPaddingY: config.paddingY,
    };
  }
  return { normalize, normalizeSettings: raw => normalize(raw, false), applyPreset, defaults: () => normalize(defaults), limits, seasonProfiles, resourceUsage, detachResource, isIcon, musicFontName, musicTextStyle, musicStyleFromRotator };
})();
