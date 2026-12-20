/* board.js — the 2-D site plan. Units move themselves onto it as orders
   are confirmed, so the proctor can see at a glance whether the positions
   match the conditions. That line is printed in red on the chief's board
   and it is the whole point of this panel. */
(function (BC) {

  var NS = 'http://www.w3.org/2000/svg';
  var OBJ_COLOR = { 'F/C': '#ef4444', 'P/S': '#22d3ee', 'W/S': '#2f6df6',
                    'L/C': '#f59e0b', 'O/D': '#a78bfa' };

  function mk(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  var Board = {
    svg: null,
    init: function (svgEl) { this.svg = svgEl; },

    regionFor: function (scn, id) {
      var p = scn.plan, h = p.house;
      if (id === 'garage' && p.garage) return p.garage;
      if (id === 'exposure' && p.exposure) return p.exposure;
      if (id === 'floor2')   return { x: h.x, y: h.y, w: h.w, h: h.h * 0.45 };
      if (id === 'attic')    return { x: h.x - 4, y: h.y - 5, w: h.w + 8, h: 14 };
      if (id === 'bedroom')  return { x: h.x, y: h.y, w: h.w * 0.32, h: h.h };
      if (id === 'origin')   return { x: h.x + h.w * 0.25, y: h.y, w: h.w * 0.3, h: h.h };
      if (id === 'hallway')  return { x: h.x + h.w * 0.3, y: h.y + h.h * 0.3,
                                      w: h.w * 0.45, h: h.h * 0.4 };
      return h;   /* interior and anything else */
    },

    render: function (eng) {
      if (!this.svg) return;
      var scn = eng.scn, p = scn.plan, svg = this.svg;
      while (svg.firstChild) svg.removeChild(svg.firstChild);

      var defs = mk('defs', {}, svg);
      var g = mk('radialGradient', { id: 'fireGlow' }, defs);
      mk('stop', { offset: '0%',   'stop-color': '#ff9a3c', 'stop-opacity': '.85' }, g);
      mk('stop', { offset: '60%',  'stop-color': '#ef4444', 'stop-opacity': '.35' }, g);
      mk('stop', { offset: '100%', 'stop-color': '#ef4444', 'stop-opacity': '0' }, g);

      /* ground + street */
      mk('rect', { x: 0, y: 0, width: 400, height: 320, fill: '#0d1424' }, svg);
      if (p.street) {
        mk('rect', { x: 0, y: p.street.y, width: 400, height: 320 - p.street.y,
                     fill: '#1a2237' }, svg);
        mk('line', { x1: 0, y1: p.street.y + 17, x2: 400, y2: p.street.y + 17,
                     stroke: '#55627e', 'stroke-width': 1.5,
                     'stroke-dasharray': '14 11' }, svg);
      }

      /* exposure building */
      if (p.exposure) {
        mk('rect', { x: p.exposure.x, y: p.exposure.y, width: p.exposure.w,
                     height: p.exposure.h, rx: 3, fill: '#1b2338',
                     stroke: '#3a4766', 'stroke-width': 1.5 }, svg);
        var et = mk('text', { x: p.exposure.x + p.exposure.w / 2, y: p.exposure.y + p.exposure.h / 2 + 4,
                     'text-anchor': 'middle', fill: '#6f7f9e', 'font-size': 9,
                     'font-family': 'sans-serif', 'letter-spacing': 1 }, svg);
        et.textContent = p.exposure.label || 'EXPOSURE';
      }

      /* pool / yard features */
      if (p.pool) {
        mk('rect', { x: p.pool.x, y: p.pool.y, width: p.pool.w, height: p.pool.h, rx: 6,
                     fill: '#10263a', stroke: '#2b4a6b', 'stroke-width': 1,
                     'stroke-dasharray': '4 3' }, svg);
      }
      if (p.driveway) {
        mk('rect', { x: p.driveway.x, y: p.driveway.y, width: p.driveway.w,
                     height: p.driveway.h, fill: '#19233a' }, svg);
      }

      /* structure */
      var h = p.house;
      mk('rect', { x: h.x, y: h.y, width: h.w, height: h.h, rx: 2,
                   fill: '#223049', stroke: '#4a5c80', 'stroke-width': 2 }, svg);
      if (p.garage) {
        mk('rect', { x: p.garage.x, y: p.garage.y, width: p.garage.w, height: p.garage.h,
                     fill: '#1c2840', stroke: '#4a5c80', 'stroke-width': 1.2 }, svg);
        var gt = mk('text', { x: p.garage.x + p.garage.w / 2, y: p.garage.y + p.garage.h / 2 + 3,
                     'text-anchor': 'middle', fill: '#7b8aa8', 'font-size': 8,
                     'font-family': 'sans-serif' }, svg);
        gt.textContent = p.garage.label || 'GAR';
      }

      /* fire by compartment */
      var self = this;
      Object.keys(eng.fire.comps).forEach(function (id) {
        var c = eng.fire.comps[id];
        if (c.level <= 0) return;
        var r = self.regionFor(scn, id);
        var op = Math.min(0.72, 0.13 * c.level);
        var col = c.level >= 4 ? '#ff6b35' : c.level >= 3 ? '#ef4444' : '#8b5cf6';
        mk('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 2,
                     fill: col, opacity: op }, svg);
        if (c.level >= 3) {
          mk('ellipse', { cx: r.x + r.w / 2, cy: r.y + r.h / 2,
                          rx: r.w * 0.75, ry: r.h * 0.85, fill: 'url(#fireGlow)' }, svg);
        }
      });

      /* fence / obstruction */
      if (p.fence) {
        mk('line', { x1: p.fence.x1, y1: p.fence.y1, x2: p.fence.x2, y2: p.fence.y2,
                     stroke: '#f59e0b', 'stroke-width': 2, 'stroke-dasharray': '3 3' }, svg);
        var ft = mk('text', { x: p.fence.x1 - 4, y: (p.fence.y1 + p.fence.y2) / 2,
                     'text-anchor': 'end', fill: '#f59e0b', 'font-size': 7.5,
                     'font-family': 'sans-serif' }, svg);
        ft.textContent = p.fence.label || 'blocked';
      }

      /* hydrant */
      if (p.hydrant) {
        mk('circle', { cx: p.hydrant.x, cy: p.hydrant.y, r: 4, fill: '#2f6df6',
                       stroke: '#8fb4ff', 'stroke-width': 1 }, svg);
        var ht = mk('text', { x: p.hydrant.x, y: p.hydrant.y + 13, 'text-anchor': 'middle',
                     fill: '#8fb4ff', 'font-size': 7, 'font-family': 'sans-serif' }, svg);
        ht.textContent = 'HYD';
      }

      /* side letters */
      var cx = h.x + h.w / 2, cy = h.y + h.h / 2;
      var sides = [
        { t: 'A', x: cx,          y: h.y + h.h + 20 },
        { t: 'B', x: h.x - 17,    y: cy + 4 },
        { t: 'C', x: cx,          y: h.y - 13 },
        { t: 'D', x: h.x + h.w + 17, y: cy + 4 }
      ];
      sides.forEach(function (s) {
        var t = mk('text', { x: s.x, y: s.y, 'text-anchor': 'middle', fill: '#64748b',
                     'font-size': 13, 'font-weight': 'bold', 'font-family': 'sans-serif' }, svg);
        t.textContent = s.t;
      });

      /* victims still inside */
      Object.keys(eng.victims).forEach(function (vid) {
        var v = eng.victims[vid];
        if (v.status === 'removed') return;
        var def = scn.victims.filter(function (d) { return d.id === vid; })[0];
        if (!def) return;
        var r = self.regionFor(scn, def.compartment);
        var vx = r.x + r.w * 0.5, vy = r.y + r.h * 0.5;
        var col = v.status === 'deceased' ? '#64748b'
                : v.status === 'located' ? '#22c55e' : '#fbbf24';
        mk('circle', { cx: vx, cy: vy, r: 6.5, fill: 'none', stroke: col,
                       'stroke-width': 2,
                       'stroke-dasharray': v.status === 'inside' ? '3 2' : '' }, svg);
        var vt = mk('text', { x: vx, y: vy + 3.2, 'text-anchor': 'middle', fill: col,
                     'font-size': 8, 'font-weight': 'bold',
                     'font-family': 'sans-serif' }, svg);
        vt.textContent = v.status === 'deceased' ? '✕' : 'V';
      });

      /* units */
      Object.keys(eng.units).forEach(function (id) {
        var u = eng.units[id];
        if (u.status === 'responding' || !u.spot) return;
        var col = u.assignment ? (OBJ_COLOR[u.assignment.objective] || '#94a3b8') : '#64748b';
        var grp = mk('g', {}, svg);
        if (u.status === 'working') {
          mk('circle', { cx: u.spot.x, cy: u.spot.y, r: 12, fill: col, opacity: .16 }, grp);
        }
        mk('circle', { cx: u.spot.x, cy: u.spot.y, r: 7.5, fill: col,
                       stroke: '#0b1220', 'stroke-width': 1.6 }, grp);
        var lab = mk('text', { x: u.spot.x, y: u.spot.y - 11, 'text-anchor': 'middle',
                      fill: '#dbe5f7', 'font-size': 8.5, 'font-weight': 'bold',
                      'font-family': 'sans-serif' }, grp);
        lab.textContent = (BC.BIND && BC.BIND[u.id]) ? u.label : u.id;
        if (u.status === 'recycle' || u.status === 'rehab') {
          var rc = mk('text', { x: u.spot.x, y: u.spot.y + 3, 'text-anchor': 'middle',
                       fill: '#fde68a', 'font-size': 6, 'font-weight': 'bold',
                       'font-family': 'sans-serif' }, grp);
          rc.textContent = u.status === 'rehab' ? 'RH' : 'AIR';
        }
        if (u.assignment) {
          var ob = mk('text', { x: u.spot.x, y: u.spot.y + 3, 'text-anchor': 'middle',
                       fill: '#0b1220', 'font-size': 6.4, 'font-weight': 'bold',
                       'font-family': 'sans-serif' }, grp);
          ob.textContent = u.assignment.objective.replace('/', '');
        }
        if (u.seatBy) {
          var who = mk('text', { x: u.spot.x, y: u.spot.y + 18, 'text-anchor': 'middle',
                       fill: '#8ea3c4', 'font-size': 7, 'font-family': 'sans-serif' }, grp);
          who.textContent = u.seatBy;
        }
      });
    }
  };

  BC.Board = Board;

})(window.BC);
