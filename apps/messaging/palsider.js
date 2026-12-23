/*!
 * PALRHEA AI™ — palsider.js v2.0
 * Drop-in AI chat widget. No login, no API key, no build step, no server.
 * Works from http(s)://, file:// and content:// pages.
 *
 *   <script src="palsider.js"></script>
 *
 * Optional config: a hidden <div id="palsider-config" data-name=".." data-creator=".."
 * data-purpose=".." data-specs=".." data-theme="#6a5cff"> ...extra system prompt... </div>
 * or window.PALSIDER_CONFIG = { name, accent, mode:'dark'|'light', endpoints:[...], key:'' }.
 * Public API: window.PalsiderAI.open() / close() / send(text) / newChat()
 */
(function () {
  'use strict';
  if (window.__PALSIDER_LOADED__) return;
  window.__PALSIDER_LOADED__ = true;
  var D = document, W = window;

  /* ================= CONFIG ================= */
  function readConfig() {
    var c = { name: 'PALRHEA AI™', creator: '', purpose: '', specs: '', accent: '#6a5cff', mode: '', prompt: '', ns: 'default', key: '', endpoints: null, open: false };
    var u = W.PALSIDER_CONFIG || {};
    var el = D.getElementById('palsider-config');
    if (el) {
      var d = el.dataset || {};
      ['name', 'creator', 'purpose', 'specs', 'ns', 'key'].forEach(function (k) { if (d[k]) c[k] = d[k]; });
      if (d.theme) { if (/^(dark|light)$/i.test(d.theme)) c.mode = d.theme.toLowerCase(); else c.accent = d.theme; }
      if (d.mode) c.mode = d.mode;
      if (d.open === 'true') c.open = true;
      c.prompt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    }
    for (var k in u) if (Object.prototype.hasOwnProperty.call(u, k)) c[k] = u[k];
    return c;
  }
  var cfg = readConfig();
  var KEY = cfg.key || '';

  // Keyless text endpoints, tried in a hedged race (a slow one never blocks the next).
  // Edit or override with PALSIDER_CONFIG.endpoints. {url,model} = OpenAI-style POST, {get,model} = simple GET.
  var EPS = cfg.endpoints || [
    { url: 'https://text.pollinations.ai/openai', model: 'openai' },
    { url: 'https://text.pollinations.ai/openai', model: 'mistral' },
    { url: 'https://gen.pollinations.ai/v1/chat/completions', model: 'openai' },
    { url: 'https://api.airforce/v1/chat/completions', model: 'gpt-4o-mini' },
    { get: 'https://text.pollinations.ai/', model: 'openai' },
    { get: 'https://gen.pollinations.ai/text/', model: 'openai' }
  ];

  /* ================= UTILS ================= */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function sleep(ms, sig) {
    return new Promise(function (res, rej) {
      var t = setTimeout(res, ms);
      if (sig) sig.addEventListener('abort', function () { clearTimeout(t); rej(new Error('abort')); });
    });
  }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function slug(s) { return String(s || 'chat').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'chat'; }
  function el(tag, cls, html) { var e = D.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var live = {}; // blob URLs created in this page session
  function blobURL(b) { var u = URL.createObjectURL(b); live[u] = 1; return u; }

  function copyText(t) {
    return new Promise(function (res) {
      function fallback() {
        try {
          var ta = D.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
          D.body.appendChild(ta); ta.focus(); ta.select();
          var ok = D.execCommand('copy'); ta.remove(); res(ok);
        } catch (e) { res(false); }
      }
      try { if (navigator.clipboard && W.isSecureContext !== false) navigator.clipboard.writeText(t).then(function () { res(true); }, fallback); else fallback(); }
      catch (e) { fallback(); }
    });
  }
  function download(name, data, type) {
    try {
      var blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
      var u = URL.createObjectURL(blob), a = D.createElement('a');
      a.href = u; a.download = name; a.style.display = 'none'; D.body.appendChild(a); a.click();
      setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 5000);
      return true;
    } catch (e) { return false; }
  }

  /* ================= STORAGE (localStorage -> IndexedDB -> memory) ================= */
  var NS = 'palsider:v2:' + cfg.ns, backend = 'mem', idb = null, memData = null, saveTimer = null;
  function initStore(cb) {
    try { localStorage.setItem('__ps', '1'); localStorage.removeItem('__ps'); backend = 'ls'; return cb(); } catch (e) { }
    try {
      var r = indexedDB.open('palsider', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () {
        idb = r.result; backend = 'idb';
        try { var g = idb.transaction('kv').objectStore('kv').get(NS); g.onsuccess = function () { memData = g.result || null; cb(); }; g.onerror = function () { cb(); }; }
        catch (e) { cb(); }
      };
      r.onerror = function () { cb(); };
    } catch (e) { cb(); }
  }
  function loadData() {
    try { var s = backend === 'ls' ? localStorage.getItem(NS) : memData; return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function replacer(k, v) { return k.charAt(0) === '_' ? undefined : v; }
  function writeNow() {
    var s;
    try { s = JSON.stringify(S, replacer); } catch (e) { return; }
    if (backend === 'ls') {
      try { localStorage.setItem(NS, s); }
      catch (e) { // quota: drop heavy attachment data from older messages and retry
        S.sessions.forEach(function (ss) { ss.messages.forEach(function (m, i) { if (m.att && i < ss.messages.length - 2) m.att.forEach(function (a) { delete a.data; }); }); });
        try { localStorage.setItem(NS, JSON.stringify(S, replacer)); } catch (e2) { }
      }
    } else {
      memData = s;
      if (idb) { try { idb.transaction('kv', 'readwrite').objectStore('kv').put(s, NS); } catch (e) { } }
    }
  }
  function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(writeNow, 250); }
  W.addEventListener('pagehide', writeNow);

  /* ================= STATE ================= */
  var S = null, root, host, pend = [], busy = false, abortCtl = null, mode = 'auto', recog = null, toastT = null;
  function newSession() { return { id: uid(), title: 'New chat', created: Date.now(), updated: Date.now(), messages: [] }; }
  function normalize(d) {
    if (!d || !d.sessions || !d.sessions.length) { var s = newSession(); d = { sessions: [s], current: s.id, settings: {} }; }
    d.settings = d.settings || {};
    if (!d.settings.theme) d.settings.theme = cfg.mode || ((W.matchMedia && W.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark');
    if (!d.sessions.some(function (x) { return x.id === d.current; })) d.current = d.sessions[0].id;
    d.sessions.forEach(function (s) { s.messages = (s.messages || []).filter(function (m) { return m && m.role; }); s.messages.forEach(function (m) { if (m.pending) { m.pending = false; m.error = 'Interrupted. Tap ↻ to retry.'; } }); });
    return d;
  }
  function cur() { for (var i = 0; i < S.sessions.length; i++) if (S.sessions[i].id === S.current) return S.sessions[i]; return S.sessions[0]; }

  /* ================= MARKDOWN ================= */
  function md(src) {
    var blocks = [];
    src = String(src).replace(/```([\w+#.-]*)[ \t]*\n?([\s\S]*?)(```|$)/g, function (_, lang, code) { blocks.push({ lang: lang, code: code.replace(/\n$/, '') }); return '\u0000B' + (blocks.length - 1) + '\u0000'; });
    var h = esc(src)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    var lines = h.split('\n'), out = [], para = [], list = null, m;
    function flushP() { if (para.length) { out.push('<p>' + para.join('<br>') + '</p>'); para = []; } }
    function flushL() { if (list) { out.push('</' + list + '>'); list = null; } }
    lines.forEach(function (ln) {
      if ((m = ln.match(/^\u0000B(\d+)\u0000$/))) {
        flushP(); flushL(); var b = blocks[+m[1]];
        out.push('<div class="code"><div class="ch"><span>' + esc(b.lang || 'code') + '</span><button data-a="copycode">Copy</button></div><pre><code>' + esc(b.code) + '</code></pre></div>'); return;
      }
      if ((m = ln.match(/^(#{1,4})\s+(.*)$/))) { flushP(); flushL(); out.push('<h' + (m[1].length + 2) + '>' + m[2] + '</h' + (m[1].length + 2) + '>'); return; }
      if ((m = ln.match(/^\s*[-*•]\s+(.*)$/))) { flushP(); if (list !== 'ul') { flushL(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + m[1] + '</li>'); return; }
      if ((m = ln.match(/^\s*\d+[.)]\s+(.*)$/))) { flushP(); if (list !== 'ol') { flushL(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + m[1] + '</li>'); return; }
      if ((m = ln.match(/^&gt;\s?(.*)$/))) { flushP(); flushL(); out.push('<blockquote>' + m[1] + '</blockquote>'); return; }
      if (/^\s*$/.test(ln)) { flushP(); flushL(); return; }
      flushL(); para.push(ln);
    });
    flushP(); flushL();
    return out.join('');
  }

  /* ================= HEDGED REQUEST RUNNER ================= */
  // Starts task 0; starts the next after `gap` ms or as soon as one fails. First success wins.
  // Tasks get (signal, claim). Streaming tasks call claim() before emitting output; the first to claim wins.
  function hedge(tasks, gap, outer) {
    return new Promise(function (resolve, reject) {
      var acs = [], done = false, next = 0, fails = 0, timer = null, winner = -1;
      function fin() { done = true; clearTimeout(timer); acs.forEach(function (a) { try { a.abort(); } catch (e) { } }); }
      function claim(i) { if (winner === -1) { winner = i; clearTimeout(timer); acs.forEach(function (a, k) { if (k !== i) try { a.abort(); } catch (e) { } }); } return winner === i; }
      function start() {
        if (done || next >= tasks.length) return;
        var i = next++, ac = new AbortController(); acs[i] = ac;
        clearTimeout(timer); if (winner === -1 && next < tasks.length) timer = setTimeout(start, gap);
        Promise.resolve().then(function () { return tasks[i](ac.signal, function () { return claim(i); }); }).then(function (v) {
          if (done) return; if (winner !== -1 && winner !== i) return; fin(); resolve(v);
        }, function (e) {
          if (done) return; if (winner !== -1 && winner !== i) return;
          if (winner === i) { fin(); reject(e); return; }
          fails++; if (fails >= tasks.length) { fin(); reject(e); } else start();
        });
      }
      if (outer) { if (outer.aborted) { reject(new Error('abort')); return; } outer.addEventListener('abort', function () { if (!done) { fin(); reject(new Error('abort')); } }); }
      start();
    });
  }

  /* ================= CHAT ENGINE ================= */
  function systemPrompt() {
    var p = cfg.prompt ? cfg.prompt + '\n' : '';
    p += 'You are ' + cfg.name + (cfg.creator ? ', created by ' + cfg.creator : '') + '.';
    if (cfg.purpose) p += ' Purpose: ' + cfg.purpose + '.';
    if (cfg.specs) p += ' Style: ' + cfg.specs + '.';
    p += '\nAlways put code inside fenced markdown code blocks with the language name so users can copy it. Be helpful, accurate and concise unless asked for detail.';
    p += '\nThis chat app can itself generate images, videos and audio/music: if the user wants one, tell them to simply describe it (for example "draw a sunset over Lagos", "make a video of ocean waves", "compose calm lofi music", "/say hello") or use the Image / Video / Audio buttons. Never say you are unable to create media.';
    return p;
  }
  function buildMessages() {
    var s = cur(), msgs = [{ role: 'system', content: systemPrompt() }];
    var hist = s.messages.filter(function (m) { return !m.pending && !m.error; }).slice(-24);
    var lastUserIdx = -1; hist.forEach(function (m, i) { if (m.role === 'user') lastUserIdx = i; });
    hist.forEach(function (m, i) {
      if (m.role === 'assistant') {
        var t = (m.kind && m.kind !== 'text') ? '[I generated ' + (m.kind === 'audio' ? 'audio' : 'a ' + m.kind) + ' for: ' + (m.prompt || '') + ']' : m.content;
        if (t) msgs.push({ role: 'assistant', content: t }); return;
      }
      var text = m.content || '', imgs = [];
      (m.att || []).forEach(function (a) {
        if (a.kind === 'image') { if (a.data && i === lastUserIdx) imgs.push(a.data); else text += '\n[Attached image: ' + a.name + ']'; }
        else if (a.kind === 'text') text += '\n\n[Attached file: ' + a.name + ']\n```\n' + (a.text || '') + '\n```';
        else text += '\n\n[Attached file: ' + a.name + (a.type ? ' (' + a.type + ')' : '') + (a.size ? ', ' + Math.round(a.size / 1024) + ' KB' : '') + ' — its binary content cannot be read here; ask the user to paste the relevant text]';
      });
      if (imgs.length) {
        var parts = [{ type: 'text', text: text || 'Describe this image.' }];
        imgs.forEach(function (u) { parts.push({ type: 'image_url', image_url: { url: u } }); });
        msgs.push({ role: 'user', content: parts, _img: true });
      } else msgs.push({ role: 'user', content: text });
    });
    return msgs;
  }
  function stripImages(msgs) {
    return msgs.map(function (m) {
      if (Array.isArray(m.content)) return { role: m.role, content: m.content.filter(function (p) { return p.type === 'text'; }).map(function (p) { return p.text; }).join('\n') + '\n[An image was attached but could not be analysed.]' };
      return m;
    });
  }
  function cleanMsgs(msgs) { return msgs.map(function (m) { return { role: m.role, content: m.content }; }); }

  function textTask(ep, msgs, onDelta, fbMs) {
    return function (sig, claim) {
      return new Promise(function (resolve, reject) {
        var ac = new AbortController(), full = '', got = false, fb, total, fin = false;
        function end(err) { if (fin) return; fin = true; clearTimeout(fb); clearTimeout(total); if (err) { try { ac.abort(); } catch (e) { } reject(err); } else if (full.trim()) resolve(full); else reject(new Error('empty')); }
        sig.addEventListener('abort', function () { try { ac.abort(); } catch (e) { } end(new Error('abort')); });
        fb = setTimeout(function () { if (!got) end(new Error('timeout')); }, fbMs);
        total = setTimeout(function () { end(new Error('timeout')); }, 150000);
        function push(d) { if (!d || fin) return; if (!claim()) return; got = true; clearTimeout(fb); full += d; onDelta(full); }
        var buf = '';
        function feed(str) {
          buf += str; var lines = buf.split('\n'); buf = lines.pop();
          lines.forEach(function (l) {
            l = l.trim(); if (l.indexOf('data:') !== 0) return; var p = l.slice(5).trim(); if (p === '[DONE]') return;
            try { var j = JSON.parse(p), c = j.choices && j.choices[0], d = c && ((c.delta && c.delta.content) || (c.message && c.message.content)); if (typeof d === 'string') push(d); } catch (e) { }
          });
        }
        var req;
        if (ep.get) {
          var conv = msgs.filter(function (m) { return m.role !== 'system'; }).slice(-6).map(function (m) { return (m.role === 'user' ? 'User: ' : 'Assistant: ') + (typeof m.content === 'string' ? m.content : ''); }).join('\n');
          var q = conv.slice(-3000) + '\nAssistant:';
          req = fetch(ep.get + encodeURIComponent(q) + '?model=' + encodeURIComponent(ep.model || 'openai') + '&private=true&system=' + encodeURIComponent(msgs[0].content.slice(0, 700)) + (KEY ? '&key=' + encodeURIComponent(KEY) : ''), { signal: ac.signal })
            .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.text(); })
            .then(function (t) { if (/^\s*\{\s*"error"/.test(t)) throw new Error('api error'); push(t); end(); });
        } else {
          var headers = { 'Content-Type': 'application/json' }; if (KEY) headers.Authorization = 'Bearer ' + KEY;
          req = fetch(ep.url, { method: 'POST', headers: headers, signal: ac.signal, body: JSON.stringify({ model: ep.model, messages: cleanMsgs(msgs), stream: true, private: true, referrer: 'palsider' }) })
            .then(function (r) {
              if (!r.ok) throw new Error('http ' + r.status);
              var ct = r.headers.get('content-type') || '';
              if (/event-stream/.test(ct) && r.body && r.body.getReader) {
                var rd = r.body.getReader(), dec = new TextDecoder();
                return (function pump() { return rd.read().then(function (x) { if (x.done) { feed('\n'); return end(); } feed(dec.decode(x.value, { stream: true })); return pump(); }); })();
              }
              return r.text().then(function (t) {
                if (/^\s*data:/m.test(t)) { feed(t + '\n'); return end(); }
                try { var j = JSON.parse(t); if (j.error) throw new Error('api error'); var c = j.choices && j.choices[0]; push((c && c.message && c.message.content) || ''); }
                catch (e) { if (e.message === 'api error') throw e; push(t); }
                end();
              });
            });
        }
        req.catch(function (e) { end(e); });
      });
    };
  }

  async function chatReply(msgs, onDelta, onStatus, sig) {
    var hasImg = msgs.some(function (m) { return m._img; });
    for (var r = 0; r < 8; r++) {
      if (sig.aborted) throw new Error('abort');
      var list = EPS.filter(function (e) { return !(hasImg && r < 2 && e.get); });
      var useMsgs = (hasImg && r >= 2) ? stripImages(msgs) : msgs;
      var tasks = list.map(function (e) { return textTask(e, useMsgs, onDelta, 14000 + r * 5000); });
      try { return await hedge(tasks, 6000, sig); }
      catch (e) { if (sig.aborted) throw e; onStatus(r >= 1 ? 'Still working on it…' : 'Thinking…'); await sleep(700 + r * 600, sig); }
    }
    throw new Error('failed');
  }

  /* ================= IMAGE ENGINE ================= */
  function loadImg(url, sig, needCors) {
    function attempt(cors) {
      return new Promise(function (res, rej) {
        var im = new Image(), settled = false;
        if (cors) im.crossOrigin = 'anonymous';
        var t = setTimeout(function () { if (!settled) { settled = true; im.src = ''; rej(new Error('timeout')); } }, 75000);
        im.onload = function () { if (settled) return; settled = true; clearTimeout(t); if (im.naturalWidth < 16) rej(new Error('bad')); else res({ url: url, drawable: im, cors: cors }); };
        im.onerror = function () { if (settled) return; settled = true; clearTimeout(t); rej(new Error('err')); };
        sig.addEventListener('abort', function () { if (settled) return; settled = true; clearTimeout(t); im.src = ''; rej(new Error('abort')); });
        im.src = url;
      });
    }
    return attempt(true).catch(function (e) { if (needCors || sig.aborted) throw e; return attempt(false); });
  }
  function genArt(prompt, w, h, variant) {
    var r = rng(hashStr(prompt) + (variant || 0) * 7919), c = D.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'), hue = r() * 360, i, l;
    var g = x.createLinearGradient(0, 0, w * 0.3, h); g.addColorStop(0, 'hsl(' + hue + ',65%,14%)'); g.addColorStop(0.6, 'hsl(' + ((hue + 40 + r() * 60) % 360) + ',70%,38%)'); g.addColorStop(1, 'hsl(' + ((hue + 100 + r() * 60) % 360) + ',80%,62%)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (i = 0; i < 70; i++) { x.fillStyle = 'rgba(255,255,255,' + (r() * 0.7) + ')'; x.beginPath(); x.arc(r() * w, r() * h * 0.6, r() * 1.8 + 0.3, 0, 6.3); x.fill(); }
    var sx = w * (0.2 + r() * 0.6), sy = h * (0.25 + r() * 0.2), sr = Math.min(w, h) * (0.08 + r() * 0.1);
    var sg = x.createRadialGradient(sx, sy, 0, sx, sy, sr * 3); sg.addColorStop(0, 'rgba(255,240,200,.95)'); sg.addColorStop(0.3, 'rgba(255,200,140,.35)'); sg.addColorStop(1, 'rgba(255,200,140,0)');
    x.fillStyle = sg; x.beginPath(); x.arc(sx, sy, sr * 3, 0, 6.3); x.fill(); x.fillStyle = 'rgba(255,248,225,.95)'; x.beginPath(); x.arc(sx, sy, sr, 0, 6.3); x.fill();
    for (l = 0; l < 5; l++) {
      var base = h * (0.5 + l * 0.11), amp = h * (0.05 + r() * 0.08), fr = 1 + r() * 3, ph = r() * 6;
      x.fillStyle = 'hsl(' + ((hue + 200 + l * 12) % 360) + ',45%,' + (10 + l * 7) + '%)'; x.beginPath(); x.moveTo(0, h);
      for (var px = 0; px <= w; px += 8) x.lineTo(px, base + Math.sin(px / w * fr * 6.28 + ph) * amp + Math.sin(px / w * fr * 17 + ph) * amp * 0.3);
      x.lineTo(w, h); x.closePath(); x.fill();
    }
    return c;
  }
  function aspectFor(p) {
    if (/\b(wide|landscape|wallpaper|banner|cinematic|16:9|panorama)\b/i.test(p)) return [1024, 576];
    if (/\b(portrait|vertical|9:16|phone wallpaper|tall)\b/i.test(p)) return [576, 1024];
    return [768, 768];
  }
  async function genImage(prompt, o, sig, st, needCors) {
    o = o || {}; var wh = aspectFor(prompt), w = o.w || wh[0], h = o.h || wh[1], seed = o.seed || Math.floor(Math.random() * 1e6);
    var q = encodeURIComponent(prompt.slice(0, 900)), k = KEY ? '&key=' + encodeURIComponent(KEY) : '';
    var urls = [
      'https://image.pollinations.ai/prompt/' + q + '?width=' + w + '&height=' + h + '&seed=' + seed + '&nologo=true&model=flux' + k,
      'https://gen.pollinations.ai/image/' + q + '?width=' + w + '&height=' + h + '&seed=' + seed + '&model=flux' + k,
      'https://image.pollinations.ai/prompt/' + q + '?width=' + w + '&height=' + h + '&seed=' + (seed + 1) + '&nologo=true&model=turbo' + k
    ];
    if (st) st('Painting your image…');
    try { return await hedge(urls.map(function (u) { return function (sg) { return loadImg(u, sg, needCors); }; }), 14000, sig); }
    catch (e) {
      if (sig.aborted) throw e;
      var wi = Math.min(w, 768), hi = Math.round(h * wi / w), c = genArt(prompt, wi, hi, seed % 1000);
      return { url: c.toDataURL('image/jpeg', 0.82), drawable: c, local: true };
    }
  }

  /* ================= AUDIO ENGINE ================= */
  function compose(ctx, out, prompt, dur, full) {
    var r = rng(hashStr(prompt)), minor = /sad|dark|moody|rain|night|haunt|lonely|storm|horror|epic|ocean|cinematic/i.test(prompt);
    var base = [110, 123.47, 130.81, 146.83, 164.81, 174.61, 196][Math.floor(r() * 7)];
    var scale = minor ? [0, 3, 5, 7, 10, 12, 15, 17] : [0, 2, 4, 7, 9, 12, 14, 16];
    var bpm = /fast|energetic|dance|upbeat|edm|workout|party/i.test(prompt) ? 124 : /slow|calm|sleep|ambient|relax|lo-?fi|chill/i.test(prompt) ? 72 : 96;
    var beat = 60 / bpm, n = Math.floor(dur / beat), prog = minor ? [0, -4, 3, -2] : [0, -3, -5, -7];
    function f(s) { return base * Math.pow(2, s / 12); }
    function tone(type, fr, t, len, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = fr;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.05);
    }
    var nb = null;
    function hat(t) {
      if (!nb) { nb = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate); var d = nb.getChannelData(0); for (var j = 0; j < d.length; j++) d[j] = (Math.random() * 2 - 1) * (1 - j / d.length); }
      var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = nb; g.gain.value = 0.12; s.connect(g); g.connect(out); s.start(t);
    }
    for (var i = 0; i < n; i++) {
      var t = i * beat, root = prog[Math.floor(i / 4) % 4];
      if (i % 4 === 0) { tone('sine', f(root), t, beat * 4, 0.09); tone('sine', f(root + (minor ? 3 : 4)), t, beat * 4, 0.06); tone('sine', f(root + 7), t, beat * 4, 0.06); }
      tone('sine', f(root - 12), t, beat * 0.9, 0.12);
      if (r() < 0.75) tone('triangle', f(root + scale[Math.floor(r() * scale.length)] + 12), t, beat * 0.8, 0.07);
      if (r() < 0.5) tone('triangle', f(root + scale[Math.floor(r() * scale.length)] + 12), t + beat / 2, beat * 0.5, 0.05);
      if (full && bpm >= 90) { tone('sine', 60, t, 0.18, 0.2); hat(t + beat / 2); }
    }
  }
  function encodeWav(buf) {
    var d = buf.getChannelData(0), len = d.length, sr = buf.sampleRate, ab = new ArrayBuffer(44 + len * 2), v = new DataView(ab);
    function ws(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    ws(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); ws(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, len * 2, true);
    for (var i = 0; i < len; i++) { var s = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true); }
    return new Blob([ab], { type: 'audio/wav' });
  }
  function genMusic(prompt) {
    return new Promise(function (res, rej) {
      var OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!OC) return rej(new Error('unsupported'));
      var dur = 24, oc = new OC(1, 44100 * dur, 44100), master = oc.createGain(); master.gain.value = 0.55; master.connect(oc.destination);
      compose(oc, master, prompt, dur, true);
      var p = oc.startRendering();
      if (p && p.then) p.then(function (b) { res(encodeWav(b)); }, rej); else oc.oncomplete = function (e) { res(encodeWav(e.renderedBuffer)); };
    });
  }
  function ttsFile(text, sig) {
    var q = encodeURIComponent(text.slice(0, 1000)), k = KEY ? '&key=' + encodeURIComponent(KEY) : '';
    var urls = ['https://text.pollinations.ai/' + q + '?model=openai-audio&voice=nova' + k, 'https://gen.pollinations.ai/audio/' + q + '?voice=nova' + k];
    return hedge(urls.map(function (u) {
      return function (sg) {
        return fetch(u, { signal: sg }).then(function (r) { if (!r.ok) throw new Error('http'); return r.blob(); }).then(function (b) { if (b.size < 800 || !/audio/.test(b.type)) throw new Error('not audio'); return b; });
      };
    }), 12000, sig);
  }
  function speak(text) {
    if (!W.speechSynthesis) { toast('Speech is not supported here'); return; }
    var t = String(text).replace(/```[\s\S]*?```/g, ' code omitted. ').replace(/[*_`#>]/g, '').slice(0, 3000);
    try {
      W.speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(t), vs = W.speechSynthesis.getVoices();
      if (S.settings.voice) for (var i = 0; i < vs.length; i++) if (vs[i].name === S.settings.voice) u.voice = vs[i];
      W.speechSynthesis.speak(u);
    } catch (e) { }
  }

  /* ================= VIDEO ENGINE ================= */
  function remoteVideo(prompt, sig) {
    var q = encodeURIComponent(prompt.slice(0, 500));
    var ac = new AbortController(); sig.addEventListener('abort', function () { ac.abort(); });
    var t = setTimeout(function () { ac.abort(); }, 40000);
    return fetch('https://gen.pollinations.ai/video/' + q + (KEY ? '?key=' + encodeURIComponent(KEY) : ''), { signal: ac.signal })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.blob(); })
      .then(function (b) { clearTimeout(t); if (!/video/.test(b.type) || b.size < 5000) throw new Error('not video'); return b; }, function (e) { clearTimeout(t); throw e; });
  }
  function renderVideo(frames, prompt, sig, st) {
    return new Promise(function (resolve, reject) {
      var Wd = 768, Hd = 432, FPS = 30, per = 3600, total = per * frames.length;
      var c = D.createElement('canvas'); c.width = Wd; c.height = Hd; var x = c.getContext('2d');
      var stream = c.captureStream(FPS), actx = null;
      try {
        var AC = W.AudioContext || W.webkitAudioContext; actx = new AC(); if (actx.resume) actx.resume();
        var dest = actx.createMediaStreamDestination(), mg = actx.createGain(); mg.gain.value = 0.5; mg.connect(dest);
        compose(actx, mg, prompt, total / 1000 + 1, false);
        dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
      } catch (e) { actx = null; }
      var mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].filter(function (t) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0] || '';
      var rec, chunks = [], timer, t0, stopped = false;
      try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : undefined); } catch (e) { return reject(e); }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () { if (actx) try { actx.close(); } catch (e) { } if (sig.aborted) reject(new Error('abort')); else resolve({ blob: new Blob(chunks, { type: mime || 'video/webm' }), ext: /mp4/.test(mime) ? 'mp4' : 'webm' }); };
      function scene(i, lt, alpha) {
        var s = frames[i], iw = s.naturalWidth || s.width, ih = s.naturalHeight || s.height, k = Math.max(Wd / iw, Hd / ih) * (1 + 0.12 * lt);
        var dw = iw * k, dh = ih * k, dx = (Wd - dw) / 2 + (i % 2 ? -1 : 1) * lt * 22, dy = (Hd - dh) / 2;
        x.globalAlpha = alpha; x.drawImage(s, dx, dy, dw, dh); x.globalAlpha = 1;
      }
      function stop() { if (stopped) return; stopped = true; clearInterval(timer); try { rec.stop(); } catch (e) { reject(new Error('rec')); } }
      function draw() {
        var t = Date.now() - t0; if (sig.aborted || t >= total) return stop();
        var i = Math.min(frames.length - 1, Math.floor(t / per)), lt = (t - i * per) / per;
        x.fillStyle = '#000'; x.fillRect(0, 0, Wd, Hd); scene(i, lt, 1);
        if (lt > 0.85 && i < frames.length - 1) scene(i + 1, 0, (lt - 0.85) / 0.15);
        var vg = x.createLinearGradient(0, Hd * 0.6, 0, Hd); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.65)'); x.fillStyle = vg; x.fillRect(0, Hd * 0.6, Wd, Hd * 0.4);
        if (t < 3000) {
          x.globalAlpha = Math.min(1, t / 400, (3000 - t) / 500); x.fillStyle = '#fff'; x.font = '600 22px system-ui,sans-serif'; x.textAlign = 'center';
          var words = prompt.slice(0, 90).split(' '), ln = '', y = Hd - 44, lines = [];
          words.forEach(function (w) { if ((ln + w).length > 44) { lines.push(ln); ln = ''; } ln += w + ' '; }); lines.push(ln);
          lines.slice(0, 2).forEach(function (l, j) { x.fillText(l.trim(), Wd / 2, y + j * 28); }); x.globalAlpha = 1;
        }
        st('Rendering video ' + Math.round(t / total * 100) + '%…');
      }
      rec.start(250); t0 = Date.now(); timer = setInterval(draw, 1000 / FPS);
    });
  }
  async function genVideo(prompt, sig, st) {
    st('Checking video servers…');
    try { var rb = await remoteVideo(prompt, sig); return { url: blobURL(rb), ext: 'mp4', blob: rb }; } catch (e) { if (sig.aborted) throw e; }
    if (!W.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('unsupported');
    var sfx = [', wide establishing shot', ', close-up details, dramatic lighting', ', beautiful cinematic final shot'], frames = [];
    for (var i = 0; i < sfx.length; i++) {
      st('Painting scene ' + (i + 1) + ' of ' + sfx.length + '…');
      var r = await genImage(prompt + sfx[i], { w: 1024, h: 576, seed: Math.floor(Math.random() * 1e6) }, sig, null, true);
      frames.push(r.drawable);
    }
    var out = await renderVideo(frames, prompt, sig, st);
    return { url: blobURL(out.blob), ext: out.ext, blob: out.blob };
  }

  /* ================= INTENT ================= */
  var NEG = /\b(code|script|program|python|javascript|html|css|function|api|app|website|software|game|bot|tutorial|steps)\b/i;
  var MUSIC = /\b(music|song|melody|beat|tune|jingle|instrumental|lo-?fi|soundtrack|ambient|compose)\b/i;
  function clean(t) { return t.replace(/^(please\s+)?(can you |could you |would you )?(generate|create|make|draw|paint|produce|render|show me|imagine)\s+(me\s+)?(an?\s+|the\s+|some\s+)?(image|picture|photo|illustration|drawing|painting|video|clip|animation|audio|song|music)?\s*(of|for|about|showing|with|that)?\s*/i, '').trim() || t.trim(); }
  function audioIntent(t) { return { k: 'audio', p: t, sub: MUSIC.test(t) ? 'music' : 'speech' }; }
  function detect(text) {
    var t = text.trim(), m;
    if (mode === 'chat') return null;
    if (mode === 'image') return { k: 'image', p: clean(t) };
    if (mode === 'video') return { k: 'video', p: clean(t) };
    if (mode === 'audio') return audioIntent(t);
    if ((m = t.match(/^\/(image|img|draw|imagine|picture)\s+([\s\S]+)/i))) return { k: 'image', p: m[2].trim() };
    if ((m = t.match(/^\/(video|vid|animate|clip)\s+([\s\S]+)/i))) return { k: 'video', p: m[2].trim() };
    if ((m = t.match(/^\/(audio|say|speak|tts|music|song|sound)\s+([\s\S]+)/i))) { var c = m[1].toLowerCase(); return { k: 'audio', p: m[2].trim(), sub: /^(say|speak|tts)$/.test(c) ? 'speech' : (/^(music|song|sound)$/.test(c) ? 'music' : (MUSIC.test(m[2]) ? 'music' : 'speech')) }; }
    if (t.split(/\s+/).length < 3 || t.length > 400 || NEG.test(t)) return null;
    var lead = '^(please\\s+)?(can you |could you |would you |i want |i need |i\'d like )?(to )?';
    if (new RegExp('^(draw|paint|sketch|illustrate)\\b', 'i').test(t)) return { k: 'image', p: clean(t) };
    if (new RegExp(lead + '(generate|create|make|draw|paint|design|produce|render|show me|imagine)( me| us)?( an?| the| some)?\\s+([\\w-]+\\s+){0,3}?(image|picture|photo|illustration|drawing|painting|logo|wallpaper|poster|artwork|portrait|sketch)s?\\b', 'i').test(t)) return { k: 'image', p: clean(t) };
    if (new RegExp(lead + '(generate|create|make|produce|render|animate)( me| us)?( an?| the| some)?\\s+([\\w-]+\\s+){0,3}?(video|clip|animation|short film|movie)s?\\b', 'i').test(t)) return { k: 'video', p: clean(t) };
    if (new RegExp(lead + '(generate|create|make|compose|produce)( me| us)?( an?| the| some)?\\s+([\\w-]+\\s+){0,3}?(music|song|melody|beat|tune|jingle|soundtrack|audio|sound)\\b', 'i').test(t)) return { k: 'audio', p: t, sub: 'music' };
    if ((m = t.match(/^(read aloud|read out loud|read this aloud|speak this)\s*[:,-]?\s+([\s\S]+)/i))) return { k: 'audio', p: m[2], sub: 'speech' };
    return null;
  }

  /* ================= UI ================= */
  var CSS = '[hidden]{display:none!important}*{box-sizing:border-box}' +
    '.root{--a:' + '#6a5cff' + ';font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:15px;line-height:1.45;color:var(--tx)}' +
    '.root[data-theme=dark]{--bg:#12131a;--pn:#181a26;--tx:#f1f2f6;--mu:#9aa0b8;--bb:#232638;--bd:#2b2f45;--cd:#0b0c12;--sh:0 20px 60px rgba(0,0,0,.55)}' +
    '.root[data-theme=light]{--bg:#ffffff;--pn:#f4f5fb;--tx:#171923;--mu:#667089;--bb:#e9ebf5;--bd:#dadef0;--cd:#eef0f8;--sh:0 20px 60px rgba(40,50,90,.25)}' +
    'button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}' +
    '.orb{position:fixed;right:20px;bottom:20px;width:58px;height:58px;border-radius:50%;z-index:2147483000;background:radial-gradient(circle at 30% 30%,#fff 0,var(--a) 35%,#2a1f9e 100%);box-shadow:0 0 0 0 var(--a),0 8px 28px rgba(0,0,0,.45);animation:pulse 2.6s infinite;transition:transform .2s;touch-action:none;cursor:grab}' +
    '.orb:hover{transform:scale(1.08)}.orb:active{cursor:grabbing}.orb.hide{display:none}' +
    '@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(106,92,255,.6),0 8px 28px rgba(0,0,0,.45)}70%{box-shadow:0 0 0 18px rgba(106,92,255,0),0 8px 28px rgba(0,0,0,.45)}100%{box-shadow:0 0 0 0 rgba(106,92,255,0),0 8px 28px rgba(0,0,0,.45)}}' +
    '.panel{position:fixed;right:20px;bottom:20px;width:min(410px,calc(100vw - 24px));height:min(680px,calc(100vh - 40px));background:var(--bg);border:1px solid var(--bd);border-radius:18px;box-shadow:var(--sh);display:flex;flex-direction:column;overflow:hidden;z-index:2147483001;animation:pop .18s ease-out}' +
    '@supports(height:100dvh){.panel{height:min(680px,calc(100dvh - 40px))}}' +
    '@keyframes pop{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}' +
    '@media(max-width:520px){.panel{right:0;bottom:0;left:0;top:0;width:auto;height:100%;border-radius:0;border:0}@supports(height:100dvh){.panel{height:100dvh}}}' +
    'header{display:flex;align-items:center;gap:4px;padding:10px 10px;background:var(--pn);border-bottom:1px solid var(--bd);touch-action:none;cursor:grab;user-select:none}' +
    'header:active{cursor:grabbing}' +
    '.ttl{flex:1;min-width:0;padding:0 6px}.ttl b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ttl small{color:var(--mu);font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.ib{width:36px;height:36px;border-radius:10px;font-size:17px;display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--tx)}.ib:hover{background:var(--bb)}.ib.on{background:var(--a);color:#fff}' +
    '.msgs{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:10px;-webkit-overflow-scrolling:touch}' +
    '.msg{display:flex;max-width:100%}.msg.user{justify-content:flex-end}' +
    '.bubble{max-width:88%;padding:9px 12px;border-radius:16px;overflow-wrap:anywhere;min-width:0}' +
    '.user .bubble{background:linear-gradient(135deg,var(--a),#8a6bff);color:#fff;border-bottom-right-radius:5px;white-space:pre-wrap}' +
    '.bot .bubble{background:var(--bb);border-bottom-left-radius:5px}' +
    '.bubble p{margin:0 0 8px}.bubble p:last-child{margin:0}.bubble h3,.bubble h4,.bubble h5,.bubble h6{margin:8px 0 4px;font-size:1em}.bubble ul,.bubble ol{margin:4px 0 8px;padding-left:22px}.bubble blockquote{margin:6px 0;padding:2px 10px;border-left:3px solid var(--a);color:var(--mu)}' +
    '.bubble a{color:#8fb0ff}.bubble code{background:var(--cd);padding:1px 5px;border-radius:5px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}' +
    '.code{margin:8px 0;border-radius:10px;overflow:hidden;background:var(--cd);border:1px solid var(--bd)}.ch{display:flex;justify-content:space-between;align-items:center;padding:4px 8px 4px 10px;font-size:12px;color:var(--mu);border-bottom:1px solid var(--bd)}' +
    '.ch button{background:var(--a);color:#fff;border-radius:6px;padding:3px 10px;font-size:12px}.code pre{margin:0;padding:10px;overflow-x:auto;white-space:pre}.code code{background:none;padding:0;font-size:12.5px;display:block}' +
    '.acts{display:flex;gap:2px;margin-top:6px;flex-wrap:wrap}.acts button{font-size:12px;color:var(--mu);padding:3px 8px;border-radius:8px}.acts button:hover{background:var(--bd);color:var(--tx)}' +
    '.gen{display:block;max-width:100%;border-radius:12px;cursor:zoom-in;background:var(--cd)}video.gen{cursor:default;width:100%}audio{width:100%;max-width:100%;margin-top:2px}' +
    '.note,.err{font-size:12px;color:var(--mu);margin-top:5px}.err{color:#ff8d8d}' +
    '.spin{display:flex;align-items:center;gap:9px;color:var(--mu)}.spin i{width:16px;height:16px;border-radius:50%;border:2.5px solid var(--bd);border-top-color:var(--a);animation:sp .8s linear infinite;flex:none}@keyframes sp{to{transform:rotate(360deg)}}' +
    '.atts{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}.thumb{width:84px;height:84px;object-fit:cover;border-radius:10px;cursor:zoom-in}.chip{display:inline-flex;align-items:center;gap:6px;background:var(--bb);border:1px solid var(--bd);padding:3px 9px;border-radius:999px;font-size:12px;color:var(--tx);max-width:100%}' +
    '.user .chip{background:rgba(255,255,255,.2);border-color:transparent;color:#fff}' +
    '.welcome{margin:auto;text-align:center;color:var(--mu);padding:10px}.welcome h2{color:var(--tx);margin:6px 0 4px;font-size:19px}.sug{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:14px}.sug button{background:var(--bb);border:1px solid var(--bd);border-radius:999px;padding:7px 12px;font-size:13px;color:var(--tx)}.sug button:hover{border-color:var(--a)}' +
    '.modes{display:flex;gap:6px;padding:6px 10px 0;overflow-x:auto;scrollbar-width:none}.modes button{flex:none;padding:4px 11px;border-radius:999px;font-size:12.5px;border:1px solid var(--bd);color:var(--mu)}.modes button.on{background:var(--a);border-color:var(--a);color:#fff}' +
    '.att{display:flex;gap:6px;flex-wrap:wrap;padding:6px 10px 0}.att .chip button{color:var(--mu);font-size:14px;line-height:1}' +
    '.comp{display:flex;align-items:flex-end;gap:4px;padding:8px 8px 6px}.comp textarea{flex:1;resize:none;max-height:130px;border:1px solid var(--bd);background:var(--pn);color:var(--tx);border-radius:14px;padding:9px 12px;font:inherit;outline:none;min-height:38px}.comp textarea:focus{border-color:var(--a)}' +
    '.send{width:40px;height:40px;border-radius:50%;background:var(--a);color:#fff;font-size:17px;flex:none}.send.stop{background:#e5484d}' +
    '.foot{text-align:center;font-size:11px;color:var(--mu);padding:0 8px 8px}' +
    '.drawer{position:absolute;top:57px;bottom:0;left:0;width:80%;max-width:320px;background:var(--pn);border-right:1px solid var(--bd);transform:translateX(-105%);transition:transform .22s;z-index:5;display:flex;flex-direction:column}.drawer.open{transform:none;box-shadow:var(--sh)}' +
    '.drawer .top{padding:10px;display:flex;gap:6px}.drawer .top button,.btn{background:var(--a);color:#fff;border-radius:10px;padding:8px 12px;font-size:13.5px}.btn.alt{background:var(--bb);color:var(--tx);border:1px solid var(--bd)}.list{flex:1;overflow-y:auto;padding:0 8px 8px}' +
    '.it{display:flex;align-items:center;gap:4px;padding:8px 8px;border-radius:10px;cursor:pointer}.it:hover,.it.on{background:var(--bb)}.it .t{flex:1;min-width:0}.it .t b{display:block;font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.it .t small{color:var(--mu);font-size:11.5px}.it button{color:var(--mu);padding:4px 6px;border-radius:7px;font-size:14px}.it button:hover{background:var(--bd);color:var(--tx)}' +
    '.menu{position:absolute;top:52px;right:10px;background:var(--pn);border:1px solid var(--bd);border-radius:12px;box-shadow:var(--sh);padding:5px;z-index:6;min-width:210px;max-width:90%}.menu button{display:block;width:100%;text-align:left;padding:9px 11px;border-radius:8px;font-size:14px}.menu button:hover{background:var(--bb)}.menu hr{border:0;border-top:1px solid var(--bd);margin:4px 0}.menu select{width:calc(100% - 16px);margin:4px 8px;background:var(--bb);color:var(--tx);border:1px solid var(--bd);border-radius:8px;padding:6px}' +
    '.ov{position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:2147483002;display:flex;align-items:center;justify-content:center;padding:14px}.ov img{max-width:100%;max-height:100%;border-radius:10px}' +
    '.modal{background:var(--pn);color:var(--tx);border:1px solid var(--bd);border-radius:14px;padding:16px;width:min(340px,100%)}.modal h4{margin:0 0 10px}.modal input{width:100%;padding:9px 11px;border-radius:9px;border:1px solid var(--bd);background:var(--bg);color:var(--tx);font:inherit;outline:none}.modal .row{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}' +
    '.toast{position:absolute;left:50%;bottom:78px;transform:translateX(-50%);background:#222;color:#fff;padding:7px 14px;border-radius:999px;font-size:13px;z-index:9;max-width:90%;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.4)}';

  var SUGG = ['Write a short poem about Lagos', 'Explain recursion simply', 'Draw a neon city at night', 'Make a video of ocean waves at sunset', 'Compose calm lofi music', '/say Hello, welcome to PALRHEA AI'];

  function buildUI() {
    host = D.createElement('div'); host.id = 'palsider-root'; host.style.cssText = 'all:initial';
    root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var accent = /^#[0-9a-f]{3,8}$|^(rgb|hsl)a?\(/i.test(cfg.accent) ? cfg.accent : '#6a5cff';
    root.innerHTML = '<style>' + CSS.replace('--a:#6a5cff', '--a:' + accent) + '</style>' +
      '<div class="root" id="r" data-theme="dark">' +
      '<button class="orb" id="orb" data-a="open" aria-label="Open chat"></button>' +
      '<section class="panel" id="panel" hidden>' +
      '<header><button class="ib" data-a="sessions" title="Chats" aria-label="Chats">☰</button><div class="ttl"><b id="nm"></b><small id="sub"></small></div>' +
      '<button class="ib" data-a="theme" title="Light / dark" aria-label="Toggle theme">◐</button><button class="ib" data-a="menu" title="More" aria-label="Menu">⋮</button><button class="ib" data-a="close" title="Close" aria-label="Close">✕</button></header>' +
      '<div class="menu" id="menu" hidden></div><aside class="drawer" id="drawer"></aside>' +
      '<div class="msgs" id="msgs"></div><div class="att" id="att"></div><div class="modes" id="modes"></div>' +
      '<div class="comp"><button class="ib" data-a="attach" title="Attach files" aria-label="Attach">📎</button><textarea id="inp" rows="1" placeholder="Message, or ask for an image, video or audio…"></textarea><button class="ib" data-a="mic" id="mic" title="Voice input" aria-label="Voice input">🎤</button><button class="send" id="send" data-a="send" aria-label="Send">➤</button></div>' +
      '<div class="foot" id="foot"></div>' +
      '<input type="file" id="file" multiple hidden><input type="file" id="imp" accept=".json,application/json,text/plain" hidden>' +
      '</section><div class="ov" id="ov" hidden></div></div>';
    D.body.appendChild(host);
  }
  function $(id) { return root.querySelector('#' + id); }

  function applyTheme() { $('r').setAttribute('data-theme', S.settings.theme); }
  function toast(t) {
    var p = $('panel'), old = root.querySelector('.toast'); if (old) old.remove();
    var d = el('div', 'toast'); d.textContent = t; (p.hidden ? $('r') : p).appendChild(d); clearTimeout(toastT); toastT = setTimeout(function () { d.remove(); }, 2600);
  }
  function ask(title, val, okLabel, noInput) {
    return new Promise(function (res) {
      var ov = $('ov'); ov.innerHTML = '<div class="modal"><h4></h4>' + (noInput ? '' : '<input id="mi">') + '<div class="row"><button class="btn alt" id="mc">Cancel</button><button class="btn" id="mo"></button></div></div>';
      ov.querySelector('h4').textContent = title; ov.querySelector('#mo').textContent = okLabel || 'OK'; ov.hidden = false;
      var inp = ov.querySelector('#mi'); if (inp) { inp.value = val || ''; setTimeout(function () { inp.focus(); inp.select(); }, 30); }
      function close(v) { ov.hidden = true; ov.innerHTML = ''; res(v); }
      ov.querySelector('#mc').onclick = function () { close(null); };
      ov.querySelector('#mo').onclick = function () { close(inp ? inp.value : true); };
      if (inp) inp.onkeydown = function (e) { if (e.key === 'Enter') close(inp.value); };
      ov.onclick = function (e) { if (e.target === ov) close(null); };
    });
  }
  function zoom(src) { var ov = $('ov'); ov.innerHTML = ''; var im = new Image(); im.src = src; ov.appendChild(im); ov.hidden = false; ov.onclick = function () { ov.hidden = true; ov.innerHTML = ''; }; }

  /* ---- messages ---- */
  function spin(t) { return '<div class="spin"><i></i><span>' + esc(t) + '</span></div>'; }
  function actBtn(a, label) { return '<button data-a="' + a + '">' + label + '</button>'; }
  function fillBot(m, last) {
    var b = m._b; b.innerHTML = ''; var body = el('div', 'body'); b.appendChild(body); m._body = body; var acts = '';
    var expired = m.url && m.url.indexOf('blob:') === 0 && !live[m.url];
    if (m.pending && !m.content && (!m.kind || m.kind === 'text' || !m.url)) body.innerHTML = spin(m.status || 'Thinking…');
    else if (m.kind === 'image' && m.url) {
      var im = new Image(); im.src = m.url; im.alt = m.prompt || ''; im.className = 'gen'; im.dataset.a = 'zoom'; body.appendChild(im);
      acts = actBtn('dl', '⬇ Save') + actBtn('open', '↗ Open') + actBtn('regen', '↻ Redo');
    } else if (m.kind === 'video' && m.url && !expired) {
      var v = el('video', 'gen'); v.controls = true; v.setAttribute('playsinline', ''); v.src = m.url; body.appendChild(v); acts = actBtn('dl', '⬇ Save') + actBtn('regen', '↻ Redo');
    } else if (m.kind === 'audio' && m.url && !expired) {
      var a = el('audio'); a.controls = true; a.src = m.url; body.appendChild(a); acts = actBtn('dl', '⬇ Save') + actBtn('regen', '↻ Redo');
    } else if (m.kind === 'audio' && m.tts) {
      body.innerHTML = '<div>🔊 ' + esc(m.prompt) + '</div>'; acts = actBtn('replay', '▶ Play again') + actBtn('regen', '↻ Redo');
    } else if (m.kind && m.kind !== 'text') {
      body.innerHTML = m.error ? '' : '<div class="note">This ' + m.kind + ' was not kept after reloading.</div>'; acts = actBtn('regen', '↻ Regenerate');
    } else if (m.content) {
      body.innerHTML = md(m.content); acts = actBtn('copy', '⧉ Copy') + actBtn('speak', '🔊 Listen') + (last ? actBtn('regen', '↻ Redo') : '');
    }
    if (m.note) body.appendChild(el('div', 'note', esc(m.note)));
    if (m.error) { body.appendChild(el('div', 'err', esc(m.error))); acts = actBtn('regen', '↻ Try again'); }
    if (m.pending && m.url) body.appendChild(el('div', 'note', 'Working…'));
    if (acts && !m.pending) b.appendChild(el('div', 'acts', acts));
  }
  function msgEl(m, last) {
    var w = el('div', 'msg ' + (m.role === 'user' ? 'user' : 'bot')), b = el('div', 'bubble'); w.appendChild(b); m._w = w; m._b = b;
    if (m.role === 'user') {
      if (m.att && m.att.length) {
        var ar = el('div', 'atts');
        m.att.forEach(function (a) { if (a.kind === 'image' && a.data) { var im = new Image(); im.src = a.data; im.className = 'thumb'; im.dataset.a = 'zoom'; ar.appendChild(im); } else ar.appendChild(el('span', 'chip', '📄 ' + esc(a.name))); });
        b.appendChild(ar);
      }
      if (m.content) { var t = el('div'); t.textContent = m.content; b.appendChild(t); }
    } else fillBot(m, last);
    return w;
  }
  function atBottom() { var c = $('msgs'); return c.scrollHeight - c.scrollTop - c.clientHeight < 90; }
  function toBottom() { var c = $('msgs'); c.scrollTop = c.scrollHeight; }
  function renderAll() {
    var c = $('msgs'), s = cur(); c.innerHTML = '';
    $('sub').textContent = s.title;
    if (!s.messages.length) {
      var w = el('div', 'welcome', '<div style="font-size:34px">✨</div><h2>' + esc(cfg.name) + '</h2><div>Chat, create images, videos and audio — no login needed.</div>');
      var sg = el('div', 'sug'); SUGG.forEach(function (x) { var b = el('button'); b.textContent = x; b.dataset.a = 'chip'; sg.appendChild(b); }); w.appendChild(sg); c.appendChild(w);
    } else s.messages.forEach(function (m, i) { c.appendChild(msgEl(m, i === s.messages.length - 1)); });
    toBottom();
  }
  function appendMsg(m) {
    var c = $('msgs'), wel = c.querySelector('.welcome'); if (wel) wel.remove();
    var prev = cur().messages[cur().messages.length - 2]; if (prev && prev._b && prev.role === 'assistant') fillBot(prev, false);
    c.appendChild(msgEl(m, true)); toBottom();
  }
  var rafPending = false;
  function updateText(m, full) {
    m.content = full; if (rafPending) return; rafPending = true;
    requestAnimationFrame(function () { rafPending = false; var stick = atBottom(); if (m._body) m._body.innerHTML = md(m.content); if (stick) toBottom(); });
  }
  function setStatus(m, t) { m.status = t; var sp = m._body && m._body.querySelector('.spin span'); if (sp) sp.textContent = t; else if (m._body && m.pending && !m.url && !m.content) m._body.innerHTML = spin(t); }
  function refresh(m) { var s = cur(), last = s.messages[s.messages.length - 1] === m; if (m._b) { fillBot(m, last); } }
  function setBusy(b) { busy = b; var sb = $('send'); sb.textContent = b ? '■' : '➤'; sb.classList.toggle('stop', b); sb.setAttribute('aria-label', b ? 'Stop' : 'Send'); }

  /* ---- send / run ---- */
  function send(text) {
    text = (text == null ? $('inp').value : text).trim();
    if (busy || (!text && !pend.length)) return;
    var s = cur(), um = { role: 'user', kind: 'text', content: text, t: Date.now(), att: pend.slice() };
    pend = []; renderAtt(); $('inp').value = ''; autoGrow();
    s.messages.push(um); if (s.title === 'New chat') { s.title = (text || (um.att[0] && um.att[0].name) || 'New chat').replace(/\s+/g, ' ').slice(0, 42); $('sub').textContent = s.title; }
    s.updated = Date.now(); appendMsg(um); persist();
    var it = um.att.length ? null : detect(text);
    if (it) runMedia(it.k, it.p, it.sub); else runChat();
  }
  async function runChat() {
    var s = cur(), m = { role: 'assistant', kind: 'text', content: '', pending: true, t: Date.now() }; s.messages.push(m); appendMsg(m); setBusy(true);
    var ac = new AbortController(); abortCtl = ac;
    try {
      var full = await chatReply(buildMessages(), function (t) { updateText(m, t); }, function (t) { if (!m.content) setStatus(m, t); }, ac.signal);
      m.content = full.trim();
    } catch (e) {
      if (!m.content) { m.error = ac.signal.aborted ? 'Stopped.' : 'No reply came back. Tap ↻ to try again.'; }
    }
    m.pending = false; if (!m.content && !m.error) m.error = 'No reply. Tap ↻ to try again.';
    refresh(m); s.updated = Date.now(); persist(); setBusy(false);
    if (S.settings.autoRead && m.content) speak(m.content);
  }
  async function runMedia(kind, prompt, sub, opts) {
    var s = cur(), m = { role: 'assistant', kind: kind, prompt: prompt, sub: sub, pending: true, t: Date.now(), status: 'Starting…' };
    s.messages.push(m); appendMsg(m); setBusy(true);
    var ac = new AbortController(); abortCtl = ac; var st = function (t) { setStatus(m, t); };
    try {
      if (kind === 'image') { var r = await genImage(prompt, opts, ac.signal, st); m.url = r.url; if (r.local) m.note = 'Image servers were unreachable, so this is offline artwork. Tap ↻ Redo to retry.'; }
      else if (kind === 'video') { var v = await genVideo(prompt, ac.signal, st); m.url = v.url; m.ext = v.ext; m.note = 'AI-painted scenes animated into a video, with a generated soundtrack.'; }
      else if (sub === 'music') { st('Composing music…'); var wb = await genMusic(prompt); m.url = blobURL(wb); m.ext = 'wav'; m.note = 'Music composed on your device.'; }
      else {
        st('Generating voice…'); m.tts = false;
        try { var ab = await ttsFile(prompt, ac.signal); m.url = blobURL(ab); m.ext = /mpeg|mp3/.test(ab.type) ? 'mp3' : 'wav'; }
        catch (e2) { if (ac.signal.aborted) throw e2; m.tts = true; speak(prompt); m.note = 'Spoken with your device voice (online voice unavailable).'; }
      }
    } catch (e) {
      m.error = ac.signal.aborted ? 'Stopped.' : (e && e.message === 'unsupported' ? 'This browser cannot record video. Try Chrome, Edge or Firefox.' : 'Could not create the ' + kind + '. Tap ↻ to try again.');
    }
    m.pending = false; refresh(m); s.updated = Date.now(); persist(); setBusy(false);
  }
  function stopAll() { if (abortCtl) abortCtl.abort(); if (W.speechSynthesis) try { W.speechSynthesis.cancel(); } catch (e) { } }

  /* ---- attachments ---- */
  function readFile(f) {
    return new Promise(function (res) {
      var name = f.name || 'file', type = f.type || '', fr = new FileReader();
      if (/^image\//.test(type)) {
        fr.onload = function () {
          var im = new Image();
          im.onload = function () { var k = Math.min(1, 1024 / Math.max(im.width, im.height)), c = D.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res({ name: name, kind: 'image', data: c.toDataURL('image/jpeg', 0.82) }); };
          im.onerror = function () { res({ name: name, kind: 'file', type: type, size: f.size }); }; im.src = fr.result;
        };
        fr.onerror = function () { res({ name: name, kind: 'file', type: type, size: f.size }); }; fr.readAsDataURL(f); return;
      }
      var textish = /^text\//.test(type) || /json|xml|javascript|csv|svg|yaml|markdown/.test(type) || /\.(txt|md|csv|json|js|ts|jsx|tsx|html|css|py|java|c|cpp|h|cs|go|rs|rb|php|sh|sql|xml|yml|yaml|ini|log|toml|kt|swift)$/i.test(name);
      if (textish) { fr.onload = function () { res({ name: name, kind: 'text', text: String(fr.result).slice(0, 30000), size: f.size }); }; fr.onerror = function () { res({ name: name, kind: 'file', type: type, size: f.size }); }; fr.readAsText(f); return; }
      res({ name: name, kind: 'file', type: type, size: f.size });
    });
  }
  function renderAtt() {
    var a = $('att'); a.innerHTML = '';
    pend.forEach(function (p, i) { var c = el('span', 'chip'); c.innerHTML = (p.kind === 'image' ? '🖼 ' : '📄 ') + esc(p.name) + ' '; var x = el('button', '', '✕'); x.dataset.a = 'rmatt'; x.dataset.i = i; c.appendChild(x); a.appendChild(c); });
  }

  /* ---- sessions / import / export ---- */
  function renderDrawer() {
    var d = $('drawer'), cs = cur().id;
    d.innerHTML = '<div class="top"><button data-a="new" style="flex:1">＋ New chat</button><button class="btn alt" data-a="import">Import</button></div><div class="list"></div>';
    var l = d.querySelector('.list');
    S.sessions.slice().sort(function (a, b) { return b.updated - a.updated; }).forEach(function (s) {
      var it = el('div', 'it' + (s.id === cs ? ' on' : '')); it.dataset.a = 'pick'; it.dataset.id = s.id;
      it.innerHTML = '<div class="t"><b>' + esc(s.title) + '</b><small>' + s.messages.length + ' messages · ' + new Date(s.updated).toLocaleDateString() + '</small></div><button data-a="ren" data-id="' + s.id + '" title="Rename">✎</button><button data-a="del" data-id="' + s.id + '" title="Delete">🗑</button>';
      l.appendChild(it);
    });
  }
  function exportObj(all) { return { app: 'palsider', version: 2, exported: new Date().toISOString(), sessions: all ? S.sessions : [cur()] }; }
  function exportJSON(all) { var n = all ? 'palsider-all-chats' : 'palsider-' + slug(cur().title); if (download(n + '.json', JSON.stringify(exportObj(all), replacer, 1), 'application/json')) toast('Exported ' + n + '.json'); else toast('Download blocked — use “Copy chat JSON”'); }
  function exportMD() {
    var s = cur(), t = '# ' + s.title + '\n\n';
    s.messages.forEach(function (m) { t += '**' + (m.role === 'user' ? 'You' : cfg.name) + ':** ' + (m.kind && m.kind !== 'text' ? '[' + m.kind + ': ' + (m.prompt || '') + ']' : (m.content || '')) + '\n\n'; });
    if (download('palsider-' + slug(s.title) + '.md', t, 'text/markdown')) toast('Exported markdown'); else toast('Download blocked');
  }
  function importText(txt) {
    var d; try { d = JSON.parse(txt); } catch (e) { return toast('That file is not valid chat JSON'); }
    var list = d.sessions || (Array.isArray(d) ? d : (d.messages ? [d] : null));
    if (!list) return toast('No chats found in that file');
    var n = 0, firstId = null;
    list.forEach(function (s) {
      if (!s || !Array.isArray(s.messages)) return;
      var ns = { id: S.sessions.some(function (x) { return x.id === s.id; }) || !s.id ? uid() : s.id, title: String(s.title || 'Imported chat').slice(0, 60), created: s.created || Date.now(), updated: s.updated || Date.now(), messages: s.messages.filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant'); }) };
      ns.messages.forEach(function (m) { delete m.pending; if (m.url && m.url.indexOf('blob:') === 0) { /* will show as expired */ } });
      S.sessions.push(ns); if (!firstId) firstId = ns.id; n++;
    });
    if (!n) return toast('No chats found in that file');
    S.current = firstId; persist(); renderAll(); renderDrawer(); toast('Imported ' + n + ' chat' + (n > 1 ? 's' : ''));
  }
  function openMenu() {
    var m = $('menu');
    if (!m.hidden) { m.hidden = true; return; }
    var voices = W.speechSynthesis ? W.speechSynthesis.getVoices() : [], vsel = '';
    if (voices.length) { vsel = '<select data-a="voice"><option value="">Default voice</option>' + voices.map(function (v) { return '<option' + (v.name === S.settings.voice ? ' selected' : '') + ' value="' + esc(v.name) + '">' + esc(v.name) + '</option>'; }).join('') + '</select>'; }
    m.innerHTML = '<button data-a="new">＋ New chat</button><button data-a="ren" data-id="' + cur().id + '">✎ Rename chat</button><hr>' +
      '<button data-a="exportCur">⬇ Export this chat (.json)</button><button data-a="exportAll">⬇ Export all chats</button><button data-a="exportMd">⬇ Export as Markdown</button><button data-a="copyJson">⧉ Copy chat JSON</button><button data-a="import">⬆ Import chats</button><hr>' +
      '<button data-a="autoread">' + (S.settings.autoRead ? '☑' : '☐') + ' Read replies aloud</button>' + vsel +
      '<button data-a="clear">🧹 Clear this chat</button>';
    m.hidden = false;
  }
  function newChat() { var s = newSession(); S.sessions.push(s); S.current = s.id; persist(); renderAll(); renderDrawer(); $('drawer').classList.remove('open'); $('menu').hidden = true; $('inp').focus(); }

  /* ---- input helpers ---- */
  function autoGrow() { var i = $('inp'); i.style.height = 'auto'; i.style.height = Math.min(130, i.scrollHeight) + 'px'; }
  function renderModes() {
    var md_ = [['auto', '✨ Auto'], ['chat', '💬 Chat'], ['image', '🖼 Image'], ['video', '🎬 Video'], ['audio', '🎵 Audio']];
    $('modes').innerHTML = md_.map(function (x) { return '<button data-a="mode" data-m="' + x[0] + '" class="' + (mode === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('');
    var ph = { auto: 'Message, or ask for an image, video or audio…', chat: 'Message ' + cfg.name + '…', image: 'Describe the image to create…', video: 'Describe the video to create…', audio: 'Music idea, or text to speak aloud…' };
    $('inp').placeholder = ph[mode];
  }
  function toggleMic() {
    var SR = W.SpeechRecognition || W.webkitSpeechRecognition, b = $('mic');
    if (!SR) return toast('Voice input is not supported in this browser');
    if (recog) { try { recog.stop(); } catch (e) { } return; }
    try {
      recog = new SR(); recog.interimResults = true; recog.continuous = false; recog.lang = navigator.language || 'en-US';
      var base = $('inp').value ? $('inp').value + ' ' : '';
      recog.onresult = function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; $('inp').value = base + t; autoGrow(); };
      recog.onerror = function (e) { toast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone is blocked on this page' : 'Voice input stopped'); };
      recog.onend = function () { recog = null; b.classList.remove('on'); };
      recog.start(); b.classList.add('on');
    } catch (e) { recog = null; toast('Voice input is not available here'); }
  }

  /* ---- events ---- */
  function msgOf(target) { var w = target.closest('.msg'); if (!w) return null; var ms = cur().messages; for (var i = 0; i < ms.length; i++) if (ms[i]._w === w) return ms[i]; return null; }
  function regen(m) {
    if (busy) return; var s = cur(), i = s.messages.indexOf(m); if (i < 0) return;
    if (m.kind && m.kind !== 'text') { var p = m.prompt, k = m.kind, sb = m.sub; s.messages.splice(i); renderAll(); runMedia(k, p, sb); return; }
    s.messages.splice(i); renderAll(); runChat();
  }
  function onClick(e) {
    var t = e.target.closest('[data-a]'); var mnu = $('menu');
    if (!t) { if (!mnu.hidden && !e.target.closest('#menu')) mnu.hidden = true; return; }
    var a = t.dataset.a, id = t.dataset.id;
    if (a !== 'menu' && a !== 'voice') mnu.hidden = true;
    switch (a) {
      case 'open': openPanel(); break;
      case 'close': closePanel(); break;
      case 'sessions': renderDrawer(); $('drawer').classList.toggle('open'); break;
      case 'theme': S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark'; applyTheme(); persist(); break;
      case 'menu': openMenu(); break;
      case 'send': if (busy) stopAll(); else send(); break;
      case 'attach': $('file').click(); break;
      case 'mic': toggleMic(); break;
      case 'new': newChat(); break;
      case 'pick': if (e.target.closest('button')) break; S.current = id; persist(); renderAll(); $('drawer').classList.remove('open'); break;
      case 'ren': e.stopPropagation(); ask('Rename chat', (S.sessions.filter(function (s) { return s.id === id; })[0] || {}).title, 'Save').then(function (v) { if (v && v.trim()) { S.sessions.forEach(function (s) { if (s.id === id) s.title = v.trim().slice(0, 60); }); persist(); renderDrawer(); $('sub').textContent = cur().title; } }); break;
      case 'del': e.stopPropagation(); ask('Delete this chat?', '', 'Delete', true).then(function (v) { if (!v) return; S.sessions = S.sessions.filter(function (s) { return s.id !== id; }); if (!S.sessions.length) S.sessions.push(newSession()); if (S.current === id) S.current = S.sessions[0].id; persist(); renderAll(); renderDrawer(); }); break;
      case 'chip': send(t.textContent); break;
      case 'mode': mode = t.dataset.m; renderModes(); break;
      case 'rmatt': pend.splice(+t.dataset.i, 1); renderAtt(); break;
      case 'zoom': zoom(t.src); break;
      case 'copycode': var pre = t.closest('.code').querySelector('pre'); copyText(pre.textContent).then(function (ok) { t.textContent = ok ? 'Copied ✓' : 'Press Ctrl+C'; setTimeout(function () { t.textContent = 'Copy'; }, 1600); }); break;
      case 'copy': var m1 = msgOf(t); if (m1) copyText(m1.content).then(function (ok) { toast(ok ? 'Copied' : 'Copy failed'); }); break;
      case 'speak': var m2 = msgOf(t); if (m2) speak(m2.content); break;
      case 'replay': var m3 = msgOf(t); if (m3) speak(m3.prompt); break;
      case 'regen': var m4 = msgOf(t); if (m4) regen(m4); break;
      case 'dl': var m5 = msgOf(t); if (m5 && m5.url) saveMedia(m5); break;
      case 'open2': break;
      case 'exportCur': exportJSON(false); break;
      case 'exportAll': exportJSON(true); break;
      case 'exportMd': exportMD(); break;
      case 'copyJson': copyText(JSON.stringify(exportObj(false), replacer, 1)).then(function (ok) { toast(ok ? 'Chat JSON copied' : 'Copy failed'); }); break;
      case 'import': $('imp').click(); break;
      case 'autoread': S.settings.autoRead = !S.settings.autoRead; persist(); toast(S.settings.autoRead ? 'Replies will be read aloud' : 'Read-aloud off'); break;
      case 'clear': ask('Clear all messages in this chat?', '', 'Clear', true).then(function (v) { if (!v) return; cur().messages = []; cur().title = 'New chat'; persist(); renderAll(); }); break;
    }
    if (a === 'open' && false) return;
  }
  function saveMedia(m) {
    var ext = m.kind === 'image' ? 'jpg' : (m.ext || (m.kind === 'video' ? 'webm' : 'wav')), name = 'palsider-' + slug(m.prompt) + '.' + ext;
    if (m.url.indexOf('data:') === 0 || m.url.indexOf('blob:') === 0) { fetch(m.url).then(function (r) { return r.blob(); }).then(function (b) { download(name, b); }).catch(function () { window.open(m.url, '_blank'); }); return; }
    fetch(m.url).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) { if (!download(name, b)) throw 0; }).catch(function () { var w = window.open(m.url, '_blank'); if (!w) toast('Long-press the image to save it'); });
  }
  function openPanel() { $('panel').hidden = false; $('orb').classList.add('hide'); setTimeout(function () { toBottom(); }, 0); }
  function closePanel() { $('panel').hidden = true; $('orb').classList.remove('hide'); $('drawer').classList.remove('open'); $('menu').hidden = true; }

  /* ---- drag & drop positioning ---- */
  function makeMovable(target, handle, onSave) {
    var dragging = false, moved = false, sx = 0, sy = 0, sl = 0, st = 0;

    function clamp(left, top) {
      var r = target.getBoundingClientRect();
      var maxL = Math.max(0, W.innerWidth - r.width);
      var maxT = Math.max(0, W.innerHeight - r.height);
      return {
        left: Math.min(Math.max(0, left), maxL),
        top: Math.min(Math.max(0, top), maxT)
      };
    }

    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || (handle !== target && e.target.closest('button'))) return;
      if (target.id === 'panel' && W.innerWidth <= 520) return;

      var r = target.getBoundingClientRect();
      dragging = true;
      moved = false;
      sx = e.clientX;
      sy = e.clientY;
      sl = r.left;
      st = r.top;

      target.style.left = sl + 'px';
      target.style.top = st + 'px';
      target.style.right = 'auto';
      target.style.bottom = 'auto';
      target.style.transition = 'none';

      try { handle.setPointerCapture(e.pointerId); } catch (err) { }
    });

    handle.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      var pos = clamp(sl + dx, st + dy);
      target.style.left = pos.left + 'px';
      target.style.top = pos.top + 'px';
    });

    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      target.style.transition = '';
      try { handle.releasePointerCapture(e.pointerId); } catch (err) { }
      if (moved) {
        var suppress = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
        target.addEventListener('click', suppress, { capture: true, once: true });
        if (onSave) onSave({ left: parseFloat(target.style.left), top: parseFloat(target.style.top) });
      }
    }

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    W.addEventListener('resize', function () {
      if (target.hidden || !target.style.left) return;
      if (target.id === 'panel' && W.innerWidth <= 520) {
        target.style.left = target.style.top = target.style.right = target.style.bottom = '';
        return;
      }
      var pos = clamp(parseFloat(target.style.left), parseFloat(target.style.top));
      target.style.left = pos.left + 'px';
      target.style.top = pos.top + 'px';
    });
  }

  function wire() {
    var orb = $('orb'), panel = $('panel'), hdr = panel.querySelector('header');
    makeMovable(orb, orb, function (pos) { S.settings.orbPos = pos; persist(); });
    makeMovable(panel, hdr, function (pos) { S.settings.panelPos = pos; persist(); });

    root.addEventListener('click', function (e) {
      var o = e.target.closest('[data-a="open"]'); if (o) { openPanel(); return; }
      if (e.target.closest('[data-a="open"]')) return;
      var op = e.target.closest('.acts button[data-a="open"]');
      onClick(e);
    });
    // "Open image in new tab" action (separate from the orb's data-a="open")
    root.addEventListener('click', function (e) {
      var b = e.target.closest('.acts [data-a="open"]'); if (!b) return; e.stopPropagation();
      var m = msgOf(b); if (m && m.url) { var w = window.open(m.url, '_blank'); if (!w) zoom(m.url); }
    }, true);
    var inp = $('inp');
    inp.addEventListener('input', autoGrow);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !(W.matchMedia && W.matchMedia('(pointer:coarse)').matches)) { e.preventDefault(); if (!busy) send(); }
    });
    $('file').addEventListener('change', function (e) {
      var fs = Array.prototype.slice.call(e.target.files || []); e.target.value = '';
      Promise.all(fs.map(readFile)).then(function (r) { r.forEach(function (x) { pend.push(x); }); renderAtt(); });
    });
    $('imp').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      var fr = new FileReader(); fr.onload = function () { importText(String(fr.result)); }; fr.onerror = function () { toast('Could not read that file'); }; fr.readAsText(f);
    });
    root.addEventListener('change', function (e) { var t = e.target; if (t && t.dataset && t.dataset.a === 'voice') { S.settings.voice = t.value; persist(); speak('Hello, this is my voice.'); } });
    root.addEventListener('paste', function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [], fs = [];
      for (var i = 0; i < items.length; i++) if (items[i].kind === 'file') { var f = items[i].getAsFile(); if (f) fs.push(f); }
      if (fs.length) { e.preventDefault(); Promise.all(fs.map(readFile)).then(function (r) { r.forEach(function (x) { pend.push(x); }); renderAtt(); }); }
    });
    root.addEventListener('dragover', function (e) { e.preventDefault(); });
    root.addEventListener('drop', function (e) {
      e.preventDefault(); var fs = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
      Promise.all(fs.map(readFile)).then(function (r) { r.forEach(function (x) { pend.push(x); }); renderAtt(); });
    });
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('panel').hidden) { if (!$('ov').hidden) { $('ov').hidden = true; $('ov').innerHTML = ''; } else closePanel(); } });
    if (W.speechSynthesis && W.speechSynthesis.addEventListener) W.speechSynthesis.addEventListener('voiceschanged', function () { });
  }

  /* ================= BOOT ================= */
  function boot() {
    initStore(function () {
      S = normalize(loadData());
      buildUI(); applyTheme(); wire(); renderModes();
      if (S.settings.orbPos) {
        $('orb').style.left = S.settings.orbPos.left + 'px';
        $('orb').style.top = S.settings.orbPos.top + 'px';
        $('orb').style.right = 'auto';
        $('orb').style.bottom = 'auto';
      }
      if (S.settings.panelPos && W.innerWidth > 520) {
        $('panel').style.left = S.settings.panelPos.left + 'px';
        $('panel').style.top = S.settings.panelPos.top + 'px';
        $('panel').style.right = 'auto';
        $('panel').style.bottom = 'auto';
      }
      $('nm').textContent = cfg.name; $('foot').textContent = cfg.name + ' can make mistakes. Chats are saved on this device' + (backend === 'mem' ? ' only while this page is open — use Export to keep them.' : '.');
      renderAll(); renderDrawer();
      if (cfg.open) openPanel();
      W.PalsiderAI = {
        open: openPanel, close: closePanel, newChat: newChat,
        send: function (t) { openPanel(); send(t); },
        config: cfg
      };
    });
  }
  if (D.body) boot(); else D.addEventListener('DOMContentLoaded', boot);
})();