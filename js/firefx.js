/* firefx.js — live fire conditions painted over the still photograph.

   Design notes, because the obvious implementation looks wrong:

   A working fire reads as SMOKE first. Flame is a small, bright, *attached*
   thing at the opening; what fills the frame is a dirty column that actually
   hides the building behind it. The first version of this file had that
   backwards — small translucent puffs plus bright particles flying off into
   the yard, which reads as glitter over a photo, not as a fire.

   So:
     - smoke is few, large, opaque, irregular, and it occludes;
     - flame stays inside the opening and flickers rather than flying;
     - embers are rare and dim, and only once it is genuinely ripping;
     - the whole frame degrades — haze in the air, soot above the openings —
       so the surroundings stop looking untouched while the house is lost.

   Particles are pre-rendered sprites rather than per-frame gradients, so we
   can afford big soft smoke on a phone. */
(function (BC) {

  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* Smoke greys: sooty at the seat, cooling to grey as it entrains air. */
  var GREYS = [
    [34, 31, 28], [68, 64, 60], [108, 105, 101], [148, 146, 143], [186, 185, 182]
  ];

  var FX = {
    cv: null, ctx: null, raf: null,
    parts: [], zones: [], intensity: 0, last: 0, w: 0, h: 0,
    reduced: false, running: false, acc: 0, wind: 10,
    /* 1 = the canvas is the only source of smoke. Lower it when the photo
       already has smoke, soot and haze baked into it. */
    damp: 1,
    smoke: null, built: false,

    init: function (canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      try {
        this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch (e) { this.reduced = false; }
      var self = this;
      window.addEventListener('resize', function () { self.size(); });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) self.stop();
        else if (self.zones.length) self.start();
      });
    },

    /* ── sprites ───────────────────────────────────────────────────────── */

    /* A soft blob built from several offset lobes, so the silhouette is
       irregular. One radial gradient alone looks like a ball of cotton. */
    blob: function (size, r, g, b, peak) {
      var c = document.createElement('canvas');
      c.width = c.height = size;
      var x = c.getContext('2d'), i;
      for (i = 0; i < 6; i++) {
        var cx = size / 2 + rnd(-1, 1) * size * 0.15;
        var cy = size / 2 + rnd(-1, 1) * size * 0.15;
        var rr = size * rnd(0.26, 0.44);
        var gr = x.createRadialGradient(cx, cy, 0, cx, cy, rr);
        gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',' + peak + ')');
        gr.addColorStop(0.55, 'rgba(' + r + ',' + g + ',' + b + ',' + (peak * 0.45) + ')');
        gr.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
        x.fillStyle = gr;
        x.beginPath(); x.arc(cx, cy, rr, 0, 6.2832); x.fill();
      }
      return c;
    },

    build: function () {
      if (this.built) return;
      this.smoke = [];
      for (var g = 0; g < GREYS.length; g++) {
        var set = [];
        for (var v = 0; v < 3; v++) {          /* 3 shapes per grey, for variety */
          set.push(this.blob(128, GREYS[g][0], GREYS[g][1], GREYS[g][2], 0.34));
        }
        this.smoke.push(set);
      }
      this.built = true;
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

    /* zones are in normalised image coords: {x,y,r,kind,drift} with 0..1 */
    set: function (zones, intensity) {
      this.zones = (zones || []).map(function (z) {
        var c = {}; for (var k in z) if (z.hasOwnProperty(k)) c[k] = z[k];
        c.stain = 0; c.flick = Math.random() * 6.28;
        return c;
      });
      this.intensity = BC.clamp(intensity || 0, 0, 5);
      this.parts = [];
      this.build();
      this.size();
      if (!this.zones.length) { this.stop(); this.clear(); }
      else if (this.reduced) { this.stop(); this.drawStatic(); }
      else this.start();
    },

    /* cheap per-second update — conditions change, zones do not */
    setIntensity: function (intensity) {
      var n = BC.clamp(intensity || 0, 0, 5);
      if (n === this.intensity) return;
      this.intensity = n;
      if (!this.zones.length) { this.stop(); this.clear(); return; }
      if (this.reduced) { this.drawStatic(); return; }
      this.start();            /* keep running while the column dissipates */
    },

    clear: function () { if (this.ctx) this.ctx.clearRect(0, 0, this.w, this.h); },

    start: function () {
      if (this.running || this.reduced) return;
      this.running = true;
      this.last = performance.now();
      var self = this;
      var loop = function (t) {
        if (!self.running) return;
        var dt = Math.min(0.05, (t - self.last) / 1000);
        self.last = t;
        self.step(dt);
        self.draw();
        /* nothing left to show and nothing feeding it — idle out */
        if (!self.parts.length && self.intensity <= 0 && !self.anyStain()) {
          self.stop(); self.clear(); return;
        }
        self.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    },

    stop: function () {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = null;
    },

    anyStain: function () {
      return this.zones.some(function (z) { return z.stain > 0.01; });
    },

    /* ── simulation ────────────────────────────────────────────────────── */

    spawn: function () {
      var self = this, I = this.intensity;
      if (I <= 0) return;
      this.zones.forEach(function (z) {
        var px = z.x * self.w, py = z.y * self.h, pr = (z.r || 0.08) * self.w;
        var fire = z.kind !== 'smoke';

        /* Smoke. Fewer and far larger than you would guess — a column is a
           handful of big masses, not a cloud of specks. */
        var n = I >= 4 ? 2 : 1;
        for (var k = 0; k < n; k++) {
          self.parts.push({
            t: 's',
            x: px + rnd(-pr, pr) * 0.7,
            y: py + rnd(-pr, pr) * 0.4,
            vx: rnd(-6, 6) + (z.drift || 0) * 0.5,
            vy: rnd(-34, -16) * (0.5 + I * 0.16),
            r: rnd(0.55, 1.15) * pr * (1.1 + I * 0.22),
            grow: rnd(0.22, 0.46) * pr,
            rot: Math.random() * 6.28,
            spin: rnd(-0.5, 0.5),
            shape: (Math.random() * 3) | 0,
            g0: BC.clamp(Math.round(4 - I * 0.72), 0, 4),
            life: 0, max: rnd(3.4, 6.2)
          });
        }

        if (!fire || I < 2.5) return;

        /* No flame particles. The photograph already has real fire in it, and
           drawing our own on top produced translucent yellow blobs sitting in
           front of the building. What the still cannot do is move, so we add
           light and smoke over it and leave the flame to the photo. */

        /* Embers: rare, small, dim. These were the "sparkles" — keep them as
           an occasional accent only once it is really going. */
        if (I >= 4.2 && Math.random() < 0.18) {
          self.parts.push({
            t: 'e',
            x: px + rnd(-pr, pr) * 0.8, y: py + rnd(-pr * 0.3, pr * 0.3),
            vx: rnd(-16, 16) + self.wind * 0.6, vy: rnd(-96, -52),
            r: rnd(0.6, 1.5), life: 0, max: rnd(0.7, 1.6)
          });
        }
      });
    },

    step: function (dt) {
      if (this.reduced) { this.parts = []; return; }
      var I = this.intensity;

      /* soot above the opening builds while it burns, and stays */
      for (var z = 0; z < this.zones.length; z++) {
        var zn = this.zones[z];
        zn.flick += dt * 7;
        if (zn.kind !== 'smoke' && I >= 2.5) {
          zn.stain = Math.min(1, zn.stain + dt * 0.035 * (I - 1.5));
        }
      }

      this.acc += dt;
      var every = 0.10;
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
          p.rot += p.spin * dt;
          /* turbulence, then the column slows and spreads as it cools */
          p.vx += Math.sin(p.life * 1.1 + p.y * 0.012) * 14 * dt + this.wind * 0.22 * dt;
          p.vy *= 0.991;
          /* Smoke rises. It must never sag into the lawn, so the vertical
             speed is clamped to "still going up, just more slowly". */
          if (p.vy > -5) p.vy = -5;
        } else {
          p.vy += 34 * dt; p.vx *= 0.985;
        }
        keep.push(p);
      }
      this.parts = keep.length > 150 ? keep.slice(keep.length - 150) : keep;
    },

    /* ── drawing ───────────────────────────────────────────────────────── */

    draw: function () {
      var c = this.ctx, i;
      if (!c) return;
      c.clearRect(0, 0, this.w, this.h);
      var I = this.intensity;

      this.drawStain(c);

      /* Warm light spilling out of each opening onto the surrounding wall.
         This is most of what sells "the fire is inside that hole". */
      if (I >= 2.5) {
        c.globalCompositeOperation = 'lighter';
        for (i = 0; i < this.zones.length; i++) {
          var z = this.zones[i];
          if (z.kind === 'smoke') continue;
          var zr = (z.r || 0.08) * this.w;
          var fl = 0.82 + Math.sin(z.flick) * 0.1 + Math.sin(z.flick * 2.3) * 0.06;
          var a = BC.clamp((I - 2.2) * 0.065, 0, 0.17) * fl;
          var g = c.createRadialGradient(z.x * this.w, z.y * this.h, 0,
                                         z.x * this.w, z.y * this.h, zr * 2.0);
          g.addColorStop(0, 'rgba(255,146,52,' + a.toFixed(3) + ')');
          g.addColorStop(0.5, 'rgba(226,96,24,' + (a * 0.3).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(190,60,12,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(z.x * this.w, z.y * this.h, zr * 2.0, 0, 6.2832);
          c.fill();
        }
        c.globalCompositeOperation = 'source-over';
      }

      c.globalCompositeOperation = 'lighter';
      for (i = 0; i < this.parts.length; i++) {
        var em = this.parts[i];
        if (em.t !== 'e') continue;
        c.globalAlpha = (1 - em.life / em.max) * 0.5;
        c.fillStyle = 'rgba(255,176,88,1)';
        c.beginPath(); c.arc(em.x, em.y, em.r, 0, 6.2832); c.fill();
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';

      /* Smoke last and on top, so it genuinely occludes the building. */
      for (i = 0; i < this.parts.length; i++) {
        var p = this.parts[i];
        if (p.t !== 's') continue;
        var f = p.life / p.max;
        var a = Math.sin(Math.PI * Math.min(1, f * 1.08));
        if (a <= 0.01) continue;
        var gi = BC.clamp(Math.round(p.g0 + f * 2.2), 0, GREYS.length - 1);
        var spr = this.smoke[gi][p.shape];
        c.save();
        /* light smoke must actually look light — without this the only
           difference between level 1 and level 4 is the still behind it */
        c.globalAlpha = a * 0.78 * this.damp * BC.clamp(0.26 + I * 0.19, 0.2, 1);
        c.translate(p.x, p.y - p.r * 0.22);
        c.rotate(p.rot);
        c.drawImage(spr, -p.r, -p.r, p.r * 2, p.r * 2);
        c.restore();
      }
      c.globalAlpha = 1;

      /* Air quality across the whole frame, so the yard and the sky stop
         looking like a nice day while the house is being lost. */
      var haze = BC.clamp((I - 1.2) * 0.034, 0, 0.15) * this.damp;
      if (haze > 0.002) {
        c.fillStyle = 'rgba(146,142,136,' + haze.toFixed(3) + ')';
        c.fillRect(0, 0, this.w, this.h);
      }
    },

    /* Soot fanning up and out above each opening. Multiply, so it darkens
       the siding rather than laying grey paint over it. */
    drawStain: function (c) {
      var any = false, i;
      for (i = 0; i < this.zones.length; i++) if (this.zones[i].stain > 0.01) { any = true; break; }
      if (!any) return;
      c.save();
      c.globalCompositeOperation = 'multiply';
      for (var j = 0; j < this.zones.length; j++) {
        var z = this.zones[j];
        if (z.stain <= 0.01) continue;
        var zr = (z.r || 0.08) * this.w;
        var x = z.x * this.w, y = z.y * this.h;
        var top = y - zr * 3.4;
        var g = c.createLinearGradient(x, y, x, top);
        var a = z.stain * 0.5 * this.damp;
        g.addColorStop(0, 'rgba(58,52,46,' + a.toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(74,68,62,' + (a * 0.55).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(90,84,78,0)');
        c.fillStyle = g;
        c.beginPath();                       /* a plume shape, wider at the top */
        c.moveTo(x - zr * 0.85, y);
        c.lineTo(x + zr * 0.85, y);
        c.lineTo(x + zr * 1.7, top);
        c.lineTo(x - zr * 1.5, top);
        c.closePath();
        c.fill();
      }
      c.restore();
    },

    /* reduced-motion: no animation, but still show the conditions */
    drawStatic: function () {
      this.build();
      this.size();
      var c = this.ctx, I = this.intensity, i;
      if (!c) return;
      c.clearRect(0, 0, this.w, this.h);
      if (I <= 0) return;
      for (i = 0; i < this.zones.length; i++) {
        this.zones[i].stain = BC.clamp((I - 2) * 0.3, 0, 0.8);
      }
      this.drawStain(c);
      for (var j = 0; j < this.zones.length; j++) {
        var zz = this.zones[j], r2 = (zz.r || 0.08) * this.w;
        var gi = BC.clamp(Math.round(4 - I * 0.72), 0, 4);
        c.globalAlpha = BC.clamp(0.25 + I * 0.1, 0, 0.8);
        c.drawImage(this.smoke[gi][0],
                    zz.x * this.w - r2 * 1.6, zz.y * this.h - r2 * 2.6,
                    r2 * 3.2, r2 * 3.6);
      }
      c.globalAlpha = 1;
      var haze = BC.clamp((I - 1.2) * 0.034, 0, 0.15);
      if (haze > 0.002) {
        c.fillStyle = 'rgba(146,142,136,' + haze.toFixed(3) + ')';
        c.fillRect(0, 0, this.w, this.h);
      }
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
