/* Bloom sync UI: the SYNC section in Settings, the Link another device sheet (QR) and the #/link route. */
(function () {
  'use strict';
  const B = (window.Bloom = window.Bloom || {});
  const { html, raw, $, toast } = B.ui;
  const S = () => B.sync;

  /* ---------- QR as crisp SVG: ink modules on the page tone, square, no smoothing ---------- */
  function qrSvg(text) {
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), pad = 3, size = n + pad * 2; let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!q.isDark(r, c)) continue;
        let e = c; while (e + 1 < n && q.isDark(r, e + 1)) e++;
        d += 'M' + (c + pad) + ' ' + (r + pad) + 'h' + (e - c + 1) + 'v1h-' + (e - c + 1) + 'z'; c = e;
      }
    }
    return raw('<svg class="qr" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="QR code that links another device to this notebook" shape-rendering="crispEdges"><path fill="currentColor" d="' + d + '"/></svg>');
  }

  /* records the server would not take: everything else keeps syncing */
  function aside() {
    const list = S().quarantined(); if (!list.length) return '';
    return html`<p class="small"><b>${list.length === 1 ? '1 item was' : list.length + ' items were'} not sent.</b> It stays on this device and is tried again when you edit it.</p>
      <ul class="small muted">${list.slice(0, 8).map(q => html`<li>${[q.label, q.name].filter(Boolean).join(' ')}: ${q.reason}</li>`)}</ul>`;
  }

  /* ---------- Settings section ---------- */
  function section() {
    const sy = S();
    if (!sy.isConnected()) {
      return html`<section class="sec" id="sync-sec"><details class="disc" id="sync-d" ${B.app.ui.settings.sync ? raw('open') : ''}><summary><span class="lbl">SYNC · OFF</span>${B.ui.icon('down')}</summary>
        <p class="small muted">Backs up to your own free Cloudflare server.</p>
        <label class="field"><span>Server address</span><input type="text" id="sync-url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://bloom-sync.wjster.workers.dev" value="https://bloom-sync.wjster.workers.dev"></label>
        <button class="btn primary block" data-act="sync-connect" id="sync-connect">Connect</button>
        <p class="small syncmsg" id="sync-msg" role="status"></p></details></section>`;
    }
    return html`<section class="sec" id="sync-sec"><div class="lbl">SYNC</div>
      <div class="syncstat" id="sync-status" role="status">${sy.statusLine()}</div>
      <p class="small muted syncurl">${sy.config().url.replace(/^https?:\/\//, '')}</p>
      <div id="sync-aside">${aside()}</div>
      <details class="disc sm" id="sync-d" ${B.app.ui.settings.sync ? raw('open') : ''}><summary><span class="lbl">MANAGE</span>${B.ui.icon('down')}</summary>
      <div class="stack"><button class="btn block" data-act="sync-now">Sync now</button><button class="btn block" data-act="sync-restore">Restore everything from server</button>
        <button class="btn block" data-act="sync-link">Link another device</button>
        <button class="tbtn danger" data-act="sync-off">Disconnect this device</button></div>
      <p class="small muted">Disconnecting keeps everything on this device. The server keeps its copy.</p></details></section>`;
  }
  function refreshStatus() { const el = $('#sync-status'); if (el) el.textContent = S().statusLine(); const q = $('#sync-aside'); if (q) B.ui.set(q, html`${aside()}`); }
  document.addEventListener('bloom-sync', refreshStatus);
  setInterval(refreshStatus, 20000);
  const rerender = () => { if (B.app && B.app.rerender && location.hash === '#/settings') B.app.rerender(); };
  const say = t => { const m = $('#sync-msg'); if (m) m.textContent = t; else toast(t); };

  /* ---------- the QR sheet ---------- */
  function linkSheet() {
    const url = S().linkUrl();
    const s = B.ui.sheet({ title: 'Link another device',
      body: html`<p class="lead">On the other device, open Bloom, then scan this code with its camera and open the link.</p>
        <div class="qrbox">${qrSvg(url)}</div>
        <p class="lbl qrwarn">ANYONE WITH THIS CODE CAN READ AND CHANGE YOUR NOTEBOOK.</p>`,
      footer: html`<button class="btn" data-close>Done</button><button class="btn primary" data-copy>Copy link</button>` });
    s.footer.addEventListener('click', async e => {
      if (!e.target.closest('[data-copy]')) return;
      try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch (err) { toast('Copy is not available here.'); }
    });
  }

  Object.assign(B.acts, {
    'sync-connect': async el => {
      const inp = $('#sync-url'); if (!inp) return;
      el.disabled = true; el.textContent = 'Connecting'; say('');
      try { await S().connect(inp.value); toast('Connected. Your notebook is backed up.'); }
      catch (e) { say(e.message || 'Could not connect.'); el.disabled = false; el.textContent = 'Connect'; if (S().isConnected()) rerender(); return; }
      rerender();
    },
    'sync-restore': async el => { el.disabled = true; try { await S().restoreAll(); toast('Restored from your server.'); } catch (e) { toast(e.message); } el.disabled = false; refreshStatus(); },
    'sync-now': async el => { el.disabled = true; try { await S().syncNow(); toast('Synced.'); } catch (e) { toast(e.message); } el.disabled = false; refreshStatus(); },
    'sync-link': () => linkSheet(),
    'sync-off': async () => {
      if (!(await B.ui.confirm({ title: 'Disconnect this device?', text: 'Your notebook stays on this device. It will stop syncing until you connect again.', ok: 'Disconnect' }))) return;
      S().disconnect(); toast('Disconnected.'); rerender();
    }
  });

  /* ---------- #/link?u=<worker>&k=<key> ---------- */
  let pending = null, busy = false;
  function grabLink() {
    const m = /^#\/link\?(.*)$/.exec(location.hash); if (!m) return;
    const q = new URLSearchParams(m[1]);
    pending = { u: q.get('u') || '', k: q.get('k') || '' };
    history.replaceState(null, '', location.pathname + location.search + '#/'); /* the key never stays in the address bar */
    if (document.querySelector('#main') && $('#main').children.length) offer(); else waitForApp();
  }
  function waitForApp(n) { n = n || 0; if ($('#main') && $('#main').children.length) return offer(); if (n < 60) setTimeout(() => waitForApp(n + 1), 100); }
  async function offer() {
    if (!pending || busy) return; busy = true;
    const { u, k } = pending; pending = null;
    try {
      let host; try { host = new URL(u); if (!/^https?:$/.test(host.protocol)) throw 0; } catch (e) { toast('That link is not valid.'); return; }
      const swap = S().isConnected() ? ' This replaces the server this device is linked to now.' : '';
      const ok = await B.ui.confirm({ title: 'Link this device to your notebook?', text: 'This device will join the notebook on ' + host.host + '. What is already here is uploaded to that server and merged with it.' + swap, ok: 'Link this device' });
      if (!ok) return;
      toast('Linking.');
      try { await S().link(u, k); toast('Linked. Your notebook is synced.'); rerender(); }
      catch (e) { toast(e.message || 'Could not link this device.'); }
    } finally { busy = false; }
  }
  window.addEventListener('hashchange', grabLink);
  grabLink();

  B.syncUI = { section, qrSvg };
})();
