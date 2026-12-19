/* firefx.js — live smoke and flame painted over the still photograph.
   The photo gives you a real building; this gives you conditions that
   change while you stand there deciding. Intensity follows the engine,
   so the scene genuinely gets worse if nobody puts water on it. */
(function (BC) {

  function rnd(a, b) { return a + Math.random() * (b - a); }

  var FX = {
    cv: null, ctx: null, raf: null,
    parts: [], zones: [], intensity: 0, last: 0, w: 0, h: 0,
    reduced: false, running: false,

    init: function (canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      try {
        this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch (e) { this.reduced = false; }
      var self = this;
      window.addEventListener('resize', function () { self.size(); });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) self.stop(); else if (self.zones.length) self.start();
      });
    },

    size: function () {
      if (!this.cv) return;
      var r = this.cv.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = Math.max(1, Math.round(r.width));
      this.h = Math.max(1, Math.round(r.height));
      this.cv.width = this.w * dpr;
      this.cv.height = this.h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },

    /* zones are in normalised image coords: {x,y,r,kind} with 0..1 */
    set: function (zones, intensity) {
      this.zones = zones || [];
      this.intensity = BC.clamp(intensity || 0, 0, 5);
      this.size();
      if (!this.zones.length || this.intensity <= 0) { this.stop(); this.clear(); }
      else this.start();
    },

    /* cheap per-second update — conditions change, zones do not */
    setIntensity: function (intensity) {
      var n = BC.clamp(intensity || 0, 0, 5);
      if (n === this.intensity) return;
      this.intensity = n;
      if (!this.zones.length || n <= 0) {
        if (!this.parts.length) { this.stop(); this.clear(); }
      } else this.start();
    },

    clear: function () { if (this.ctx) this.ctx.clearRect(0, 0, this.w, this.h); },

    start: function () {
      if (this.running) return;
      this.running = true;
      this.last = performance.now();
      var self = this;
      var loop = function (t) {
        if (!self.running) return;
        var dt = Math.min(0.05, (t - self.last) / 1000);
        self.last = t;
        self.step(dt);
        self.draw();
        self.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    },

    stop: function () {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = null;
    },

    spawn: function () {
      var self = this, I = this.intensity;
      if (I <= 0) return;                   // knocked down — let it die out
      this.zones.forEach(function (z) {
        var px = z.x * self.w, py = z.y * self.h, pr = (z.r || 0.08) * self.w;

        if (z.kind !== 'smoke' && I >= 2.5) {
          /* flame tongues */
          for (var i = 0; i < (I >= 4 ? 2 : 1); i++) {
            self.parts.push({
              t: 'f', x: px + rnd(-pr, pr) * 0.6, y: py + rnd(-pr, pr) * 0.35,
              vx: rnd(-6, 6), vy: rnd(-70, -36) * (0.6 + I * 0.12),
              r: rnd(8, 20) * (0.7 + I * 0.1), life: 0, max: rnd(0.35, 0.75)
            });
          }
          /* embers */
          if (I >= 3.5 && Math.random() < 0.5) {
            self.parts.push({
              t: 'e', x: px + rnd(-pr, pr), y: py + rnd(-pr * 0.4, pr * 0.4),
              vx: rnd(-22, 22), vy: rnd(-130, -70), r: rnd(0.8, 2.1),
              life: 0, max: rnd(0.8, 1.9)
            });
          }
        }

        /* smoke — always, heavier and darker as it gets worse */
        var n = I >= 4 ? 3 : I >= 3 ? 2 : 1;
        for (var k = 0; k < n; k++) {
          var dark = BC.clamp(0.18 + I * 0.16, 0.15, 0.86);
          self.parts.push({
            t: 's', x: px + rnd(-pr, pr) * 0.9, y: py + rnd(-pr, pr) * 0.5,
            vx: rnd(-10, 16) + (z.drift || 0), vy: rnd(-46, -20) * (0.55 + I * 0.14),
            r: rnd(16, 40) * (0.8 + I * 0.14), grow: rnd(16, 34),
            life: 0, max: rnd(2.1, 4.4), dark: dark
          });
        }
      });
    },

    step: function (dt) {
      if (this.reduced) { this.parts = []; return; }
      this.acc = (this.acc || 0) + dt;
      var every = 0.085;
      while (this.acc >= every) { this.acc -= every; this.spawn(); }

      var keep = [];
      for (var i = 0; i < this.parts.length; i++) {
        var p = this.parts[i];
        p.life += dt;
        if (p.life >= p.max) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.t === 's') {
          p.r += p.grow * dt;
          p.vx += Math.sin((p.life + p.x) * 1.4) * 5 * dt;
          p.vy *= 0.994;
        } else if (p.t === 'f') {
          p.vy *= 0.95; p.r *= 0.985;
        } else {
          p.vy += 22 * dt; p.vx *= 0.99;
        }
        keep.push(p);
      }
      /* hard cap so a phone stays smooth */
      this.parts = keep.length > 220 ? keep.slice(keep.length - 220) : keep;
    },

    draw: function () {
      var c = this.ctx;
      if (!c) return;
      c.clearRect(0, 0, this.w, this.h);
      if (this.reduced) return;

      /* smoke first, normal blending */
      c.globalCompositeOperation = 'source-over';
      for (var i = 0; i < this.parts.length; i++) {
        var p = this.parts[i];
        if (p.t !== 's') continue;
        var f = p.life / p.max;
        var a = Math.sin(Math.PI * Math.min(1, f * 1.15)) * 0.42;
        if (a <= 0.004) continue;
        var g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        var v = Math.round(255 * (1 - p.dark));
        g.addColorStop(0, 'rgba(' + v + ',' + v + ',' + (v + 6) + ',' + a.toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + v + ',' + v + ',' + (v + 6) + ',0)');
        c.fillStyle = g;
        c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.2832); c.fill();
      }

      /* flame and embers add light */
      c.globalCompositeOperation = 'lighter';
      for (var j = 0; j < this.parts.length; j++) {
        var q = this.parts[j];
        if (q.t === 's') continue;
        var ff = q.life / q.max, aa = (1 - ff);
        if (q.t === 'f') {
          var gg = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r);
          gg.addColorStop(0, 'rgba(255,236,160,' + (aa * 0.75).toFixed(3) + ')');
          gg.addColorStop(0.45, 'rgba(255,146,46,' + (aa * 0.5).toFixed(3) + ')');
          gg.addColorStop(1, 'rgba(226,60,20,0)');
          c.fillStyle = gg;
          c.beginPath(); c.arc(q.x, q.y, q.r, 0, 6.2832); c.fill();
        } else {
          c.fillStyle = 'rgba(255,190,96,' + (aa * 0.9).toFixed(3) + ')';
          c.beginPath(); c.arc(q.x, q.y, q.r, 0, 6.2832); c.fill();
        }
      }
      c.globalCompositeOperation = 'source-over';
    },

    /* if a view has no hand-placed zones, put them where the problem is */
    defaultZones: function (scn, side) {
      var loc = (scn.truth && scn.truth.problemLocation) || '';
      var onThisSide =
        (side === 'A') ||
        (side === 'D' && loc.indexOf('Delta') >= 0) ||
        (side === 'B' && loc.indexOf('Bravo') >= 0) ||
        (side === 'C' && loc.indexOf('Charlie') >= 0);
      if (!onThisSide) return [{ x: 0.5, y: 0.42, r: 0.1, kind: 'smoke', drift: 6 }];
      var x = loc.indexOf('Delta') >= 0 ? 0.68 : loc.indexOf('Bravo') >= 0 ? 0.3 : 0.5;
      return [
        { x: x, y: 0.52, r: 0.1 },
        { x: x + 0.03, y: 0.33, r: 0.08, kind: 'smoke', drift: 10 }
      ];
    }
  };

  BC.FX = FX;

})(window.BC);
