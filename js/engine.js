/* engine.js — the authoritative state machine.
   One of these runs per exercise: in solo play it is yours, in a hosted
   session it lives on the proctor's device and is broadcast to everyone. */
(function (BC) {

  var LEVEL_WORDS = ['clear', 'light smoke', 'smoke under pressure',
                     'working fire', 'fully involved', 'lost'];

  function Engine(scenarioId) {
    this.scn = BC.getScenario(scenarioId);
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

    this.units = {};
    scn.units.forEach(function (u) {
      /* label / type / staffing live in scenarios/apparatus.js, so a unit is
         renamed in one place and every scenario follows. */
      if (BC.applyApparatus) BC.applyApparatus(u);
      self.units[u.id] = {
        id: u.id, label: u.label, type: u.type, role: u.role,
        staffing: u.staffing, arriveSec: u.arriveSec,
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

    this.fire = { comps: {}, waterOnAt: null, waterProblem: false };
    scn.compartments.forEach(function (c) {
      self.fire.comps[c.id] = {
        id: c.id, label: c.label, level: c.level, t: 0, sup: 0,
        spreadFiredAt: null, collapsed: false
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
      this.say('DISPATCH', this.scn.dispatch, 'dispatch');
    }
    BC.bus.emit('state', this);
  };

  Engine.prototype.pause = function () { this.running = false; BC.bus.emit('state', this); };

  Engine.prototype.tick = function () {
    if (!this.running || this.ended) return;
    this.clock++;
    this.stepUnits();
    this.stepFire();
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
          /* ~5 plan-units a second puts a crew in position in 20–40 s */
          var step = Math.min(d, 5);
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

  /* ── fire ────────────────────────────────────────────────────── */
  Engine.prototype.suppressedComps = function () {
    var self = this, set = {};
    Object.keys(this.units).forEach(function (id) {
      var u = self.units[id];
      if (u.status !== 'working' || !u.assignment) return;
      if (u.assignment.objective !== 'F/C') return;
      if (self.fire.waterProblem) return;
      var c = self.locToComp(u.assignment.location);
      if (c) set[c] = true;
      else {                              /* exterior position — hit the worst one */
        var worst = self.worstComp();
        if (worst) set[worst.id] = true;
      }
    });
    return set;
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
  Engine.prototype.sceneLevel = function () {
    var self = this, n = 0;
    Object.keys(this.fire.comps).forEach(function (id) {
      n = Math.max(n, self.fire.comps[id].level || 0);
    });
    return n;
  };

  Engine.prototype.stepFire = function () {
    var self = this, scn = this.scn, sup = this.suppressedComps();

    scn.compartments.forEach(function (def) {
      var c = self.fire.comps[def.id];
      if (c.level <= 0) return;

      if (sup[c.id]) {
        /* water on it — knockSec of water buys you one level back */
        c.sup = (c.sup || 0) + 1;
        c.t = 0;
        if (c.sup >= (def.knockSec || 45)) {
          c.sup = 0;
          c.level = Math.max(0, c.level - 1);
          self.note(c.label + (c.level === 0 ? ' is out.' : ' is darkening down.'), 'good');
        }
        return;
      }
      c.sup = 0;

      /* growth stops at 5 — but a lost compartment still feeds the next one */
      if (c.level < 5) {
        c.t++;
        if (c.t >= (def.growSec || 70)) {
          c.t = 0;
          c.level++;
          self.note(c.label + ' — now ' + LEVEL_WORDS[c.level] + '.',
                    c.level >= 4 ? 'bad' : 'warn');
          if (def.collapseAt && c.level >= def.collapseAt && !c.collapsed) {
            c.collapsed = true;
            self.say('SIM', def.collapseNote || (c.label + ' has failed.'), 'priority');
          }
        }
      }

      /* spread */
      if (def.spreadTo && def.spreadTo.length && c.level >= (def.spreadAt || 3)) {
        if (c.spreadFiredAt == null) c.spreadFiredAt = self.clock;
        if (self.clock - c.spreadFiredAt >= (def.spreadDelay || 90)) {
          def.spreadTo.forEach(function (tid) {
            var t = self.fire.comps[tid];
            if (t && t.level === 0) {
              t.level = 1; t.t = 0;
              self.note('Fire has extended to ' + t.label.toLowerCase() + '.', 'bad');
              self.say('SIM', 'Conditions change — fire has extended to ' +
                       t.label.toLowerCase() + '.', 'priority');
            }
          });
          c.spreadFiredAt = self.clock;      /* allow re-spread later */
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

  Engine.prototype.stepVictims = function () {
    var self = this, scn = this.scn, crews = this.searching();
    this.searchProgress += crews;

    scn.victims.forEach(function (def) {
      var v = self.victims[def.id];
      if (v.status === 'removed' || v.status === 'deceased') return;

      var comp = self.fire.comps[def.compartment];
      var heat = comp ? comp.level : 0;
      if (heat > 0) v.exposure += (heat >= 3 ? 2 : 1);

      if (v.status === 'inside' && crews > 0) {
        v.find += crews;
        if (v.find >= def.findSec) {
          v.status = 'located';
          self.note(v.label + ' located on ' + def.where + '.', 'warn');
          BC.bus.emit('victimFound', { victim: v, def: def });
        }
      }
      if (v.status === 'located') {
        v.removeT++;
        if (v.removeT >= 35) {
          v.status = 'removed';
          self.note(v.label + ' removed from the structure.', 'good');
          BC.bus.emit('victimOut', v);
        }
      }
      if (v.exposure >= def.exposureSec && v.status !== 'removed') {
        v.status = 'deceased';
        self.note(v.label + ' — no longer viable. This one is on the clock, not on luck.', 'bad');
        self.say('SIM', 'Simulation note: ' + v.label.toLowerCase() + ' on ' + def.where +
                 ' did not survive.', 'system');
        BC.bus.emit('victimLost', v);
      }
    });
  };

  /* ── benchmarks ──────────────────────────────────────────────── */
  Engine.prototype.stepBenchmarks = function () {
    var self = this;
    var sup = Object.keys(this.suppressedComps()).length;
    if (sup > 0 && !this.benchmarks.water.reachedAt) {
      var anyWorking = false;
      Object.keys(this.units).forEach(function (id) {
        var u = self.units[id];
        if (u.status === 'working' && u.assignment && u.assignment.objective === 'F/C' &&
            self.clock - u.workingSince >= 15) anyWorking = true;
      });
      if (anyWorking) {
        this.benchmarks.water.reachedAt = this.clock;
        this.note('Water is on the fire. Command should announce this.', 'good');
      }
    }

    var vs = Object.keys(this.victims).map(function (k) { return self.victims[k]; });
    var searchedEnough = this.searchProgress > 240;
    var noneLeft = vs.every(function (v) { return v.status === 'removed' || v.status === 'deceased'; });
    if (!this.benchmarks.allclear.reachedAt && searchedEnough && noneLeft) {
      this.benchmarks.allclear.reachedAt = this.clock;
      this.note('Primary search is complete. Command should announce a primary all clear.', 'good');
    }

    var allOut = Object.keys(this.fire.comps).every(function (k) {
      return self.fire.comps[k].level <= 1;
    });
    if (!this.benchmarks.knockdown.reachedAt && allOut && this.benchmarks.water.reachedAt) {
      this.benchmarks.knockdown.reachedAt = this.clock;
      this.note('Fire is knocked down.', 'good');
    }
  };

  Engine.prototype.announce = function (id) {
    var b = this.benchmarks[id];
    if (!b || b.announcedAt) return;
    b.announcedAt = this.clock;
    var def = BC.VOCAB.benchmarks.filter(function (x) { return x.id === id; })[0];
    var cname = this.command.name || 'Command';
    this.say(cname, cname + ' to Central, we have ' + def.label.toLowerCase() + '.', 'benchmark');
    this.say('DISPATCH', 'Central copies ' + def.label.toLowerCase() + ' at ' +
             BC.fmtClock(this.clock) + '.', 'dispatch');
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
        u.due.push({ key: key, text: BC.fillUnits(line.text),
                     kind: line.kind || 'unit', hint: line.hint || '' });
        BC.bus.emit('scriptDue', { unit: u, line: line, key: key });
      });
    });
  };

  /* Transmit a line that was waiting on a unit. Used by the person in that
     seat (a button) and by the computer when it runs the seat. */
  Engine.prototype.transmitDue = function (unitId, key) {
    var u = this.units[unitId];
    if (!u) return null;
    var i = -1;
    for (var k = 0; k < u.due.length; k++) if (u.due[k].key === key) { i = k; break; }
    if (i < 0) return null;
    var line = u.due.splice(i, 1)[0];
    return this.say(u.label, line.text, line.kind);
  };

  /* ── the Order Model ─────────────────────────────────────────── */
  Engine.prototype.sendOrder = function (to, task, location, objective) {
    var u = this.units[to];
    if (!u) return null;
    var cname = this.command.name || 'Command';
    var o = {
      id: BC.uid(), to: to, task: task, location: location, objective: objective,
      sentAt: this.clock, state: 'sent', readback: null, correctedOnce: false
    };
    this.orders.push(o);
    this.say(cname, cname + ' to ' + u.label + '. ' + this.orderSentence(o), 'command',
             { orderId: o.id });
    BC.bus.emit('orderSent', o);
    return o;
  };

  Engine.prototype.orderSentence = function (o) {
    var objLabel = BC.objLabel(o.objective);
    var dupe = o.task.toLowerCase().indexOf(objLabel.toLowerCase()) >= 0;
    return o.task.charAt(0).toUpperCase() + o.task.slice(1) +
           (o.location ? ' ' + BC.taskPrep(o.task) + ' ' + o.location : '') +
           '. Your objective is ' + (dupe ? o.objective : objLabel) + '.';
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

  Engine.prototype.confirmOrder = function (orderId) {
    var o = this.orders.filter(function (x) { return x.id === orderId; })[0];
    if (!o || o.state !== 'readback') return;
    var cname = this.command.name || 'Command';

    if (o.readback && o.readback.correct === false) {
      /* Command confirmed a WRONG repeat-back — that is a scored miss */
      o.state = 'confirmed';
      o.confirmedWrong = true;
      this.say(cname, "That's correct.", 'command', { orderId: o.id });
      this.note('That repeat-back was wrong and you confirmed it. The board wants a ' +
                'wrong repeat-back corrected.', 'bad');
    } else {
      o.state = 'confirmed';
      this.say(cname, "That's correct.", 'command', { orderId: o.id });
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
    this.say(cname, 'Negative. ' + u.label + ', ' + this.orderSentence(o), 'command',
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
    this.say(u ? u.label : toUnitId, (u ? u.label : toUnitId) + ' is assuming ' + base + '.',
             'command');
    this.say('DISPATCH', 'Central copies, ' + (u ? u.label : toUnitId) + ' has ' + base +
             ' at ' + BC.fmtClock(this.clock) + '.', 'dispatch');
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
      var v = r.auto ? auto[r.id] : (self.manual[r.id] || null);
      if (!r.auto && self.manual[r.id]) v = self.manual[r.id] === 'pass';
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
      units: this.units, fire: this.fire, victims: this.victims,
      command: this.command, benchmarks: this.benchmarks, orders: this.orders,
      mayday: this.mayday, par: this.par, seq: this.seq,
      logLen: this.log.length
    };
  };

  Engine.prototype.applySnapshot = function (s) {
    if (!s) return;
    if (s.scenarioId && s.scenarioId !== this.scn.id) {
      this.scn = BC.getScenario(s.scenarioId);
      this.reset();
    }
    this.clock = s.clock; this.running = s.running;
    this.ended = s.ended; this.endReason = s.endReason;
    this.promptLevel = s.promptLevel;
    this.units = s.units; this.fire = s.fire; this.victims = s.victims;
    this.command = s.command; this.benchmarks = s.benchmarks;
    this.orders = s.orders; this.mayday = s.mayday; this.par = s.par;
    BC.bus.emit('state', this);
  };

  Engine.prototype.levelWord = function (n) { return LEVEL_WORDS[BC.clamp(n, 0, 5)]; };

  BC.Engine = Engine;
  BC.LEVEL_WORDS = LEVEL_WORDS;

})(window.BC);
