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
  var P = { picking: null, dismissed: {}, phase: '', map: null };

  /* The fast tactics. `task` and `obj` are the board's own words, so the
     instructor's site plan and the scoring sheet read the same as before.
     "Booster back-up" is listed because crews are given it; the trainer does
     not define it and treats the crew as searching once they report it. */
  P.TACTICS = [
    { label: 'Fire control',  sub: 'attack line',            task: 'stretch an attack line', obj: 'F/C' },
    { label: 'Primary search', sub: '',                      task: 'primary search',         obj: 'P/S' },
    { label: 'Booster back-up', sub: 'then primary search',  task: 'booster back-up',        obj: 'P/S' },
    { label: 'Back-up line',  sub: '',                       task: 'back up line',           obj: 'F/C' },
    { label: 'On deck',       sub: '',                       task: 'on deck as the RIT',     obj: 'O/D' },
    { label: 'Water supply',  sub: '',                       task: 'establish water supply', obj: 'W/S' },
    { label: 'Quick hit',     sub: 'from outside',           task: 'quick hit',              obj: 'F/C' },
    { label: 'Ventilation',   sub: 'loss control',           task: 'horizontal ventilation', obj: 'L/C' }
  ];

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
  P.render = function (body) {
    var e = BC.UI.eng, id = BC.UI.unitId, u = e.units[id], role = BC.UI.role;
    /* never rebuild under somebody's thumb while they are typing */
    if (body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    body.innerHTML = '';
    body.classList.add('pv');
    if (!u) { card(body, '', '<p>Waiting for a seat…</p>'); return; }
    var coach = e.promptLevel === 'coach', q = P.quiet();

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
    } else { line = 'On scene — staged, no assignment'; }
    var head = card(body, 'pv-status ' + tone, '<b>' + esc(u.label) + '</b><span>' + esc(line) + '</span>');
    if (e.cfg.air.on && (u.air.on || u.air.pct < 100) && st !== 'recycle' && st !== 'rehab') {
      var pct = Math.round(u.air.pct), cls = pct <= e.cfg.air.lowPct ? 'low' : pct <= 50 ? 'half' : '';
      head.insertAdjacentHTML('beforeend',
        '<div class="pv-air ' + cls + '"><i style="width:' + pct + '%"></i><em>AIR ' + pct + '%</em></div>');
    }

    /* ── MAYDAY in progress, anybody's ── */
    if (e.mayday && !e.ended) {
      card(body, 'red', '<h4>MAYDAY on the channel</h4><p>Emergency traffic only. ' +
        'Stay off the radio unless Command calls you.</p>');
    }

    /* ── a victim this crew found ── */
    Object.keys(e.victims).forEach(function (vid) {
      var v = e.victims[vid];
      if (v.foundBy !== u.id || v.reported || v.status === 'deceased') return;
      var c = card(body, 'red', '<h4>You found a victim</h4><p>' + esc(v.label) + ', ' + esc(v.where) +
        '.</p>' + (coach ? '<p class="pv-say">Priority traffic — ' + esc(u.label) +
        ' to Command. We have a victim located on ' + esc(v.where) + '. We are removing.</p>' : ''));
      btn(c, 'red', q ? 'I told Command' : 'Send priority traffic', function () {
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
          P.dismissed['exit' + u.air.cycles] = true; BC.UI.renderActions();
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
      var c = card(body, 'blue', '<h4>Say this on the radio</h4><p class="pv-say">' + esc(ln.text) + '</p>' +
        (ln.hint && coach ? '<p class="pv-hint">' + esc(ln.hint) + '</p>' : ''));
      btn(c, 'blue', q ? 'I said it' : 'Send it', function () {
        send({ kind: 'script', unitId: u.id, key: ln.key, quiet: q });
      });
    });

    if (st === 'responding' || st === 'recycle' || st === 'rehab' || e.ended) {
      if (e.ended) card(body, '', '<h4>Exercise complete</h4><p>' + esc(e.endReason || '') + '</p>');
      else if (st === 'responding' && e.running) card(body, 'dim', '<p>Listen to the channel on the way in. ' +
        'What Command says now is what you will be expected to act on.</p>');
      P.cmdTools(body, u, role, true);
      return;
    }

    /* ── assignment ── */
    if (P.picking) {
      var pc = card(body, '', '<h4>' + esc(P.picking.label) + ' — where?</h4>');
      var grid = BC.el('div', 'pv-grid');
      locations(e).forEach(function (loc) {
        btn(grid, 'ghost', loc.replace(/^the /, ''), function () {
          var t = P.picking; P.picking = null;
          send({ kind: 'selfAssign', unitId: u.id, task: t.task, location: loc, objective: t.obj });
        });
      });
      pc.appendChild(grid);
      btn(pc, 'ghost', 'Back', function () { P.picking = null; BC.UI.renderActions(); });
    } else if (!u.assignment) {
      var ac = card(body, '', '<h4>' + (u.isCommand ? 'What is your crew doing?' : 'What did Command give you?') +
        '</h4><p class="pv-hint">' + (u.isCommand ? 'Say it in your report, then tap it so the board shows it.'
          : 'Repeat it back on the radio first. Then tap it.') + '</p>');
      var g2 = BC.el('div', 'pv-grid');
      P.TACTICS.forEach(function (t) {
        btn(g2, 'ghost', '<b>' + esc(t.label) + '</b>' + (t.sub ? '<small>' + esc(t.sub) + '</small>' : ''),
          function () { P.picking = t; BC.UI.renderActions(); }).innerHTML =
            '<b>' + esc(t.label) + '</b>' + (t.sub ? '<small>' + esc(t.sub) + '</small>' : '');
      });
      ac.appendChild(g2);
    } else {
      var wc = card(body, '', '<h4>Your assignment</h4><p>' + esc(u.assignment.task) + ' — ' +
        esc(u.assignment.location) + ' · <b>' + esc(u.assignment.objective) + '</b></p>');
      var g3 = BC.el('div', 'pv-grid two');
      btn(g3, 'ghost', 'Task complete', function () { send({ kind: 'taskDone', quiet: q }); });
      btn(g3, 'ghost', 'Go to recycle', function () { send({ kind: 'recycle', quiet: q }); });
      btn(g3, 'ghost', 'New assignment', function () { send({ kind: 'taskDone', quiet: true, silent: true }); });
      btn(g3, 'red', 'MAYDAY', function () {
        if (!confirm('Declare a Mayday for ' + u.label + '?')) return;
        send({ kind: 'mayday', text: 'Mayday, Mayday, Mayday. ' + u.label + '. I am on ' +
          u.assignment.location + '. I am separated from my crew and I need help.' });
      });
      wc.appendChild(g3);
      if (coach) wc.insertAdjacentHTML('beforeend',
        '<p class="pv-hint">CAN report: <b>C</b>onditions, <b>A</b>ctions, <b>N</b>eeds. ' +
        'Priority traffic is anything that may change the plan.</p>');
    }

    P.cmdTools(body, u, role, false);
  };

  /* The few things the officer in charge taps so the board keeps up with
     what was said: the command name, the strategy, and the benchmarks. */
  P.cmdTools = function (body, u, role, enroute) {
    var e = BC.UI.eng, c = e.command, chief = null;
    Object.keys(e.units).forEach(function (k) { if (e.units[k].isChief) chief = e.units[k]; });
    var inCharge = (role === 'command' && !c.transferredTo) || (role === 'chief' && c.transferredTo === u.id);

    if (role === 'chief' && !enroute && !c.transferredTo) {
      var tc = card(body, 'blue', '<h4>Take the transfer</h4><p>Ask Command for the rundown and a CAN. ' +
        'Check positions match conditions, then assume command.</p>');
      btn(tc, 'blue', 'I have assumed command', function () { send({ kind: 'assume', quiet: P.quiet() }); });
    }
    if (role === 'command' && !enroute && chief && chief.status !== 'responding' && !c.transferredTo) {
      card(body, 'blue', '<h4>' + esc(chief.label) + ' is on scene</h4><p>You owe a unit rundown and a ' +
        'CAN report. The chief assumes command, confirms the strategy and makes the resource call.</p>');
    }
    if (!inCharge || enroute) {
      if (role === 'command' && enroute && e.promptLevel === 'coach') P.boardCard(body);
      return;
    }

    var cc = card(body, '', '<h4>Command board</h4>' +
      '<div class="pv-row"><input id="pvName" class="text-tx" placeholder="Command name (street)" value="' +
      esc((c.name || '').replace(/ Command$/, '')) + '"><button class="pv-btn ghost" id="pvNameGo">Set</button></div>');
    var sg = BC.el('div', 'pv-grid three');
    BC.VOCAB.strategy.forEach(function (s) {
      btn(sg, c.strategy === s ? 'on' : 'ghost', s, function () { send({ kind: 'cmdSet', strategy: s }); });
    });
    cc.appendChild(sg);
    cc.querySelector('#pvNameGo').onclick = function () {
      var v = cc.querySelector('#pvName').value.trim();
      if (v) { document.activeElement.blur(); send({ kind: 'cmdSet', name: v, by: u.id }); }
    };
    var bh = BC.el('p', 'pv-hint', 'Tap a benchmark as you announce it:');
    cc.appendChild(bh);
    var bg = BC.el('div', 'pv-grid two');
    BC.VOCAB.benchmarks.forEach(function (d) {
      var s = e.benchmarks[d.id];
      var b = btn(bg, s.announcedAt != null ? 'on' : 'ghost', d.label, function () {
        if (s.announcedAt == null) send({ kind: 'benchmark', id: d.id, quiet: P.quiet() });
      });
      if (s.reachedAt != null && s.announcedAt == null) b.classList.add('ready');
    });
    cc.appendChild(bg);
    if (e.promptLevel === 'coach') P.boardCard(body);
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
