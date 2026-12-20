/* map.js — a small slippy map and the drive-time arithmetic.

   Written here rather than pulled in as a library so the trainer stays a
   folder of plain files with nothing to install. Tiles come from
   OpenStreetMap (streets) and Esri World Imagery (aerial); drive times come
   from the public OSRM routing service. None of them needs an account or a
   key. If any of them cannot be reached the trainer falls back to
   straight-line estimates and says so — the drill never depends on the map. */
(function (BC) {

  var TILE = 256;
  var LAYERS = {
    street: { url: function (z, x, y) { return 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png'; },
              max: 19, credit: '© OpenStreetMap contributors' },
    aerial: { url: function (z, x, y) {
                return 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' +
                       z + '/' + y + '/' + x; },
              max: 19, credit: 'Imagery © Esri, Maxar, Earthstar Geographics' }
  };

  function px(lat, lon, z) {
    var n = TILE * Math.pow(2, z), s = Math.sin(lat * Math.PI / 180);
    return { x: (lon + 180) / 360 * n,
             y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
  }
  function ll(x, y, z) {
    var n = TILE * Math.pow(2, z);
    var lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
    return { lat: lat, lon: x / n * 360 - 180 };
  }

  /* new BC.Map(hostElement, { layer, lat, lon, zoom, interactive, onClick }) */
  function Map(host, o) {
    o = o || {};
    this.host = host;
    this.layer = o.layer || 'street';
    this.z = o.zoom || 11;
    this.lat = o.lat; this.lon = o.lon;
    this.interactive = o.interactive !== false;
    this.onClick = o.onClick || null;
    this.markers = []; this.line = null;
    host.classList.add('bcmap');
    host.innerHTML = '<div class="bm-tiles"></div><svg class="bm-svg"></svg>' +
      '<div class="bm-marks"></div><div class="bm-credit"></div>' +
      (this.interactive ? '<div class="bm-zoom"><button type="button" data-z="1">+</button>' +
        '<button type="button" data-z="-1">−</button></div>' : '');
    this.tiles = host.querySelector('.bm-tiles');
    this.svg = host.querySelector('.bm-svg');
    this.marks = host.querySelector('.bm-marks');
    this.cache = {};
    if (this.interactive) this.wire();
    this.draw();
  }

  Map.prototype.size = function () {
    return { w: this.host.clientWidth || 300, h: this.host.clientHeight || 200 };
  };

  Map.prototype.setLayer = function (name) { this.layer = name; this.cache = {}; this.tiles.innerHTML = ''; this.draw(); };
  Map.prototype.setView = function (lat, lon, z) {
    this.lat = lat; this.lon = lon;
    if (z != null) this.z = Math.max(3, Math.min(LAYERS[this.layer].max, z));
    this.draw();
  };

  /* Zoom and centre so every [lat, lon] point is in view. */
  Map.prototype.fit = function (pts, pad) {
    pts = (pts || []).filter(function (p) { return p && p[0] != null; });
    if (!pts.length) return;
    var s = this.size(), z, a, b;
    pad = pad == null ? 40 : pad;
    var la = pts.map(function (p) { return p[0]; }), lo = pts.map(function (p) { return p[1]; });
    var n = Math.max.apply(null, la), so = Math.min.apply(null, la);
    var e = Math.max.apply(null, lo), w = Math.min.apply(null, lo);
    for (z = 17; z > 3; z--) {
      a = px(n, w, z); b = px(so, e, z);
      if (b.x - a.x <= s.w - pad * 2 && b.y - a.y <= s.h - pad * 2) break;
    }
    this.setView((n + so) / 2, (e + w) / 2, z);
  };

  Map.prototype.draw = function () {
    if (this.lat == null) return;
    var s = this.size(), z = this.z, c = px(this.lat, this.lon, z), L = LAYERS[this.layer];
    var x0 = c.x - s.w / 2, y0 = c.y - s.h / 2, n = Math.pow(2, z), keep = {}, self = this;
    this.origin = { x: x0, y: y0 };
    for (var tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + s.w) / TILE); tx++) {
      for (var ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + s.h) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        var wx = ((tx % n) + n) % n, key = z + '/' + wx + '/' + ty + '/' + tx;
        keep[key] = true;
        var im = this.cache[key];
        if (!im) {
          im = new Image(); im.draggable = false; im.alt = '';
          im.src = L.url(z, wx, ty);
          this.cache[key] = im; this.tiles.appendChild(im);
        }
        im.style.transform = 'translate(' + Math.round(tx * TILE - x0) + 'px,' +
                             Math.round(ty * TILE - y0) + 'px)';
      }
    }
    Object.keys(this.cache).forEach(function (k) {
      if (!keep[k]) { self.tiles.removeChild(self.cache[k]); delete self.cache[k]; }
    });
    this.host.querySelector('.bm-credit').textContent = L.credit;
    this.place();
  };

  Map.prototype.at = function (lat, lon) {
    var p = px(lat, lon, this.z);
    return { x: p.x - this.origin.x, y: p.y - this.origin.y };
  };

  Map.prototype.place = function () {
    var self = this;
    this.marks.innerHTML = '';
    this.markers.forEach(function (m) {
      if (m.lat == null) return;
      var p = self.at(m.lat, m.lon);
      var d = document.createElement('div');
      d.className = 'bm-mark ' + (m.cls || '');
      d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
      d.textContent = m.text || '';
      if (m.title) d.title = m.title;
      self.marks.appendChild(d);
    });
    var s = this.size();
    this.svg.setAttribute('viewBox', '0 0 ' + s.w + ' ' + s.h);
    this.svg.innerHTML = '';
    (this.lines || []).forEach(function (ln) {
      if (!ln.pts || ln.pts.length < 2) return;
      var el = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      el.setAttribute('points', ln.pts.map(function (q) {
        var p = self.at(q[0], q[1]); return p.x.toFixed(1) + ',' + p.y.toFixed(1);
      }).join(' '));
      el.setAttribute('class', 'bm-line ' + (ln.cls || ''));
      self.svg.appendChild(el);
    });
  };

  Map.prototype.setMarkers = function (list) { this.markers = list || []; if (this.origin) this.place(); };
  Map.prototype.setLines = function (list) { this.lines = list || []; if (this.origin) this.place(); };

  Map.prototype.wire = function () {
    var self = this, h = this.host, drag = null, moved = 0;
    h.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.bm-zoom')) return;
      drag = { x: e.clientX, y: e.clientY, c: px(self.lat, self.lon, self.z) };
      moved = 0;
      try { h.setPointerCapture(e.pointerId); } catch (x) {}
    });
    h.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      var p = ll(drag.c.x - dx, drag.c.y - dy, self.z);
      self.lat = p.lat; self.lon = p.lon; self.draw();
    });
    h.addEventListener('pointerup', function (e) {
      if (drag && moved < 6 && self.onClick && !e.target.closest('.bm-zoom')) {
        var r = h.getBoundingClientRect();
        var p = ll(self.origin.x + e.clientX - r.left, self.origin.y + e.clientY - r.top, self.z);
        self.onClick(p.lat, p.lon);
      }
      drag = null;
    });
    h.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.setView(self.lat, self.lon, self.z + (e.deltaY < 0 ? 1 : -1));
    }, { passive: false });
    h.querySelectorAll('.bm-zoom button').forEach(function (b) {
      b.onclick = function () { self.setView(self.lat, self.lon, self.z + (+b.dataset.z)); };
    });
  };

  BC.Map = Map;

  /* ── distance and drive time ─────────────────────────────────────── */
  var Geo = {};

  Geo.km = function (a, b) {
    var R = 6371, r = Math.PI / 180;
    var dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  };

  /* No routing service: roads are about 1.4 times the straight line, at an
     average of 55 km/h. Good enough to put stations in the right order. */
  Geo.guess = function (a, b) { return Math.round(Geo.km(a, b) * 1.4 / 55 * 3600); };

  function getJson(url, ms) {
    return new Promise(function (res, rej) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; rej(new Error('timeout')); } }, ms || 9000);
      fetch(url).then(function (r) { return r.json(); }).then(function (j) {
        if (!done) { done = true; clearTimeout(t); res(j); }
      }).catch(function (e) { if (!done) { done = true; clearTimeout(t); rej(e); } });
    });
  }

  /* Seconds from each station to the pin. Resolves { secs: [...], live: bool }. */
  Geo.driveTimes = function (pin, stations) {
    var fallback = function () {
      return { live: false, secs: stations.map(function (s) { return Geo.guess([s.lat, s.lon], pin); }) };
    };
    if (!stations.length || typeof fetch !== 'function') return Promise.resolve(fallback());
    var coords = [pin[1].toFixed(5) + ',' + pin[0].toFixed(5)].concat(stations.map(function (s) {
      return s.lon.toFixed(5) + ',' + s.lat.toFixed(5);
    })).join(';');
    return getJson('https://router.project-osrm.org/table/v1/driving/' + coords +
                   '?destinations=0&annotations=duration').then(function (j) {
      if (!j || j.code !== 'Ok' || !j.durations) return fallback();
      return { live: true, secs: stations.map(function (s, i) {
        var v = j.durations[i + 1] && j.durations[i + 1][0];
        return v == null ? Geo.guess([s.lat, s.lon], pin) : Math.round(v);
      }) };
    }).catch(fallback);
  };

  /* The road a unit takes, thinned to a few dozen points so it is cheap to
     send to a phone. Resolves [[lat, lon], …] or a straight line. */
  Geo.route = function (from, to) {
    var straight = [from, to];
    if (typeof fetch !== 'function') return Promise.resolve(straight);
    return getJson('https://router.project-osrm.org/route/v1/driving/' +
        from[1].toFixed(5) + ',' + from[0].toFixed(5) + ';' + to[1].toFixed(5) + ',' + to[0].toFixed(5) +
        '?overview=simplified&geometries=geojson').then(function (j) {
      var g = j && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates;
      if (!g || g.length < 2) return straight;
      var step = Math.max(1, Math.ceil(g.length / 48)), out = [];
      for (var i = 0; i < g.length; i += step) out.push([+g[i][1].toFixed(5), +g[i][0].toFixed(5)]);
      var last = g[g.length - 1];
      out.push([+last[1].toFixed(5), +last[0].toFixed(5)]);
      return out;
    }).catch(function () { return straight; });
  };

  /* Stations with a map position, nearest first by straight line. */
  Geo.nearest = function (pin, n) {
    var list = (BC.AGENCY ? BC.AGENCY.stations : []).filter(function (s) { return s.lat != null; });
    list = list.map(function (s) { return { s: s, km: Geo.km([s.lat, s.lon], pin) }; });
    list.sort(function (a, b) { return a.km - b.km; });
    return list.slice(0, n || 10).map(function (x) { return x.s; });
  };

  /* The unit names an instructor has typed for stations the pack left blank.
     Kept on this device so they only have to be entered once. */
  Geo.unitsFor = function (st) {
    var edits = BC.store.get('stationUnits', {}) || {};
    if (edits[st.id]) return [{ label: edits[st.id], type: 'engine', ok: true, typed: true }];
    return st.units || [];
  };
  Geo.setUnit = function (stId, label) {
    var edits = BC.store.get('stationUnits', {}) || {};
    if (label) edits[stId] = label; else delete edits[stId];
    BC.store.set('stationUnits', edits);
  };

  BC.Geo = Geo;

})(window.BC);
