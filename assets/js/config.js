"use strict";

const RotatorConfig = (() => {
  const defaults = {
    version: 1, pollSeconds: 60, intervalSeconds: 6, randomOrder: false,
    animation: "slide", direction: "horizontal", motionDurationMs: 520, animateFirst: true,
    eyebrow: "", textAlign: "left", autoFit: true,
    accentColor: "#d8b982", textColor: "#f5e8d0", mutedColor: "#e6d6b9",
    backgroundEnabled: false, backgroundColor: "#111018", backgroundOpacity: 65,
    titleFont: "", subtitleFont: "", separateSubtitleFont: false,
    titleSize: 32, subtitleSize: 16, titleWeight: 600, subtitleWeight: 400, letterSpacing: 0,
    items: [
      { title: "Добро пожаловать на стрим", subtitle: "Приятного просмотра!", enabled: true },
      { title: "Следите за обновлениями", subtitle: "Новости и важные объявления", enabled: true },
      { title: "Спасибо, что вы здесь", subtitle: "Ваша поддержка очень важна", enabled: true }
    ]
  };
  const limits = {
    pollSeconds: [1, 604800], intervalSeconds: [1, 3600], motionDurationMs: [100, 3000],
    backgroundOpacity: [0, 100], titleSize: [10, 120], subtitleSize: [8, 72],
    titleWeight: [100, 900], subtitleWeight: [100, 900], letterSpacing: [-3, 15]
  };
  const choices = {
    animation: ["slide", "fade", "zoom", "none"], direction: ["horizontal", "vertical"],
    textAlign: ["left", "center", "right"]
  };
  function normalize(raw) {
    if (!raw || !Array.isArray(raw.items) || (raw.version != null && raw.version !== 1)) {
      throw Error("Ожидается конфигурация Text Rotator с массивом items.");
    }
    const result = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      if (key === "items") continue;
      const value = raw[key] ?? fallback;
      if (typeof value !== typeof fallback ||
          (limits[key] && (!Number.isFinite(value) || value < limits[key][0] || value > limits[key][1])) ||
          (choices[key] && !choices[key].includes(value)) ||
          (key.endsWith("Color") && !/^#[0-9a-f]{6}$/i.test(value))) {
        throw Error("Некорректное значение поля " + key);
      }
      result[key] = value;
    }
    for (const key of ["titleFont", "subtitleFont"]) {
      if (!/^[^/\\]+\.(ttf|woff2?|otf)$/i.test(result[key])) result[key] = "";
    }
    result.items = raw.items.map(item => {
      if (!item || typeof item.title !== "string" ||
          (item.subtitle != null && typeof item.subtitle !== "string") ||
          (item.enabled != null && typeof item.enabled !== "boolean")) throw Error("Проверьте формат надписей.");
      const duration = item.durationSeconds ?? null;
      if (duration !== null && (!Number.isFinite(duration) || duration < 1 || duration > 3600)) {
        throw Error("Длительность надписи должна быть от 1 до 3600 секунд.");
      }
      return { title: item.title, subtitle: item.subtitle ?? "", enabled: item.enabled !== false, durationSeconds: duration };
    });
    return result;
  }
  return { normalize, defaults: () => normalize(defaults), limits };
})();
