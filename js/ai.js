/* ai.js — runs any apparatus that no human is sitting in.
   In solo practice that is everybody but you. In a hosted session it is
   whichever seats nobody took. Units read back, sometimes wrongly, and
   report what they find. */
(function (BC) {

  function AI(engine) {
    this.eng = engine;
    this.enabled = {};          // unitId -> true when the computer runs it
    this.queue = [];            // delayed utterances
    this.wrongChance = 0;       // computer-run crews always repeat an order back correctly
    this.bind();
  }

  AI.prototype.takeAll = function (exceptIds) {
    var self = this, skip = exceptIds || [];
    Object.keys(this.eng.units).forEach(function (id) {
      self.enabled[id] = skip.indexOf(id) < 0;
    });
  };

  AI.prototype.release = function (id) { this.enabled[id] = false; };
  AI.prototype.take = function (id) { this.enabled[id] = true; };
  AI.prototype.runs = function (id) { return !!this.enabled[id]; };

  AI.prototype.later = function (sec, fn) {
    this.queue.push({ at: this.eng.clock + sec, fn: fn });
  };

  AI.prototype.tick = function () {
    var now = this.eng.clock, due = [], keep = [];
    this.queue.forEach(function (q) { (q.at <= now ? due : keep).push(q); });
    this.queue = keep;
    due.forEach(function (q) { try { q.fn(); } catch (e) { console.error(e); } });
  };

  /* ── wrong readbacks, the way they actually come out ───────────── */
  AI.prototype.garble = function (o) {
    var u = this.eng.units[o.to];
    var kinds = [];

    var prep = BC.taskPrep(o.task);
    var at = o.location ? ' ' + prep + ' ' + o.location : '';

    /* drop the objective entirely — the commonest one */
    kinds.push(u.label + ' copies, ' + o.task + at + '.');

    /* wrong side */
    var sides = ['the Alpha side', 'the Bravo side', 'the Charlie side', 'the Delta side'];
    var other = sides.filter(function (s) { return s !== o.location; });
    kinds.push(u.label + ' copies, ' + o.task + ' ' + prep + ' ' +
               other[Math.floor(Math.random() * other.length)] + ', ' +
               BC.objLabel(o.objective) + '.');

    /* wrong objective */
    var objs = BC.VOCAB.objective.filter(function (x) { return x.code !== o.objective; });
    kinds.push(u.label + ' copies, ' + o.task + at + ', ' +
               BC.objLabel(objs[Math.floor(Math.random() * objs.length)].code) + '.');

    /* bare acknowledgement — no repeat-back at all */
    kinds.push(u.label + ' copies.');

    return kinds[Math.floor(Math.random() * kinds.length)];
  };

  AI.prototype.bind = function () {
    var self = this, eng = this.eng;

    /* answer an order */
    BC.bus.on('orderSent', function (o) {
      if (!self.runs(o.to)) return;
      var delay = 2 + Math.floor(Math.random() * 4);
      self.later(delay, function () {
        if (!eng.orders.filter(function (x) { return x.id === o.id; })[0]) return;
        var wrong = !o.correctedOnce && Math.random() < self.wrongChance;
        eng.readback(o.id, !wrong, wrong ? self.garble(o) : null);
      });
    });

    BC.bus.on('orderResent', function (o) {
      if (!self.runs(o.to)) return;
      self.later(2 + Math.floor(Math.random() * 3), function () {
        eng.readback(o.id, true);
      });
    });

    /* scripted lines */
    BC.bus.on('scriptDue', function (d) {
      if (!self.runs(d.unit.id)) return;
      /* Go through transmitDue so the line is taken off the unit's pending
         list; otherwise it would also sit in the seat pane waiting to be
         read by a person who isn't there. */
      self.later(1 + Math.floor(Math.random() * 3), function () {
        eng.transmitDue(d.unit.id, d.key);
      });
    });

    /* a crew that finds somebody says so — this is the moment the
       exercise is really about */
    BC.bus.on('victimFound', function (d) {
      var searcher = d.unit || self.firstSearcher();
      if (!searcher || !self.runs(searcher.id)) return;
      self.later(2, function () { eng.reportVictim(searcher.id, d.victim.id, false); });
    });

    BC.bus.on('victimOut', function (v) {
      var searcher = eng.units[v.removedBy] || self.firstSearcher();
      if (!searcher || !self.runs(searcher.id)) return;
      var area = eng.search.areas[v.area];
      self.later(2, function () {
        var ems = Object.keys(eng.units).map(function (k) { return eng.units[k]; }).filter(function (x) {
          return x.role === 'EMS' && x.status !== 'responding';
        })[0];
        eng.say(searcher.label, searcher.label + ' to Command, we are out the ' +
          'Alpha side with ' + v.label.toLowerCase().replace(/ \(.*\)$/, '') + ', transferring to ' +
          (ems ? ems.label : 'EMS') + '. ' +
          (area && !area.done ? 'The primary search of ' + area.label + ' is not complete. ' : '') +
          searcher.label + ' is available.', 'unit',
          { photo: 'img/lib/shared-removal.jpg' });
      });
    });

    BC.bus.on('taskDone', function (d) {
      if (!live() || !self.runs(d.unit.id)) return;
      var u = d.unit;
      self.later(2, function () {
        var line;
        if (d.task === 'give a roof report') {
          var at = eng.fire.comps.attic, lv = at ? at.level : 0;
          line = u.label + ' to Command with a roof report. ' +
            (lv >= 4 ? 'Fire is through the roof. Nobody should be working under it.'
             : lv >= 3 ? 'Heavy smoke from the eaves and the roof is spongy. We have fire in the attic.'
             : lv >= 1 ? 'Smoke from the eaves and gable vents, the roof is holding. Check the attic.'
             : 'The roof is intact, no smoke or fire showing from it.') + ' ' + u.label + ' is available.';
        } else {
          line = u.label + ' to Command, ventilation is complete on ' + d.location + '. ' + u.label + ' is available.';
        }
        eng.say(u.label, line, 'unit');
      });
    });

    BC.bus.on('searchAreaDone', function (d) {
      if (!live()) return;
      var u = d.units.filter(function (x) { return self.runs(x.id); })[0];
      if (!u) return;
      var A = eng.search.areas, ids = Object.keys(A);
      var all = ids.every(function (k) { return A[k].done; });
      self.later(2, function () {
        eng.say(u.label, u.label + ' to Command, ' +
          (d.already ? d.area.label + ' has already been searched. '
                     : 'primary search of ' + d.area.label + ' is complete. ') +
          (all ? 'We have an all clear on the structure. ' : 'All clear on ' + d.area.label + '. ') +
          u.label + ' is available.', 'unit');
      });
    });

    /* Air. A computer-run crew manages its own the way NFPA 1404 describes:
       it tells Command early that it will need relief, and it is on its way
       out BEFORE the low-air alarm, not because of it. What Command does
       about the hole it leaves is the drill. */
    BC.bus.on('airHalf', function (u) {
      if (!self.runs(u.id)) return;
      self.later(1, function () {
        if (!u.assignment) return;
        eng.say(u.label, u.label + ' to Command. We are at half our air. ' +
                'We will need relief on our assignment.', 'unit');
      });
    });
    BC.bus.on('airExit', function (u) {
      if (!self.runs(u.id)) return;
      self.later(1, function () {
        if (!u.assignment) return;
        var was = eng.exitToRecycle(u.id);
        eng.say(u.label, u.label + ' to Command, we are low on air and coming out to ' +
                (was === 'rehab' ? 'go to rehab' : 'recycle') +
                '. You will need another company on our assignment.', 'unit');
      });
    });
    BC.bus.on('recycled', function (d) {
      if (!self.runs(d.unit.id)) return;
      self.later(2, function () {
        eng.say(d.unit.label, d.unit.label + ' to Command, ' + d.unit.label +
                (d.rehab ? ' is out of rehab' : ' is recycled') +
                ' and available on Alpha.', 'unit');
      });
    });

    /* A computer-run crew tells Command when its job is done, so Command has
       something to announce and a company to give the next job to. */
    function live() { return !BC.App || !BC.App.eng || BC.App.eng === eng; }
    function crews(obj) {
      return Object.keys(eng.units).map(function (k) { return eng.units[k]; }).filter(function (u) {
        return self.runs(u.id) && u.status === 'working' && u.assignment &&
               u.assignment.objective === obj && u.assignment.task !== 'quick hit';
      });
    }
    BC.bus.on('benchReached', function (b) {
      if (!live()) return;
      var list;
      if (b.id === 'allclear') {
        list = crews('P/S');
        if (!list.length) return;
        self.later(2, function () {
          eng.say(list[0].label, list[0].label + ' to Command, primary search is complete. ' +
                  'We have an all clear. ' + list[0].label + ' is available.', 'unit');
          list.forEach(function (u) { eng.release(u.id); });
        });
      }
      if (b.id === 'knockdown') {
        list = crews('F/C');
        if (!list.length) return;
        self.later(2, function () {
          eng.say(list[0].label, list[0].label + ' to Command, the fire is knocked down. ' +
                  'We are checking for extension.', 'unit');
        });
      }
      if (b.id === 'control') {
        list = crews('F/C');
        if (!list.length) return;
        self.later(2, function () {
          eng.say(list[0].label, list[0].label + ' to Command, the fire is out, no extension found. ' +
                  list[0].label + ' is available.', 'unit');
          list.forEach(function (u) { eng.release(u.id); });
        });
      }
    });
    BC.bus.on('patientCare', function (d) {
      if (!live() || !self.runs(d.unit.id)) return;
      self.later(5, function () {
        eng.say(d.unit.label, d.unit.label + ' to Command, we have the patient. ' +
                d.unit.label + ' is on patient care.', 'unit', { photo: 'img/lib/shared-medical.jpg' });
      });
    });
    BC.bus.on('quickHitDone', function (d) {
      if (!live() || !self.runs(d.unit.id)) return;
      self.later(1, function () {
        eng.say(d.unit.label, d.unit.label + ' to Command, quick hit is complete. The fire is ' +
                'darkened down. ' + d.unit.label + ' is available.', 'unit');
      });
    });

    /* in position */
    BC.bus.on('inPosition', function (u) {
      if (!self.runs(u.id) || !u.assignment) return;
      self.later(1, function () {
        var a = u.assignment, line;
        if (!a) return;          // already released, e.g. sent to a floor that was clear
        if (a.task === 'quick hit') line = u.label + ' to Command, we are hitting it from the outside.';
        else if (a.objective === 'RH') line = u.label + ' to Command, rehab is set up on ' + a.location + '.';
        else if (a.objective === 'PC') line = u.label + ' to Command, we are set up for patient care on ' + a.location + '.';
        else if (a.objective === 'F/C') line = u.label + ' to Command, we have water on the fire.';
        else if (a.objective === 'P/S') line = u.label + ' to Command, we are starting our primary.';
        else if (a.objective === 'W/S') line = u.label + ' to Command, we have a supply line established.';
        else if (a.objective === 'O/D') line = u.label + ' to Command, we are on deck on ' + a.location + '.';
        else line = u.label + ' to Command, we are in position on ' + a.location + '.';
        /* a picture of the thing just reported, where we have one */
        var shot = { 'W/S': 'water', 'O/D': 'ondeck', 'L/C': 'aerial', 'RH': 'rehab', 'PC': 'medical' }[a.objective];
        eng.say(u.label, line, 'unit',
                shot ? { photo: 'img/lib/shared-' + shot + '.jpg' } : null);
      });
    });
  };

  AI.prototype.firstSearcher = function () {
    var eng = this.eng, found = null;
    Object.keys(eng.units).forEach(function (id) {
      var u = eng.units[id];
      if (!found && u.status === 'working' && u.assignment && u.assignment.objective === 'P/S') found = u;
    });
    return found;
  };

  /* ── CAN report a unit gives when Command asks ─────────────────── */
  AI.prototype.askCAN = function (unitId) {
    var eng = this.eng, u = eng.units[unitId];
    if (!u) return;
    var cname = eng.command.name || 'Command';
    eng.say(cname, cname + ' to ' + u.label + ', give me a CAN report.', 'command');
    if (!this.runs(unitId)) return;
    var self = this;
    this.later(3, function () {
      var worst = eng.worstComp();
      var cond = worst ? worst.label.toLowerCase() + ' is ' + eng.levelWord(worst.level)
                       : 'conditions are improving';
      var act = u.assignment
        ? u.task || (u.assignment.task + ' on ' + u.assignment.location)
        : 'standing by';
      var line = u.label + ' to Command. Conditions — ' + cond + '. Actions — we are ' +
        (u.assignment ? u.assignment.task + ' on ' + u.assignment.location +
          ', assigned ' + BC.objLabel(u.assignment.objective) : 'staged with no assignment') +
        '. Needs — ' + (u.assignment ? 'nothing at this time' : 'an assignment') + '.';
      eng.say(u.label, line, 'unit');
    });
  };

  /* ── the chief drives the transfer ─────────────────────────────── */
  AI.prototype.chiefTransfer = function (chiefId, step) {
    var eng = this.eng, u = eng.units[chiefId];
    if (!u) return;
    var base = eng.command.name || 'Command';
    if (step === 'accept') {
      /* transferCommand announces the assumption itself — don't say it twice */
      eng.say(u.label, u.label + ' copies the rundown and the CAN report. ' +
              'Positions match conditions.', 'command');
      eng.transferCommand(chiefId, { rundown: true, can: true });
      var self = this;
      this.later(3, function () {
        eng.say(u.label, u.label + ' confirms we remain ' +
          (eng.command.strategy || 'offensive').toLowerCase() +
          '. Continue all units, no additional alarm at this time.', 'command');
      });
    }
  };

  BC.AI = AI;

})(window.BC);
