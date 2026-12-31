/* Bloom speech text: what Listen says. One cleaner and one paragraph walker, used by the app on the live page and by
   scripts/tts/extract.mjs on the same templates in node, so a recording and the page agree on every paragraph. No DOM needed. */
(function (root) {
  'use strict';
  const B = (root.Bloom = root.Bloom || {});

  /* ---------- the cleaner ---------- */
  const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];
  const words = n => (n < 20 ? ONES[n] : n < 60 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
  const decimal = s => { const [a, b] = String(s).split('.'); return words(+a) + (b ? ' point ' + b.split('').map(d => ONES[+d]).join(' ') : ''); };
  const MONTHS = { Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', May: 'May', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' };
  const M = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
  const unit = (s, re, one, many) => s.replace(new RegExp('(\\d[\\d,.]*)\\s?(?:' + re + ')(?![A-Za-z0-9])', 'g'), (m, n) => n + ' ' + (n === '1' ? one : many));
  const time = (m, s) => (s === 0 ? (m === 0 ? 'zero' : words(m) + (m === 1 ? ' minute' : ' minutes')) : m === 0 ? words(s) + ' seconds' : words(m) + (s < 10 ? ' oh ' : ' ') + words(s));
  function clean(src) {
    let s = String(src == null ? '' : src).replace(/\*\*|__|^#+\s*/g, '');
    s = s.replace(new RegExp('\\b(' + M + ')\\s?[\u2012-\u2015-]\\s?(' + M + ')\\b', 'g'), (m, a, b) => MONTHS[a] + ' to ' + MONTHS[b]);
    s = s.replace(/(\d)\s?[\u2012-\u2015-]\s?(?=\d)/g, '$1 to ');
    /* 1:16 and 1:16.7 are ratios; other m:ss are times */
    s = s.replace(/\b1\s?:\s?([1-9]\d?(?:\.\d+)?)(?![\d:])/g, (m, v) => (v.includes('.') || (+v >= 5 && +v <= 20) ? 'one to ' + decimal(v) : m));
    s = s.replace(/\b(\d{1,2}):([0-5]\d)(?![\d:])/g, (m, a, b) => time(+a, +b));
    s = s.replace(/\s?°\s?F\b/g, ' degrees Fahrenheit').replace(/\s?°\s?C?(?![A-Za-z])/g, ' degrees');
    s = unit(s, 'µm', 'micrometre', 'micrometres');
    s = unit(s, 'mm', 'millimetre', 'millimetres');
    s = unit(s, 'ml|mL', 'millilitre', 'millilitres');
    s = unit(s, 'g', 'gram', 'grams');
    s = unit(s, 'm', 'metre', 'metres');
    s = unit(s, 'min', 'minute', 'minutes');
    s = s.replace(/(^|[^\d,.])(\d{1,3})\s?s(?![A-Za-z0-9’'])/g, (m, p, n) => p + n + ' ' + (n === '1' ? 'second' : 'seconds'));
    s = s.replace(/(\d)\s?%/g, '$1 percent').replace(/\bppm\b/g, 'parts per million');
    s = s.replace(/(\d)\s?[x×](?![A-Za-z0-9])/g, '$1 times').replace(/×/g, ' times ');
    s = s.replace(/\be\.g\./g, 'for example').replace(/\bi\.e\./g, 'that is').replace(/\bvs\.?(?=\s)/g, 'versus');
    s = s.replace(/\s?&\s?/g, ' and ').replace(/\s?→\s?/g, ' to ').replace(/[~≈]\s?/g, 'about ').replace(/\s\+\s/g, ' plus ').replace(/\s\/\s/g, ' or ');
    s = s.replace(/\s?·\s?/g, ', ').replace(/\s?[\u2012-\u2015]\s?/g, ', ');
    return s.replace(/\s+/g, ' ').trim();
  }

  /* ---------- paragraphs: walk a DOM element, or the parsed html below ---------- */
  const SKIP = new Set(['svg', 'button', 'canvas', 'script', 'style', 'textarea', 'input', 'select']);
  const tag = n => String(n.nodeName).toLowerCase();
  const cls = (n, c) => (' ' + (n.getAttribute('class') || '') + ' ').includes(' ' + c + ' ');
  const kids = n => Array.from(n.childNodes).filter(k => k.nodeType === 1);
  const skip = n => SKIP.has(tag(n)) || n.hasAttribute('data-nospeak') || cls(n, 'yours');
  const textOf = n => (n.nodeType === 3 ? n.textContent : n.nodeType !== 1 || skip(n) ? '' : Array.from(n.childNodes).map(textOf).join(tag(n) === 'br' ? ' ' : ''));
  const tidy = s => String(s).replace(/\s+/g, ' ').trim();
  const stop = s => (/[.!?:]["”']?$/.test(s) ? s : s + '.');
  const sentence = s => (s === s.toUpperCase() && s.length > 3 ? s.charAt(0) + s.slice(1).toLowerCase() : s);
  const find = (n, test, out = []) => { kids(n).forEach(k => { if (skip(k)) return; if (test(k)) out.push(k); else find(k, test, out); }); return out; };

  function one(n) {
    const t = tag(n);
    if (/^h[1-4]$/.test(t) || t === 'summary' || (t === 'div' && cls(n, 'lbl'))) { const s = tidy(textOf(n)); return { el: n, head: true, text: s ? stop(clean(sentence(s))) : '' }; }
    if (t === 'p') return { el: n, head: false, text: clean(tidy(textOf(n))) };
    if (t === 'li') { const s = clean(tidy(textOf(n))); return { el: n, head: false, text: s ? stop(s) : '' }; }
    if (cls(n, 'kv')) { const p = kids(n).map(k => tidy(textOf(k))).filter(Boolean); return { el: n, head: false, text: p.length > 1 ? stop(clean(p[0] + ': ' + p.slice(1).join(' '))) : '' }; }
    if (cls(n, 'lrow')) { const p = find(n, k => tag(k) === 'b' || cls(k, 'kick')).map(k => clean(tidy(textOf(k)))).filter(Boolean); return { el: n, head: false, text: p.map(stop).join(' ') }; }
    if (cls(n, 'chips')) { const c = kids(n); if (!c.length || c.some(k => tag(k) === 'a' || tag(k) === 'button')) return { el: n, text: '' }; return { el: n, head: false, text: stop('Tasting notes: ' + c.map(k => clean(tidy(textOf(k)))).join(', ')) }; }
    return null;
  }
  function blocks(root0) {
    /* "also called" sits over the name on screen and is said after it; so is a variety's lineage */
    const nameFirst = (l, h) => { if (l.length > 1 && tag(l[0].el) === 'div' && tag(l[1].el) === h) l.splice(0, 2, l[1], l[0]); return l; };
    const walk = n => {
      const out = [];
      kids(n).forEach(k => {
        if (skip(k)) return;
        const b = one(k);
        if (b) { if (b.text) out.push(b); return; }
        const inner = walk(k);
        /* a section whose small label sits over its name (a variety and its lineage) is said name first */
        if (cls(k, 'sec')) nameFirst(inner, 'h3');
        out.push(...inner);
      });
      return out;
    };
    return nameFirst(walk(root0), 'h1');
  }

  /* a small parser for the app's own well-formed templates (node has no DOM) */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’' };
  const decode = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : e in ENT ? ENT[e] : m));
  const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
  function el(name, attrs) {
    return { nodeType: 1, nodeName: name, childNodes: [], getAttribute: k => (k in attrs ? attrs[k] : null), hasAttribute: k => k in attrs };
  }
  function parse(src) {
    const top = el('div', {}), stack = [top];
    const re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+|<)/g;
    let m;
    while ((m = re.exec(String(src)))) {
      const at = stack[stack.length - 1];
      if (m[4] != null) at.childNodes.push({ nodeType: 3, textContent: decode(m[4]) });
      else if (m[1]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].nodeName === m[1].toLowerCase()) { stack.length = i; break; } }
      else if (m[2]) {
        const attrs = {}, a = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+)))?/g;
        let x; while ((x = a.exec(m[3]))) attrs[x[1]] = decode(x[2] != null ? x[2] : x[3] != null ? x[3] : x[4] || '');
        const name = m[2].toLowerCase(), node = el(name, attrs);
        at.childNodes.push(node);
        if (!VOID.has(name) && !/\/\s*$/.test(m[3])) stack.push(node);
      }
    }
    return top;
  }

  /* short sha1 of the cleaned text (the same for every voice): names a recording */
  function hash(str) {
    const bytes = new TextEncoder().encode(str), len = bytes.length, total = ((len + 8 >> 6) + 1) * 16, w = new Int32Array(total);
    for (let i = 0; i < len; i++) w[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    w[len >> 2] |= 0x80 << (24 - (len % 4) * 8); w[total - 1] = len * 8;
    let a = 0x67452301, b = 0xefcdab89 | 0, c = 0x98badcfe | 0, d = 0x10325476, e = 0xc3d2e1f0 | 0;
    const rol = (x, n) => (x << n) | (x >>> (32 - n)), s = new Int32Array(80);
    for (let off = 0; off < total; off += 16) {
      const h = [a, b, c, d, e];
      for (let i = 0; i < 80; i++) {
        s[i] = i < 16 ? w[off + i] : rol(s[i - 3] ^ s[i - 8] ^ s[i - 14] ^ s[i - 16], 1);
        const f = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
        const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc | 0 : 0xca62c1d6 | 0;
        const t = (rol(a, 5) + f + e + k + s[i]) | 0;
        e = d; d = c; c = rol(b, 30); b = a; a = t;
      }
      a = (a + h[0]) | 0; b = (b + h[1]) | 0; c = (c + h[2]) | 0; d = (d + h[3]) | 0; e = (e + h[4]) | 0;
    }
    return [a, b].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('').slice(0, 12);
  }

  B.speechText = { clean, blocks, fromHtml: s => blocks(parse(s)), hash };
})(typeof window !== 'undefined' ? window : globalThis);
