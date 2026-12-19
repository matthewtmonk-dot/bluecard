/* util.js — helpers, tiny event bus, and a dependency-free QR encoder */
var BC = window.BC || {};
window.BC = BC;

/* ───── DOM ───── */
BC.$  = function (s, r) { return (r || document).querySelector(s); };
BC.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

BC.esc = function (s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
};

BC.el = function (tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ───── misc ───── */
BC.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

BC.fmtClock = function (sec) {
  sec = Math.max(0, Math.floor(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
};

BC.uid = function () {
  return Math.random().toString(36).slice(2, 10);
};

BC.roomCode = function () {
  // no vowels, no 0/1/I/O — unambiguous when read aloud over a radio
  var A = 'BCDFGHJKLMNPQRSTVWXYZ23456789', s = '';
  for (var i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
};

BC.store = {
  get: function (k, d) {
    try { var v = localStorage.getItem('bc.' + k); return v == null ? d : JSON.parse(v); }
    catch (e) { return d; }
  },
  set: function (k, v) {
    try { localStorage.setItem('bc.' + k, JSON.stringify(v)); } catch (e) {}
  }
};

/* ───── event bus ───── */
BC.bus = (function () {
  var map = {};
  return {
    on: function (ev, fn) { (map[ev] = map[ev] || []).push(fn); return fn; },
    off: function (ev, fn) { map[ev] = (map[ev] || []).filter(function (f) { return f !== fn; }); },
    emit: function (ev, data) {
      (map[ev] || []).slice().forEach(function (f) {
        try { f(data); } catch (e) { console.error('[bus ' + ev + ']', e); }
      });
    }
  };
})();

/* ───── toasts ───── */
BC.toast = function (msg, kind, ms) {
  var host = BC.$('#toasts');
  if (!host) return;
  /* don't repeat the message that is already on screen, and never stack deep */
  var live = Array.prototype.slice.call(host.children);
  if (live.some(function (n) { return n.textContent === msg; })) return;
  while (live.length >= 3) { live.shift().remove(); }
  var t = BC.el('div', 'toast' + (kind ? ' ' + kind : ''), msg);
  host.appendChild(t);
  setTimeout(function () {
    t.style.transition = 'opacity .25s'; t.style.opacity = '0';
    setTimeout(function () { t.remove(); }, 260);
  }, ms || 3600);
};

/* ───── modal ───── */
BC.modal = {
  open: function (html) {
    var m = BC.$('#modal');
    BC.$('#modalBody').innerHTML = html;
    m.hidden = false;
  },
  close: function () { BC.$('#modal').hidden = true; }
};

/* ════════════════════════════════════════════════════════════════
   QR encoder — byte mode, EC level M, versions 1–10.
   Enough for any join URL we produce. No network, no library.
   ════════════════════════════════════════════════════════════════ */
BC.qr = (function () {

  /* GF(256), primitive polynomial 0x11d */
  var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function rsPoly(n) {
    var poly = [1];
    for (var i = 0; i < n; i++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gmul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    var gen = rsPoly(ecLen);
    var res = new Array(ecLen).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      res.shift(); res.push(0);
      if (factor !== 0) for (var j = 0; j < gen.length - 1; j++) res[j] ^= gmul(gen[j + 1], factor);
    }
    return res;
  }

  /* Level-M block structure, versions 1–10.
     [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] */
  var BLOCKS_M = {
    1:  [10, 1, 16, 0, 0],
    2:  [16, 1, 28, 0, 0],
    3:  [26, 1, 44, 0, 0],
    4:  [18, 2, 32, 0, 0],
    5:  [24, 2, 43, 0, 0],
    6:  [16, 4, 27, 0, 0],
    7:  [18, 4, 31, 0, 0],
    8:  [22, 2, 38, 2, 39],
    9:  [22, 3, 36, 2, 37],
    10: [26, 4, 43, 1, 44]
  };
  /* byte-mode character capacity at level M */
  var CAP_M = { 1:14, 2:26, 3:42, 4:62, 5:84, 6:106, 7:122, 8:152, 9:180, 10:213 };
  var ALIGN = {
    1: [], 2: [6,18], 3: [6,22], 4: [6,26], 5: [6,30],
    6: [6,34], 7: [6,22,38], 8: [6,24,42], 9: [6,26,46], 10: [6,28,50]
  };

  function totalData(v) {
    var b = BLOCKS_M[v];
    return b[1] * b[2] + b[3] * b[4];
  }

  function bchFormat(fmt) {
    var d = fmt << 10;
    for (var i = 4; i >= 0; i--) if (d & (1 << (i + 10))) d ^= 0x537 << i;
    return ((fmt << 10) | d) ^ 0x5412;
  }

  function bchVersion(v) {
    var d = v << 12;
    for (var i = 5; i >= 0; i--) if (d & (1 << (i + 12))) d ^= 0x1f25 << i;
    return (v << 12) | d;
  }

  /* returns {size, get(x,y)->0|1} */
  function encode(text) {
    var bytes = [], i;
    var utf8 = unescape(encodeURIComponent(text));
    for (i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i) & 0xff);

    var version = 0;
    for (var v = 1; v <= 10; v++) if (bytes.length <= CAP_M[v]) { version = v; break; }
    if (!version) throw new Error('QR: text too long (' + bytes.length + ' bytes)');

    var ccBits = version < 10 ? 8 : 16;

    /* bit stream */
    var bits = [];
    function put(val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >> k) & 1); }
    put(0x4, 4);                 // byte mode
    put(bytes.length, ccBits);
    for (i = 0; i < bytes.length; i++) put(bytes[i], 8);

    var dataCount = totalData(version), capBits = dataCount * 8;
    for (i = 0; i < 4 && bits.length < capBits; i++) bits.push(0);   // terminator
    while (bits.length % 8) bits.push(0);

    var dataBytes = [];
    for (i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
      dataBytes.push(b);
    }
    var pad = [0xEC, 0x11], p = 0;
    while (dataBytes.length < dataCount) dataBytes.push(pad[p++ & 1]);

    /* split into blocks, compute EC, interleave */
    var spec = BLOCKS_M[version], ecLen = spec[0];
    var blocks = [], pos = 0, n;
    for (n = 0; n < spec[1]; n++) { blocks.push(dataBytes.slice(pos, pos + spec[2])); pos += spec[2]; }
    for (n = 0; n < spec[3]; n++) { blocks.push(dataBytes.slice(pos, pos + spec[4])); pos += spec[4]; }
    var ecBlocks = blocks.map(function (b) { return rsEncode(b, ecLen); });

    var maxData = Math.max.apply(null, blocks.map(function (b) { return b.length; }));
    var finalBytes = [];
    for (i = 0; i < maxData; i++)
      for (n = 0; n < blocks.length; n++)
        if (i < blocks[n].length) finalBytes.push(blocks[n][i]);
    for (i = 0; i < ecLen; i++)
      for (n = 0; n < ecBlocks.length; n++) finalBytes.push(ecBlocks[n][i]);

    /* matrix */
    var size = version * 4 + 17;
    var mod = [], fn = [];
    for (i = 0; i < size; i++) { mod.push(new Array(size).fill(0)); fn.push(new Array(size).fill(0)); }

    function setFn(x, y, val) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      mod[y][x] = val ? 1 : 0; fn[y][x] = 1;
    }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var xx = cx + dx, yy = cy + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        setFn(xx, yy, d !== 2 && d <= 3);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);

    for (i = 8; i < size - 8; i++) {           // timing
      setFn(i, 6, i % 2 === 0);
      setFn(6, i, i % 2 === 0);
    }

    var ac = ALIGN[version];                    // alignment
    for (var a = 0; a < ac.length; a++) for (var b2 = 0; b2 < ac.length; b2++) {
      var cx = ac[a], cy = ac[b2];
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++)
        setFn(cx + dx2, cy + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
    }

    setFn(8, size - 8, 1);                      // dark module

    for (i = 0; i <= 8; i++) {                  // reserve format areas
      if (i !== 6) { setFn(i, 8, 0); setFn(8, i, 0); }
    }
    for (i = 0; i < 8; i++) { setFn(size - 1 - i, 8, 0); setFn(8, size - 1 - i, 0); }

    if (version >= 7) {                         // version info
      var vi = bchVersion(version);
      for (i = 0; i < 18; i++) {
        var bit = (vi >> i) & 1, r = Math.floor(i / 3), c = i % 3;
        setFn(r, size - 11 + c, bit);
        setFn(size - 11 + c, r, bit);
      }
    }

    /* place data, zigzag from bottom-right */
    var bitIdx = 0, total = finalBytes.length * 8;
    function dataBit(k) { return k < total ? (finalBytes[k >> 3] >> (7 - (k & 7))) & 1 : 0; }

    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;               // skip vertical timing column
      for (var vert = 0; vert < size; vert++) {
        for (var cc = 0; cc < 2; cc++) {
          var x = right - cc;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (fn[y][x]) continue;
          mod[y][x] = dataBit(bitIdx++);
        }
      }
    }

    /* masks */
    function maskFn(m, x, y) {
      switch (m) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
        case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
        case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
        case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      }
    }

    function applyMask(grid, m) {
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++)
        if (!fn[y][x] && maskFn(m, x, y)) grid[y][x] ^= 1;
    }

    function putFormat(grid, m) {
      var f = bchFormat((0 << 3) | m);          // 00 = level M
      var i2;
      // copy 1 — around the top-left finder. bit14 is the MSB.
      for (i2 = 0; i2 <= 5; i2++) grid[8][i2] = (f >> (14 - i2)) & 1;  // (8,0..5)   = b14..b9
      grid[8][7] = (f >> 8) & 1;                                        // (8,7)      = b8
      grid[8][8] = (f >> 7) & 1;                                        // (8,8)      = b7
      grid[7][8] = (f >> 6) & 1;                                        // (7,8)      = b6
      for (i2 = 0; i2 <= 5; i2++) grid[i2][8] = (f >> i2) & 1;          // (5..0,8)   = b5..b0
      // copy 2 — split below the top-right and right of the bottom-left finder
      for (i2 = 0; i2 <= 6; i2++) grid[size - 1 - i2][8] = (f >> (14 - i2)) & 1; // b14..b8
      for (i2 = 0; i2 <= 7; i2++) grid[8][size - 8 + i2] = (f >> (7 - i2)) & 1;  // b7..b0
      grid[size - 8][8] = 1;                    // dark module
    }

    function penalty(grid) {
      var score = 0, x, y, run, i2, dark = 0;
      // rule 1 — runs of 5+
      for (y = 0; y < size; y++) {
        run = 1;
        for (x = 1; x < size; x++) {
          if (grid[y][x] === grid[y][x - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
          else run = 1;
        }
      }
      for (x = 0; x < size; x++) {
        run = 1;
        for (y = 1; y < size; y++) {
          if (grid[y][x] === grid[y - 1][x]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
          else run = 1;
        }
      }
      // rule 2 — 2x2 blocks
      for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) {
        var v0 = grid[y][x];
        if (v0 === grid[y][x + 1] && v0 === grid[y + 1][x] && v0 === grid[y + 1][x + 1]) score += 3;
      }
      // rule 3 — finder-like patterns
      var pat1 = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
      function match(arr, pat) {
        for (var k = 0; k < 11; k++) if (arr[k] !== pat[k]) return false;
        return true;
      }
      for (y = 0; y < size; y++) for (x = 0; x <= size - 11; x++) {
        var row = [];
        for (i2 = 0; i2 < 11; i2++) row.push(grid[y][x + i2]);
        if (match(row, pat1) || match(row, pat2)) score += 40;
      }
      for (x = 0; x < size; x++) for (y = 0; y <= size - 11; y++) {
        var col = [];
        for (i2 = 0; i2 < 11; i2++) col.push(grid[y + i2][x]);
        if (match(col, pat1) || match(col, pat2)) score += 40;
      }
      // rule 4 — dark/light balance
      for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (grid[y][x]) dark++;
      var pct = dark * 100 / (size * size);
      score += Math.floor(Math.abs(pct - 50) / 5) * 10;
      return score;
    }

    var best = null, bestScore = Infinity;
    for (var m = 0; m < 8; m++) {
      var g = mod.map(function (r) { return r.slice(); });
      applyMask(g, m);
      putFormat(g, m);
      var s = penalty(g);
      if (s < bestScore) { bestScore = s; best = g; }
    }

    return { size: size, grid: best, version: version };
  }

  /* render to an <svg> string, quiet zone 4 modules */
  function svg(text, px) {
    var q = encode(text), n = q.size, Q = 4, total = n + Q * 2;
    var d = '';
    for (var y = 0; y < n; y++) {
      var x = 0;
      while (x < n) {
        if (q.grid[y][x]) {
          var w = 1;
          while (x + w < n && q.grid[y][x + w]) w++;
          d += 'M' + (x + Q) + ' ' + (y + Q) + 'h' + w + 'v1h-' + w + 'z';
          x += w;
        } else x++;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" ' +
      'width="' + (px || 188) + '" height="' + (px || 188) + '" shape-rendering="crispEdges">' +
      '<rect width="' + total + '" height="' + total + '" fill="#fff"/>' +
      '<path d="' + d + '" fill="#000"/></svg>';
  }

  return { encode: encode, svg: svg };
})();
