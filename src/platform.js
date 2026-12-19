// Platvormikiht: sama kood töötab brauseris ja Tauri töölauarakenduses.
import { save, open } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile, writeFile, mkdir, exists, BaseDirectory } from '@tauri-apps/plugin-fs';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';

const isDesktop = typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

const Platform = {
  isDesktop,
  async rawDeviceId() {
    if (isDesktop) { try { const id = await invoke('device_id'); if (id) return 'm:' + id; } catch (e) { console.warn('device_id', e); } }
    let id = null; try { id = localStorage.getItem('isoflux2d.device'); } catch (e) {}
    if (!id) { id = 'w:' + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('isoflux2d.device', id); } catch (e) {} }
    return id;
  },
  async version() { return isDesktop ? await getVersion() : (window.APP_VERSION || 'veeb'); },

  // Püsiv andmehoidla (kasutaja raamatukogu, seaded). Töölaual: rakenduse andmekaust.
  async readData(name) {
    if (isDesktop) {
      try {
        if (!(await exists(name, { baseDir: BaseDirectory.AppData }))) return null;
        return await readTextFile(name, { baseDir: BaseDirectory.AppData });
      } catch (e) { console.warn('readData', e); return lsGet('s2d.data.' + name); }
    }
    return lsGet('s2d.data.' + name);
  },
  async writeData(name, text) {
    if (isDesktop) {
      try {
        await mkdir('', { baseDir: BaseDirectory.AppData, recursive: true });
        await writeTextFile(name, text, { baseDir: BaseDirectory.AppData });
        return true;
      } catch (e) { console.warn('writeData', e); return lsSet('s2d.data.' + name, text); }
    }
    return lsSet('s2d.data.' + name, text);
  },

  // Failid, mille kasutaja valib. Tagastab {name, path, text} või null.
  async openText(filters) {
    if (isDesktop) {
      const path = await open({ multiple: false, directory: false, filters });
      if (!path) return null;
      const p = typeof path === 'string' ? path : path.path;
      return { path: p, name: p.split(/[\\/]/).pop(), text: await readTextFile(p) };
    }
    return new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file';
      inp.accept = filters.flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      inp.onchange = async () => { const f = inp.files[0]; resolve(f ? { name: f.name, path: null, text: await f.text() } : null); };
      inp.addEventListener('cancel', () => resolve(null));
      inp.click();
    });
  },
  // Tagastab salvestatud tee (töölaual), true (brauseris salvestatud) või null (katkestatud / ei õnnestunud).
  async saveText(defaultName, text, filters, path) { return Platform.saveBinary(defaultName, text, filters, path); },
  async saveBinary(defaultName, data, filters, path) {
    if (isDesktop) {
      const p = path || await save({ defaultPath: defaultName, filters });
      if (!p) return null;
      if (typeof data === 'string') await writeTextFile(p, data); else await writeFile(p, data instanceof Uint8Array ? data : new Uint8Array(data));
      return p;
    }
    // Claude'i artefakti vaade: allalaadimine ainult platvormi kaudu
    if (window.claude && typeof window.claude.use === 'function') {
      try {
        const dl = await window.claude.use('downloads');
        if (dl) {
          const ok = /\.(pdf|json|txt|csv|zip|html|svg|png)$/i.test(defaultName);
          const name = ok ? defaultName : defaultName + (typeof data === 'string' ? '.txt' : '.bin');
          await dl.save({ filename: name, data: typeof data === 'string' ? data : new Blob([data]) });
          return true;
        }
      } catch (e) { if (e && e.code === 'declined') return null; console.warn('downloads', e); }
    }
    try {
      const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
      const a = document.createElement('a'); a.href = url; a.download = defaultName; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    } catch (e) { return null; }
  },

  // Rakenduse uuendused (ainult töölaual)
  async checkUpdate() {
    if (!isDesktop) return null;
    const u = await check();
    if (!u) return null;
    return {
      version: u.version, notes: u.body || '',
      async install(onProgress) {
        let total = 0, got = 0;
        await u.downloadAndInstall(ev => {
          if (ev.event === 'Started') total = ev.data.contentLength || 0;
          else if (ev.event === 'Progress') { got += ev.data.chunkLength; onProgress && onProgress(total ? got / total : null); }
        });
        await relaunch();
      }
    };
  }
};
window.Platform = Platform;
