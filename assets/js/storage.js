"use strict";

const folderKey = location.host + location.pathname;
function rememberedFolder(handle) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("rotator-directories", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("folders");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("folders", handle ? "readwrite" : "readonly");
      const store = tx.objectStore("folders");
      const request = handle ? store.put(handle, folderKey) : store.get(folderKey);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}


// Shared IndexedDB key/value storage used by DonationAlerts management keys.
function storedEntry(key, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("rotator-directories", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("folders");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("folders", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("folders");
      let request;
      if (value === undefined) request = store.get(key);
      else if (value === null) request = store.delete(key);
      else request = store.put(value, key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

async function readFile(folder, name) {
  const handle = await folder.getFileHandle(name);
  return (await handle.getFile()).text();
}

async function writeFile(folder, name, text) {
  const handle = await folder.getFileHandle(name, { create: true });
  const stream = await handle.createWritable();
  try {
    await stream.write(text);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

class ProjectFolder {
  constructor(handle) {
    this.handle = handle;
  }

  async connect() {
    const marker = await readFile(this.handle, ".rotator").catch(() => "");
    if (this.handle.name !== "data" || marker.trim() !== "obs-text-rotator-v1") {
      throw Error("Выберите папку data рядом с settings.html. В ней должен быть файл .rotator.");
    }
    for (const name of ["fonts", "icons", "backups", "svg", "goals"]) {
      this[name] = await this.handle.getDirectoryHandle(name, { create: true });
    }
    return this.lock(async () => {
      try {
        this.original = await readFile(this.handle, "config.json");
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
        if ((await this.history()).length) {
          this.original = null;
          return null;
        }
        this.original = JSON.stringify(RotatorConfig.defaults(), null, 2);
        await writeFile(this.handle, "config.json", this.original);
      }
      try {
        const config = JSON.parse(this.original);
        if (config?.musicSyncSeconds == null || config?.musicPauseSeconds == null) {
          const legacy = await readFile(this.handle, "music-settings.json").then(JSON.parse).catch(() => null);
          for (const [key, value] of [["musicSyncSeconds", legacy?.syncSeconds], ["musicPauseSeconds", legacy?.pauseSeconds]]) {
            const [min, max] = RotatorConfig.limits[key];
            if (config?.[key] == null && Number.isInteger(value) && value >= min && value <= max) config[key] = value;
          }
        }
        return RotatorConfig.normalize(config);
      } catch {
        return null;
      }
    });
  }

  lock(task) {
    return navigator.locks.request("rotator-config-write", task);
  }

  async history() {
    const names = [];
    for await (const name of this.backups.keys()) {
      if (/^config-\d{13}\.json$/.test(name)) names.push(name);
    }
    return names.sort().reverse();
  }

  async backupName(prefix) {
    let timestamp = Date.now();
    const pattern = new RegExp("^" + prefix + "(\\d{13})\\.json$");
    for await (const name of this.backups.keys()) {
      const match = pattern.exec(name);
      if (match) timestamp = Math.max(timestamp, Number(match[1]) + 1);
    }
    return prefix + timestamp + ".json";
  }

  async save(config, removals = []) {
    const next = JSON.stringify(RotatorConfig.normalize(config), null, 2);
    return this.lock(async () => {
      let previous;
      try {
        previous = await readFile(this.handle, "config.json");
      } catch (error) {
        if (error.name !== "NotFoundError") throw error;
        previous = null;
      }
      if (previous !== this.original) {
        throw Error("Файл изменился в другом окне. Экспортируйте черновик и перезагрузите страницу.");
      }
      const warnings = [];
      if (next !== previous) {
        const warning = await this.writeConfig(next, previous);
        if (warning) warnings.push(warning);
      }
      // Only remove files after a successful config write, under the same editor lock.
      for (const { kind, file } of removals) {
        try {
          if (kind === "goals") {
            if (!/^[1-9]\\d*\\.json$/.test(file.name)) throw Error();
            if (config.barProfiles.some(profile => profile.file === "data/goals/" + file.name)) {
              warnings.push("Файл сбора используется другой полоской и сохранён.");
              continue;
            }
          } else {
            if (kind !== "fonts" && kind !== "icons") throw Error();
            if (RotatorConfig.resourceUsage(config, kind, file.name).length) throw Error();
          }
          const current = await (await this[kind].getFileHandle(file.name)).getFile();
          if (current.size !== file.size || current.lastModified !== file.lastModified) {
            warnings.push("Файл «" + file.name + "» изменился. Он оставлен на диске.");
            continue;
          }
          await this[kind].removeEntry(file.name);
        } catch (error) {
          if (error.name !== "NotFoundError") warnings.push("Не удалось удалить «" + file.name + "». Проверьте файл и права доступа.");
        }
      }
      return warnings.join(" ") || undefined;
    });
  }

  async writeConfig(next, previous) {
    if (previous !== null) {
      let prefix = "config-";
      try {
        RotatorConfig.normalize(JSON.parse(previous));
      } catch {
        prefix = "damaged-";
      }
      await writeFile(this.backups, await this.backupName(prefix), previous);
    }
    await writeFile(this.handle, "config.json", next);
    this.original = next;
    try {
      for (const name of (await this.history()).slice(5)) await this.backups.removeEntry(name);
    } catch {
      return "Настройки сохранены. Не удалось удалить старые копии.";
    }
  }
}
