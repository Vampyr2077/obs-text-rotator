"use strict";

// Смайлы 7TV, BetterTTV и FrankerFaceZ: имя → { url, overlay }. Ключи API не нужны.
const extraEmotes = new Map();
let emotesRoom = "";

const seventv = (list = []) => list.map(e => [e.name, "https://cdn.7tv.app/emote/" + e.id + "/2x.webp", Boolean(e.flags & 1)]);
const bttv = (list = []) => list.map(e => [e.code, "https://cdn.betterttv.net/emote/" + e.id + "/2x"]);
const ffz = (data, ids) => (ids || Object.keys(data.sets)).flatMap(id => data.sets[id]?.emoticons || [])
  .map(e => [e.name, e.urls["2"] || e.urls["1"]]);

async function loadEmotes(room) {
  if (!room || room === emotesRoom) return;
  emotesRoom = room;
  extraEmotes.clear();
  const get = async (url, read) => {
    try {
      const response = await fetch(url);
      return response.ok ? read(await response.json()) : [];
    } catch {
      return []; // один недоступный сервис не мешает остальным
    }
  };
  const id = encodeURIComponent(room);
  // Порядок важен: следующие перекрывают предыдущие, поэтому смайлы канала идут после глобальных.
  const lists = await Promise.all([
    get("https://api.frankerfacez.com/v1/set/global", data => ffz(data, data.default_sets)),
    get("https://api.betterttv.net/3/cached/emotes/global", bttv),
    get("https://7tv.io/v3/emote-sets/global", data => seventv(data.emotes)),
    get("https://api.frankerfacez.com/v1/room/id/" + id, data => ffz(data)),
    get("https://api.betterttv.net/3/cached/users/twitch/" + id, data => bttv([...data.channelEmotes, ...data.sharedEmotes])),
    get("https://7tv.io/v3/users/twitch/" + id, data => seventv(data.emote_set?.emotes))
  ]);
  if (room !== emotesRoom) return;
  for (const [name, url, overlay] of lists.flat()) extraEmotes.set(name, { url, overlay });
}

// Заменяет слова-смайлы в тексте картинками; «нулевой ширины» накладываются на предыдущий смайл.
function withExtraEmotes(parts) {
  const out = [];
  for (const part of parts) {
    if (typeof part !== "string") { out.push(part); continue; }
    for (const word of part.split(/(\s+)/)) {
      const emote = extraEmotes.get(word);
      if (!emote) { out.push(word); continue; }
      const img = new Image();
      img.src = emote.url;
      img.alt = word;
      let at = out.length - 1;
      while (at >= 0 && typeof out[at] === "string" && !out[at].trim()) at--;
      if (emote.overlay && at >= 0 && typeof out[at] !== "string") {
        let stack = out[at];
        if (stack.className !== "stack") {
          stack = document.createElement("span");
          stack.className = "stack";
          stack.append(out[at]);
          out[at] = stack;
        }
        stack.append(img);
        out.length = at + 1;
      } else out.push(img);
    }
  }
  return out;
}
