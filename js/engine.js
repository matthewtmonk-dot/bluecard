/* engine.js — the authoritative state machine.
   One of these runs per exercise: in solo play it is yours, in a hosted
   session it lives on the proctor's device and is broadcast to everyone. */
(function (BC) {

  var LEVEL_WORDS = ['clear', 'light smoke', 'smoke under pressure',
                     'working fire', 'fully involved', 'lost'];

  /* Session settings. Everything here is chosen on the instructor's setup
     screen and travels with the snapshot, so every device agrees.
       radio    'builtin' = push-to-talk in the app, recorded
                'real'    = department portables; the app keeps time and the board
       simple   phones show the picture, the pop-up cards and nothing else
       approach units ride in through the approach slides before they arrive
       rideIn   seconds the first-due unit spends on those slides
       air      SCBA clock. workMin is how long a crew works on one cylinder;
                lowPct is where the low-air alarm sounds; speed compresses the
                clock so air comes up inside a ten-minute drill.
       bind     { unitId: { label, offset } } when the response was built from a
                pin on the map instead of the scenario's own roster
       pace     how slowly the fire develops. 1 is the scenario as written;
                1.6 gives an officer time to think and talk. Knocking a fire
                down is not slowed, only its growth and spread.
     Recycle is ten minutes of real time (out, a fresh cylinder, water, back to
     the door) and rehab twenty; both are divided by the air clock's speed. */
  BC.CFG_DEFAULT = {
    radio: 'builtin', simple: false, approach: true, rideIn: 40, pace: 1.6,
    air: { on: true, workMin: 15, lowPct: 33, speed: 2, recycleMin: 10, restMin: 20, maxCycles: 2 },
    bind: null, address: null
  };
  BC.makeCfg = function (c) {
    var d = JSON.parse(JSON.stringify(BC.CFG_DEFAULT)), k;
    c = c || {};
    for (k in c) if (k !== 'air' && c[k] !== undefined) d[k] = c[k];
    if (c.air) for (k in c.air) d.air[k] = c.air[k];
    return d;
  };

  function Engine(scenarioId, cfg) {
    this.scn = BC.getScenario(scenarioId);
    this.cfg = BC.makeCfg(cfg);
    this.reset();
  }

  Engine.prototype.reset = function () {
    var scn = this.scn, self = this;

    this.clock = 0;
    this.running = false;
    this.ended = false;
    this.endReason = null;
    this.promptLevel = BC.store.get('promptLevel', 'coach');   // coach | test | radio
    this.seq = 0;

    var cfg = this.cfg, bind = cfg.bind || null;
    BC.BIND = bind;                       // {E91} in script text follows the binding
    this.address = cfg.address || scn.address;
    var ride = cfg.approach ? (cfg.rideIn || 0) : 0;

    this.units = {};
    scn.units.forEach(function (u) {
      /* label / type / staffing live in scenarios/apparatus.js, so a unit is
         renamed in one place and every scenario follows. */
      if (BC.applyApparatus) BC.applyApparatus(u);
      var b = bind && bind[u.id];
      self.units[u.id] = {
        id: u.id, label: (b && b.label) || u.label, type: u.type, role: u.role,
        staffing: u.staffing,
        arriveSec: ride + (b && b.offset != null ? b.offset : u.arriveSec),
        home: (b && b.home) || null, mins: b ? b.mins : null,
        air: { pct: 100, on: false, cycles: 0, half: false, exit: false, low: false, empty: false },
        backAt: null, qh: 0, qhDoneAt: null,
        seat: !!u.seat, isCommand: !!u.isCommand, isChief: !!u.isChief,
        note: u.note || '',
        status: 'responding',            // responding | staged | moving | working | out
        assignment: null,                // {task, location, objective}
        objective: null,
        spot: null, target: null,
        workingSince: null,
        idleSince: null,
        seatBy: null,                    // display name of the human in this seat
        scriptDone: {},
        due: [],                         // script lines waiting to be said
        par: null
      };
    });

    /* The compartment that is burning hardest when you pull up is the seat of
       the fire. It behaves differently from the rooms the fire extends into. */
    this.fire = { comps: {}, waterOnAt: null, waterProblem: false, startedAt: null };
    var seat = null;
    scn.compartments.forEach(function (c) { if (!seat || c.level > seat.level) seat = c; });
    scn.compartments.forEach(function (c) {
      self.fire.comps[c.id] = {
        id: c.id, label: c.label, level: c.level, init: c.level, peak: c.level,
        origin: c === seat && c.level > 0,
        t: 0, sup: 0, spreadT: 0, cool: 0, hold: 0, collapsed: false
      };
    });

    this.victims = {};
    scn.victims.forEach(function (v) {
      self.victims[v.id] = {
        id: v.id, label: v.label, where: v.where, known: v.known,
        status: 'inside',                // inside | located | removed | deceased
        exposure: 0, find: 0, removeT: 0
      };
    });

    /* search areas and what is in each one */
    this.vented = null; this.wrapAt = null;
    this.search = { areas: {} };
    var adefs = scn.searchAreas || [{ id: 'all', label: 'the interior', sec: 240 }];
    adefs.forEach(function (d) {
      self.search.areas[d.id] = { id: d.id, label: d.label, sec: d.sec, progress: 0,
                                  done: false, doneAt: null, elements: [] };
    });
    scn.victims.forEach(function (v) {
      var aid = (v.area && self.search.areas[v.area]) ? v.area : adefs[0].id;
      self.victims[v.id].area = aid;
      self.search.areas[aid].elements.push({ kind: 'victim', id: v.id, at: v.findSec });
    });

    this.command = {
      assumed: false, name: null, by: null,
      strategy: null, resource: null,
      irr: null, followup: null,
      accountability: null,
      transferredTo: null, transferAt: null,
      rundownGiven: false, canGiven: false
    };

    this.benchmarks = {};
    BC.VOCAB.benchmarks.forEach(function (b) {
      self.benchmarks[b.id] = { reachedAt: null, announcedAt: null };
    });

    this.orders = [];
    this.mayday = null;
    this.par = { requestedAt: null, responded: [] };
    this.log = [];
    this.manual = {};                    // proctor's by-ear ticks
    this.searchProgress = 0;
    this.notes = [];
  };

  /* ── logging ─────────────────────────────────────────────────── */
  Engine.prototype.say = function (from, text, kind, extra) {
    /* {E91} in a script line becomes "Engine 91" here, so scenario text never
       hard-codes a unit name. Every line of traffic passes through say(). */
    if (BC.fillUnits) { from = BC.fillUnits(from); text = BC.fillUnits(text); }
    var e = {
      n: ++this.seq, t: this.clock, from: from, text: text,
      kind: kind || 'unit', at: Date.now()
    };
    if (extra) for (var k in extra) e[k] = extra[k];
    this.log.push(e);
    BC.bus.emit('log', e);
    return e;
  };

  Engine.prototype.note = function (text, tone) {
    this.notes.push({ t: this.clock, text: text, tone: tone || 'info' });
    BC.bus.emit('note', { text: text, tone: tone || 'info' });
  };

  /* ── clock ───────────────────────────────────────────────────── */
  Engine.prototype.start = function () {
    if (this.running || this.ended) return;
    this.running = true;
    if (this.clock === 0) {
      var d = BC.fillUnits(this.scn.dispatchRaw || this.scn.dispatch);
      if (this.address !== this.scn.address) d = d.split(this.scn.address).join(this.address);
      this.say('DISPATCH', d, 'dispatch');
    }
    BC.bus.emit('state', this);
  };

  Engine.prototype.pause = function () { this.running = false; BC.bus.emit('state', this); };

  Engine.prototype.tick = function () {
    if (!this.running || this.ended) return;
    this.clock++;
    this.stepUnits();
    this.stepAir();
    this.stepOrders(); this.stepTasks();
    this.stepFire(); this.markPeaks();
    this.stepVictims();
    this.stepBenchmarks();
    this.stepScripts();
    BC.bus.emit('tick', this);
  };

  /* ── units ───────────────────────────────────────────────────── */
  Engine.prototype.stepUnits = function () {
    var self = this, scn = this.scn;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status === 'responding' && self.clock >= u.arriveSec) {
        u.status = 'staged';
        u.spot = self.spotFor('Level One staging', id);
        u.idleSince = self.clock;
        /* an "en route" line nobody got round to is stale once you are there */
        u.due = u.due.filter(function (l) { return !l.enroute; });
        BC.bus.emit('arrive', u);
      }
      if (u.status === 'moving' && u.target) {
        var dx = u.target.x - u.spot.x, dy = u.target.y - u.spot.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 3) {
          u.spot = { x: u.target.x, y: u.target.y };
          u.status = 'working';
          u.workingSince = self.clock;
          BC.bus.emit('inPosition', u);
        } else {
          /* a crew is in position in about half a minute; a quick hit from
             the rig is quicker than stretching a line inside */
          var step = Math.min(d, u.assignment && u.assignment.task === 'quick hit' ? 12 : 7);
          u.spot = { x: u.spot.x + dx / d * step, y: u.spot.y + dy / d * step };
        }
      }
    });
  };

  Engine.prototype.spotFor = function (loc, unitId) {
    var p = this.scn.plan.spots[loc];
    if (!p) p = this.scn.plan.spots['Level One staging'];
    /* fan units out slightly so dots don't stack */
    var ids = Object.keys(this.units), i = Math.max(0, ids.indexOf(unitId));
    var a = (i * 2.399), r = 11;
    if (loc === 'Level One staging') {
      var pts = this.scn.plan.stagingPts;
      return { x: pts[i % pts.length].x, y: pts[i % pts.length].y };
    }
    return { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
  };

  /* ── air ─────────────────────────────────────────────────────────
     A crew working inside is on a clock of its own. The numbers are settings,
     not doctrine: NFPA 1404 says a crew is out of the hazard area BEFORE the
     low-air alarm, and the alarm itself sounds at a third of the cylinder on
     current SCBA. How long a cylinder lasts a working crew is the department's
     call and is set on the instructor's screen. */
  var OUTSIDE_TASKS = ['quick hit', 'defensive operations', 'supply line',
    'establish water supply', 'on deck as the RIT', 'throw ladders', 'conduct a 360',
    'laddering the Charlie side', 'give a roof report'];

  Engine.prototype.onAir = function (u) {
    if (u.status !== 'working' || !u.assignment) return false;
    var o = u.assignment.objective;
    if (o !== 'F/C' && o !== 'P/S') return false;
    return OUTSIDE_TASKS.indexOf(u.assignment.task) < 0;
  };

  Engine.prototype.stepAir = function () {
    var self = this, a = this.cfg.air;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status === 'recycle' || u.status === 'rehab') {
        if (self.clock >= u.backAt) {
          var wasRehab = u.status === 'rehab';
          u.status = 'staged'; u.idleSince = self.clock; u.backAt = null;
          u.air.pct = 100;
          u.air.half = u.air.exit = u.air.low = u.air.empty = false;
          u.spot = self.spotFor('Level One staging', id);
          BC.bus.emit('recycled', { unit: u, rehab: wasRehab });
        }
        return;
      }
      if (!a || !a.on) return;
      u.air.on = self.onAir(u);
      if (!u.air.on) return;
      u.air.pct = Math.max(0, u.air.pct - 100 / (a.workMin * 60) * (a.speed || 1));
      if (!u.air.half && u.air.pct <= 50) { u.air.half = true; BC.bus.emit('airHalf', u); }
      if (!u.air.exit && u.air.pct <= a.lowPct + 10) { u.air.exit = true; BC.bus.emit('airExit', u); }
      if (!u.air.low && u.air.pct <= a.lowPct) {
        u.air.low = true;
        self.note(u.label + ' has a low-air alarm and is still inside.', 'bad');
        BC.bus.emit('airLow', u);
      }
      if (!u.air.empty && u.air.pct <= 0) {
        u.air.empty = true;
        BC.bus.emit('airOut', u);
        if (!self.mayday) self.declareMayday(u.label, 'Mayday, Mayday, Mayday. ' + u.label +
          '. We are out of air. Last known location, ' + u.assignment.location +
          '. We need help getting out.');
      }
    });
  };

  /* Out of the building to change cylinders. The crew's assignment goes with
     it, so whatever it was doing stops being done until Command sends someone
     else — which is the reason for keeping a company on deck. After the
     configured number of cylinders the crew goes to rehab instead. */
  Engine.prototype.exitToRecycle = function (unitId) {
    var u = this.units[unitId], a = this.cfg.air;
    if (!u || u.status === 'responding' || u.status === 'recycle' || u.status === 'rehab') return null;
    u.air.cycles++;
    var rehab = u.air.cycles >= (a.maxCycles || 2);
    var sp = a.speed || 1;
    u.assignment = null; u.objective = null; u.target = null; u.workingSince = null;
    u.air.on = false;
    u.status = rehab ? 'rehab' : 'recycle';
    u.backAt = this.clock + Math.round((rehab ? a.restMin : a.recycleMin) * 60 / sp);
    var s = this.spotFor('Level One staging', unitId);
    u.spot = { x: s.x, y: s.y - 26 };
    BC.bus.emit('state', this);
    return u.status;
  };

  /* A line for the timeline that nobody needs read aloud: something a person
     reported by tapping a card while saying it on the radio themselves. */
  Engine.prototype.mark = function (from, text, extra) {
    var x = { quiet: true }, k;
    if (extra) for (k in extra) x[k] = extra[k];
    return this.say(from, text, 'mark', x);
  };

  /* A unit telling the board what Command just gave it by voice. No Order
     Model here — that happened on the air, where it belongs. */
  Engine.prototype.selfAssign = function (unitId, task, location, objective) {
    var u = this.units[unitId];
    if (!u || u.status === 'responding' || u.status === 'recycle' || u.status === 'rehab') return;
    this.activate({ to: unitId, task: task, location: location, objective: objective });
    var ol = BC.objLabel(objective);
    this.mark(u.label, 'Assigned: ' + task + ' ' + BC.taskPrep(task) + ' ' + location +
              (task.toLowerCase().indexOf(ol.toLowerCase()) >= 0 ? '' : ' — ' + ol) + '.');
  };

  Engine.prototype.reportVictim = function (unitId, vid, quiet) {
    var u = this.units[unitId], v = this.victims[vid];
    if (!u || !v || v.reported) return;
    v.reported = true;
    var text = 'Priority traffic — ' + u.label + ' to Command. We have ' +
      v.label.toLowerCase() + ' located on ' + v.where + '. We are removing.';
    if (quiet) this.mark(u.label, text, { photo: 'img/lib/shared-victim.jpg' });
    else this.say(u.label, text, 'priority', { photo: 'img/lib/shared-victim.jpg' });
  };

  /* ── fire ────────────────────────────────────────────────────── */
  /* Which compartment a fire-control crew is putting water on. It starts on
     the one it was sent to and, once that is dark, moves to whatever is still
     burning — a crew assigned fire control chases the fire, it does not stand
     in a room that is already out. */
  Engine.prototype.fireTarget = function (u) {
    var comps = this.fire.comps, c = this.locToComp(u.assignment.location);
    if (c && comps[c].level >= 2 && comps[c].level < 5) return c;
    var worst = this.worstComp();
    if (worst && worst.level >= 1) return worst.id;
    if (c && comps[c].level >= 1) return c;
    var any = null;
    Object.keys(comps).forEach(function (k) { if (!any && comps[k].level >= 1) any = k; });
    return any;
  };

  Engine.prototype.suppressedComps = function () {
    var self = this, set = {};
    if (this.fire.waterProblem) return set;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status !== 'working' || !u.assignment) return;
      if (u.assignment.objective !== 'F/C' || u.assignment.task === 'quick hit') return;
      var c = self.fireTarget(u);
      if (c) set[c] = true;
    });
    return set;
  };

  /* Put a crew back in the pool where it stands: nothing assigned, available. */
  Engine.prototype.release = function (unitId) {
    var u = this.units[unitId];
    if (!u) return;
    u.assignment = null; u.objective = null; u.target = null; u.workingSince = null;
    u.qh = 0; u.air.on = false;
    if (u.status === 'working' || u.status === 'moving') { u.status = 'staged'; u.idleSince = this.clock; }
  };

  Engine.prototype.locToComp = function (loc) {
    if (!loc) return null;
    var ids = Object.keys(this.fire.comps), l = loc.toLowerCase();
    function has(x) { return ids.indexOf(x) >= 0 ? x : null; }
    if (l.indexOf('garage') >= 0)       return has('garage');
    if (l.indexOf('attic') >= 0 || l.indexOf('roof') >= 0) return has('attic') || has('hallway');
    if (l.indexOf('second floor') >= 0) return has('floor2') || has('bedroom');
    if (l.indexOf('first floor') >= 0 || l.indexOf('interior') >= 0)
      return has('interior') || has('hallway') || has('origin');
    return null;
  };

  Engine.prototype.worstComp = function () {
    var self = this, worst = null;
    Object.keys(this.fire.comps).forEach(function (id) {
      var c = self.fire.comps[id];
      if (c.level > 0 && c.level < 5 && (!worst || c.level > worst.level)) worst = c;
    });
    return worst;
  };

  /* worstComp deliberately skips a compartment that is already lost, because
     a CAN report should describe what is still burning. For the picture we
     want the opposite: a building that has gone is the worst it ever looked,
     and the scene must not quietly reset to "fire out" at that moment. */
  /* How far the fire has got, as one of the five picture stages (0 out,
     1 smoke only, 2 working fire at the seat, 3 extended, 4 building lost).
     A fire that burned and has been knocked back shows as 0, the charred
     after-picture, and stays there: it never drops back to the untouched
     building with smoke coming from it. */
  Engine.prototype.sceneStage = function () {
    var self = this, top = 0, burning = 0, gone = 0, peak = 0, ext = false, seat = 0;
    Object.keys(this.fire.comps).forEach(function (id) {
      var c = self.fire.comps[id], l = c.level || 0;
      top = Math.max(top, l); peak = Math.max(peak, c.peak || l);
      if (l >= 3) burning++;
      if (l >= 5) gone++;
      if (c.origin) seat = l; else if (l >= 3) ext = true;
    });
    if (gone >= 2 || (gone >= 1 && burning >= 3)) return 4;
    if (ext) return 3;
    if (seat >= 3) return 2;
    if (top >= 1) return peak >= 3 ? 0 : 1;
    return 0;
  };
  Engine.prototype.markPeaks = function () {
    var self = this;
    Object.keys(this.fire.comps).forEach(function (id) {
      var c = self.fire.comps[id];
      c.peak = Math.max(c.peak || 0, c.level || 0);
    });
  };

  Engine.prototype.sceneLevel = function () {
    var self = this, n = 0;
    Object.keys(this.fire.comps).forEach(function (id) {
      n = Math.max(n, self.fire.comps[id].level || 0);
    });
    return n;
  };

  /* A quick hit is water from outside for well under a minute. It knocks the
     main body of fire back two levels at most and holds everything where it
     is for a few minutes. It does not put the fire out: the crew is free
     again when it is done, and somebody still has to go in. */
  Engine.prototype.stepQuickHit = function () {
    var self = this, pace = this.cfg.pace || 1;
    if (this.fire.waterProblem) return;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status !== 'working' || !u.assignment || u.assignment.task !== 'quick hit') return;
      u.qh = (u.qh || 0) + 1;
      var w = self.worstComp();
      if (u.qh % 20 === 0 && w && w.level > 2) {
        w.level--; w.t = 0;
        self.note(w.label + ' is darkening down from the quick hit.', 'good');
      }
      w = self.worstComp();
      if (u.qh < 45 && w && w.level > 2) return;
      var until = self.clock + Math.round(150 * pace);
      Object.keys(self.fire.comps).forEach(function (k) {
        var c = self.fire.comps[k];
        if (c.level >= 1) { c.hold = until; c.t = 0; c.spreadT = 0; }
      });
      var loc = u.assignment.location;
      self.release(id);
      u.qhDoneAt = self.clock;
      self.note('Quick hit is done. It has bought a few minutes. It has not put the fire out.', 'good');
      BC.bus.emit('quickHitDone', { unit: u, location: loc });
    });
  };

  /* The fire.
     - Nothing moves until the first unit is on scene: what you see when you
       pull up is the starting point, however long the ride was.
     - Water on a compartment knocks it back a level every knockSec, and while
       water is on it, it neither grows nor spreads.
     - The seat of the fire comes back if it is left at "smoke under pressure"
       or worse. Knocked right down, it stays down.
     - A room the fire has extended into only keeps developing while something
       is feeding it, or once it is a working fire in its own right. Cut off
       early, it eases and stops.
     So a fire that has been knocked down does not flare back up on its own. */
  Engine.prototype.stepFire = function () {
    var self = this, scn = this.scn, f = this.fire, pace = this.cfg.pace || 1;

    if (f.startedAt == null) {
      var here = Object.keys(this.units).some(function (id) {
        return self.units[id].status !== 'responding';
      });
      if (!here) return;
      f.startedAt = this.clock;
    }

    this.stepQuickHit();
    var sup = this.suppressedComps(), fed = {};
    scn.compartments.forEach(function (def) {
      var c = f.comps[def.id];
      if (c.level >= 3 && !sup[c.id] && !(c.hold > self.clock))
        (def.spreadTo || []).forEach(function (t) { fed[t] = true; });
    });

    scn.compartments.forEach(function (def) {
      var c = f.comps[def.id];
      if (c.level <= 0) return;

      if (sup[c.id]) {
        c.sup = (c.sup || 0) + 1;
        c.t = 0; c.cool = 0;
        if (c.sup >= (def.knockSec || 45)) {
          c.sup = 0;
          c.level = Math.max(0, c.level - 1);
          self.note(c.label + (c.level === 0 ? ' is out.' : ' is darkening down.'), 'good');
        }
        return;
      }
      c.sup = 0;
      if (c.hold > self.clock) return;           /* a quick hit is holding it */

      var grows = c.origin ? c.level >= 2 : (c.level >= 3 || !!fed[c.id]);
      if (grows && c.level < 5) {
        c.cool = 0; c.t++;
        var g = (c.origin && c.level < c.init ? (def.regrowSec || 75) : (def.growSec || 70)) * pace;
        if (c.t >= g) {
          c.t = 0;
          c.level++;
          self.note(c.label + ' — now ' + LEVEL_WORDS[c.level] + '.',
                    c.level >= 4 ? 'bad' : 'warn');
          /* a fire that was knocked back and is coming up again is something
             everybody on the fireground would see */
          if (c.origin && c.level <= c.init && c.level >= 3)
            self.say('SIM', 'Conditions change — the fire in the ' +
                     c.label.split(',')[0].toLowerCase() + ' is building again.', 'priority');
          if (def.collapseAt && c.level >= def.collapseAt && !c.collapsed) {
            c.collapsed = true;
            self.say('SIM', def.collapseNote || (c.label + ' has failed.'), 'priority');
          }
        }
      } else if (!grows && c.level === 2) {
        c.cool++;
        if (c.cool >= 90 * pace) {
          c.cool = 0; c.level = 1;
          self.note(c.label + ' — smoke is lifting.', 'good');
        }
      }

      /* spread: only from a compartment that is burning freely */
      if (def.spreadTo && def.spreadTo.length && c.level >= (def.spreadAt || 3)) {
        c.spreadT = (c.spreadT || 0) + 1;
        if (c.spreadT >= (def.spreadDelay || 90) * pace) {
          c.spreadT = 0;
          def.spreadTo.forEach(function (tid) {
            var t = f.comps[tid];
            if (t && t.level === 0) {
              t.level = 1; t.t = 0;
              self.note('Fire has extended to ' + t.label.toLowerCase() + '.', 'bad');
              self.say('SIM', 'Conditions change — fire has extended to ' +
                       t.label.toLowerCase() + '.', 'priority');
            }
          });
        }
      }
    });

    /* total loss — everything fully involved, and something has gone */
    var all = Object.keys(this.fire.comps).map(function (k) { return self.fire.comps[k]; });
    var allInvolved = all.length && all.every(function (c) { return c.level >= 4; });
    var somethingLost = all.some(function (c) { return c.level >= 5; });
    if (allInvolved && somethingLost && !this.ended) {
      var lost = Object.keys(this.victims).filter(function (k) {
        return self.victims[k].status === 'deceased';
      }).length;
      this.finish('The building was lost' +
        (lost ? ', and ' + lost + ' occupant' + (lost > 1 ? 's were' : ' was') +
                ' not removed in time.' : '.'));
    }
  };

  /* ── victims ─────────────────────────────────────────────────── */
  Engine.prototype.searching = function () {
    var self = this, n = 0;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status === 'working' && u.assignment && u.assignment.objective === 'P/S') n++;
    });
    return n;
  };

  /* ── search areas ────────────────────────────────────────────────
     The building is split into areas (floors). Each area holds elements —
     today a victim, later anything a crew has to deal with before it can
     move on. A crew sent to an area works through it; when it reaches an
     element it deals with that element first. A crew that finds a victim
     brings that victim out and is then outside and available: the rest of
     the area is still unsearched until somebody is sent to finish it. A crew
     sent to an area whose element is already gone just carries on from where
     the last crew stopped. */
  Engine.prototype.searchAreaFor = function (loc, unitId) {
    var self = this, A = this.search.areas, ids = Object.keys(A), l = (loc || '').toLowerCase();
    var hit = ids.filter(function (id) {
      return l.indexOf(A[id].label.replace(/^the /, '').toLowerCase()) >= 0;
    })[0];
    if (hit) return hit;
    if (ids.length === 1) return ids[0];
    var busy = {};
    Object.keys(this.units).forEach(function (k) {
      var x = self.units[k];
      if (k !== unitId && x.status === 'working' && x.assignment && x.assignment.area) busy[x.assignment.area] = true;
    });
    return ids.filter(function (id) { return !A[id].done && !busy[id]; })[0] ||
           ids.filter(function (id) { return !A[id].done; })[0] || ids[0];
  };

  Engine.prototype.carrierOf = function (v) {
    var u = v.carrier && this.units[v.carrier];
    return (u && u.carrying === v.id && u.status === 'working' && u.assignment &&
            u.assignment.objective === 'P/S') ? u : null;
  };

  Engine.prototype.areaOpen = function (a) {
    var self = this;
    return a.elements.some(function (el) {
      var v = self.victims[el.id];
      return v && (v.status === 'inside' || v.status === 'located');
    });
  };

  Engine.prototype.stepVictims = function () {
    var self = this, scn = this.scn, A = this.search.areas;
    var defs = {}; scn.victims.forEach(function (d) { defs[d.id] = d; });
    var crews = Object.keys(this.units).map(function (k) { return self.units[k]; }).filter(function (u) {
      return u.status === 'working' && u.assignment && u.assignment.objective === 'P/S';
    });

    crews.forEach(function (u) {
      if (u.status !== 'working') return;             // released earlier this second
      if (u.carrying) {
        var cv = self.victims[u.carrying];
        if (cv && cv.status === 'located' && cv.carrier === u.id) return;   // hands full
        u.carrying = null;
      }
      if (!u.assignment.area) u.assignment.area = self.searchAreaFor(u.assignment.location, u.id);
      var a = A[u.assignment.area];
      if (a.done) {                                   // sent to a floor that is already clear
        BC.bus.emit('searchAreaDone', { area: a, units: [u], already: true });
        self.release(u.id);
        return;
      }
      a.progress += (self.vented ? 1.5 : 1);
      a.elements.forEach(function (el) {
        if (u.carrying || el.kind !== 'victim') return;
        var v = self.victims[el.id];
        if (v.status === 'inside' && a.progress >= el.at) {
          v.status = 'located'; v.foundBy = u.id; v.carrier = u.id; v.removeT = 0; u.carrying = v.id;
          self.note(v.label + ' located on ' + defs[v.id].where + ' by ' + u.label + '.', 'warn');
          BC.bus.emit('victimFound', { victim: v, def: defs[v.id], unit: u });
        } else if (v.status === 'located' && !self.carrierOf(v)) {
          /* found earlier and left: whoever is sent here next deals with it */
          v.carrier = u.id; v.reported = false; v.foundBy = u.id; u.carrying = v.id;
          BC.bus.emit('victimFound', { victim: v, def: defs[v.id], unit: u });
        }
      });
      if (!u.carrying && a.progress >= a.sec && !self.areaOpen(a)) {
        a.done = true; a.doneAt = self.clock;
        var here = crews.filter(function (x) {
          return x.status === 'working' && x.assignment && x.assignment.area === a.id && !x.carrying;
        });
        self.note('Primary search of ' + a.label + ' is complete.', 'good');
        BC.bus.emit('searchAreaDone', { area: a, units: here, already: false });
        here.forEach(function (x) { self.release(x.id); });
      }
    });

    scn.victims.forEach(function (def) {
      var v = self.victims[def.id];
      if (v.status === 'removed' || v.status === 'deceased') return;

      var comp = self.fire.comps[def.compartment];
      var heat = comp ? comp.level : 0;
      if (heat > 0) v.exposure += (heat >= 3 ? 2 : 1);

      if (v.status === 'located') {
        var cu = self.carrierOf(v);
        if (cu) v.removeT++;
        if (cu && v.removeT >= 35) {
          v.status = 'removed'; v.removedBy = cu.id; cu.carrying = null;
          self.note(v.label + ' removed from the structure by ' + cu.label + '.', 'good');
          BC.bus.emit('victimOut', v);
          self.emsTakesPatient(v);
          self.release(cu.id);          // outside with a patient: the search is somebody else's now
        }
      }
      if (v.exposure >= def.exposureSec && v.status !== 'removed') {
        v.status = 'deceased';
        if (v.carrier && self.units[v.carrier]) self.units[v.carrier].carrying = null;
        self.note(v.label + ' — no longer viable. This one is on the clock, not on luck.', 'bad');
        self.say('SIM', 'Simulation note: ' + v.label.toLowerCase() + ' on ' + def.where +
                 ' did not survive.', 'system');
        BC.bus.emit('victimLost', v);
      }
    });
  };

  /* A patient out of the building goes to the medic unit if one is on scene,
     whatever it was doing: patient care comes before rehab. */
  Engine.prototype.emsTakesPatient = function (v) {
    var self = this, ems = null;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (!ems && u.role === 'EMS' && u.status !== 'responding') ems = u;
    });
    if (!ems) return;
    var loc = (ems.assignment && ems.assignment.location) || 'the Alpha side';
    if (!ems.assignment || ems.assignment.task !== 'patient care') {
      ems.assignment = { task: 'patient care', location: loc, objective: 'PC' };
      ems.objective = 'PC'; ems.status = 'working'; ems.workingSince = this.clock;
      ems.idleSince = null; ems.due = [];
    }
    BC.bus.emit('patientCare', { unit: ems, victim: v });
  };

  /* What is coming next and roughly when, so nobody has to guess when a
     report is due. Seconds are estimates from the state right now. */
  Engine.prototype.forecast = function () {
    var self = this, out = [], bm = this.benchmarks, f = this.fire;
    var units = Object.keys(this.units).map(function (k) { return self.units[k]; });
    function travel(u) {
      if (u.status !== 'moving' || !u.target || !u.spot) return 0;
      var dx = u.target.x - u.spot.x, dy = u.target.y - u.spot.y;
      return Math.ceil(Math.sqrt(dx * dx + dy * dy) / (u.assignment.task === 'quick hit' ? 12 : 7));
    }
    var fc = units.filter(function (u) {
      return (u.status === 'working' || u.status === 'moving') && u.assignment && u.assignment.objective === 'F/C';
    });
    var ps = units.filter(function (u) {
      return (u.status === 'working' || u.status === 'moving') && u.assignment && u.assignment.objective === 'P/S';
    });
    var comps = Object.keys(f.comps).map(function (k) { return f.comps[k]; });
    var defs = {}; this.scn.compartments.forEach(function (d) { defs[d.id] = d; });
    function knock(floor) {
      var lines = fc.filter(function (u) { return u.assignment.task !== 'quick hit'; });
      if (!lines.length) return null;
      var t = 0;
      comps.forEach(function (c) {
        if (c.level > floor) t += (c.level - floor) * (defs[c.id].knockSec || 45) - (c.sup || 0);
      });
      var wait = Math.min.apply(null, lines.map(travel));
      return Math.max(0, Math.round(t / lines.length) + wait);
    }
    if (!bm.water.reachedAt) {
      if (fc.length && !f.waterProblem) out.push({ id: 'water', text: 'Water on the fire',
        sec: Math.min.apply(null, fc.map(function (u) {
          return u.status === 'moving' ? travel(u) + 15 : Math.max(0, 15 - (self.clock - u.workingSince));
        })) });
      else out.push({ id: 'water', text: 'Water on the fire', sec: null,
        why: f.waterProblem ? 'there is a water problem' : 'nobody is on fire control yet' });
    } else if (!bm.knockdown.reachedAt) {
      var k1 = knock(1);
      out.push({ id: 'knockdown', text: 'Fire knocked down', sec: k1,
                 why: k1 == null ? 'no line is working on it' : '' });
    } else if (!bm.control.reachedAt) {
      var k0 = knock(0);
      out.push({ id: 'control', text: 'Fire control', sec: k0,
                 why: k0 == null ? 'no line is finishing it off' : '' });
    }
    if (!bm.allclear.reachedAt) {
      var SA = this.search.areas, aids = Object.keys(SA);
      if (!ps.length && aids.every(function (k) { return !SA[k].progress; }))
        out.push({ id: 'allclear', text: 'Primary all clear', sec: null, why: 'nobody is searching yet' });
      else aids.forEach(function (k) {
        var ar = SA[k]; if (ar.done) return;
        var on = ps.filter(function (u) {
          return (u.assignment.area || self.searchAreaFor(u.assignment.location, u.id)) === k;
        });
        var free = on.filter(function (u) { return !u.carrying; });
        var name = 'Search of ' + ar.label + (aids.length > 1 ? '' : ' (all clear)');
        if (free.length) out.push({ id: 'search', area: k, text: name, atLeast: self.areaOpen(ar),
          sec: Math.max(0, Math.ceil((ar.sec - ar.progress) / free.length) + Math.min.apply(null, free.map(travel))) });
        else out.push({ id: 'search', area: k, text: name, sec: null,
          why: on.length ? 'the crew is bringing a victim out; it needs another crew to finish'
             : ar.progress ? 'not finished, and nobody is on it' : 'nobody is searching it' });
      });
    }
    units.forEach(function (u) {
      if (u.assignment && u.assignment.task === 'quick hit' && (u.status === 'working' || u.status === 'moving'))
        out.push({ id: 'quickhit', unit: u.id, text: 'Quick hit complete',
                   sec: travel(u) + Math.max(0, 40 - (u.qh || 0)) });
    });
    return out;
  };
  Engine.prototype.etaInPosition = function (u) {
    if (u.status !== 'moving' || !u.target || !u.spot) return 0;
    var dx = u.target.x - u.spot.x, dy = u.target.y - u.spot.y;
    return Math.ceil(Math.sqrt(dx * dx + dy * dy) / (u.assignment.task === 'quick hit' ? 12 : 7));
  };

  /* ── benchmarks ──────────────────────────────────────────────── */
  Engine.prototype.stepBenchmarks = function () {
    var self = this, bm = this.benchmarks;
    function reach(id, text) {
      if (bm[id].reachedAt) return;
      bm[id].reachedAt = self.clock;
      self.note(text, 'good');
      BC.bus.emit('benchReached', { id: id });
    }
    /* water from any line counts, a quick hit included */
    if (!bm.water.reachedAt && !this.fire.waterProblem) {
      var wet = Object.keys(this.units).some(function (id) {
        var u = self.units[id];
        return u.status === 'working' && u.assignment && u.assignment.objective === 'F/C' &&
               self.clock - u.workingSince >= 15;
      });
      if (wet) reach('water', 'Water is on the fire. Command should announce this.');
    }

    var vs = Object.keys(this.victims).map(function (k) { return self.victims[k]; });
    var SA = this.search.areas;
    var searchedEnough = Object.keys(SA).every(function (k) { return SA[k].done; });
    var noneLeft = vs.every(function (v) { return v.status === 'removed' || v.status === 'deceased'; });
    if (searchedEnough && noneLeft)
      reach('allclear', 'Primary search is complete. Command should announce a primary all clear.');

    var comps = Object.keys(this.fire.comps).map(function (k) { return self.fire.comps[k]; });
    if (bm.water.reachedAt && comps.every(function (c) { return c.level <= 1; }))
      reach('knockdown', 'Fire is knocked down.');
    if (bm.knockdown.reachedAt && comps.every(function (c) { return c.level <= 0; }))
      reach('control', 'The fire is out. Command should announce fire control.');
  };

  Engine.prototype.announce = function (id, quiet) {
    var b = this.benchmarks[id];
    if (!b || b.announcedAt) return;
    b.announcedAt = this.clock;
    var def = BC.VOCAB.benchmarks.filter(function (x) { return x.id === id; })[0];
    var cname = this.command.name || 'Command';
    if (quiet) this.mark(cname, 'Announced: ' + def.label + '.');
    else {
      this.say(cname, cname + ' to Central, we have ' + def.label.toLowerCase() + '.', 'benchmark');
      this.say('DISPATCH', 'Central copies ' + def.label.toLowerCase() + ' at ' +
               BC.fmtClock(this.clock) + '.', 'dispatch');
    }
    if (!b.reachedAt) {
      this.note('That benchmark has not actually been reached yet.', 'warn');
      b.premature = true;
    }
  };

  /* ── scripts ─────────────────────────────────────────────────── */
  Engine.prototype.stepScripts = function () {
    var self = this;
    this.scn.units.forEach(function (def) {
      if (!def.script) return;
      var u = self.units[def.id];
      def.script.forEach(function (line, i) {
        var key = def.id + ':' + i;
        if (u.scriptDone[key]) return;
        var fire = false;
        if (line.on === 'enroute' && self.clock >= (line.at || 0) && u.status === 'responding') fire = true;
        if (line.on === 'arrive' && u.status !== 'responding' &&
            self.clock >= u.arriveSec) fire = true;
        if (line.on === 'idle' && u.status === 'staged' && u.idleSince != null &&
            self.clock - u.idleSince >= (line.after || 90)) fire = true;
        if (line.on === 'assigned' && u.assignment &&
            (!line.objective || u.assignment.objective === line.objective) &&
            u.workingSince != null && self.clock - u.workingSince >= (line.delay || 30)) fire = true;
        if (!fire) return;
        u.scriptDone[key] = true;
        /* Hold the line on the unit as well as announcing it. A seat run by
           the computer transmits it on a delay; a seat with a person in it
           needs to SEE the line, which is the whole point of giving everybody
           but Command a script. */
        u.due.push({ key: key, text: BC.fillUnits(line.text), enroute: line.on === 'enroute',
                     kind: line.kind || 'unit', hint: line.hint || '' });
        BC.bus.emit('scriptDue', { unit: u, line: line, key: key });
      });
    });
  };

  /* Transmit a line that was waiting on a unit. Used by the person in that
     seat (a button) and by the computer when it runs the seat. */
  Engine.prototype.transmitDue = function (unitId, key, quiet) {
    var u = this.units[unitId];
    if (!u) return null;
    var i = -1;
    for (var k = 0; k < u.due.length; k++) if (u.due[k].key === key) { i = k; break; }
    if (i < 0) return null;
    var line = u.due.splice(i, 1)[0];
    /* quiet: the person said it themselves, on the app's radio or a real one.
       Keep it on the timeline but do not read it out a second time. */
    return quiet ? this.mark(u.label, line.text) : this.say(u.label, line.text, line.kind);
  };

  /* ── the Order Model ─────────────────────────────────────────── */
  /* opts.voice: Command gave the order out loud and tapped it in. The order
     goes on the timeline without being read out again, and if nobody taps an
     answer to the repeat-back the crew goes to work anyway, so one missed tap
     never stalls the drill. */
  Engine.prototype.sendOrder = function (to, task, location, objective, opts) {
    var u = this.units[to];
    if (!u) return null;
    var cname = this.command.name || 'Command';
    var o = {
      id: BC.uid(), to: to, task: task, location: location, objective: objective,
      sentAt: this.clock, state: 'sent', readback: null, correctedOnce: false
    };
    this.orders.push(o);
    if (opts && opts.voice) {
      o.voice = true;
      this.mark(cname, cname + ' to ' + u.label + '. ' + this.orderSentence(o), { orderId: o.id });
    } else {
      this.say(cname, cname + ' to ' + u.label + '. ' + this.orderSentence(o), 'command',
               { orderId: o.id });
    }
    BC.bus.emit('orderSent', o);
    return o;
  };

  Engine.prototype.orderSentence = function (o) {
    var objLabel = BC.objLabel(o.objective);
    var dupe = o.task.toLowerCase().indexOf(objLabel.toLowerCase()) >= 0;
    return o.task.charAt(0).toUpperCase() + o.task.slice(1) +
           (o.location ? ' ' + BC.taskPrep(o.task) + ' ' + o.location : '') +
           (dupe ? '.' : '. Your objective is ' + objLabel + '.');
  };

  Engine.prototype.readback = function (orderId, correct, spokenText) {
    var o = this.orders.filter(function (x) { return x.id === orderId; })[0];
    if (!o || o.state !== 'sent') return;
    var u = this.units[o.to];
    o.state = 'readback';
    o.readback = { correct: correct, at: this.clock };
    /* don't make them say "primary search … primary search" */
    var objWord = BC.objLabel(o.objective);
    var dupe = o.task.toLowerCase().indexOf(objWord.toLowerCase()) >= 0;
    var txt = spokenText || (u.label + ' copies, ' + o.task +
      (o.location ? ' ' + BC.taskPrep(o.task) + ' ' + o.location : '') +
      (dupe ? '' : ', ' + objWord) + '.');
    this.say(u.label, txt, 'unit', { orderId: o.id, readback: true, correct: correct });
    BC.bus.emit('orderReadback', o);
  };

  /* Short jobs that simply take a while and then report: a roof report and
     ventilation. Nobody steers them; the crew goes, does it, and is available
     again. Ventilation is worth something: a vented building is searched
     faster. The durations are drill-clock seconds and are estimates. */
  var TIMED = { 'give a roof report': 45, 'horizontal ventilation': 60, 'vertical ventilation': 90 };
  Engine.prototype.stepTasks = function () {
    var self = this;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id], a = u.assignment;
      if (!a || u.status !== 'working' || !TIMED[a.task] || u.workingSince == null) return;
      if (self.clock - u.workingSince < TIMED[a.task]) return;
      var done = { unit: u, task: a.task, location: a.location };
      if (/ventilation/.test(a.task) && !self.vented) {
        self.vented = self.clock;
        self.note('Ventilation is complete. Crews searching will move faster.', 'good');
      }
      self.release(id);
      BC.bus.emit('taskDone', done);
    });
    /* the drill is over when the fire is under control, every floor is clear
       and the chief has command (or there is no chief coming) */
    var bm = this.benchmarks, hasChief = Object.keys(this.units).some(function (k) { return self.units[k].isChief; });
    if (bm.control.reachedAt && bm.allclear.reachedAt && (!hasChief || this.command.transferredTo)) {
      this.wrapAt = this.wrapAt || this.clock + 45;
      if (this.clock >= this.wrapAt)
        this.finish('Fire under control, primary all clear' + (hasChief ? ', command transferred.' : '.'));
    }
  };
  Engine.prototype.taskEta = function (u) {
    var a = u.assignment;
    if (!a || !TIMED[a.task]) return null;
    return this.etaInPosition(u) + Math.max(0, TIMED[a.task] - (u.workingSince == null ? 0 : this.clock - u.workingSince));
  };

  /* What is actually true right now. Only the instructor is shown this; the
     incident commander has to build the same picture from the radio. */
  Engine.prototype.objectives = function () {
    var self = this, rows = [], f = this.fire, bm = this.benchmarks;
    var units = Object.keys(this.units).map(function (k) { return self.units[k]; });
    function on(test) {
      return units.filter(function (u) {
        return (u.status === 'working' || u.status === 'moving') && u.assignment && test(u);
      });
    }
    function names(list) { return list.map(function (u) { return u.label; }).join(', ') || '—'; }
    function left(t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }

    var fc = on(function (u) { return u.objective === 'F/C'; });
    var worst = 0; Object.keys(f.comps).forEach(function (k) { worst = Math.max(worst, f.comps[k].level); });
    rows.push({ what: 'Fire control', who: names(fc),
      status: this.ended && bm.loss && bm.loss.reachedAt ? 'Building lost' : bm.control.reachedAt ? 'Under control'
        : bm.knockdown.reachedAt ? 'Knocked down' : bm.water.reachedAt ? 'Water on the fire'
        : fc.length ? 'Crew getting in position' : 'Not started',
      tone: bm.control.reachedAt ? 'good' : fc.length ? '' : 'bad' });

    Object.keys(this.search.areas).forEach(function (k) {
      var a = self.search.areas[k];
      var crews = on(function (u) { return u.objective === 'P/S' && u.assignment.area === k; });
      var free = crews.filter(function (u) { return !u.carrying; });
      rows.push({ what: 'Primary search, ' + a.label.replace(/^the /, ''), who: names(crews),
        status: a.done ? 'Complete' : free.length ? 'In progress, ' + Math.round(100 * a.progress / a.sec) + '%'
          : a.progress ? 'Interrupted at ' + Math.min(99, Math.round(100 * a.progress / a.sec)) + '%' : 'Not started',
        tone: a.done ? 'good' : free.length ? '' : 'bad' });
    });

    Object.keys(this.victims).forEach(function (k) {
      var v = self.victims[k], c = self.carrierOf(v);
      rows.push({ what: v.label.replace(/ \(.*\)$/, ''),
        who: v.status === 'removed' ? (self.units[v.removedBy] || {}).label || '—' : c ? c.label : '—',
        status: v.status === 'inside' ? 'Undiscovered, ' + v.where.replace(/^the /, '')
          : v.status === 'located' ? (c ? 'Found, being removed' : 'Found, nobody with them')
          : v.status === 'removed' ? 'Removed' : 'Did not survive',
        tone: v.status === 'removed' ? 'good' : v.status === 'deceased' || (v.status === 'located' && !c) ? 'bad' : '' });
    });

    var ws = on(function (u) { return u.objective === 'W/S'; });
    rows.push({ what: 'Water supply', who: names(ws),
      status: ws.some(function (u) { return u.status === 'working'; }) ? 'Established' : ws.length ? 'Being set up' : 'Unassigned',
      tone: ws.length ? 'good' : '' });
    var od = on(function (u) { return u.objective === 'O/D'; });
    rows.push({ what: 'On deck', who: names(od), status: od.length ? 'Filled' : 'Unfilled', tone: od.length ? 'good' : '' });
    if (this.vented) rows.push({ what: 'Ventilation', who: '—', status: 'Complete', tone: 'good' });

    units.forEach(function (u) {
      if (u.status === 'recycle' || u.status === 'rehab')
        rows.push({ what: u.status === 'recycle' ? 'Recycle' : 'Rehab', who: u.label,
                    status: left(u.backAt - self.clock) + ' remaining', tone: '' });
      else if (u.status === 'staged' && !u.isChief && u.role !== 'EMS' && !u.isCommand)
        rows.push({ what: 'No assignment', who: u.label, status: 'Staged ' + left(self.clock - (u.idleSince || self.clock)), tone: 'bad' });
    });
    var holder = this.command.transferredTo ? this.units[this.command.transferredTo] :
      units.filter(function (u) { return u.isCommand && u.status !== 'responding'; })[0];
    rows.push({ what: 'Command', who: holder ? holder.label : '—',
                status: (this.command.name || this.command.irr)
                  ? (this.command.name || 'Established') + (this.command.transferredTo ? ', transferred' : '') : 'Not established',
                tone: (this.command.name || this.command.irr) ? 'good' : 'bad' });
    return rows;
  };

  Engine.prototype.stepOrders = function () {
    var self = this;
    this.orders.forEach(function (o) {
      if (!o.voice || o.state !== 'readback' || !o.readback) return;
      if (self.clock - o.readback.at >= (o.readback.correct ? 8 : 20)) self.confirmOrder(o.id, true);
    });
  };

  /* auto: nobody answered the repeat-back in time and the crew has gone to work */
  Engine.prototype.confirmOrder = function (orderId, auto) {
    var o = this.orders.filter(function (x) { return x.id === orderId; })[0];
    if (!o || o.state !== 'readback') return;
    var cname = this.command.name || 'Command', self = this;
    function ok() {
      if (auto) return;
      if (o.voice) self.mark(cname, "That's correct.", { orderId: o.id });
      else self.say(cname, "That's correct.", 'command', { orderId: o.id });
    }

    if (o.readback && o.readback.correct === false) {
      /* a WRONG repeat-back that was confirmed, or let go — a scored miss */
      o.state = 'confirmed';
      o.confirmedWrong = true;
      ok();
      this.note(auto ? 'That repeat-back was wrong and nobody corrected it.'
        : 'That repeat-back was wrong and you confirmed it. The board wants a ' +
          'wrong repeat-back corrected.', 'bad');
    } else {
      o.state = 'confirmed';
      ok();
    }
    o.confirmedAt = this.clock;
    this.activate(o);
  };

  Engine.prototype.correctOrder = function (orderId) {
    var o = this.orders.filter(function (x) { return x.id === orderId; })[0];
    if (!o || o.state !== 'readback') return;
    var cname = this.command.name || 'Command';
    var u = this.units[o.to];
    o.correctedOnce = true;
    o.state = 'sent';
    if (o.voice) this.mark(cname, 'Negative. ' + u.label + ', ' + this.orderSentence(o), { orderId: o.id });
    else this.say(cname, 'Negative. ' + u.label + ', ' + this.orderSentence(o), 'command',
                  { orderId: o.id });
    BC.bus.emit('orderResent', o);
  };

  Engine.prototype.activate = function (o) {
    var u = this.units[o.to];
    if (!u) return;
    u.assignment = { task: o.task, location: o.location, objective: o.objective };
    u.objective = o.objective;
    u.status = 'moving';
    u.idleSince = null;
    u.workingSince = null;
    u.qh = 0; u.qhDoneAt = null;
    u.carrying = null;
    u.due = [];                 // "staged and available" is stale once you have a job
    if (!u.spot) u.spot = this.spotFor('Level One staging', u.id);
    u.target = this.spotFor(o.location, u.id);
    BC.bus.emit('state', this);
  };

  /* ── command actions ─────────────────────────────────────────── */
  Engine.prototype.submitIRR = function (irr) {
    this.command.irr = Object.assign({ at: this.clock }, irr);
    if (irr.commandName) {
      this.command.assumed = true;
      this.command.name = irr.commandName + ' Command';
      this.command.by = irr.by || 'E14';
    }
    if (irr.strategy) this.command.strategy = irr.strategy;
    if (irr.resource) this.command.resource = irr.resource;

    /* The action plan in the initial radio report IS the first-due engine's
       assignment. Put its crew to work, so the board matches what was said. */
    var selfUnit = this.units[irr.by] ||
      this.units[(this.scn.units.filter(function (u) { return u.isCommand; })[0] || {}).id];
    if (selfUnit && irr.task && irr.planLocation && irr.planObjective) {
      this.activate({ to: selfUnit.id, task: irr.task,
                      location: irr.planLocation, objective: irr.planObjective });
    }
    BC.bus.emit('state', this);
  };

  Engine.prototype.submitFollowup = function (fu) {
    this.command.followup = Object.assign({ at: this.clock }, fu);
    if (fu.accountability) this.command.accountability = fu.accountability;
    if (fu.strategy) this.command.strategy = fu.strategy;
    BC.bus.emit('state', this);
  };

  Engine.prototype.transferCommand = function (toUnitId, opts) {
    opts = opts || {};
    this.command.rundownGiven = !!opts.rundown;
    this.command.canGiven = !!opts.can;
    this.command.transferredTo = toUnitId;
    this.command.transferAt = this.clock;
    var u = this.units[toUnitId];
    var base = (this.command.name || 'Command');
    if (opts.quiet) this.mark(u ? u.label : toUnitId, 'Assumed ' + base + '.');
    else {
      this.say(u ? u.label : toUnitId, (u ? u.label : toUnitId) + ' is assuming ' + base + '.',
               'command');
      this.say('DISPATCH', 'Central copies, ' + (u ? u.label : toUnitId) + ' has ' + base +
               ' at ' + BC.fmtClock(this.clock) + '.', 'dispatch');
    }
    BC.bus.emit('state', this);
  };

  Engine.prototype.declareMayday = function (from, text) {
    this.mayday = { from: from, at: this.clock, acknowledged: false, parTaken: false, helpSent: false };
    this.say(from, text, 'mayday');
    BC.bus.emit('mayday', this.mayday);
  };

  /* has priority traffic come in that Command has not acknowledged? */
  Engine.prototype.unackedPriority = function () {
    var lastPri = 0, lastAck = 0, cname = this.command.name;
    this.log.forEach(function (l) {
      if (l.kind === 'priority' && l.from !== cname) lastPri = l.n;
      if (l.ackPriority) lastAck = l.n;
    });
    return lastPri > lastAck;
  };

  Engine.prototype.ackPriority = function () {
    if (!this.unackedPriority()) return;
    var cname = this.command.name || 'Command';
    this.say(cname, cname + ' copies the priority traffic. All units acknowledge.',
             'priority', { ackPriority: true });
  };

  Engine.prototype.ackMayday = function () {
    if (!this.mayday || this.mayday.acknowledged) return;
    this.mayday.acknowledged = true;
    this.mayday.ackAt = this.clock;
    var cname = this.command.name || 'Command';
    this.say(cname, cname + ' copies the Mayday. All units hold routine traffic, ' +
             'emergency traffic only.', 'mayday');
  };

  Engine.prototype.takePAR = function () {
    this.par.requestedAt = this.clock;
    if (this.mayday) this.mayday.parTaken = true;
    var cname = this.command.name || 'Command';
    this.say(cname, cname + ' to all units, give me a PAR.', 'command');
    var self = this;
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status === 'responding' || u.status === 'out') return;
      self.par.responded.push(id);
    });
  };

  Engine.prototype.applyInject = function (inj) {
    var self = this;
    if (inj.text) this.say(inj.from || 'SIM', inj.text, inj.kind || 'unit');
    var e = inj.effect || {};
    if (e.compartment && this.fire.comps[e.compartment]) {
      var c = this.fire.comps[e.compartment];
      c.level = Math.max(c.level, e.level || 3); c.t = 0;
    }
    if (e.findVictim && this.victims[e.findVictim]) {
      var v = this.victims[e.findVictim];
      if (v.status === 'inside') { v.status = 'located'; v.removeT = 0; }
    }
    if (e.mayday) this.declareMayday(inj.from || 'SIM', '');
    if (e.waterProblem) this.fire.waterProblem = true;
    if (e.requestPAR) this.par.requestedAt = this.par.requestedAt || this.clock;
    BC.bus.emit('state', this);
  };

  /* ── scoring ─────────────────────────────────────────────────── */
  Engine.prototype.autoScore = function () {
    var s = {}, c = this.command, t = this.scn.truth, self = this;
    var irr = c.irr, fu = c.followup;

    s['irr.onscene']  = !!(irr && irr.size && irr.height && irr.occupancy);
    s['irr.problem']  = !!(irr && irr.problem && irr.problemLocation);
    s['irr.plan']     = !!(irr && irr.task && irr.planLocation && irr.planObjective);
    s['irr.crew']     = !!(irr && irr.planObjective && irr.planObjective !== 'P/S');
    s['irr.strategy'] = !!(irr && irr.strategy);
    s['irr.resource'] = !!(irr && irr.resource);
    s['irr.command']  = !!(c.assumed && c.name);

    s['fu.360']       = !!(fu && fu.threeSixty && fu.basement != null && fu.safety);
    s['fu.account']   = !!(fu && fu.strategy && fu.accountability &&
                           BC.VOCAB.accountability.indexOf(fu.accountability) >= 0);

    var confirmed = this.orders.filter(function (o) { return o.state === 'confirmed'; });
    s['as.order'] = confirmed.length > 0 && confirmed.every(function (o) {
      return o.task && o.location && o.objective;
    });
    s['as.repeat'] = confirmed.length > 0 && confirmed.every(function (o) {
      return o.readback && !o.confirmedWrong;
    });

    var priorityHeard = this.log.some(function (l) { return l.kind === 'priority'; });
    var priorityAck = this.log.some(function (l) {
      return l.kind === 'priority' && l.from === (c.name || 'Command');
    });
    s['rp.priority'] = !priorityHeard || priorityAck ||
      this.log.some(function (l) { return l.ackPriority; });

    var reached = 0, announced = 0;
    Object.keys(this.benchmarks).forEach(function (k) {
      var b = self.benchmarks[k];
      if (b.reachedAt) { reached++; if (b.announcedAt) announced++; }
    });
    s['rp.bench'] = reached === 0 ? null : announced >= reached;

    s['ct.rundown'] = c.transferredTo ? !!c.rundownGiven : null;
    s['ct.can']     = c.transferredTo ? !!c.canGiven : null;

    s['md.format']  = this.mayday ? true : null;
    s['md.command'] = this.mayday ? !!(this.mayday.acknowledged && this.mayday.parTaken) : null;

    return s;
  };

  Engine.prototype.report = function () {
    var auto = this.autoScore(), self = this, lines = [];
    BC.RUBRIC.forEach(function (r) {
      /* The proctor's ear outranks the app on every line. And when the officer
         is commanding by voice the app never saw the report, so a line it could
         not hear is left unscored rather than marked wrong. */
      var m = self.manual[r.id];
      var v = m ? m === 'pass' : (r.auto ? auto[r.id] : null);
      if (!m && self.cfg.simple && v === false && /^(irr|fu|as)\./.test(r.id)) v = null;
      lines.push({ id: r.id, stage: r.stage, text: r.text, auto: r.auto, value: v });
    });
    var scored = lines.filter(function (l) { return l.value === true || l.value === false; });
    var passed = scored.filter(function (l) { return l.value === true; }).length;
    return {
      lines: lines, passed: passed, scored: scored.length,
      pct: scored.length ? Math.round(passed / scored.length * 100) : 0
    };
  };

  Engine.prototype.finish = function (reason) {
    if (this.ended) return;
    this.ended = true;
    this.running = false;
    this.endReason = reason || 'Exercise terminated.';
    this.say('SIM', 'Exercise complete — ' + this.endReason, 'system');
    BC.bus.emit('ended', this);
  };

  /* ── network snapshot ────────────────────────────────────────── */
  Engine.prototype.snapshot = function () {
    return {
      scenarioId: this.scn.id, clock: this.clock, running: this.running,
      ended: this.ended, endReason: this.endReason, promptLevel: this.promptLevel,
      cfg: this.cfg, address: this.address,
      units: this.units, fire: this.fire, victims: this.victims,
      command: this.command, benchmarks: this.benchmarks, orders: this.orders,
      mayday: this.mayday, par: this.par, seq: this.seq,
      search: this.search, vented: this.vented || null,
      logLen: this.log.length
    };
  };

  Engine.prototype.applySnapshot = function (s) {
    if (!s) return;
    if (s.cfg) { this.cfg = s.cfg; BC.BIND = s.cfg.bind || null; }
    if (s.scenarioId && s.scenarioId !== this.scn.id) {
      this.scn = BC.getScenario(s.scenarioId);
      this.reset();
    }
    if (s.address) this.address = s.address;
    this.clock = s.clock; this.running = s.running;
    this.ended = s.ended; this.endReason = s.endReason;
    this.promptLevel = s.promptLevel;
    this.units = s.units; this.fire = s.fire; this.victims = s.victims;
    this.command = s.command; this.benchmarks = s.benchmarks;
    this.orders = s.orders; this.mayday = s.mayday; this.par = s.par;
    if (s.search) this.search = s.search;
    this.vented = s.vented || null;
    BC.bus.emit('state', this);
  };

  Engine.prototype.levelWord = function (n) { return LEVEL_WORDS[BC.clamp(n, 0, 5)]; };

  BC.Engine = Engine;
  BC.LEVEL_WORDS = LEVEL_WORDS;

})(window.BC);
