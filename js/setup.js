/* setup.js — the instructor's side of starting a session.

   One screen of choices, then the room card: the QR code, the people who
   have scanned it, and which seat each of them is in. Seats nobody takes are
   run by the computer, so the same screen works for one trainee or for six. */
(function (BC) {

  var $ = BC.$, esc = BC.esc, App = BC.App;
  var S = { pin: null, rows: [], live: false, map: null, autoAddr: '' };

  function field(label, inner) { return '<div class="field"><label>' + label + '</label>' + inner + '</div>'; }
  function select(id, opts, cur) {
    return '<select id="' + id + '">' + opts.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(cur) === String(o[0]) ? ' selected' : '') + '>' +
             esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  function stName(st) { return (st.num ? 'Station ' + st.num : st.name); }

  /* ═════════════ the setup screen ═════════════ */
  App.hostSetup = function (p) {
    var self = this, sv = BC.store.get('hostSetup', {}) || {};
    S.pin = null; S.rows = []; S.map = null; S.chief = ''; S.ems = ''; S.emsLate = 0; S.med = null;
    p.innerHTML = '<h3 style="margin:0 0 12px;font-size:16px">Run a session</h3>' +
      this.scenarioPicker(sv.scn) +
      field('Radio', select('radioPick', [
        ['builtin', 'Built-in radio — push-to-talk on the phones, recorded and replayable'],
        ['real', 'Department radios — the app runs the clock, pictures and board only']], sv.radio)) +
      field('Phones show', select('viewPick', [
        ['simple', 'Simple — the picture, pop-up cards and the transmit button'],
        ['full', 'Everything — scene, radio log, actions and site plan']], sv.view)) +
      field('Prompting', select('promptPick', [
        ['coach', 'Coach — cards show what to say'],
        ['test', 'Test — cards without the wording'],
        ['radio', 'Off']], sv.prompt)) +
      field('You are', '<select id="mePick"></select>') +
      '<div class="field-row">' +
      field('Air — minutes of work on a cylinder',
            '<input id="airMin" type="number" min="5" max="45" value="' + esc(sv.airMin || 15) + '">') +
      field('Air clock', select('airSpeed', [
        ['2', 'Twice as fast — comes up in a 10-minute drill'], ['1', 'Real time'],
        ['3', 'Three times as fast'], ['0', 'Off']], sv.airSpeed || '2')) + '</div>' +
      field('Fire pace', select('pacePick', [
        ['1.6', 'Relaxed — time to think and talk before it gets worse'],
        ['1', 'Standard'], ['0.7', 'Fast — for a crew that has done this before']], sv.pace || '1.6')) +
      field('Where is it', select('wherePick', [
        ['scn', 'The scenario\'s own street and units'],
        ['pin', 'Drop a pin on the map — the nearest stations respond']], 'scn')) +
      '<div id="pinBox" hidden>' +
        '<div class="pin-tools"><button type="button" class="mini-btn on" data-l="street">Streets</button>' +
        '<button type="button" class="mini-btn" data-l="aerial">Aerial</button>' +
        '<span id="pinMsg" class="hint" style="margin:0">Click the map where the fire is.</span></div>' +
        '<div id="pinMap" class="pin-map"></div>' +
        field('Street name for the dispatch', '<input id="pinAddr" placeholder="e.g. John Anderson Drive">') +
        field('Time between units', select('gapPick', [
          ['drill', 'Drill timing — a minute or two apart, in the order the map gives'],
          ['real', 'Real gaps — the actual difference in drive time']], 'drill')) +
        '<div id="respTable"></div>' +
        '<p class="hint">' + esc((BC.AGENCY || {}).credit || '') + ' Drive times are estimates for a drill, ' +
        'not a run card. The house is the scenario\'s, not whatever is really at the pin.</p>' +
      '</div>' +
      field('Your name', '<input id="nm" placeholder="Instructor" value="' + esc(this.myName) + '">') +
      '<p class="hint">Everyone else scans the code on the next screen. Any seat nobody takes is run by ' +
      'the computer, so this works with one trainee or a full response.</p>' +
      '<div class="btn-row" style="margin-top:14px"><button class="btn" id="go">Open the room</button>' +
      '<a class="link-btn" href="docs/Incident-Command-Board.pdf" target="_blank" rel="noopener">Print the command board</a></div>';

    function fillMe() {
      var scn = BC.getScenario($('#scnPick').value);
      $('#mePick').innerHTML = '<option value="">Instructor only — I run the board</option>' +
        scn.units.slice().sort(function (a, b) { return a.arriveSec - b.arriveSec; }).map(function (u) {
          return '<option value="' + esc(u.id) + '"' + (sv.me === u.id ? ' selected' : '') +
            '>Instructor, and riding ' + esc(u.label) + ' — ' + esc(u.role) + '</option>';
        }).join('');
      $('#scnBlurb').textContent = scn.blurb || '';
      if (S.rows.length) { orderByTime(); renderResp(); }
    }
    $('#scnPick').onchange = fillMe; fillMe();

    $('#wherePick').onchange = function () {
      var on = this.value === 'pin';
      $('#pinBox').hidden = !on;
      if (on && !S.map) startMap();
    };
    $('#gapPick').onchange = renderResp;

    $('#go').onclick = function () {
      var b = this;
      self.myName = $('#nm').value.trim() || 'Instructor';
      BC.store.set('name', self.myName);
      var speed = +$('#airSpeed').value, scnId = $('#scnPick').value;
      BC.store.set('hostSetup', { scn: scnId, radio: $('#radioPick').value, view: $('#viewPick').value,
        prompt: $('#promptPick').value, me: $('#mePick').value, airMin: +$('#airMin').value || 15,
        airSpeed: String(speed), pace: $('#pacePick').value });
      var cfg = {
        radio: $('#radioPick').value, simple: $('#viewPick').value === 'simple',
        pace: +$('#pacePick').value || 1.6,
        air: { on: speed > 0, workMin: Math.max(5, +$('#airMin').value || 15), speed: speed || 1 }
      };
      var prompt = $('#promptPick').value;
      var opts = { cfg: cfg, mySeat: $('#mePick').value || null, session: null };
      var go = function () { self.startHost(scnId, prompt, opts); };
      if ($('#wherePick').value !== 'pin' || !S.pin || !S.rows.length) { go(); return; }

      var built = buildBinding(BC.getScenario(scnId));
      cfg.bind = built.bind;
      cfg.address = $('#pinAddr').value.trim() || null;
      opts.session = { pin: S.pin, homes: built.homes, routes: {} };
      b.disabled = true; b.textContent = 'Working out the routes…';
      Promise.all(Object.keys(built.homes).map(function (uid) {
        return BC.Geo.route(built.homes[uid], S.pin).then(function (r) { opts.session.routes[uid] = r; });
      })).then(go, go);
    };
  };

  /* ═════════════ pin and response ═════════════ */
  function startMap() {
    var A = BC.AGENCY, host = $('#pinMap');
    if (!A) { host.textContent = 'No station data loaded.'; return; }
    S.map = new BC.Map(host, { lat: A.center[0], lon: A.center[1], zoom: A.zoom, onClick: dropPin });
    drawMarks();
    BC.$$('.pin-tools .mini-btn').forEach(function (b) {
      b.onclick = function () {
        BC.$$('.pin-tools .mini-btn').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); S.map.setLayer(b.dataset.l);
      };
    });
  }

  function drawMarks() {
    var m = BC.AGENCY.stations.filter(function (s) { return s.lat != null; }).map(function (s) {
      var un = primary(s);
      return { lat: s.lat, lon: s.lon, cls: 'stn', text: s.num || '•',
               title: stName(s) + (un ? ' — ' + un.label : '') + ' (' + s.agency + ')' };
    });
    if (S.pin) m.push({ lat: S.pin[0], lon: S.pin[1], cls: 'fire', text: '' });
    S.map.setMarkers(m);
  }

  function dropPin(lat, lon) {
    S.pin = [+lat.toFixed(5), +lon.toFixed(5)];
    drawMarks();
    $('#pinMsg').textContent = 'Working out who is closest…';
    var A = BC.AGENCY, near = BC.Geo.nearest(S.pin, 12);
    /* a station on the closest station's run card is a candidate even when it
       is not one of the twelve nearest in a straight line */
    near.slice(0, 2).forEach(function (st) {
      ((A.runCards || {})[st.id] || []).forEach(function (id) {
        var x = A.stations.filter(function (s) { return s.id === id && s.lat != null; })[0];
        if (x && near.indexOf(x) < 0) near.push(x);
      });
    });
    BC.Geo.driveTimes(S.pin, near).then(function (r) {
      S.live = r.live;
      S.rows = [];
      near.forEach(function (st, i) {
        /* one row per company: a station whose engine and ladder are staffed
           apart sends both */
        var line = (st.units || []).filter(function (x) { return LINE[x.type]; });
        var list = st.both ? line : [line[0] || null];
        list.forEach(function (un, k) {
          S.rows.push({ st: st, secs: r.secs[i], skip: !!st.sometimes, base: un, promo: null, why: '',
                        key: st.id + (k ? '#' + k : '') });
        });
      });
      S.rows.sort(function (a, b) { return a.secs - b.secs; });
      S.med = (A.medFor && A.medFor(S.pin, active()[0] && active()[0].st)) || null;
      orderRows();
      $('#pinMsg').textContent = r.live ? 'Drive times from the routing service.'
        : 'Routing service not reachable — these are straight-line estimates.';
      renderResp();
    });
    /* A street name for the dispatch. Only the road, never a house number —
       the building in the drill is not the one that is really there. */
    var box = $('#pinAddr');
    if (typeof fetch === 'function' && (!box.value || box.value === S.autoAddr)) {
      fetch('https://nominatim.openstreetmap.org/reverse?format=json&zoom=17&lat=' + S.pin[0] +
            '&lon=' + S.pin[1]).then(function (x) { return x.json(); }).then(function (j) {
        var road = j && j.address && (j.address.road || j.address.pedestrian);
        if (road && (!box.value || box.value === S.autoAddr)) { box.value = road; S.autoAddr = road; }
      }).catch(function () {});
    }
  }

  /* the scenario's apparatus slots, first due first; chief and EMS apart */
  function slots(scn) {
    var u = scn.units.slice().sort(function (a, b) { return a.arriveSec - b.arriveSec; });
    return {
      line: u.filter(function (x) { return !x.isChief && x.role !== 'EMS'; }),
      chief: u.filter(function (x) { return x.isChief; })[0] || null,
      ems: u.filter(function (x) { return x.role === 'EMS'; })[0] || null
    };
  }
  var LINE = { engine: 1, ladder: 1, squad: 1 };
  function primary(st) {
    return (st.units || []).filter(function (x) { return LINE[x.type]; })[0] || null;
  }
  function aerialOf(st) {
    return (st.units || []).filter(function (x) { return x.type === 'ladder'; })[0] || null;
  }
  function unitOf(r) {
    var typed = (BC.store.get('stationUnits', {}) || {})[r.key];
    if (typed) return { label: typed, type: (r.base || {}).type || 'engine', ok: true, typed: true };
    return r.promo || r.base;
  }
  function active() { return S.rows.filter(function (r) { return !r.skip; }); }

  /* Put the rows in the order the units are due. Drive time first; then the
     run card a member gave for the first-due station; then the county plan's
     aerial. After this the instructor can move rows by hand. */
  function orderRows() {
    var A = BC.AGENCY, K = slots(BC.getScenario($('#scnPick').value)).line.length;
    var act = active();
    S.rows.forEach(function (r) { r.promo = null; r.why = ''; });
    if (!act.length) return;
    var card = (A.runCards || {})[act[0].st.id];
    if (card) {
      var rank = function (r) { var i = card.indexOf(r.st.id); return i < 0 ? 99 : i; };
      S.rows = S.rows.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
        return (rank(a.r) - rank(b.r)) || (a.i - b.i);
      }).map(function (x) { return x.r; });
      S.rows.forEach(function (r) { if (rank(r) < 99 && rank(r) > 0) r.why = 'Run card for ' + stName(act[0].st) + '.'; });
      act = active();
    }
    var lim = (A.aerialWithinMin || 10) * 60;
    var has = act.slice(0, K).some(function (r) { var u = unitOf(r); return u && u.type === 'ladder'; });
    if (!has && act.length > K) {
      var cand = act.slice(K).filter(function (r) {
        return r.secs <= lim && ((r.base && r.base.type === 'ladder') || (!r.st.both && aerialOf(r.st)));
      }).sort(function (a, b) { return a.secs - b.secs; })[0];
      if (cand) {
        if (!cand.base || cand.base.type !== 'ladder') cand.promo = aerialOf(cand.st);
        cand.why = 'Closest aerial. The county plan sends one when it is within ' + (A.aerialWithinMin || 10) + ' minutes.';
        S.rows.splice(S.rows.indexOf(cand), 1);
        S.rows.splice(S.rows.indexOf(act[K - 1]), 0, cand);
      }
    }
  }

  function renderResp() {
    var host = $('#respTable');
    if (!host || !S.rows.length) return;
    var sl = slots(BC.getScenario($('#scnPick').value));
    var ord = ['First due', 'Second due', 'Third due', 'Fourth due', 'Fifth due'];
    var n = 0, first = active()[0];
    var h = '<table class="resp"><tr><th></th><th>Station</th><th>Drive</th><th>Unit on the radio</th><th></th></tr>';
    S.rows.forEach(function (r, i) {
      var un = unitOf(r), used = !r.skip && n < sl.line.length, slot = used ? ord[n++] : '';
      var flag = !un ? ['warnc', 'not entered — will be called "' + stName(r.st) + '"']
        : un.typed ? ['okc', 'typed on this device']
        : un.ok ? ['okc', 'confirmed' + (un.note ? ' · ' + un.note : '')] : ['warnc', un.note || 'confirm this'];
      h += '<tr class="' + (used ? '' : 'dim') + '"><td>' + slot + '</td><td><b>' +
        esc(stName(r.st)) + '</b><small>' + esc(r.st.name + ' · ' + r.st.agency) + '</small>' +
        (r.st.note ? '<small class="warnc">' + esc(r.st.note) + '</small>' : '') +
        (r.why ? '<small class="okc">' + esc(r.why) + '</small>' : '') + '</td><td>' +
        Math.max(1, Math.round(r.secs / 60)) + ' min</td><td>' +
        '<input data-row="' + i + '" value="' + esc(un ? un.label : '') + '" placeholder="type the unit">' +
        '<small class="' + flag[0] + '">' + esc(flag[1]) + '</small></td>' +
        '<td class="resp-ctl"><label title="Is this station responding?"><input type="checkbox" data-in="' + i + '"' +
        (r.skip ? '' : ' checked') + '></label>' +
        (i ? '<button type="button" class="mini-btn" data-up="' + i + '" title="Move up">▲</button>' : '') + '</td></tr>';
    });
    var bc = first && first.st.bc;
    if (sl.chief) h += '<tr><td>Chief</td><td colspan="2"><small>Takes the transfer. Arrives on the scenario\'s timing.</small></td>' +
      '<td><input id="respChief" value="' + esc(S.chief || bc || 'Battalion Chief') + '">' +
      (S.chief ? '' : '<small class="' + (bc && first.st.bcOk ? 'okc">confirmed · covers ' + esc(stName(first.st))
        : 'warnc">' + (bc ? 'Public listing — check against CAD.' : 'not known for this station')) + '</small>') +
      '</td><td></td></tr>';
    var med = S.med || { label: BC.APPARATUS[sl.ems ? sl.ems.id : ''] ? BC.APPARATUS[sl.ems.id].label : 'Med unit', ok: false, note: '' };
    if (sl.ems) h += '<tr><td>Med unit</td><td colspan="2"><select id="respEmsLate">' +
      [['0', 'Arrives on the scenario\'s timing'], ['300', 'Delayed — five minutes later'],
       ['600', 'Delayed — ten minutes later']].map(function (o) {
        return '<option value="' + o[0] + '"' + (String(S.emsLate || 0) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select><small>Med units float. The closest one may be coming from a long way off.</small></td>' +
      '<td><input id="respEms" value="' + esc(S.ems || med.label) + '">' +
      (S.ems ? '' : '<small class="' + (med.ok ? 'okc' : 'warnc') + '">' + esc(med.note) + '</small>') + '</td><td></td></tr>';
    host.innerHTML = h + '</table><p class="hint">Untick a station that is not coming. ▲ moves one up the order.</p>';
    BC.$$('#respTable input[data-row]').forEach(function (inp) {
      inp.onchange = function () {
        var r = S.rows[+inp.dataset.row], v = inp.value.trim(), pack = r.promo || r.base;
        BC.Geo.setUnit(r.key, (pack && pack.label === v) ? '' : v);
        renderResp();
      };
    });
    BC.$$('#respTable input[data-in]').forEach(function (c) {
      c.onchange = function () { S.rows[+c.dataset.in].skip = !c.checked; renderResp(); };
    });
    BC.$$('#respTable button[data-up]').forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.up, t = S.rows[i]; S.rows[i] = S.rows[i - 1]; S.rows[i - 1] = t; renderResp();
      };
    });
    if ($('#respChief')) $('#respChief').onchange = function () { S.chief = this.value.trim(); };
    if ($('#respEms')) $('#respEms').onchange = function () { S.ems = this.value.trim(); };
    if ($('#respEmsLate')) $('#respEmsLate').onchange = function () { S.emsLate = +this.value; };
  }

  function buildBinding(scn) {
    var sl = slots(scn), bind = {}, homes = {}, real = $('#gapPick').value === 'real';
    var act = active(), first = act.length ? act[0].secs : 0;
    sl.line.forEach(function (slot, i) {
      var r = act[i];
      if (!r) return;
      var un = unitOf(r);
      bind[slot.id] = {
        label: (un && un.label) || stName(r.st),
        home: stName(r.st), mins: Math.max(1, Math.round(r.secs / 60)),
        offset: real ? Math.min(600, Math.max(i * 30, r.secs - first)) : slot.arriveSec
      };
      homes[slot.id] = [r.st.lat, r.st.lon];
    });
    if (sl.chief && $('#respChief')) bind[sl.chief.id] = { label: $('#respChief').value.trim() || 'Battalion Chief' };
    if (sl.ems && $('#respEms')) bind[sl.ems.id] = {
      label: $('#respEms').value.trim() || BC.APPARATUS[sl.ems.id].label,
      offset: sl.ems.arriveSec + (S.emsLate || 0) };
    return { bind: bind, homes: homes };
  }

  /* ═════════════ the room card ═════════════ */
  App.showRoomCard = function () {
    var url = BC.Net.joinUrl(this.room), svg = '', e = this.eng, self = this;
    try { svg = BC.qr.svg(url, 188); }
    catch (x) { svg = '<div style="padding:20px;color:#333">QR unavailable</div>'; }
    var a = e.cfg.air, begun = !!(e.clock || e.running);
    BC.modal.open(
      '<h2>Room ' + esc(this.room) + '</h2>' +
      '<div class="qr-box">' + svg +
      '<div><div class="room-code">' + esc(this.room) + '</div>' +
      '<div class="join-url">' + esc(url) + '</div>' +
      '<p class="hint">' + esc(e.scn.title) + '<br>' +
      (e.cfg.radio === 'real' ? 'Department radios' : 'Built-in radio') + ' · ' +
      (e.cfg.simple ? 'simple phone view' : 'full phone view') + ' · ' +
      (a.on ? 'air ' + a.workMin + ' min' + (a.speed > 1 ? ' ×' + a.speed : '') : 'air off') + '</p></div></div>' +
      (location.protocol === 'file:'
        ? '<p class="hint" style="color:#fde68a;margin-top:14px">You opened this as a local ' +
          'file, so that address will not work on anyone else\'s phone. Use the GitHub Pages link.</p>' : '') +
      '<h3>Players <span id="pCount" class="hint"></span></h3><div class="roster" id="plist"></div>' +
      '<h3>Seats</h3><div class="roster" id="roster"></div>' +
      '<p class="hint">People are seated as they join: Command first, then the battalion chief, ' +
      'second due, third due. Move anyone with the menu beside their name. ' +
      'Every seat without a person is run by the computer.</p>' +
      '<div class="btn-row" style="margin-top:16px">' +
      (begun ? '' : '<button class="btn" id="mStart">Start the exercise</button>') +
      '<button class="btn btn-ghost" id="mClose">' + (begun ? 'Close' : 'Not yet') + '</button>' +
      '<a class="link-btn" href="docs/Incident-Command-Board.pdf" target="_blank" rel="noopener">Print the command board</a></div>');
    $('#mClose').onclick = function () { BC.modal.close(); };
    if ($('#mStart')) $('#mStart').onclick = function () { BC.modal.close(); self.dispatch({ kind: 'start' }); };
    this.renderRoom();
  };

  App.renderRoom = function () {
    var pl = $('#plist'), ro = $('#roster'), e = this.eng, self = this;
    if (!pl || !ro || !e) return;
    var ids = Object.keys(this.players || {});
    var units = Object.keys(e.units).map(function (k) { return e.units[k]; })
      .sort(function (a, b) { return a.arriveSec - b.arriveSec; });
    $('#pCount').textContent = ids.length ? '(' + ids.length + ')' : '';
    pl.innerHTML = ids.length ? ''
      : '<div class="roster-row"><span class="who">Waiting for people to scan the code…</span></div>';
    ids.forEach(function (src) {
      var p = self.players[src];
      var row = BC.el('div', 'roster-row' + (p.seat ? ' filled' : ''));
      row.innerHTML = '<b>' + esc(p.name || 'Connecting…') + '</b><select class="seat-sel">' +
        '<option value="">— not seated —</option>' + units.map(function (u) {
          return '<option value="' + esc(u.id) + '"' + (p.seat === u.id ? ' selected' : '') + '>' +
                 esc(u.label + ' — ' + u.role) + '</option>';
        }).join('') + '</select>';
      row.querySelector('select').onchange = function () { self.assignSeat(src, this.value || null); };
      pl.appendChild(row);
    });
    ro.innerHTML = units.map(function (u) {
      var who = u.seatBy;
      return '<div class="roster-row' + (who ? ' filled' : '') + '"><b>' + esc(u.label) + ' — ' + esc(u.role) +
        (u.isCommand ? ' (Command)' : '') + '</b><span class="who">' + esc(who || 'computer') +
        (u.mins ? ' · ' + u.mins + ' min out' : '') + '</span></div>';
    }).join('');
  };
  App.renderRoster = App.renderRoom;

  /* Put a player in a seat, or take them out of one (seatId null). Whoever was
     in that seat before is sent back to pick again. */
  App.assignSeat = function (src, seatId) {
    var e = this.eng, p = this.players[src], self = this;
    if (!p) return;
    if (seatId && seatId === this.seat) {
      BC.toast('That is the seat you are riding.', 'warn'); this.renderRoom(); return;
    }
    if (p.seat && e.units[p.seat]) {
      e.units[p.seat].seatBy = null; delete this.seats[p.seat]; this.ai.take(p.seat);
    }
    delete this.srcSeat[src]; p.seat = null;
    if (seatId && e.units[seatId]) {
      Object.keys(this.players).forEach(function (k) {
        if (k !== src && self.players[k].seat === seatId) {
          self.players[k].seat = null; delete self.srcSeat[k];
          BC.Net.toAll({ type: 'unseat', to: k });
        }
      });
      e.units[seatId].seatBy = p.name || 'Player'; this.seats[seatId] = p.name || 'Player';
      this.srcSeat[src] = seatId; this.ai.release(seatId); p.seat = seatId;
      BC.Net.toAll({ type: 'seatOk', to: src, seat: seatId });
    } else {
      BC.Net.toAll({ type: 'unseat', to: src });
    }
    this.pushFull();
    this.renderRoom();
    this.redraw();
  };

})(window.BC);
