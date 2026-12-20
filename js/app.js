/* app.js — boot, lobby, seating, and the action loop.
   The host (solo player or proctor) owns the engine. Everyone else sends
   intents to the host and renders what comes back. */
(function (BC) {

  var $ = BC.$, esc = BC.esc;

  var App = {
    mode: null,          // solo | host | join
    eng: null, ai: null,
    isHost: false,
    room: null, meId: null, myName: '',
    seat: null,          // unit id I am sitting in
    role: 'proctor',
    timer: null, syncTimer: null,
    seats: {}            // unitId -> display name (host's record)
  };

  /* The SAME rule the stylesheet uses. A phone in landscape is wide but short,
     so width alone is the wrong test — that is what made landscape unusable. */
  var NARROW = '(max-width:860px),(max-height:560px)';
  App.isNarrow = function () {
    return window.matchMedia ? window.matchMedia(NARROW).matches
                             : window.innerWidth <= 860;
  };

  /* ═══════════════ LOBBY ═══════════════ */
  App.boot = function () {
    BC.Radio.initVoice();
    BC.FX.init($('#fireFx'));
    BC.Board.init($('#plan'));
    this.meId = BC.uid();
    this.myName = BC.store.get('name', '');
    BC.Radio.meId = this.meId;

    /* Audio needs one user gesture before a browser will let it play. The
       first tap on the page is that gesture, so incoming traffic is audible
       from the start instead of silently refused. */
    var unlock = function () {
      BC.Radio.unlock();
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);

    BC.bus.on('audioBlocked', function () {
      BC.toast('Your browser is holding back audio. Tap anywhere once, ' +
               'then transmissions will play as they come in.', 'warn');
    });

    var self = this;
    BC.$$('.mode-card').forEach(function (c) {
      c.onclick = function () { self.showPanel(c.dataset.mode); };
    });
    $('#btnAbout').onclick = function () { self.about(); };
    $('#modalX').onclick = function () { BC.modal.close(); };
    $('#modal').onclick = function (e) { if (e.target.id === 'modal') BC.modal.close(); };

    /* arriving from a QR code */
    var r = new URLSearchParams(location.search).get('r');
    if (r && /^[A-Z0-9]{4}$/i.test(r)) {
      this.showPanel('join', r.toUpperCase());
    }

    BC.bus.on('net', function (s) {
      var b = $('#netBadge');
      b.className = 'badge ' + (s === 'online' ? 'badge-ok' : s === 'failed' ? 'badge-warn' : 'badge-dim');
      b.textContent = s === 'online' ? 'Connected' : s === 'connecting' ? 'Connecting…'
        : s === 'failed' ? 'Could not reach the relay — solo play still works'
        : 'Offline — solo play works';
      var p = $('#roomPill');
      if (self.room) { p.hidden = false; p.textContent = self.room + (s === 'online' ? '' : ' ⚠'); }
    });
  };

  App.scenarioPicker = function (id) {
    return '<div class="field"><label>Scenario</label><select id="scnPick">' +
      BC.SCENARIOS.map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (s.id === id ? ' selected' : '') + '>' +
               esc(s.title) + '</option>';
      }).join('') + '</select></div>' +
      '<p class="hint" id="scnBlurb"></p>';
  };

  App.showPanel = function (mode, prefill) {
    var p = $('#lobbyPanel'), self = this;
    p.hidden = false;

    if (mode === 'solo') {
      p.innerHTML = '<h3 style="margin:0 0 12px;font-size:16px">Practice alone</h3>' +
        this.scenarioPicker() +
        '<div class="field"><label>Prompting</label><select id="promptPick">' +
        '<option value="coach">Coach — show me the board elements and examples</option>' +
        '<option value="test">Test — same controls, no hints</option>' +
        '</select></div>' +
        '<p class="hint">You are the first-arriving officer. Everyone else is run by the ' +
        'computer: they read back, they sometimes read back wrong, and they tell you what ' +
        'they find. Give orders by picking a unit, a task, a location and an objective.</p>' +
        '<div class="btn-row" style="margin-top:14px"><button class="btn" id="go">Start</button></div>';
      this.wireBlurb();
      $('#go').onclick = function () {
        self.startSolo($('#scnPick').value, $('#promptPick').value);
      };
    }

    if (mode === 'host') {
      p.innerHTML = '<h3 style="margin:0 0 12px;font-size:16px">Run a session</h3>' +
        this.scenarioPicker() +
        '<div class="field"><label>Prompting for the officer</label><select id="promptPick">' +
        '<option value="coach">Coach — prompts and examples on screen</option>' +
        '<option value="test">Test — controls only, no hints</option>' +
        '<option value="radio">Radio only — they command on the air, you score by ear</option>' +
        '</select></div>' +
        '<div class="field"><label>Your name</label>' +
        '<input id="nm" placeholder="Proctor" value="' + esc(this.myName) + '"></div>' +
        '<p class="hint">You get the site plan, the timestamped log and the injects. ' +
        'Everyone else scans the code. Any seat nobody takes is run by the computer, so ' +
        'you can run this with three people or with one.</p>' +
        '<div class="btn-row" style="margin-top:14px"><button class="btn" id="go">Open the room</button></div>';
      this.wireBlurb();
      $('#go').onclick = function () {
        self.myName = $('#nm').value.trim() || 'Proctor';
        BC.store.set('name', self.myName);
        self.startHost($('#scnPick').value, $('#promptPick').value);
      };
    }

    if (mode === 'join') {
      p.innerHTML = '<h3 style="margin:0 0 12px;font-size:16px">Join a session</h3>' +
        '<div class="field"><label>Room code</label>' +
        '<input id="rc" class="code-in" maxlength="4" placeholder="----" value="' +
        esc(prefill || '') + '"></div>' +
        '<div class="field"><label>Your name</label>' +
        '<input id="nm" placeholder="Lt. Smith" value="' + esc(this.myName) + '"></div>' +
        '<div class="btn-row"><button class="btn" id="go">Connect</button></div>' +
        '<div id="joinErr" class="err"></div>' +
        '<div id="seatPick"></div>';
      $('#rc').oninput = function () { this.value = this.value.toUpperCase(); };
      $('#go').onclick = function () {
        var code = $('#rc').value.trim().toUpperCase();
        if (!/^[A-Z0-9]{4}$/.test(code)) { $('#joinErr').textContent = 'Four characters.'; return; }
        self.myName = $('#nm').value.trim() || 'Firefighter';
        BC.store.set('name', self.myName);
        self.startJoin(code);
      };
      if (prefill) setTimeout(function () { $('#nm').focus(); }, 60);
    }
  };

  App.wireBlurb = function () {
    var upd = function () {
      var s = BC.getScenario($('#scnPick').value);
      $('#scnBlurb').textContent = s.blurb || '';
    };
    $('#scnPick').onchange = upd; upd();
  };

  /* ═══════════════ START MODES ═══════════════ */
  App.makeEngine = function (scnId, promptLevel) {
    var e = new BC.Engine(scnId);
    e.promptLevel = promptLevel || 'coach';
    BC.store.set('promptLevel', e.promptLevel);
    this.eng = e;
    this.ai = new BC.AI(e);
    BC.UI.eng = e; BC.UI.ai = this.ai;
    BC.UI.sendFn = this.dispatch.bind(this);
    return e;
  };

  App.startSolo = function (scnId, promptLevel) {
    this.mode = 'solo'; this.isHost = true;
    var e = this.makeEngine(scnId, promptLevel);
    this.seat = e.scn.units.filter(function (u) { return u.isCommand; })[0].id;
    this.role = 'command';
    this.ai.takeAll([this.seat]);
    e.units[this.seat].seatBy = 'You';
    this.enterPlay();
    e.start();
  };

  App.startHost = function (scnId, promptLevel) {
    this.mode = 'host'; this.isHost = true;
    var e = this.makeEngine(scnId, promptLevel);
    this.role = 'proctor'; this.seat = null;
    this.room = BC.roomCode();
    this.ai.takeAll([]);
    var self = this;
    BC.Net.onPacket = function (m) { self.onPacket(m); };
    BC.Net.join(this.room, true, this.meId);
    this.enterPlay();
    this.showRoomCard();
    this.syncTimer = setInterval(function () { self.broadcastState(); }, 2000);
  };

  App.startJoin = function (code) {
    this.mode = 'join'; this.isHost = false; this.room = code;
    var self = this;
    $('#joinErr').textContent = 'Connecting…';
    BC.Net.onPacket = function (m) { self.onPacket(m); };
    BC.Net.join(code, false, this.meId).then(function (ok) {
      if (!ok) {
        $('#joinErr').textContent =
          'Could not reach the relay. Check the connection, or practise alone instead.';
        return;
      }
      $('#joinErr').textContent = 'Connected. Waiting for the proctor…';
      BC.Net.toHost({ type: 'hello', from: self.meId, name: self.myName });
      setTimeout(function () {
        if (!self.eng) $('#joinErr').textContent =
          'Connected, but the proctor has not answered. Is the room code right?';
      }, 7000);
    });
  };

  /* ═══════════════ ROOM CARD / QR ═══════════════ */
  App.showRoomCard = function () {
    var url = BC.Net.joinUrl(this.room), svg = '';
    try { svg = BC.qr.svg(url, 188); }
    catch (e) { svg = '<div style="padding:20px;color:#333">QR unavailable</div>'; }
    var self = this;
    BC.modal.open(
      '<h2>Room ' + esc(this.room) + '</h2>' +
      '<p>Have everyone scan this, or type the code at the same web address.</p>' +
      '<div class="qr-box">' + svg +
      '<div><div class="room-code">' + esc(this.room) + '</div>' +
      '<div class="join-url">' + esc(url) + '</div></div></div>' +
      (location.protocol === 'file:'
        ? '<p class="hint" style="color:#fde68a;margin-top:14px">You opened this as a local ' +
          'file, so that address will not work on anyone else\'s phone. Put the folder on ' +
          'GitHub Pages (see the README) and share that link instead.</p>' : '') +
      '<h3>Seats</h3><div class="roster" id="roster"></div>' +
      '<p class="hint">Any seat nobody takes is run by the computer.</p>' +
      '<div class="btn-row" style="margin-top:16px">' +
      '<button class="btn" id="mClose">Start seating</button></div>');
    $('#mClose').onclick = function () { BC.modal.close(); };
    this.renderRoster();
  };

  App.renderRoster = function () {
    var host = $('#roster');
    if (!host || !this.eng) return;
    var e = this.eng, self = this;
    host.innerHTML = e.scn.units.filter(function (u) { return u.seat; }).map(function (u) {
      var who = self.seats[u.id];
      return '<div class="roster-row' + (who ? ' filled' : '') + '"><b>' + esc(u.label) +
        ' — ' + esc(u.role) + (u.isCommand ? ' (Command)' : '') + '</b>' +
        '<span class="who">' + esc(who || 'computer') + '</span></div>';
    }).join('');
  };

  /* ═══════════════ NETWORK ═══════════════ */
  App.onPacket = function (m) {
    var self = this;

    if (this.isHost) {
      if (m.type === 'hello') { this.pushFull(); return; }
      if (m.type === 'sit') {
        var u = this.eng.units[m.seat];
        if (!u || (u.seatBy && u.seatBy !== m.name)) {
          BC.Net.toAll({ type: 'seatDenied', to: m.src, seat: m.seat }); return;
        }
        u.seatBy = m.name;
        this.seats[m.seat] = m.name;
        this.srcSeat = this.srcSeat || {};
        this.srcSeat[m.src] = m.seat;
        this.ai.release(m.seat);
        BC.Net.toAll({ type: 'seatOk', to: m.src, seat: m.seat });
        this.renderRoster();
        BC.toast(m.name + ' took ' + u.label, 'good');
        this.pushFull();
        return;
      }
      if (m.type === 'act') { this.apply(m.action, m.src); return; }
      return;
    }

    /* client side */
    if (m.type === 'full') {
      if (!this.eng) {
        this.makeEngine(m.snap.scenarioId, m.snap.promptLevel);
        this.ai.takeAll([]);                    // clients never run AI
        Object.keys(this.ai.enabled).forEach(function (k) { self.ai.enabled[k] = false; });
      }
      this.eng.applySnapshot(m.snap);
      this.eng.log = m.log || [];
      if (!this.seat) { this.offerSeats(); }
      else { BC.UI.rebuildLog(); this.redraw(); }
      return;
    }
    if (m.type === 'state' && this.eng) { this.eng.applySnapshot(m.snap); this.redraw(); return; }
    if (m.type === 'log' && this.eng) {
      if (this.eng.log.some(function (l) { return l.n === m.entry.n; })) return;
      this.eng.log.push(m.entry);
      BC.UI.addLog(m.entry);
      this.hearEntry(m.entry);
      return;
    }
    if (m.type === 'seatOk' && m.to === this.meId) {
      this.takeSeatLocal(m.seat);
      return;
    }
    if (m.type === 'seatDenied' && m.to === this.meId) {
      BC.toast('Somebody already has that seat.', 'warn');
      this.offerSeats();
      return;
    }
  };

  /* What a new log entry sounds like on THIS device. Voice clips play
     themselves, in order, one at a time; text is read aloud by the synthetic
     voice when that is switched on. A clip we recorded ourselves is skipped —
     we already heard it when we said it. */
  App.hearEntry = function (entry) {
    if (!entry) return;
    if (!entry.clip) { BC.Radio.speak(entry.text); return; }
    if (BC.Radio.isMine(entry.clip)) return;
    if (BC.Radio.store(entry.n, entry.clip)) BC.Radio.enqueue(entry.n);
  };

  App.pushFull = function () {
    /* The catch-up snapshot carries the transcript but NOT the recorded audio.
       A dozen clips of base64 would blow past the broker's message size and
       the whole snapshot would be dropped, which is worse than a late joiner
       missing audio from before they arrived. The play button on those lines
       says the audio was not captured here. */
    var log = this.eng.log.slice(-120).map(function (l) {
      if (!l.clip || !l.clip.b64) return l;
      var copy = {}, k;
      for (k in l) copy[k] = l[k];
      copy.clip = { dur: l.clip.dur, mime: l.clip.mime, src: l.clip.src, gone: true };
      return copy;
    });
    BC.Net.toAll({ type: 'full', snap: this.eng.snapshot(), log: log });
  };
  App.broadcastState = function () {
    if (!this.isHost || !BC.Net.mqtt) return;
    BC.Net.state({ type: 'state', snap: this.eng.snapshot() });
  };

  App.offerSeats = function () {
    var e = this.eng, self = this;
    var html = '<h2>Pick your apparatus</h2><p>' + esc(e.scn.title) + '</p><div class="seat-grid">';
    e.scn.units.filter(function (u) { return u.seat; }).forEach(function (u) {
      var live = e.units[u.id];
      var taken = !!(live && live.seatBy);
      html += '<button class="seat-card" data-seat="' + esc(u.id) + '"' +
        (taken ? ' disabled' : '') + '><b>' + esc(u.label) + '</b><span>' + esc(u.role) +
        '</span>' + (u.isCommand ? '<em>you will be Command</em>'
                   : u.isChief ? '<em>takes the transfer</em>' : '') +
        (taken ? '<span>taken by ' + esc(live.seatBy) + '</span>' : '') + '</button>';
    });
    html += '</div>';
    BC.modal.open(html);
    BC.$$('.seat-card').forEach(function (b) {
      b.onclick = function () {
        BC.Net.toHost({ type: 'sit', seat: b.dataset.seat, name: self.myName, src: self.meId });
        b.textContent = 'Asking…';
      };
    });
  };

  App.takeSeatLocal = function (seatId) {
    this.seat = seatId;
    var def = this.eng.scn.units.filter(function (u) { return u.id === seatId; })[0];
    this.role = def.isCommand ? 'command' : def.isChief ? 'chief' : 'unit';
    this.eng.units[seatId].seatBy = this.myName;
    BC.modal.close();
    if ($('#play').classList.contains('active')) this.redraw();
    else this.enterPlay();
    BC.UI.rebuildLog();
  };

  /* ═══════════════ ACTIONS ═══════════════ */
  App.dispatch = function (action) {
    if (this.isHost) { this.apply(action, this.meId); return; }
    if (!BC.Net.toHost({ type: 'act', action: action, src: this.meId })) {
      BC.toast(action.kind === 'voice'
        ? 'That transmission was too long to send. Keep it under about twenty seconds.'
        : 'That did not reach the proctor — check the connection badge.', 'bad');
    }
  };

  App.apply = function (a, src) {
    var e = this.eng, self = this;
    if (!e) return;
    var who = this.unitForSrc(src);
    var cname = e.command.name || 'Command';

    switch (a.kind) {
      case 'start':  e.start(); break;
      case 'pause':  e.pause(); break;
      case 'end':    e.finish('Ended by the proctor.'); break;

      case 'irr':
        e.submitIRR(Object.assign({ by: who }, a.irr));
        e.say(e.units[who] ? e.units[who].label : BC.unitLabel('E14'), a.text, 'command');
        e.say('DISPATCH', 'Central copies ' + (e.command.name || 'Command') + ' at ' +
              BC.fmtClock(e.clock) + '.', 'dispatch');
        break;

      case 'followup':
        e.submitFollowup(a.followup);
        e.say(cname, a.text, 'command');
        break;

      case 'order':
        e.sendOrder(a.to, a.task, a.location, a.objective);
        break;
      case 'readback':
        e.readback(a.orderId, a.correct);
        break;
      case 'confirm':
        e.confirmOrder(a.orderId);
        break;
      case 'correct':
        e.correctOrder(a.orderId);
        break;

      case 'benchmark': e.announce(a.id); break;
      case 'askCan':    this.ai.askCAN(a.to); break;
      case 'par':       e.takePAR(); break;
      case 'ackMayday':   e.ackMayday(); break;
      case 'ackPriority': e.ackPriority(); break;

      case 'shift':
        e.say(cname, cname + ' to all units — emergency traffic. We are shifting to a ' +
              'defensive strategy. All units exit the structure and give me a PAR on exit.',
              'mayday');
        e.command.strategy = 'Defensive';
        Object.keys(e.units).forEach(function (id) {
          var u = e.units[id];
          if (u.status === 'working' || u.status === 'moving') {
            u.assignment = null; u.objective = null;
            u.status = 'staged';
            u.spot = e.spotFor('Level One staging', id);
          }
        });
        break;

      case 'rundown':
        e.command.rundownGiven = true;
        e.say(cname, cname + ' rundown — ' + a.text + '.', 'command');
        break;

      case 'commandCan': {
        var worst = e.worstComp();
        var needs = [];
        Object.keys(e.units).forEach(function (id) {
          if (!e.units[id].assignment && e.units[id].status === 'staged')
            needs.push(e.units[id].label);
        });
        e.command.canGiven = true;
        e.say(cname, cname + ' CAN report. Conditions — ' +
          (worst ? worst.label.toLowerCase() + ' is ' + e.levelWord(worst.level)
                 : 'fire is knocked down') + ', we are ' +
          (e.command.strategy || 'offensive').toLowerCase() + '. Actions — ' +
          (Object.keys(e.units).filter(function (id) { return e.units[id].assignment; }).length ||
           'no') + ' companies assigned and working. Needs — ' +
          (needs.length ? 'assignments for ' + needs.join(' and ')
                        : 'nothing additional at this time') + '.', 'command');
        break;
      }

      case 'assume':
        e.transferCommand(who, { rundown: e.command.rundownGiven, can: e.command.canGiven });
        break;

      case 'chiefConfirm':
        e.say(e.units[who] ? e.units[who].label : BC.unitLabel('B10'),
          'We remain ' + (e.command.strategy || 'offensive').toLowerCase() +
          '. Continue all units, no additional alarm at this time.', 'command');
        break;

      case 'mayday':
        e.declareMayday(e.units[who] ? e.units[who].label : 'SIM', a.text);
        break;

      case 'inject': {
        var inj = e.scn.injects.filter(function (i) { return i.id === a.id; })[0];
        if (inj) e.applyInject(inj);
        break;
      }

      case 'say':
        e.say(a.from || (e.units[who] ? e.units[who].label : cname),
              a.text, a.logKind || 'unit', a.clip ? { clip: a.clip } : null);
        break;

      case 'voice':
        /* src rides along so each device can tell its own transmission from
           everybody else's and not replay it at the person who sent it. */
        if (a.clip) a.clip.src = src;
        e.say(a.from || (e.units[who] ? e.units[who].label : cname),
              a.text || null, a.logKind || 'unit', { clip: a.clip });
        break;

      case 'script':
        e.transmitDue(a.unitId || who, a.key);
        break;

      case 'prompt':
        e.promptLevel = a.level;
        BC.store.set('promptLevel', a.level);
        break;
    }

    this.maybeChiefTakesIt();
    this.afterApply();
  };

  /* Once the officer has given the rundown and the CAN, a computer-run chief
     takes command — the board says the chief drives the transfer. */
  App.maybeChiefTakesIt = function () {
    var e = this.eng, self = this;
    if (!e || e.command.transferredTo || this.chiefPending) return;
    if (!(e.command.rundownGiven && e.command.canGiven)) return;
    var chief = null;
    Object.keys(e.units).forEach(function (id) {
      if (e.units[id].isChief && e.units[id].status !== 'responding') chief = e.units[id];
    });
    if (!chief || !this.ai.runs(chief.id)) return;
    this.chiefPending = true;
    this.ai.later(4, function () {
      self.chiefPending = false;
      self.ai.chiefTransfer(chief.id, 'accept');
      self.afterApply();
    });
  };

  /* which apparatus the sender of an action is sitting in */
  App.unitForSrc = function (src) {
    if (src === this.meId) return this.seat;
    return (this.srcSeat && this.srcSeat[src]) || null;
  };

  App.afterApply = function () {
    if (this.isHost) {
      this.broadcastState();
      BC.UI.renderActions();
    }
    this.redraw();
  };

  App.redraw = function () {
    if (!this.eng) return;
    BC.UI.role = this.role;
    BC.UI.unitId = this.seat;
    BC.UI.refresh();
    BC.UI.renderActions();
    BC.UI.renderScene();
    $('#tbSeat').textContent = this.role === 'proctor' ? 'Proctor'
      : (this.eng.units[this.seat] ? this.eng.units[this.seat].label : '—');
    $('#tbScenario').textContent = this.eng.scn.title;
  };

  /* ═══════════════ PLAY SCREEN ═══════════════ */
  App.enterPlay = function () {
    var self = this, e = this.eng;
    $('#lobby').classList.remove('active');
    $('#play').classList.add('active');

    BC.UI.eng = e; BC.UI.role = this.role; BC.UI.unitId = this.seat;
    BC.UI.sendFn = this.dispatch.bind(this);
    BC.UI.side = 'A'; BC.UI.viewed = { A: true };

    this.wirePlay();
    BC.UI.wireAir();
    BC.UI.rebuildLog();
    this.redraw();
    setTimeout(function () { BC.FX.size(); BC.UI.renderScene(); }, 80);

    if (this.isHost) {
      clearInterval(this.timer);
      this.timer = setInterval(function () {
        e.tick();
        self.ai.tick();
      }, 1000);
    }

    /* host narrates and scores; everyone hears new traffic */
    BC.bus.on('log', function (entry) {
      if (!self.isHost) return;
      BC.UI.addLog(entry);
      self.hearEntry(entry);
      if (!BC.Net.toAll({ type: 'log', entry: entry }) && entry.clip) {
        BC.toast('That transmission was too long to send to the other devices. ' +
                 'Keep them under about twenty seconds.', 'warn');
      }
    });
    BC.bus.on('tick', function () { BC.UI.refresh(); });
    BC.bus.on('note', function (n) { BC.toast(n.text, n.tone === 'bad' ? 'bad'
      : n.tone === 'good' ? 'good' : 'warn'); });
    BC.bus.on('ended', function () { BC.UI.renderActions(); });
    BC.bus.on('arrive', function (u) {
      if (!self.isHost) return;
      BC.UI.renderActions();
    });
    BC.bus.on('orderSent', function () { BC.UI.renderActions(); });
    BC.bus.on('orderReadback', function () { BC.UI.renderActions(); });
    BC.bus.on('scriptDue', function (d) {
      /* a human in that seat gets the line to read, not the computer */
      if (d.unit.id === self.seat && !self.ai.runs(d.unit.id)) {
        BC.toast('You have a line to transmit.', 'warn');
        BC.UI.renderActions();
      }
    });
  };

  App.wirePlay = function () {
    var self = this, e = this.eng;

    $('#btnLeave').onclick = function () {
      if (!confirm('Leave the exercise?')) return;
      clearInterval(self.timer); clearInterval(self.syncTimer);
      BC.Net.leave(); BC.FX.stop();
      location.href = location.pathname;
    };

    var pb = $('#btnPrompts');
    function paintPrompt() {
      var l = self.eng.promptLevel;
      pb.innerHTML = 'Prompts <b>' + (l === 'coach' ? 'COACH' : l === 'test' ? 'TEST' : 'OFF') + '</b>';
      pb.classList.toggle('off', l === 'radio');
    }
    pb.onclick = function () {
      var order = ['coach', 'test', 'radio'];
      var next = order[(order.indexOf(self.eng.promptLevel) + 1) % 3];
      self.dispatch({ kind: 'prompt', level: next });
      paintPrompt();
      BC.UI.renderActions();
    };
    paintPrompt();

    var tb = $('#btnTts');
    function paintTts() {
      tb.innerHTML = 'Voice <b>' + (BC.Radio.ttsOn ? 'ON' : 'OFF') + '</b>';
      tb.classList.toggle('off', !BC.Radio.ttsOn);
    }
    tb.onclick = function () { BC.Radio.setTts(!BC.Radio.ttsOn); paintTts(); };
    paintTts();

    $('#btnReplayAll').onclick = function () {
      var seqs = Object.keys(BC.Radio.clips).map(Number).sort(function (a, b) { return a - b; });
      if (!seqs.length) return BC.toast('No voice clips recorded yet.');
      BC.toast('Replaying ' + seqs.length + ' transmission' + (seqs.length > 1 ? 's' : '') + '…');
      BC.Radio.replayAll(seqs);
    };

    /* narrow-screen tabs */
    BC.$$('#tabbar button').forEach(function (b) {
      b.onclick = function () {
        BC.$$('#tabbar button').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        BC.$$('.pane').forEach(function (p) {
          p.classList.toggle('show', p.dataset.pane === b.dataset.tab);
        });
        if (b.dataset.tab === 'scene') setTimeout(function () { BC.FX.size(); }, 50);
      };
    });
    /* On a phone the transmit controls are lifted out of the radio pane and
       pinned to the bottom of the screen, so you can key up from any tab.
       A fixed element inside a hidden pane would be hidden too, which is why
       the node is actually moved rather than just restyled. */
    var play = $('#play'), ptw = $('#pttWrap'), radioPane = $('.pane-radio');
    App.placeTx = function () {
      var narrow = self.isNarrow();
      play.classList.toggle('narrow', narrow);
      if (narrow) {
        if (ptw.parentNode !== play) play.appendChild(ptw);
        if (!$('#tabbar button.active')) BC.$$('#tabbar button')[0].click();
        else {
          /* keep exactly one pane shown after a rotate */
          var cur = $('#tabbar button.active').dataset.tab;
          BC.$$('.pane').forEach(function (p) {
            p.classList.toggle('show', p.dataset.pane === cur);
          });
        }
      } else {
        if (ptw.parentNode !== radioPane) radioPane.appendChild(ptw);
        BC.$$('.pane').forEach(function (p) { p.classList.remove('show'); });
      }
    };
    App.placeTx();
    if (window.matchMedia) {
      try {
        window.matchMedia(NARROW).addEventListener('change', function () {
          App.placeTx();
          setTimeout(function () { BC.FX.size(); BC.UI.renderScene(); }, 120);
        });
      } catch (e) { /* older Safari: the resize handler below covers it */ }
    }

    /* push to talk */
    var ptt = $('#pttBtn'), hint = $('#pttHint');
    if (!window.isSecureContext) {
      /* getUserMedia needs https or localhost — plain http on the LAN cannot record */
      hint.textContent = 'Voice needs a secure (https) address, so push-to-talk is off here. ' +
                         'Type instead, or run the drill on department radios.';
      ptt.disabled = true; ptt.style.opacity = .4;
    } else if (!BC.Radio.canRecord()) {
      hint.textContent = 'This browser will not record audio — type instead, or use real radios.';
      ptt.disabled = true; ptt.style.opacity = .4;
    } else {
      hint.textContent = 'Tap once to enable the microphone, then hold to talk.';
    }
    BC.Radio.onClip = function (clip) {
      var label = self.role === 'proctor' ? 'PROCTOR'
        : (self.eng.units[self.seat] ? self.eng.units[self.seat].label : 'UNIT');
      self.dispatch({ kind: 'voice', from: label, clip: clip,
                      text: null, logKind: self.role === 'command' ? 'command' : 'unit' });
    };

    function down(ev) {
      ev.preventDefault();
      if (!BC.Radio.micReady) {
        BC.Radio.requestMic().then(function (ok) {
          hint.textContent = ok ? 'Hold to talk. Release to send.'
            : 'Microphone refused — typing works, or use real radios.';
        });
        return;
      }
      if (BC.Radio.startTx()) ptt.classList.add('live');
    }
    function up() { if (BC.Radio.live) { BC.Radio.stopTx(); } ptt.classList.remove('live'); }
    ptt.addEventListener('pointerdown', down);
    ptt.addEventListener('pointerup', up);
    ptt.addEventListener('pointercancel', up);
    ptt.addEventListener('pointerleave', up);

    $('#textTx').addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter') return;
      var v = this.value.trim();
      if (!v) return;
      this.value = '';
      var label = self.role === 'proctor' ? 'PROCTOR'
        : (self.eng.units[self.seat] ? self.eng.units[self.seat].label : 'UNIT');
      self.dispatch({ kind: 'say', from: label, text: v,
                      logKind: self.role === 'command' ? 'command' : 'unit' });
    });

    window.addEventListener('resize', function () {
      clearTimeout(self.rsz);
      self.rsz = setTimeout(function () {
        if (App.placeTx) App.placeTx();
        BC.FX.size(); BC.UI.renderScene();
      }, 180);
    });
  };

  /* ═══════════════ ABOUT ═══════════════ */
  App.about = function () {
    BC.modal.open(
      '<h2>Blue Card Command Trainer</h2>' +
      '<p>A radio-communication drill for the first five minutes of a structure fire. ' +
      'It grades <b>communication, not tactics</b> — the tactics in these exercises are ' +
      'pre-decided, and what is being evaluated is whether the officer can say them ' +
      'cleanly under pressure.</p>' +
      '<h3>How a session runs</h3><ul>' +
      '<li>The proctor opens a room and shows the QR code.</li>' +
      '<li>Everyone else scans it and picks an apparatus.</li>' +
      '<li>Any seat nobody takes is run by the computer.</li>' +
      '<li>Units arrive on their own timing. Only Command is unscripted.</li>' +
      '<li>Conditions get worse on a clock. No water means the fire grows; ' +
      'no search means the victim does not make it.</li></ul>' +
      '<h3>Real radios</h3>' +
      '<p>Push-to-talk is optional. If you are running the drill on department portables, ' +
      'leave the microphone alone and set prompts to <b>Radio only</b> — the app still ' +
      'drives the scenario, the clock and the board, and the proctor scores by ear.</p>' +
      '<h3>Before you certify anything against it</h3>' +
      '<p>The scoring sheet was built from the command boards, not transcribed from them. ' +
      'Check it against your own Engine Company and Battalion Chief boards before using ' +
      'it to evaluate anybody. Building size thresholds are deliberately left unscored.</p>' +
      '<h3>Privacy</h3>' +
      '<p>Hosted sessions relay through a free public message broker. It is fine for ' +
      'training traffic, but do not put real addresses, names or anything ' +
      'security-sensitive into a session.</p>');
  };

  /* go */
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', function () { App.boot(); });
  else App.boot();

  BC.App = App;

})(window.BC);
