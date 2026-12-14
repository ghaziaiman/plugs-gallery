/* Plugs.jpeg — galeri Google Drive untuk GitHub Pages */
(() => {
  'use strict';

  const CFG = Object.assign({
    apiKey: '', brand: 'Plugs.jpeg', showGenerator: true,
    zipPartMB: 500, concurrency: 4, contactUrl: '', contactLabel: ''
  }, window.PLUGS_CONFIG || {});

  // PIN admin untuk penjana link (disimpan sebagai hash SHA-256, bukan PIN asal)
  const ADMIN_HASH = '2dfafe3b8d075a5d304ac4a21194a88738b0c90e7d2e22fb0ffe2ad5ffa64753';
  const ADMIN_KEY = 'plugs_admin';

  const API = 'https://www.googleapis.com/drive/v3/files';
  const FOLDER_MIME = 'application/vnd.google-apps.folder';
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const params = new URLSearchParams(location.search);

  // Halaman preview (g/<slug>/) menetapkan PLUGS_GALLERY & PLUGS_ROOT
  const OVERRIDE = window.PLUGS_GALLERY || {};
  const ROOT_URL = new URL(window.PLUGS_ROOT || './', location.href);
  ROOT_URL.search = ''; ROOT_URL.hash = '';

  const state = {
    folderId: params.get('f') || OVERRIDE.f || null,
    title: params.get('f') ? params.get('t') : (OVERRIDE.t || params.get('t')),
    up: params.get('up'),
    galleryTitle: '',
    images: [],
    folders: [],
    selecting: false,
    selected: new Set(),
    idx: 0,
    busy: false
  };

  const ICON = {
    dl: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0l-5-5m5 5l5-5M4 21h16"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1"/></svg>',
    select: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>'
  };

  // ---------- Helpers ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtSize = b => {
    b = +b || 0; if (!b) return '';
    const u = ['B', 'KB', 'MB', 'GB']; let i = 0;
    while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return b.toFixed(i ? 1 : 0) + ' ' + u[i];
  };

  const slug = s => (s || 'galeri').normalize('NFKD').replace(/[^\w\s-]/g, '')
    .trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'galeri';

  const baseUrl = () => ROOT_URL.href;

  function galleryUrl(id, title, up) {
    const p = new URLSearchParams({ f: id });
    if (title) p.set('t', title);
    if (up) p.set('up', up);
    return baseUrl() + '?' + p.toString();
  }

  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), ms);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
    toast('Link disalin');
  }

  function parseFolderId(input) {
    input = (input || '').trim();
    const m = input.match(/\/folders\/([\w-]+)/) || input.match(/[?&]id=([\w-]+)/);
    if (m) return m[1];
    if (/^[\w-]{10,}$/.test(input)) return input;
    return null;
  }

  const keyMissing = () => !CFG.apiKey || /PASTE/i.test(CFG.apiKey);

  // ---------- Google Drive API ----------
  async function api(path, query) {
    const u = new URL(API + path);
    Object.entries({ ...query, key: CFG.apiKey }).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u);
    if (!r.ok) {
      let msg = 'HTTP ' + r.status;
      try { const j = await r.json(); msg = j.error?.message || msg; } catch {}
      const e = new Error(msg); e.status = r.status; throw e;
    }
    return r.json();
  }

  async function listChildren(folderId) {
    const out = []; let pageToken = '';
    do {
      const q = {
        q: `'${folderId}' in parents and trashed=false`,
        fields: 'nextPageToken,files(id,name,mimeType,size,thumbnailLink,imageMediaMetadata(width,height,rotation))',
        pageSize: 1000,
        orderBy: 'folder,name_natural',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      };
      if (pageToken) q.pageToken = pageToken;
      const j = await api('', q);
      out.push(...(j.files || []));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out;
  }

  const thumbUrl = f => f.thumbnailLink
    ? f.thumbnailLink.replace(/=s\d+(-c)?$/, '=s800')
    : `https://lh3.googleusercontent.com/d/${f.id}=w800`;
  const fullUrl = f => `https://lh3.googleusercontent.com/d/${f.id}=w2400`;
  const fallbackUrl = (f, w) => `https://drive.google.com/thumbnail?id=${f.id}&sz=w${w}`;

  async function fetchBlob(f) {
    const r = await fetch(`${API}/${f.id}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(CFG.apiKey)}`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.blob();
  }

  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // ---------- Downloads ----------
  async function downloadOne(f) {
    toast('Memuat turun ' + f.name + '…');
    try {
      saveBlob(await fetchBlob(f), f.name);
    } catch {
      // Fallback: muat turun terus dari Google Drive
      window.open(`https://drive.google.com/uc?export=download&id=${f.id}`, '_blank', 'noopener');
    }
  }

  async function pool(items, n, fn) {
    let i = 0;
    const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) { const it = items[i++]; await fn(it); }
    });
    await Promise.all(workers);
  }

  function uniqueName(name, used) {
    if (!used.has(name)) { used.add(name); return name; }
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let n = 2, candidate;
    do { candidate = `${base} (${n++})${ext}`; } while (used.has(candidate));
    used.add(candidate); return candidate;
  }

  const progress = {
    open(text) { $('#progress').hidden = false; this.set(0, text); },
    set(frac, text) {
      $('#progBar').style.width = Math.round(frac * 100) + '%';
      if (text) $('#progText').textContent = text;
    },
    close() { $('#progress').hidden = true; }
  };

  async function downloadZip(files) {
    if (state.busy) return;
    if (!files.length) return toast('Tiada gambar dipilih');
    if (typeof JSZip === 'undefined') return toast('Gagal memuatkan JSZip. Semak sambungan internet.');
    state.busy = true;

    // Pecahkan kepada beberapa ZIP jika jumlah saiz besar
    const limit = CFG.zipPartMB * 1024 * 1024;
    const parts = []; let cur = [], size = 0;
    for (const f of files) {
      const s = +f.size || 0;
      if (cur.length && size + s > limit) { parts.push(cur); cur = []; size = 0; }
      cur.push(f); size += s;
    }
    if (cur.length) parts.push(cur);

    const base = slug(state.galleryTitle);
    const failed = [];
    let done = 0;
    progress.open(`Memuat turun 0/${files.length}`);

    try {
      for (let p = 0; p < parts.length; p++) {
        const zip = new JSZip();
        const used = new Set();
        await pool(parts[p], CFG.concurrency, async f => {
          try {
            const blob = await fetchBlob(f);
            zip.file(uniqueName(f.name, used), blob, { binary: true });
          } catch { failed.push(f.name); }
          done++;
          progress.set(done / files.length * 0.95,
            `Memuat turun ${done}/${files.length}` + (parts.length > 1 ? ` · ZIP ${p + 1}/${parts.length}` : ''));
        });
        progress.set(done / files.length * 0.95, 'Membungkus ZIP…');
        const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true });
        saveBlob(blob, parts.length > 1 ? `${base}-bahagian-${p + 1}.zip` : `${base}.zip`);
        if (p < parts.length - 1) await new Promise(r => setTimeout(r, 1200));
      }
      progress.set(1, 'Siap!');
    } finally {
      setTimeout(() => progress.close(), 600);
      state.busy = false;
    }
    if (failed.length) toast(`${failed.length} gambar gagal dimuat turun`, 5000);
    else toast(parts.length > 1 ? `Siap — ${parts.length} fail ZIP` : 'Siap!');
  }

  // ---------- Views ----------
  function renderState(title, msg, spinner) {
    app.innerHTML = `<div class="state"><div>${spinner ? '<div class="spinner"></div>' : ''}
      <h2>${esc(title)}</h2>${msg ? `<p>${msg}</p>` : ''}</div></div>`;
  }

  function renderSkeleton() {
    const hs = [260, 340, 200, 300, 380, 240, 320, 220];
    app.innerHTML = `<section class="hero"><p class="eyebrow">Memuatkan galeri…</p>
      <h1 style="opacity:.25">— — —</h1></section>
      <div class="skeleton">${hs.map(h => `<div style="height:${h}px"></div>`).join('')}</div>`;
  }

  // ---------- Admin (PIN) ----------
  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const store = {
    get() { try { return localStorage.getItem(ADMIN_KEY) || sessionStorage.getItem(ADMIN_KEY); } catch { return null; } },
    set(v, remember) { try { (remember ? localStorage : sessionStorage).setItem(ADMIN_KEY, v); } catch {} },
    clear() { try { localStorage.removeItem(ADMIN_KEY); sessionStorage.removeItem(ADMIN_KEY); } catch {} }
  };
  const isAdmin = () => store.get() === ADMIN_HASH;

  function renderPublic() {
    app.innerHTML = `
      <section class="hero landing">
        <p class="eyebrow">Galeri klien</p>
        <h1>Gambar projek anda, di satu tempat.</h1>
        <p class="lead">Sila buka link galeri yang telah dihantar kepada anda untuk melihat dan memuat turun gambar.</p>
        ${CFG.contactUrl ? `<a class="btn" href="${esc(CFG.contactUrl)}" target="_blank" rel="noopener">Hubungi ${esc(CFG.contactLabel || CFG.brand)}</a>` : ''}
      </section>`;
  }

  function renderPin() {
    app.innerHTML = `
      <section class="hero landing">
        <p class="eyebrow">Admin</p>
        <h1>Masukkan PIN.</h1>
        <p class="lead">Hanya admin boleh menjana link galeri baru.</p>
        <form id="pinForm" class="card pin-card" autocomplete="off">
          <label>PIN / kata laluan
            <input id="pinInput" type="password" inputmode="numeric" autocomplete="current-password" required autofocus>
          </label>
          <label class="remember"><input id="pinRemember" type="checkbox" checked> Ingat peranti ini</label>
          <button class="btn primary" type="submit">Buka penjana</button>
          <p id="pinErr" class="pin-err" hidden>PIN salah. Cuba lagi.</p>
        </form>
      </section>`;
    let tries = 0;
    $('#pinForm').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter || $('#pinForm button');
      btn.disabled = true;
      const h = await sha256('plugs.jpeg:' + $('#pinInput').value.trim());
      if (h === ADMIN_HASH) {
        store.set(h, $('#pinRemember').checked);
        history.replaceState(null, '', baseUrl());
        renderLanding();
        return;
      }
      tries++;
      $('#pinErr').hidden = false;
      $('#pinInput').value = '';
      // Lambatkan cubaan berulang
      setTimeout(() => { btn.disabled = false; $('#pinInput').focus(); }, Math.min(500 * 2 ** tries, 15000));
    });
  }

  // ---------- GitHub auto-publish (halaman preview link) ----------
  const GH_KEY = 'plugs_gh';
  const gh = {
    get() { try { return JSON.parse(localStorage.getItem(GH_KEY)) || {}; } catch { return {}; } },
    set(v) { try { localStorage.setItem(GH_KEY, JSON.stringify(v)); } catch {} },
    clear() { try { localStorage.removeItem(GH_KEY); } catch {} }
  };

  function guessRepo() {
    if (CFG.githubRepo) return CFG.githubRepo;
    const h = location.hostname;
    if (!h.endsWith('.github.io')) return '';
    const owner = h.split('.')[0];
    const seg = ROOT_URL.pathname.split('/').filter(Boolean)[0];
    return seg ? `${owner}/${seg}` : `${owner}/${h}`;
  }

  async function ghApi(path, opts = {}) {
    const { token } = gh.get();
    const r = await fetch('https://api.github.com' + path, {
      ...opts,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.headers || {})
      }
    });
    if (r.status === 404) return null;
    if (!r.ok) {
      let msg = 'GitHub HTTP ' + r.status;
      try { msg = (await r.json()).message || msg; } catch {}
      throw new Error(msg);
    }
    return r.json();
  }

  const b64 = str => {
    const bytes = new TextEncoder().encode(str);
    let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b));
    return btoa(bin);
  };

  async function buildPreviewHtml({ f, t, count, cover }) {
    const r = await fetch(baseUrl() + 'index.html', { cache: 'no-store' });
    if (!r.ok) throw new Error('Gagal baca index.html');
    let html = await r.text();
    const desc = `${count} gambar · ${CFG.brand}`;
    const data = JSON.stringify({ f, t }).replace(/</g, '\\u003c');
    const head = [
      '<base href="../../">',
      `<meta property="og:type" content="website">`,
      `<meta property="og:site_name" content="${esc(CFG.brand)}">`,
      `<meta property="og:title" content="${esc(t)}">`,
      `<meta property="og:description" content="${esc(desc)}">`,
      cover ? `<meta property="og:image" content="${esc(cover)}">` : '',
      `<meta name="twitter:card" content="${cover ? 'summary_large_image' : 'summary'}">`,
      `<meta name="twitter:title" content="${esc(t)}">`,
      cover ? `<meta name="twitter:image" content="${esc(cover)}">` : '',
      `<script>window.PLUGS_ROOT='../../';window.PLUGS_GALLERY=${data};</script>`
    ].filter(Boolean).join('\n  ');
    html = html
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(t)} — ${esc(CFG.brand)}</title>`)
      .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}">`)
      .replace(/<meta charset="utf-8">/i, m => m + '\n  ' + head);
    return html;
  }

  async function publishPreview(info) {
    const repo = gh.get().repo;
    const meta = await ghApi(`/repos/${repo}`);
    if (!meta) throw new Error(`Repo ${repo} tidak dijumpai / token tiada akses`);
    const branch = meta.default_branch;
    const html = await buildPreviewHtml(info);
    const base = slug(info.t);

    for (let n = 1; n < 50; n++) {
      const s = n === 1 ? base : `${base}-${n}`;
      const path = `g/${s}/index.html`;
      const existing = await ghApi(`/repos/${repo}/contents/${path}?ref=${branch}`);
      let sha;
      if (existing) {
        const old = decodeURIComponent(escape(atob((existing.content || '').replace(/\n/g, ''))));
        if (!old.includes(`"f":"${info.f}"`)) continue; // nama sama, folder lain → cuba slug lain
        sha = existing.sha;
      }
      await ghApi(`/repos/${repo}/contents/${path}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: `Galeri: ${info.t}`,
          content: b64(html),
          branch, ...(sha ? { sha } : {})
        })
      });
      return baseUrl() + `g/${s}/`;
    }
    throw new Error('Terlalu banyak galeri dengan nama sama');
  }

  async function waitLive(url, onTick) {
    const start = Date.now();
    while (Date.now() - start < 5 * 60 * 1000) {
      try {
        const r = await fetch(url + '?_=' + Date.now(), { cache: 'no-store' });
        if (r.ok) return true;
      } catch {}
      onTick(Math.round((Date.now() - start) / 1000));
      await new Promise(r => setTimeout(r, 5000));
    }
    return false;
  }

  function renderGhSetup() {
    const box = $('#ghBox');
    const cfg = gh.get();
    if (cfg.token && cfg.repo) {
      box.innerHTML = `
        <p class="gh-status"><span class="ok-dot"></span>Preview link aktif · <span class="mono">${esc(cfg.repo)}</span>
        · <a href="#" id="ghReset" class="lock-link">Tukar</a></p>`;
      $('#ghReset').addEventListener('click', e => { e.preventDefault(); gh.clear(); renderGhSetup(); });
      return;
    }
    box.innerHTML = `
      <details class="gh-setup">
        <summary>Aktifkan preview link (tajuk + gambar cover di WhatsApp/Telegram)</summary>
        <p class="hint">Masukkan GitHub token sekali sahaja. Token disimpan dalam browser peranti ini sahaja. Cara dapatkan token: lihat README.md.</p>
        <label>Repo GitHub
          <input id="ghRepo" placeholder="username/plugs-gallery" value="${esc(cfg.repo || guessRepo())}">
        </label>
        <label>GitHub token (fine-grained, Contents: Read and write)
          <input id="ghToken" type="password" placeholder="github_pat_…">
        </label>
        <button type="button" id="ghSave" class="btn">Simpan & uji</button>
      </details>`;
    $('#ghSave').addEventListener('click', async () => {
      const repo = $('#ghRepo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
      const token = $('#ghToken').value.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) return toast('Isi repo dan token');
      gh.set({ repo, token });
      try {
        const m = await ghApi(`/repos/${repo}`);
        if (!m) throw new Error('Repo tidak dijumpai');
        if (m.permissions && !m.permissions.push) throw new Error('Token tiada akses tulis');
        toast('Preview link diaktifkan');
        renderGhSetup();
      } catch (e) {
        gh.clear();
        toast('Gagal: ' + e.message, 5000);
      }
    });
  }

  function renderLanding() {
    document.title = `${CFG.brand} — Galeri`;
    if (!CFG.showGenerator) return renderPublic();
    if (!isAdmin()) return params.has('admin') ? renderPin() : renderPublic();
    app.innerHTML = `
      <section class="hero landing">
        <p class="eyebrow">Penjana galeri · <a href="#" id="lockBtn" class="lock-link">Kunci</a></p>
        <h1>Folder Drive jadi galeri yang cantik.</h1>
        <p class="lead">Tampal link folder Google Drive, beri tajuk, kemudian kongsi link galeri dengan klien. Gambar kekal dalam Drive anda.</p>
        <form id="gen" class="card" autocomplete="off">
          <label>Link folder Google Drive
            <input id="gLink" required placeholder="https://drive.google.com/drive/folders/…">
          </label>
          <label>Tajuk galeri (pilihan — jika kosong, guna nama folder)
            <input id="gTitle" placeholder="Contoh: Majlis Konvokesyen 2026">
          </label>
          <button id="gBtn" class="btn primary" type="submit">${ICON.link}<span>Jana link galeri</span></button>
          <div id="gOut" class="out" hidden>
            <p id="gStatus" class="gen-status"></p>
            <div class="out-row">
              <input id="gUrl" readonly>
              <button type="button" id="gCopy" class="btn">Salin</button>
              <a id="gOpen" class="btn ghost" target="_blank" rel="noopener">Buka</a>
            </div>
          </div>
          <div id="ghBox" class="gh-box"></div>
        </form>
        <ol class="steps">
          <li>Dalam Google Drive, klik kanan folder → <b>Share</b> → <b>Anyone with the link · Viewer</b>.</li>
          <li>Salin link folder dan tampal di atas.</li>
          <li>Hantar link galeri kepada klien. Tambah atau buang gambar dalam folder, galeri dikemas kini sendiri.</li>
        </ol>
      </section>`;

    renderGhSetup();

    $('#gen').addEventListener('submit', async e => {
      e.preventDefault();
      const id = parseFolderId($('#gLink').value);
      if (!id) return toast('Link folder tidak sah');
      const btn = $('#gBtn'), status = $('#gStatus');
      const setStatus = (html, cls = '') => { status.className = 'gen-status ' + cls; status.innerHTML = html; };
      const show = url => { $('#gUrl').value = url; $('#gOpen').href = url; $('#gOut').hidden = false; };

      btn.disabled = true;
      $('#gOut').hidden = false;
      $('#gUrl').value = '';
      setStatus('<span class="dot-spin"></span>Membaca folder…');

      try {
        let title = $('#gTitle').value.trim();
        const [meta, kids] = await Promise.all([
          api('/' + id, { fields: 'id,name', supportsAllDrives: true }),
          listChildren(id)
        ]);
        title = title || meta.name;
        const imgs = kids.filter(f => (f.mimeType || '').startsWith('image/'));
        const fallback = galleryUrl(id, title);

        const cfg = gh.get();
        if (!cfg.token || !cfg.repo) {
          show(fallback);
          setStatus(`Link sedia (${imgs.length} gambar). Preview di WhatsApp/Telegram akan tunjuk tajuk umum — aktifkan "preview link" di bawah untuk tajuk album.`);
          return;
        }

        setStatus('<span class="dot-spin"></span>Menerbitkan halaman preview ke GitHub…');
        const url = await publishPreview({
          f: id, t: title, count: imgs.length,
          cover: imgs[0] ? `https://lh3.googleusercontent.com/d/${imgs[0].id}=w1200` : ''
        });
        show(url);
        setStatus('<span class="dot-spin"></span>Menunggu GitHub Pages siap (biasanya ~1 minit). Jangan hantar link dulu…', 'wait');
        const live = await waitLive(url, s =>
          setStatus(`<span class="dot-spin"></span>Menunggu GitHub Pages siap… ${s}s. Jangan hantar link dulu.`, 'wait'));
        if (live) setStatus(`✓ Sedia dihantar — ${imgs.length} gambar, preview: “${esc(title)}”`, 'ok');
        else setStatus('Masih belum siap selepas 5 minit. Semak tab Actions di GitHub, kemudian cuba buka link ini.', 'err');
      } catch (err) {
        const msg = err.status === 404 ? 'Folder tidak dijumpai atau belum dikongsi awam.' : esc(err.message);
        setStatus('Gagal: ' + msg, 'err');
        if (err.status !== 404 && err.status !== 403) show(galleryUrl(id, $('#gTitle').value.trim()));
      } finally {
        btn.disabled = false;
      }
    });
    $('#gCopy').addEventListener('click', () => $('#gUrl').value && copyText($('#gUrl').value));
    $('#lockBtn').addEventListener('click', e => {
      e.preventDefault();
      store.clear();
      toast('Penjana dikunci');
      renderLanding();
    });
  }

  async function renderGallery() {
    if (keyMissing()) {
      return renderState('API key belum diset', 'Buka <code>config.js</code> dan masukkan Google API key anda. Rujuk README.md.');
    }
    renderSkeleton();

    let meta, kids;
    try {
      [meta, kids] = await Promise.all([
        api('/' + state.folderId, { fields: 'id,name', supportsAllDrives: true }),
        listChildren(state.folderId)
      ]);
    } catch (e) {
      const msg = e.status === 404
        ? 'Folder tidak dijumpai, atau folder belum dikongsi sebagai <b>Anyone with the link</b>.'
        : e.status === 403
          ? 'Akses ditolak. Semak API key, pastikan Google Drive API diaktifkan dan sekatan domain betul.'
          : esc(e.message);
      return renderState('Galeri tidak dapat dibuka', msg);
    }

    state.images = kids.filter(f => (f.mimeType || '').startsWith('image/'));
    state.folders = kids.filter(f => f.mimeType === FOLDER_MIME);
    state.galleryTitle = state.title || meta.name;
    document.title = `${state.galleryTitle} — ${CFG.brand}`;

    const total = state.images.reduce((a, f) => a + (+f.size || 0), 0);
    const backHref = state.up ? galleryUrl(state.up) : '';

    const tiles = state.images.map((f, i) => {
      const m = f.imageMediaMetadata || {};
      let w = m.width, h = m.height;
      if (m.rotation === 1 || m.rotation === 3) [w, h] = [h, w];
      const ratio = w && h ? `style="aspect-ratio:${w}/${h}"` : '';
      return `<figure class="tile" data-i="${i}">
        <img loading="lazy" decoding="async" src="${esc(thumbUrl(f))}" data-fb="${esc(fallbackUrl(f, 800))}" alt="${esc(f.name)}" ${ratio}>
        <span class="check">${ICON.check}</span>
        <button class="tile-dl" type="button" title="Muat turun" aria-label="Muat turun ${esc(f.name)}">${ICON.dl}</button>
      </figure>`;
    }).join('');

    const chips = state.folders.map(f =>
      `<a class="chip" href="${esc(galleryUrl(f.id, '', state.folderId))}">${ICON.folder}<span>${esc(f.name)}</span></a>`
    ).join('');

    app.innerHTML = `
      <section class="hero">
        ${backHref ? `<a class="back" href="${esc(backHref)}">${ICON.back}Kembali</a>` : ''}
        <p class="eyebrow">Galeri</p>
        <h1>${esc(state.galleryTitle)}</h1>
        <p class="meta">${state.images.length} gambar${total ? ' · ' + fmtSize(total) : ''}${state.folders.length ? ` · ${state.folders.length} album` : ''}</p>
        <div class="actions">
          <button id="dlAll" class="btn primary" type="button" ${state.images.length ? '' : 'disabled'}>${ICON.dl}<span>Muat turun semua</span></button>
          <button id="selBtn" class="btn" type="button" ${state.images.length ? '' : 'disabled'}>${ICON.select}<span>Pilih gambar</span></button>
          <button id="shareBtn" class="btn ghost" type="button">${ICON.link}<span>Salin link</span></button>
        </div>
      </section>
      ${chips ? `<nav class="albums">${chips}</nav>` : ''}
      ${state.images.length ? `<section id="grid" class="grid">${tiles}</section>`
        : `<div class="state"><p>${state.folders.length ? 'Pilih album di atas.' : 'Tiada gambar dalam folder ini.'}</p></div>`}
      <div id="selbar" class="selbar" hidden>
        <span class="count" id="selCount">0 dipilih</span>
        <button id="selAll" class="btn small" type="button">Pilih semua</button>
        <button id="selDl" class="btn small primary" type="button" disabled>${ICON.dl}<span>Muat turun</span></button>
        <button id="selCancel" class="btn small ghost" type="button">Batal</button>
      </div>`;

    bindGallery();
  }

  // ---------- Gallery interactions ----------
  function bindGallery() {
    const grid = $('#grid');

    $('#dlAll').addEventListener('click', () => downloadZip(state.images));
    $('#shareBtn').addEventListener('click', () => copyText(location.href));
    $('#selBtn').addEventListener('click', () => setSelecting(!state.selecting));
    $('#selCancel').addEventListener('click', () => setSelecting(false));
    $('#selAll').addEventListener('click', () => {
      const all = state.selected.size < state.images.length;
      state.selected = all ? new Set(state.images.map((_, i) => i)) : new Set();
      syncSelection();
    });
    $('#selDl').addEventListener('click', () =>
      downloadZip([...state.selected].sort((a, b) => a - b).map(i => state.images[i])));

    if (!grid) return;

    grid.addEventListener('click', e => {
      const tile = e.target.closest('.tile');
      if (!tile) return;
      const i = +tile.dataset.i;
      if (e.target.closest('.tile-dl')) { e.stopPropagation(); return downloadOne(state.images[i]); }
      if (state.selecting) {
        state.selected.has(i) ? state.selected.delete(i) : state.selected.add(i);
        return syncSelection();
      }
      openLightbox(i);
    });

    grid.querySelectorAll('img').forEach(img => {
      const done = () => img.classList.add('loaded');
      if (img.complete && img.naturalWidth) done();
      img.addEventListener('load', done);
      img.addEventListener('error', () => {
        if (img.dataset.fb && img.src !== img.dataset.fb) { img.src = img.dataset.fb; img.dataset.fb = ''; }
        else done();
      });
    });
  }

  function setSelecting(on) {
    state.selecting = on;
    if (!on) state.selected.clear();
    $('#grid')?.classList.toggle('selecting', on);
    $('#selbar').hidden = !on;
    $('#selBtn span').textContent = on ? 'Selesai memilih' : 'Pilih gambar';
    syncSelection();
  }

  function syncSelection() {
    document.querySelectorAll('.tile').forEach(t =>
      t.classList.toggle('sel', state.selected.has(+t.dataset.i)));
    const n = state.selected.size;
    $('#selCount').textContent = `${n} dipilih`;
    $('#selDl').disabled = !n;
    $('#selAll').textContent = n === state.images.length && n ? 'Nyahpilih semua' : 'Pilih semua';
  }

  // ---------- Lightbox ----------
  const lb = {
    el: $('#lb'), img: $('#lbImg'), stage: $('.lb-stage'),
    token: 0
  };

  function openLightbox(i) {
    lb.el.hidden = false;
    document.body.style.overflow = 'hidden';
    showImage(i);
  }

  function closeLightbox() {
    lb.el.hidden = true;
    document.body.style.overflow = '';
    lb.img.removeAttribute('src');
  }

  function showImage(i) {
    const n = state.images.length;
    state.idx = (i + n) % n;
    const f = state.images[state.idx];
    const token = ++lb.token;

    $('#lbCount').textContent = `${state.idx + 1} / ${n}`;
    $('#lbName').textContent = f.name;
    lb.stage.classList.add('busy');
    lb.img.classList.add('loading');
    lb.img.alt = f.name;

    // Papar thumbnail dahulu, kemudian versi resolusi tinggi
    lb.img.src = thumbUrl(f);
    const hi = new Image();
    hi.onload = () => {
      if (token !== lb.token) return;
      lb.img.src = hi.src;
      lb.img.classList.remove('loading');
      lb.stage.classList.remove('busy');
    };
    hi.onerror = () => {
      if (token !== lb.token) return;
      if (!hi.dataset.tried) { hi.dataset.tried = '1'; hi.src = fallbackUrl(f, 2000); return; }
      lb.img.classList.remove('loading');
      lb.stage.classList.remove('busy');
    };
    hi.src = fullUrl(f);

    // Preload gambar sebelah
    [state.idx + 1, state.idx - 1].forEach(j => {
      const g = state.images[(j + n) % n];
      if (g) new Image().src = fullUrl(g);
    });
  }

  $('#lbClose').addEventListener('click', closeLightbox);
  $('#lbPrev').addEventListener('click', () => showImage(state.idx - 1));
  $('#lbNext').addEventListener('click', () => showImage(state.idx + 1));
  $('#lbDl').addEventListener('click', () => downloadOne(state.images[state.idx]));
  lb.stage.addEventListener('click', e => { if (e.target === lb.stage) closeLightbox(); });

  document.addEventListener('keydown', e => {
    if (lb.el.hidden) {
      if (e.key === 'Escape' && state.selecting) setSelecting(false);
      return;
    }
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') showImage(state.idx + 1);
    else if (e.key === 'ArrowLeft') showImage(state.idx - 1);
  });

  // Swipe untuk telefon
  let tx = 0, ty = 0;
  lb.stage.addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  lb.stage.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - tx;
    const dy = e.changedTouches[0].clientY - ty;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) showImage(state.idx + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) closeLightbox();
  }, { passive: true });

  // ---------- Init ----------
  if (CFG.contactUrl) {
    const c = $('#contact');
    c.href = CFG.contactUrl;
    c.textContent = CFG.contactLabel || CFG.contactUrl;
    c.hidden = false;
  }

  if (state.folderId) renderGallery();
  else renderLanding();
})();
