"use strict";

const resourceSizeLimit = 16 * 1024 * 1024;

// Resolve specimen links to complete font files, including all available alphabets.
const fontIndex = "https://raw.githubusercontent.com/expo/google-fonts/master/font-packages/font-directory/fontDirectory.json";
let fontFamilies;

async function fetchResource(url, signal) {
  const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw Error("Сервер вернул HTTP " + response.status + ". Проверьте ссылку.");
  const reader = response.body?.getReader();
  if (!reader) throw Error("Сервер вернул пустой файл.");
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > resourceSizeLimit) {
      await reader.cancel();
      throw Error("Размер файла превышает 16 МБ.");
    }
    chunks.push(value);
  }
  return new Blob(chunks);
}

async function downloadFont(url, signal) {
  let name = decodeURIComponent(url.pathname.split("/").pop());
  if (url.hostname !== "fonts.gstatic.com") {
    const specimen = url.hostname === "fonts.google.com" && url.pathname.match(/^\/specimen\/([^/]+)/);
    const family = specimen ? decodeURIComponent(specimen[1]).replaceAll("+", " ")
      : url.hostname === "fonts.googleapis.com" && url.searchParams.get("family");
    if (!family) throw Error("Скопируйте ссылку со страницы шрифта на fonts.google.com.");
    const [title, axes] = family.split(":");
    fontFamilies ??= JSON.parse(await (await fetchResource(fontIndex, signal)).text()).items;
    const entry = fontFamilies.find(item => item.family.toLowerCase() === title.toLowerCase());
    if (!entry) throw Error("Шрифт не найден в каталоге Expo. Добавьте файл вручную в data/fonts.");
    const weight = axes?.match(/^(?:wght@)?(\d{3})$/)?.[1] || "400";
    const variant = weight === "400" && entry.files.regular ? "regular" : weight;
    const key = entry.files[variant] ? variant : Object.keys(entry.files)[0];
    url = new URL(entry.files[key]);
    url.protocol = "https:";
    name = entry.family + "-" + key + ".ttf";
  }
  if (url.hostname !== "fonts.gstatic.com" || !/\.(ttf|otf|woff2?)$/i.test(name)) {
    throw Error("Нужна ссылка на файл шрифта Google Fonts.");
  }
  const blob = await fetchResource(url, signal);
  try {
    await new FontFace("DownloadCheck", await blob.arrayBuffer()).load();
  } catch {
    throw Error("Браузер не смог открыть этот шрифт.");
  }
  return { name, blob };
}

async function prepareIcon(file, name) {
  if (file.size > resourceSizeLimit) throw Error("Размер файла превышает 16 МБ.");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const magic = String.fromCharCode(...header);
  let ext;
  if (magic.startsWith("\x89PNG\r\n\x1a\n")) ext = "png";
  else if (magic.startsWith("GIF87a") || magic.startsWith("GIF89a")) ext = "gif";
  else if (magic.startsWith("RIFF") && magic.endsWith("WEBP")) ext = "webp";
  else if (header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3 && /\.webm$/i.test(name)) ext = "webm";
  else if (/<svg[\s>]/i.test(await file.slice(0, 4096).text())) ext = "svg";
  else throw Error("Поддерживаются изображения PNG, SVG, WebP, GIF и видео WebM.");
  const base = name.replace(/\.[^.]+$/, "") || "icon";
  if (ext === "svg") return { name: base + ".svg", blob: file };
  const mime = ext === "webm" ? "video/webm" : "image/" + ext;
  const blob = file.slice(0, file.size, mime);
  if (ext === "webm") {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.src = URL.createObjectURL(blob);
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("timeout")), 10000);
        video.onloadeddata = () => {
          clearTimeout(timer);
          if (video.videoWidth && video.videoHeight) resolve();
          else reject(Error("missing video"));
        };
        video.onerror = () => { clearTimeout(timer); reject(Error("decode")); };
        video.load();
      });
    } catch {
      throw Error("Не удалось открыть видео WebM. Проверьте контейнер и кодек.");
    } finally {
      URL.revokeObjectURL(video.src);
      video.removeAttribute("src");
    }
    return { name: base + ".webm", blob };
  }
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try {
    await image.decode();
  } catch {
    throw Error("Не удалось открыть изображение. Проверьте файл.");
  } finally {
    URL.revokeObjectURL(image.src);
  }
  return { name: base + "." + ext, blob };
}

async function downloadResource(kind, link, signal) {
  const url = new URL(link);
  if (url.protocol !== "https:" || url.username || url.password) throw Error("Используйте HTTPS-ссылку без логина и пароля.");
  if (kind === "fonts") return downloadFont(url, signal);
  return prepareIcon(await fetchResource(url, signal), decodeURIComponent(url.pathname.split("/").pop()));
}

async function saveResource(kind, { name, blob }, signal) {
  const dot = name.lastIndexOf(".");
  const stem = name.slice(0, dot).replace(/[^\p{L}\p{N} _-]/gu, "_").trim().slice(0, 100) || "file";
  const extension = name.slice(dot);
  const folder = project[kind];
  return project.lock(async () => {
    const names = new Set();
    for await (const key of folder.keys()) names.add(key.toLowerCase());
    let filename = stem + extension;
    for (let n = 2; names.has(filename.toLowerCase()); n++) filename = stem + " (" + n + ")" + extension;
    signal.throwIfAborted();
    await writeFile(folder, filename, blob);
    return filename;
  });
}
