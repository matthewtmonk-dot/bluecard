/* player.js — what a firefighter's phone shows in an instructor-led session.

   One picture, the cards that need an answer right now, and the transmit
   button. Nothing else. The radio traffic is on the radio; the board is the
   instructor's. A card appears when something is due — a line to say, an
   assignment to confirm, air getting low, a victim found — and goes away
   when it has been dealt with.

   Tapping a card does NOT talk for you. You say it on the radio; the tap
   tells the instructor's board what happened. The one exception is a phone
   with no microphone on the app's own radio, where the tap sends the line as
   text so the exercise can still run. */
(function (BC) {

  var $ = BC.$, esc = BC.esc;
  var P = { pick: null, irr: {}, fu: {}, dismissed: {}, phase: '', map: null };

  /* The fast tactics. `task` and `obj` are the board's own words, so the
     instructor's site plan and the scoring sheet read the same as before.
     "Booster back-up" is listed because crews are given it; the trainer does
     not define it and treats the crew as searching once they report it. */
  P.TACTICS = [
    { label: 'Fire control',  sub: 'attack line',            task: 'stretch an attack line', obj: 'F/C' },
    { label: 'Primary search', sub: '',                      task: 'primary search',         obj: 'P/S' },
    { label: 'On deck',       sub: '',                       task: 'on deck as the RIT',     obj: 'O/D' },
    { label: 'Quick hit',     sub: 'from outside',           task: 'quick hit',              obj: 'F/C' },
    { label: 'Booster back-up', sub: 'then primary search',  task: 'booster back-up',        obj: 'P/S' },
    { label: 'Water supply',  sub: '',                       task: 'establish water supply', obj: 'W/S' },
    { label: 'Roof report',   sub: '',                       task: 'give a roof report',     obj: 'RR', at: 'the roof' },
    { label: 'Ventilation',   sub: 'helps the search',       task: 'horizontal ventilation', obj: 'L/C' }
  ];

  /* The medic unit is not given a hose line. */
  P.EMS_TACTICS = [
    { label: 'Set up rehab',  sub: 'for crews coming out', task: 'set up rehab',  obj: 'RH' },
    { label: 'Patient care',  sub: 'take the patient',     task: 'patient care',  obj: 'PC' }
  ];
  /* what a crew is looking at once it is in position */
  P.SHOTS = { 'F/C': 'ranch-attack', 'P/S': 'ranch-search', 'O/D': 'shared-ondeck',
              'W/S': 'shared-water', 'RH': 'shared-rehab', 'PC': 'shared-medical' };

  P.active = function () { return !!(BC.App && BC.App.simple); };

  /* Did this person say it out loud themselves? Then keep it off the speaker. */
  P.quiet = function () {
    var e = BC.UI.eng;
    return (e && e.cfg.radio === 'real') || !!BC.Radio.micReady;
  };

  function send(a) { BC.UI.sendFn(a); }
  function card(parent, cls, html) {
    var d = BC.el('div', 'pv-card ' + (cls || ''));
    d.innerHTML = html;
    parent.appendChild(d);
    return d;
  }
  function btn(parent, cls, label, fn) {
    var b = BC.el('button', 'pv-btn ' + (cls || ''), label);
    b.onclick = fn;
    parent.appendChild(b);
    return b;
  }
  function locations(e) {
    var spots = (e.scn.plan && e.scn.plan.spots) || {};
    var list = Object.keys(spots).filter(function (k) { return k !== 'Level One staging'; });
    return list.length ? list : BC.VOCAB.location;
  }

  /* ═════════════ the cards ═════════════ */

  /* Rebuild the cards without replacing the ones that have not changed. The
     view is redrawn every couple of seconds as state arrives; swapping a
     button out from under a thumb loses the tap. */
  function sync(body, tmp) {
    var olds = [].slice.call(body.children), news = [].slice.call(tmp.children);
    news.forEach(function (n, i) {
      var o = olds[i];
      if (o && o.tagName === 'DETAILS' && n.tagName === 'DETAILS') n.open = o.open;
      if (o && o.outerHTML === n.outerHTML) return;
      if (o) body.replaceChild(n, o); else body.appendChild(n);
    });
    for (var i = news.length; i < olds.length; i++) body.removeChild(olds[i]);
  }
  function again() { BC.UI.renderActions(); }
  function mins(sec) { return Math.max(1, Math.ceil(sec / 60)); }

  /* Who is running the incident right now: the first-due officer until the
     transfer, the chief after it. */
  function inCharge(e, u) {
    return e.command.transferredTo ? e.command.transferredTo === u.id : !!u.isCommand;
  }

  P.render = function (body) {
    /* never rebuild under somebody's thumb while they are typing */
    if (body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    body.classList.add('pv');
    var tmp = document.createElement('div');
    P.build(tmp);
    sync(body, tmp);
  };

  P.build = function (body) {
    var e = BC.UI.eng, id = BC.UI.unitId, u = e.units[id];
    if (!u) { card(body, '', '<p>Waiting for a seat…</p>'); return; }
    var coach = e.promptLevel === 'coach', q = P.quiet(), c = e.command;
    var boss = inCharge(e, u), opening = u.isCommand && !c.transferredTo;

    /* ── where am I ── */
    var st = u.status, line, tone = '';
    if (!e.running && !e.clock) { line = 'Stand by for the alarm'; }
    else if (st === 'responding') { line = 'Responding — on scene in ' + BC.fmtClock(Math.max(0, u.arriveSec - e.clock)); }
    else if (st === 'recycle') { line = 'Changing cylinders — ready in ' + BC.fmtClock(Math.max(0, u.backAt - e.clock)); tone = 'amber'; }
    else if (st === 'rehab') { line = 'In rehab — back in ' + BC.fmtClock(Math.max(0, u.backAt - e.clock)); tone = 'amber'; }
    else if (u.assignment) {
      line = BC.objLabel(u.assignment.objective).replace(/^./, function (ch) { return ch.toUpperCase(); }) +
             ' — ' + u.assignment.location +
             (st === 'moving' ? ' (getting in position)' : '');
      tone = 'work';
    } else { line = u.isChief ? 'On scene' : 'On scene — no assignment'; }
    var head = card(body, 'pv-status ' + tone, '<b>' + esc(u.label) + '</b><span>' + esc(line) + '</span>');
    if (e.cfg.air.on && (u.air.on || u.air.pct < 100) && st !== 'recycle' && st !== 'rehab') {
      var pct = Math.round(u.air.pct), cls = pct <= e.cfg.air.lowPct ? 'low' : pct <= 50 ? 'half' : '';
      head.insertAdjacentHTML('beforeend',
        '<div class="pv-air ' + cls + '"><i style="width:' + pct + '%"></i><em>AIR ' + pct + '%</em></div>');
    }

    if (e.ended) {
      card(body, '', '<h4>Exercise complete</h4><p>' + esc(e.endReason || '') + '</p>');
      return;
    }

    /* ── what is coming, and when ── */
    if (st !== 'responding' && (e.running || e.clock)) P.coming(body, e, u, boss);

    /* ── MAYDAY in progress, anybody's ── */
    if (e.mayday) {
      card(body, 'red', '<h4>MAYDAY on the channel</h4><p>Emergency traffic only. ' +
        'Stay off the radio unless Command calls you.</p>');
    }

    /* ── a victim this crew found ── */
    Object.keys(e.victims).forEach(function (vid) {
      var v = e.victims[vid];
      if (v.foundBy !== u.id || v.reported || v.status === 'deceased') return;
      var vc = card(body, 'red', '<h4>You found a victim</h4><p>' + esc(v.label) + ', ' + esc(v.where) +
        '.</p>' + (coach ? '<p class="pv-say">Priority traffic — ' + esc(u.label) +
        ' to Command. We have a victim located on ' + esc(v.where) + '. We are removing.</p>' : ''));
      btn(vc, 'red', q ? 'I told Command' : 'Send priority traffic', function () {
        send({ kind: 'victimReport', id: vid, quiet: q });
      });
    });

    /* ── air ── */
    if (u.air.on) {
      if (u.air.low) {
        var a3 = card(body, 'red pulse', '<h4>LOW-AIR ALARM</h4><p>You should already be outside. ' +
          'Tell Command and get out now.</p>');
        btn(a3, 'red', 'Exiting to recycle', function () { send({ kind: 'recycle', quiet: q }); });
      } else if (u.air.exit && !P.dismissed['exit' + u.air.cycles]) {
        var a2 = card(body, 'amber', '<h4>Time to come out</h4><p>You are near your alarm. Leave now and ' +
          'you are out before it sounds.</p>' + (coach ? '<p class="pv-say">' + esc(u.label) +
          ' to Command, we are low on air and coming out to recycle. You will need another company ' +
          'on our assignment.</p>' : ''));
        btn(a2, 'amber', 'Exiting to recycle', function () { send({ kind: 'recycle', quiet: q }); });
        btn(a2, 'ghost', 'Stay and keep working', function () {
          P.dismissed['exit' + u.air.cycles] = true; again();
        });
      } else if (u.air.half && !u.air.saidHalf) {
        var a1 = card(body, 'amber', '<h4>Half your air</h4><p>Command needs to know now, so relief is ' +
          'on its way before you have to leave.</p>' + (coach ? '<p class="pv-say">' + esc(u.label) +
          ' to Command. We are at half our air. We will need relief on our assignment.</p>' : ''));
        btn(a1, 'amber', q ? 'I told Command' : 'Send it', function () { send({ kind: 'air', quiet: q }); });
      }
    }

    /* ── a line that is due ── */
    (u.due || []).forEach(function (ln) {
      var dc = card(body, 'blue', '<h4>Say this on the radio</h4><p class="pv-say">' + esc(ln.text) + '</p>' +
        (ln.hint && coach ? '<p class="pv-hint">' + esc(ln.hint) + '</p>' : ''));
      btn(dc, 'blue', q ? 'I said it' : 'Send it', function () {
        send({ kind: 'script', unitId: u.id, key: ln.key, quiet: q });
      });
    });

    /* ── still on the road ── */
    if (st === 'responding') {
      if (e.running) card(body, 'dim', '<p>Listen to the channel on the way in. ' +
        'What Command says now is what you will be expected to act on.</p>');
      if (u.isCommand && coach) P.boardCard(body);
      return;
    }

    /* ── choosing an assignment takes the screen until it is done ── */
    if (P.pick) { P.picker(body, e, u); return; }

    /* ── Command's opening: the initial report, then the follow-up ── */
    if (opening && !c.irr) P.stepIRR(body, e, u, coach);
    else if (opening && !c.followup) P.stepFollowup(body, e, u, coach);

    /* ── answers Command owes, before anything else ── */
    if (boss) P.bossNow(body, e, u, coach, q);

    /* ── this crew's own job ── */
    if (!u.isChief && st !== 'recycle' && st !== 'rehab' && !(opening && !c.irr)) {
      if (!u.assignment) {
        if (u.qhDoneAt != null && e.clock - u.qhDoneAt < 90) {
          card(body, 'blue', '<h4>Quick hit done</h4><p>The fire is darkened down and you have bought a ' +
            'few minutes. It is not out. ' + (boss ? 'Put your crew on the next job.'
              : 'Tell Command you are available.') + '</p>');
        }
        var ac = card(body, '', '<h4>' + (boss ? 'What is your crew doing?' : 'What did Command give you?') +
          '</h4><p class="pv-hint">' + (boss ? 'Say it on the radio, then tap it so the board shows it.'
            : 'Repeat it back on the radio first. Then tap it.') + '</p>');
        tacticGrid(ac, function (t) { P.pick = { unit: u.id, tactic: t }; again(); });
      } else {
        var wc = card(body, '', '<h4>' + (boss ? 'Your crew' : 'Your assignment') + '</h4><p>' +
          esc(u.assignment.task) + ' — ' + esc(u.assignment.location) + ' · <b>' +
          esc(u.assignment.objective) + '</b></p>');
        var g3 = BC.el('div', 'pv-grid two');
        btn(g3, 'ghost', 'Task complete', function () { send({ kind: 'taskDone', quiet: q }); });
        btn(g3, 'ghost', 'Go to recycle', function () { send({ kind: 'recycle', quiet: q }); });
        btn(g3, 'ghost', 'New assignment', function () { P.pick = { unit: u.id }; again(); });
        btn(g3, 'red', 'MAYDAY', function () {
          if (!confirm('Declare a Mayday for ' + u.label + '?')) return;
          send({ kind: 'mayday', text: 'Mayday, Mayday, Mayday. ' + u.label + '. I am on ' +
            u.assignment.location + '. I am separated from my crew and I need help.' });
        });
        wc.appendChild(g3);
        if (!boss && u.assignment.objective === 'P/S' && e.benchmarks.allclear.reachedAt != null && !u.saidAC) {
          var sc = card(body, 'blue', '<h4>Your search is complete</h4>' + (coach ? '<p class="pv-say">' +
            esc(u.label) + ' to Command, primary search is complete. We have an all clear.</p>'
            : '<p>Tell Command.</p>'));
          btn(sc, 'blue', q ? 'I told Command' : 'Send it', function () { send({ kind: 'allClear', quiet: q }); });
        }
        if (coach && !boss) wc.insertAdjacentHTML('beforeend',
          '<p class="pv-hint">CAN report: <b>C</b>onditions, <b>A</b>ctions, <b>N</b>eeds. ' +
          'Priority traffic is anything that may change the plan.</p>');
      }
    }

    /* ── the chief, before and at the transfer ── */
    if (u.isChief && !c.transferredTo) {
      var tc = card(body, 'blue', '<h4>Take the transfer</h4><p>Ask Command for the rundown and a CAN. ' +
        'Check positions match conditions, then assume command.</p>');
      btn(tc, 'blue', 'I have assumed command', function () { send({ kind: 'assume', quiet: q }); });
    }

    if (boss && !(opening && !c.irr)) P.bossBoard(body, e, u, coach, q);
  };

  function clockish(sec) {
    if (sec <= 20) return sec <= 0 ? 'any moment' : 'in about ' + sec + ' seconds';
    sec = Math.round(sec / 5) * 5;
    return sec < 60 ? 'in about ' + sec + ' seconds'
      : 'in about ' + Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  /* A card with no buttons on it, so it can tick every second without
     disturbing anything else: the picture of what this crew is doing, how
     long until it is in position, and when the next report will be due. */
  P.coming = function (body, e, u, boss) {
    var lines = [], a = u.assignment, shot = '';
    if (u.status === 'moving' && a) lines.push('<b>Getting in position</b> — ' + clockish(e.etaInPosition(u)));
    var pic = '';
    if (a && (u.status === 'moving' || u.status === 'working')) {
      var inside = (a.objective === 'F/C' || a.objective === 'P/S') && a.task !== 'quick hit';
      if (u.carrying) pic = (e.victims[u.carrying] && e.victims[u.carrying].removeT < 10) ? 'ranch-found' : 'shared-removal';
      else if (u.status === 'moving') pic = inside ? 'ranch-entry' : '';
      else if (a.task === 'give a roof report') pic = 'ranch-roof';
      else if (a.task !== 'quick hit') pic = P.SHOTS[a.objective] || '';
    }
    if (pic) shot = '<img class="pv-shot" alt="" src="img/lib/' + pic + '.jpg">';
    var tEta = a ? e.taskEta(u) : null;
    if (tEta != null && u.status === 'working') lines.push('<b>Done</b> — ' + clockish(tEta));
    var testing = e.promptLevel !== 'coach';
    if (u.status === 'recycle') shot = '<img class="pv-shot" alt="" src="img/lib/shared-scba.jpg">';
    if (u.status === 'rehab') shot = '<img class="pv-shot" alt="" src="img/lib/shared-rehab.jpg">';
    e.forecast().forEach(function (f) {
      var mine = (f.id === 'search' && a && a.objective === 'P/S' && a.area === f.area) ||
                 (f.id === 'quickhit' && f.unit === u.id) ||
                 ((f.id === 'water' || f.id === 'knockdown' || f.id === 'control') && a && a.objective === 'F/C');
      if (!mine && (!boss || testing)) return;
      if (f.sec == null && (!boss || testing)) return;
      lines.push('<b>' + esc(f.text) + '</b> — ' + (f.sec == null ? esc(f.why)
        : clockish(f.sec) + (f.atLeast ? ', if nobody is found' : '')));
    });
    if (!lines.length && !shot) return;
    card(body, 'pv-next', shot + (lines.length ? '<h4>Coming up</h4><p>' + lines.join('</p><p>') + '</p>' +
      (boss ? '<p class="pv-hint">A card appears when each one is reached. Announce it then.</p>' : '') : ''));
  };

  function tacticGrid(parent, onPick, list) {
    var g = BC.el('div', 'pv-grid');
    (list || P.TACTICS).forEach(function (t) {
      btn(g, 'ghost', '', function () { onPick(t); }).innerHTML =
        '<b>' + esc(t.label) + '</b>' + (t.sub ? '<small>' + esc(t.sub) + '</small>' : '');
    });
    parent.appendChild(g);
  }

  /* Pick a tactic, then where. Used for your own crew, for a unit Command is
     assigning, and for the crew's job inside the initial radio report. */
  P.picker = function (body, e, u) {
    var pk = P.pick, x = e.units[pk.unit];
    if (!x) { P.pick = null; return; }
    var who = pk.unit === u.id ? 'Your crew' : x.label;
    if (!pk.tactic) {
      var c1 = card(body, '', '<h4>' + esc(who) + ' — what is the assignment?</h4>');
      tacticGrid(c1, function (t) { pk.tactic = t; again(); }, x.role === 'EMS' ? P.EMS_TACTICS : null);
      if (pk.unit !== u.id && x.role !== 'EMS' && !x.isChief) {
        btn(c1, 'amber', 'Send to recycle', function () {
          P.pick = null; send({ kind: 'recycle', unitId: x.id, quiet: true }); again();
        });
      }
      btn(c1, 'ghost', 'Back', function () { P.pick = null; again(); });
      return;
    }
    if (pk.tactic.at) {
      var t0 = pk.tactic; P.pick = null;
      if (pk.irr) P.irr.t = { task: t0.task, obj: t0.obj, label: t0.label, location: t0.at };
      else if (pk.unit === u.id) send({ kind: 'selfAssign', unitId: u.id, task: t0.task, location: t0.at, objective: t0.obj });
      else send({ kind: 'assign', to: pk.unit, task: t0.task, location: t0.at, objective: t0.obj });
      again();
      return;
    }
    var c2 = card(body, '', '<h4>' + esc(who) + ' — ' + esc(pk.tactic.label.toLowerCase()) + ' — where?</h4>');
    var grid = BC.el('div', 'pv-grid');
    var places = locations(e);
    if (pk.tactic.obj === 'P/S') {
      /* a search is given by floor, and the button says where that floor stands */
      places = Object.keys(e.search.areas).map(function (k) { return e.search.areas[k].label; });
    }
    places.forEach(function (loc) {
      var ar = pk.tactic.obj === 'P/S' && Object.keys(e.search.areas).map(function (k) {
        return e.search.areas[k]; }).filter(function (z) { return z.label === loc; })[0];
      var tag = (!ar || e.promptLevel !== 'coach') ? '' : ar.done ? ' — all clear' : ar.progress ? ' — not finished' : ' — not searched';
      btn(grid, 'ghost', loc.replace(/^the /, '') + tag, function () {
        var t = pk.tactic;
        P.pick = null;
        if (pk.irr) P.irr.t = { task: t.task, obj: t.obj, label: t.label, location: loc };
        else if (pk.unit === u.id)
          send({ kind: 'selfAssign', unitId: u.id, task: t.task, location: loc, objective: t.obj });
        else send({ kind: 'assign', to: pk.unit, task: t.task, location: loc, objective: t.obj });
        again();
      });
    });
    c2.appendChild(grid);
    btn(c2, 'ghost', 'Back', function () { pk.tactic = null; again(); });
  };

  /* Step one. The officer gives the report on the radio; this records the
     three things the board needs from it — the command name, the strategy and
     what the first-due crew is doing — and puts that crew to work. */
  P.stepIRR = function (body, e, u, coach) {
    var d = P.irr;
    var ic = card(body, 'blue', '<h4>Step 1 — initial radio report</h4>' +
      (coach ? '<ol class="pv-ol"><li>Building — size, height, occupancy</li><li>Problem, and where it is</li>' +
        '<li>Action plan — task, location, objectives</li><li>Strategy</li>' +
        '<li>Resource determination</li><li>Assume and name command</li></ol>' : '') +
      '<p class="pv-hint">Give it on the radio. Then record it:</p>' +
      '<div class="pv-row"><input id="pvIrrName" class="pv-in" placeholder="Command name (the street)" value="' +
      esc(d.name || '') + '"></div>');
    ic.querySelector('#pvIrrName').oninput = function () { d.name = this.value; };
    var sg = BC.el('div', 'pv-grid three');
    BC.VOCAB.strategy.forEach(function (s) {
      btn(sg, d.strategy === s ? 'on' : 'ghost', s, function () { d.strategy = s; again(); });
    });
    ic.appendChild(sg);
    btn(ic, d.t ? 'on' : 'ghost', d.t ? 'Your crew: ' + esc(d.t.label.toLowerCase()) + ' — ' +
      esc(d.t.location.replace(/^the /, '')) : 'Your crew is doing… (tap to choose)',
      function () { P.pick = { unit: u.id, irr: true }; again(); });
    btn(ic, 'blue', 'Initial report given', function () {
      var nm = (ic.querySelector('#pvIrrName').value || d.name || '').trim();
      send({ kind: 'irrGiven', name: nm || null, strategy: d.strategy || null,
             task: d.t ? d.t.task : null, location: d.t ? d.t.location : null,
             objective: d.t ? d.t.obj : null });
      P.irr = {};
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      again();
    });
  };

  /* Step two. */
  P.stepFollowup = function (body, e, u, coach) {
    var d = P.fu;
    var fc = card(body, 'blue', '<h4>Step 2 — follow-up report</h4>' +
      (coach ? '<ol class="pv-ol"><li>Result of the 360</li><li>Basement</li><li>Safety concerns</li>' +
        '<li>Strategy confirmed</li><li>Accountability location</li></ol>' : '') +
      '<p class="pv-hint">Give it on the radio. Then tap your accountability location:</p>');
    var ag = BC.el('div', 'pv-grid');
    BC.VOCAB.accountability.forEach(function (a) {
      btn(ag, d.acc === a ? 'on' : 'ghost', a, function () { d.acc = a; again(); });
    });
    fc.appendChild(ag);
    btn(fc, 'blue', 'Follow-up given', function () {
      send({ kind: 'followupGiven', accountability: d.acc || null });
      P.fu = {};
      again();
    });
  };

  /* What the person in charge has to answer right now: a repeat-back, a
     benchmark that has been reached, and the companies waiting for a job. */
  P.bossNow = function (body, e, u, coach, q) {
    var c = e.command, cname = c.name || 'Command';

    e.orders.forEach(function (o) {
      if (!o.voice || o.state !== 'readback') return;
      var x = e.units[o.to], said = '';
      e.log.forEach(function (l) { if (l.orderId === o.id && l.readback) said = l.text; });
      var rc = card(body, 'blue', '<h4>' + esc(x ? x.label : o.to) + ' repeated it back</h4>' +
        '<p class="pv-say">' + esc(said || '') + '</p>');
      var rg = BC.el('div', 'pv-grid');
      btn(rg, 'blue', 'That\'s correct', function () { send({ kind: 'confirm', orderId: o.id }); again(); });
      btn(rg, 'ghost', 'Negative — say it again', function () { send({ kind: 'correct', orderId: o.id }); again(); });
      rc.appendChild(rg);
    });

    BC.VOCAB.benchmarks.forEach(function (b) {
      var s = e.benchmarks[b.id];
      if (s.reachedAt == null || s.announcedAt != null) return;
      var bc = card(body, 'amber', '<h4>Announce it: ' + esc(b.label.toLowerCase()) + '</h4>' +
        (coach ? '<p class="pv-say">' + esc(cname) + ' to Central, we have ' + esc(b.label.toLowerCase()) + '.</p>' : ''));
      btn(bc, 'amber', q ? 'I announced it' : 'Send it', function () {
        send({ kind: 'benchmark', id: b.id, quiet: q }); again();
      });
    });

    var others = Object.keys(e.units).map(function (k) { return e.units[k]; })
      .filter(function (x) { return x.id !== u.id; })
      .sort(function (a, b) { return a.arriveSec - b.arriveSec; });
    if (!others.length || !(e.running || e.clock)) return;
    body.appendChild(BC.el('p', 'pv-hint pv-head', 'Your companies — tap one to give it a job'));
    others.forEach(function (x) {
      var s = x.status, what, cls = '', can = false, label = 'Assign';
      var pend = e.orders.filter(function (o) { return o.to === x.id && o.voice && o.state === 'sent'; }).length;
      if (s === 'responding') { what = 'responding, about ' + mins(x.arriveSec - e.clock) + ' min out'; cls = 'dim'; }
      else if (s === 'recycle') what = 'changing cylinders, about ' + mins(x.backAt - e.clock) + ' min';
      else if (s === 'rehab') what = 'in rehab, about ' + mins(x.backAt - e.clock) + ' min';
      else if (pend) what = 'order given — waiting for the repeat-back';
      else if (x.isChief) what = 'on scene' + (c.transferredTo === x.id ? ', has command' : '');
      else if (x.carrying) { what = 'bringing a victim out'; cls = 'wait'; }
      else if (x.assignment) {
        what = x.assignment.task + ' — ' + x.assignment.location.replace(/^the /, '') +
          (s === 'moving' ? ' (getting in position)' : '') +
          (x.air.on ? ' · air ' + Math.round(x.air.pct / 10) * 10 + '%' : '');
        can = true; label = 'Change';
      } else if (x.role === 'EMS') { what = 'on scene, staged'; can = true; }
      else { what = 'on scene, waiting for an assignment'; cls = 'wait'; can = true; }
      if (e.promptLevel !== 'coach' && s !== 'responding' && !pend) {
        /* being tested: you keep track of who is doing what, the screen does not */
        what = x.isChief ? 'on scene' : 'on scene'; cls = ''; label = 'Assign'; can = !x.isChief;
      }
      var row = card(body, 'pv-unit ' + cls, '<div><b>' + esc(x.label) + '</b><span>' + esc(what) + '</span></div>');
      if (can) btn(row, cls === 'wait' ? 'amber' : 'ghost', label, function () { P.pick = { unit: x.id }; again(); });
    });
  };

  /* The standing board for whoever is in charge: the transfer, the command
     name and strategy, and every benchmark. */
  P.bossBoard = function (body, e, u, coach, q) {
    var c = e.command, chief = null;
    Object.keys(e.units).forEach(function (k) { if (e.units[k].isChief) chief = e.units[k]; });

    if (u.isCommand && chief && chief.status !== 'responding' && !c.transferredTo) {
      var xc = card(body, 'blue', '<h4>' + esc(chief.label) + ' is on scene</h4><p>You owe a unit rundown and a ' +
        'CAN report. The chief assumes command, confirms the strategy and makes the resource call.</p>');
      var xg = BC.el('div', 'pv-grid');
      btn(xg, c.rundownGiven ? 'on' : 'ghost', 'Rundown given', function () {
        if (!c.rundownGiven) send({ kind: 'cmdMark', what: 'rundown' }); again();
      });
      btn(xg, c.canGiven ? 'on' : 'ghost', 'CAN given', function () {
        if (!c.canGiven) send({ kind: 'cmdMark', what: 'can' }); again();
      });
      xc.appendChild(xg);
    }

    var cc = card(body, '', '<h4>Command board</h4>' +
      '<div class="pv-row"><input id="pvName" class="pv-in" placeholder="Command name (street)" value="' +
      esc((c.name || '').replace(/ Command$/, '')) + '"><button class="pv-btn ghost" id="pvNameGo">Set</button></div>');
    var sg = BC.el('div', 'pv-grid three');
    BC.VOCAB.strategy.forEach(function (s) {
      btn(sg, c.strategy === s ? 'on' : 'ghost', s, function () { send({ kind: 'cmdSet', strategy: s }); again(); });
    });
    cc.appendChild(sg);
    cc.querySelector('#pvNameGo').onclick = function () {
      var v = cc.querySelector('#pvName').value.trim();
      if (v) { document.activeElement.blur(); send({ kind: 'cmdSet', name: v, by: u.id }); again(); }
    };
    cc.appendChild(BC.el('p', 'pv-hint', 'Tap a benchmark as you announce it:'));
    var bg = BC.el('div', 'pv-grid two');
    BC.VOCAB.benchmarks.forEach(function (d) {
      var s = e.benchmarks[d.id];
      var b = btn(bg, s.announcedAt != null ? 'on' : 'ghost', d.label, function () {
        if (s.announcedAt == null) { send({ kind: 'benchmark', id: d.id, quiet: q }); again(); }
      });
      if (s.reachedAt != null && s.announcedAt == null) b.classList.add('ready');
    });
    cc.appendChild(bg);
    var lk = BC.el('button', 'link-btn', 'Open the full command tools');
    lk.onclick = function () { BC.App.setFullTools(true); };
    body.appendChild(lk);
  };

  /* The order of the department's own board, as a memory aid. Element names
     only — the wording is the officer's to supply. */
  P.boardCard = function (body) {
    var e = BC.UI.eng, done = !!(e.command.name);
    var d = BC.el('details', 'pv-card dim');
    if (!done) d.open = true;
    d.innerHTML = '<summary>Board order — initial radio report</summary><ol class="pv-ol">' +
      '<li>Building — size, height, occupancy</li><li>Problem, and where it is</li>' +
      '<li>Action plan — task, location, objectives</li><li>Strategy</li>' +
      '<li>Resource determination</li><li>Assume and name command</li></ol>' +
      '<p class="pv-hint">Then the follow-up: 360, basement, safety concerns, strategy, accountability location.</p>';
    body.appendChild(d);
  };

  /* ═════════════ the ride in ═════════════
     Four looks, the way the tablets did it: the map with your route, the
     street from above, the building from down the block, and pulling up. */
  P.approach = function () {
    var e = BC.UI.eng, ov = $('#approach'), stage = $('#sceneStage'), play = $('#play');
    if (!ov || !e) return;
    var u = e.units[BC.UI.unitId];
    /* the instructor keeps the scene in view even when riding a unit */
    var on = !!(u && u.status === 'responding' && e.cfg.approach && !e.ended &&
                BC.UI.role !== 'proctor');
    play.classList.toggle('enroute', on);
    if (!on) {
      if (P.phase) { P.phase = ''; P.map = null; ov.hidden = true; stage.classList.remove('ap-far', 'ap-near'); 
        if (u && u.status !== 'responding') BC.toast(u.label + ' is on scene.', 'good'); }
      return;
    }
    var f = e.clock / Math.max(1, u.arriveSec), sess = (BC.App && BC.App.session) || {};
    var hasMap = !!(sess.pin && typeof fetch === 'function' && location.protocol !== 'file:');
    /* a scenario with its own ride-in pictures shows them; the route map
       still comes first when the fire was pinned on the map */
    var ap = e.scn.approach && e.scn.approach.base;
    var phase = (!e.running && !e.clock) ? 'wait'
      : ap ? ((hasMap && f < 0.26) ? 'route' : f < 0.46 ? 'aerial' : f < 0.64 ? 'street' : f < 0.82 ? 'far' : 'near')
      : f < 0.4 ? 'route' : f < 0.68 ? 'street' : f < 0.86 ? 'far' : 'near';
    var eta = BC.fmtClock(Math.max(0, u.arriveSec - e.clock));
    ov.hidden = false;
    var cap = $('#apCap');
    var titles = {
      wait: ['Stand by', u.label + (u.home ? ' · ' + u.home : '')],
      route: ['Responding', (u.home ? 'From ' + u.home + ' · ' : '') + 'on scene in ' + eta],
      aerial: ['Responding', e.address + ' · on scene in ' + eta],
      street: ['Turning in', e.address + ' · ' + eta],
      far: ['Down the block', 'What can you see from here? · ' + eta],
      near: ['Pulling up', 'Get your report ready · ' + eta]
    };
    cap.innerHTML = '<b>' + esc(titles[phase][0]) + '</b><span>' + esc(titles[phase][1]) + '</span>';
    var shot = ap ? { aerial: 0, street: 1, far: 2, near: 3 }[phase] : null;
    stage.classList.toggle('ap-far', shot == null && phase === 'far');
    stage.classList.toggle('ap-near', shot == null && phase === 'near');
    ov.classList.toggle('see-through', shot == null && (phase === 'far' || phase === 'near'));
    if (phase === P.phase) return;
    P.phase = phase;
    var host = $('#apMap');
    host.innerHTML = ''; host.className = ''; P.map = null;
    if (shot != null) {
      var sm = BC.App && BC.App.isNarrow && BC.App.isNarrow() ? '-sm' : '';
      host.className = 'ap-photo';
      host.innerHTML = '<img alt="' + esc(titles[phase][0]) + '" src="' + esc(ap + shot + sm + '.jpg') + '">';
      if (shot < 3) { var nx = new Image(); nx.src = ap + (shot + 1) + sm + '.jpg'; }
      return;
    }
    if (phase === 'far' || phase === 'near') return;
    if (!hasMap || phase === 'wait') {
      host.className = 'ap-text';
      host.innerHTML = phase === 'wait'
        ? '<div><h3>' + esc(u.label) + '</h3><p>The alarm comes over the radio. Your pictures start when it does.</p></div>'
        : '<div><h3>' + esc(e.address) + '</h3><p>' + esc(e.scn.title) + '</p><p class="dim">' +
          (phase === 'route' ? 'You are en route.' : 'You are turning onto the street.') + '</p></div>';
      return;
    }
    var pin = sess.pin, home = sess.homes && sess.homes[u.id], route = sess.routes && sess.routes[u.id];
    if (phase === 'route') {
      P.map = new BC.Map(host, { layer: 'street', interactive: false, lat: pin[0], lon: pin[1], zoom: 13 });
      P.map.setLines(route ? [{ pts: route, cls: 'mine' }] : []);
      P.map.setMarkers([{ lat: pin[0], lon: pin[1], cls: 'fire', text: '' }].concat(
        home ? [{ lat: home[0], lon: home[1], cls: 'me', text: u.label }] : []));
      P.map.fit(route && route.length > 1 ? route : (home ? [home, pin] : [pin]), 36);
    } else {
      P.map = new BC.Map(host, { layer: 'aerial', interactive: false, lat: pin[0], lon: pin[1], zoom: 17 });
      P.map.setMarkers([{ lat: pin[0], lon: pin[1], cls: 'fire', text: '' }]);
    }
  };

  BC.Player = P;

})(window.BC);
