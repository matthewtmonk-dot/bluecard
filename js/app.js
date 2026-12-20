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
        'computer. Say each report and order out loud, as you would on the radio, then tap ' +
        'the unit, the tactic and the place so it happens. Crews answer in text and report ' +
        'what they find.</p>' +
        '<div class="btn-row" style="margin-top:14px"><button class="btn" id="go">Start</button></div>';
      this.wireBlurb();
      $('#go').onclick = function () {
        self.startSolo($('#scnPick').value, $('#promptPick').value);
      };
    }

    if (mode === 'host') { this.hostSetup(p); return; }      // js/setup.js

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
  App.makeEngine = function (scnId, promptLevel, cfg) {
    var e = new BC.Engine(scnId, cfg);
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
    /* same say-it-then-tap cards the phones use: no order form to fill in */
    var e = this.makeEngine(scnId, promptLevel, { simple: true });
    this.seat = e.scn.units.filter(function (u) { return u.isCommand; })[0].id;
    this.role = 'command';
    this.ai.takeAll([this.seat]);
    e.units[this.seat].seatBy = 'You';
    this.enterPlay();
    e.start();
  };

  /* opts: { cfg, mySeat, session } — all chosen on the setup screen.
     mySeat lets the instructor ride a unit (usually the chief) while still
     running the board. session carries the pin and routes for the ride-in. */
  App.startHost = function (scnId, promptLevel, opts) {
    opts = opts || {};
    this.mode = 'host'; this.isHost = true;
    this.session = opts.session || null;
    var e = this.makeEngine(scnId, promptLevel, opts.cfg);
    this.role = 'proctor'; this.seat = opts.mySeat || null;
    this.players = {}; this.srcSeat = {};
    this.room = BC.roomCode();
    this.ai.takeAll(this.seat ? [this.seat] : []);
    if (this.seat) { e.units[this.seat].seatBy = this.myName; this.seats[this.seat] = this.myName; }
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

  /* The room card, the player list and seat assignment are in js/setup.js. */

  /* ═══════════════ NETWORK ═══════════════ */
  App.onPacket = function (m) {
    var self = this;

    if (this.isHost) {
      if (m.type === 'hello') {
        var hid = m.from || m.src, fresh = false;
        /* the relay announces a device before the device sends its name, so
           the first hello may be anonymous and the second fills it in */
        if (hid && !this.players[hid]) this.players[hid] = { name: '', seat: null };
        if (hid && m.name && this.players[hid].name !== m.name) {
          fresh = !this.players[hid].name;
          this.players[hid].name = m.name;
          var held = this.players[hid].seat;
          if (held && this.eng.units[held]) { this.eng.units[held].seatBy = m.name; this.seats[held] = m.name; }
        }
        this.pushFull(); this.renderRoom();
        /* People are seated in the order that matters as they join: Command,
           the chief, second due, third due. The instructor can move anyone. */
        if (fresh) {
          var seatId = this.players[hid].seat ? null : this.nextSeat();
          if (seatId) this.assignSeat(hid, seatId);
          BC.toast(m.name + ' joined' + (seatId ? ' — ' + this.eng.units[seatId].label : '') + '.', 'good');
        }
        return;
      }
      if (m.type === 'sit') {
        var u = this.eng.units[m.seat];
        if (!u || (u.seatBy && u.seatBy !== m.name)) {
          BC.Net.toAll({ type: 'seatDenied', to: m.src, seat: m.seat }); return;
        }
        if (!this.players[m.src]) this.players[m.src] = { name: m.name, seat: null };
        this.assignSeat(m.src, m.seat);
        BC.toast(m.name + ' took ' + u.label, 'good');
        return;
      }
      if (m.type === 'act') { this.apply(m.action, m.src); return; }
      return;
    }

    /* client side */
    if (m.type === 'full') {
      if (m.session) this.session = m.session;
      if (!this.eng) {
        this.makeEngine(m.snap.scenarioId, m.snap.promptLevel, m.snap.cfg);
        this.ai.takeAll([]);                    // clients never run AI
        Object.keys(this.ai.enabled).forEach(function (k) { self.ai.enabled[k] = false; });
      }
      this.eng.applySnapshot(m.snap);
      this.eng.log = m.log || [];
      if (!this.seat && this.pendingSeat) {
        var ps = this.pendingSeat; this.pendingSeat = null; this.takeSeatLocal(ps);
      } else if (!this.seat) {
        /* the instructor's device usually seats you a moment after this
           arrives; only ask if it has not */
        clearTimeout(this.seatAsk);
        this.seatAsk = setTimeout(function () { if (!self.seat) self.offerSeats(); }, 1500);
      } else { BC.UI.rebuildLog(); this.redraw(); }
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
      if (!this.eng) { this.pendingSeat = m.seat; return; }
      this.takeSeatLocal(m.seat);
      return;
    }
    if (m.type === 'unseat' && m.to === this.meId) {
      this.seat = null; this.role = 'unit';
      BC.toast('The instructor moved you. Pick a seat, or wait to be given one.', 'warn');
      this.offerSeats();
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
    if (!entry || entry.quiet) return;         // somebody said that one themselves
    /* practising alone: a crew's repeat-back and Central's echo are shown, not spoken */
    if (this.mode === 'solo' && (entry.readback || entry.from === 'DISPATCH' && this.eng.clock > 5)) return;
    /* On department radios the phones stay silent. The instructor's own screen
       can still read the computer-run units aloud if Voice is switched on. */
    if (this.eng && this.eng.cfg.radio === 'real' && !this.isHost) return;
    if (!entry.clip) { BC.Radio.speak(entry.text); return; }
    if (BC.Radio.isMine(entry.clip)) return;
    /* heard it live as it was said: keep the recording for replay, do not
       play it a second time */
    if (entry.clip.tx && BC.Radio.heardLive[entry.clip.tx]) { BC.Radio.store(entry.n, entry.clip); return; }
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
    BC.Net.toAll({ type: 'full', snap: this.eng.snapshot(), log: log, session: this.session || null });
  };
  App.broadcastState = function () {
    if (!this.isHost || !BC.Net.mqtt) return;
    BC.Net.state({ type: 'state', snap: this.eng.snapshot() });
  };

  /* The order seats fill in: Command, the battalion chief, then the engines
     and trucks as they arrive. One person is Command; two are Command and the
     chief; three add second due; four add third due. */
  App.seatOrder = function () {
    var e = this.eng;
    return Object.keys(e.units).map(function (k) { return e.units[k]; }).sort(function (a, b) {
      function rank(u) { return u.isCommand ? 0 : u.isChief ? 1 : u.seat ? 2 : 3; }
      return rank(a) - rank(b) || a.arriveSec - b.arriveSec;
    });
  };
  App.nextSeat = function () {
    var self = this;
    var free = this.seatOrder().filter(function (u) { return !u.seatBy && u.id !== self.seat; })[0];
    return free ? free.id : null;
  };

  App.offerSeats = function () {
    var e = this.eng, self = this;
    var html = '<h2>Pick your apparatus</h2><p>' + esc(e.scn.title) + '</p><div class="seat-grid">';
    this.seatOrder().forEach(function (u) {
      var live = e.units[u.id];
      var taken = !!(live && live.seatBy);
      html += '<button class="seat-card" data-seat="' + esc(u.id) + '"' +
        (taken ? ' disabled' : '') + '><b>' + esc(live ? live.label : u.label) + '</b><span>' + esc(u.role) +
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

      /* ── Command working by voice and tapping it in ───────────────── */
      case 'irrGiven': {
        var cu = e.units[who];
        if (!cu) break;
        e.command.irr = e.command.irr || { at: e.clock, byVoice: true };
        if (a.name) {
          e.command.assumed = true; e.command.name = a.name + ' Command'; e.command.by = who;
        }
        if (a.strategy) e.command.strategy = a.strategy;
        e.mark(e.command.name || cu.label, 'Initial radio report given' +
               (a.strategy ? ' — ' + a.strategy.toLowerCase() : '') + '.');
        if (a.task && a.location) e.selfAssign(who, a.task, a.location, a.objective);
        e.say('DISPATCH', 'Central copies ' + (e.command.name || cu.label + ' on scene') + ' at ' +
              BC.fmtClock(e.clock) + '.', 'dispatch');
        break;
      }
      case 'followupGiven':
        e.command.followup = { at: e.clock, byVoice: true, accountability: a.accountability || null };
        if (a.accountability) e.command.accountability = a.accountability;
        e.mark(cname, 'Follow-up report given' +
               (a.accountability ? ' — accountability on ' + a.accountability : '') + '.');
        break;

      /* Whoever is in charge gives a unit its job. A computer-run crew
         repeats it back and goes to work; a crew with a person in it just
         has its board updated, because that person heard it on the radio. */
      case 'assign': {
        var boss = src === this.meId || (who && (e.command.transferredTo
          ? e.command.transferredTo === who : !!(e.units[who] && e.units[who].isCommand)));
        var tu = e.units[a.to];
        if (!boss || !tu || tu.status === 'responding' || tu.status === 'recycle' || tu.status === 'rehab') break;
        if (this.ai.runs(a.to)) e.sendOrder(a.to, a.task, a.location, a.objective, { voice: true });
        else e.selfAssign(a.to, a.task, a.location, a.objective);
        break;
      }
      case 'allClear': {
        var su = e.units[who];
        if (!su) break;
        su.saidAC = true;
        var st2 = su.label + ' to Command, primary search is complete. We have an all clear.';
        if (a.quiet) e.mark(su.label, st2); else e.say(su.label, st2, 'unit');
        break;
      }

      case 'benchmark': e.announce(a.id, a.quiet); break;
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
        e.transferCommand(who, { rundown: e.command.rundownGiven, can: e.command.canGiven,
                                 quiet: a.quiet });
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
        e.transmitDue(a.unitId || who, a.key, a.quiet);
        break;

      /* ── things a person reports by tapping a card ──────────────────
         `quiet` means they said it on the radio themselves, so it goes on
         the timeline without being read out again. Only the instructor's own
         device may act for a unit other than the one it is sitting in. */
      case 'selfAssign': {
        var tgt = (src === this.meId && a.unitId) ? a.unitId : who;
        if (tgt) e.selfAssign(tgt, a.task, a.location, a.objective);
        break;
      }
      case 'recycle': {
        /* a crew sends itself; the instructor or whoever is in charge can send any crew */
        var rboss = src === this.meId || (who && (e.command.transferredTo
          ? e.command.transferredTo === who : !!(e.units[who] && e.units[who].isCommand)));
        var ru = e.units[(rboss && a.unitId) ? a.unitId : who];
        if (!ru) break;
        if (a.unitId && a.unitId !== who && rboss) {
          var sent = e.exitToRecycle(ru.id);
          if (sent) {
            e.mark(cname, cname + ' to ' + ru.label + ', go to ' + (sent === 'rehab' ? 'rehab' : 'recycle') + '.');
            if (this.ai.runs(ru.id)) e.say(ru.label, ru.label + ' copies, going to ' +
              (sent === 'rehab' ? 'rehab' : 'recycle') + '.', 'unit', { photo: 'img/lib/shared-scba.jpg' });
          }
          break;
        }
        var was = e.exitToRecycle(ru.id);
        if (was) {
          var rt = ru.label + ' to Command, we are coming out to ' +
            (was === 'rehab' ? 'go to rehab' : 'recycle') +
            '. You will need another company on our assignment.';
          if (a.quiet) e.mark(ru.label, rt); else e.say(ru.label, rt, 'unit');
        }
        break;
      }
      case 'air': {
        var au = e.units[who];
        if (!au) break;
        au.air.saidHalf = true;
        var at = au.label + ' to Command. We are at half our air. We will need relief on our assignment.';
        if (a.quiet) e.mark(au.label, at); else e.say(au.label, at, 'unit');
        break;
      }
      case 'victimReport': e.reportVictim(who, a.id, a.quiet); break;
      case 'taskDone': {
        var du = e.units[(src === this.meId && a.unitId) ? a.unitId : who];
        if (!du || !du.assignment) break;
        var dt = du.label + ' to Command, our task is complete. Request a new assignment.';
        e.release(du.id);
        if (!a.silent) { if (a.quiet) e.mark(du.label, dt); else e.say(du.label, dt, 'unit'); }
        break;
      }
      case 'cmdSet':
        if (a.name) {
          e.command.assumed = true; e.command.name = a.name + ' Command';
          e.command.by = a.by || who;
          e.mark(e.command.name, 'Command named.');
        }
        if (a.strategy) { e.command.strategy = a.strategy; e.mark(e.command.name || cname, 'Strategy: ' + a.strategy + '.'); }
        if (a.accountability) {
          e.command.accountability = a.accountability;
          e.mark(e.command.name || cname, 'Accountability location: ' + a.accountability + '.');
        }
        break;
      case 'cmdMark':
        if (a.what === 'rundown') { e.command.rundownGiven = true; e.mark(cname, 'Unit rundown given.'); }
        if (a.what === 'can') { e.command.canGiven = true; e.mark(cname, 'Command CAN given.'); }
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

  /* A phone in an instructor-led session gets the simple view unless its
     owner asked for the full tools. The instructor always gets everything. */
  App.setFullTools = function (v) {
    this.fullTools = !!v;
    this.redraw();
    setTimeout(function () { BC.FX.size(); BC.UI.renderScene(); }, 90);
  };

  App.redraw = function () {
    if (!this.eng) return;
    var play = $('#play'), was = this.simple;
    this.simple = !!(this.eng.cfg.simple && this.role !== 'proctor' && !this.fullTools);
    play.classList.toggle('simple', this.simple);
    play.classList.toggle('noradio', this.eng.cfg.radio === 'real');
    play.classList.toggle('nomic', !(window.isSecureContext && BC.Radio.canRecord()));
    if (was !== this.simple && App.placeTx) App.placeTx();
    BC.UI.role = this.role;
    BC.UI.unitId = this.seat;
    BC.UI.refresh();
    BC.UI.renderActions();
    BC.UI.renderScene();
    $('#tbSeat').textContent = this.role === 'proctor' ? 'Instructor'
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
    $('#roomPill').onclick = function () { if (self.isHost && self.room) self.showRoomCard(); };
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
      var narrow = self.isNarrow() || !!self.simple;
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
    /* live audio: out as it is spoken, in as it arrives */
    BC.Radio.onLive = function (pkt) {
      if (!BC.Net.mqtt || self.eng.cfg.radio === 'real') return;
      pkt.type = 'pcm';
      pkt.from = self.role === 'proctor' && !self.seat ? 'Instructor'
        : (self.eng.units[self.seat] ? self.eng.units[self.seat].label : '');
      BC.Net.audio(pkt);
    };
    BC.Net.onAudio = function (m) {
      if (!self.eng || self.eng.cfg.radio === 'real') return;
      BC.Radio.liveIn(m);
    };
    var onAir = $('#onAir');
    if (!onAir) {
      onAir = BC.el('div', 'on-air'); onAir.id = 'onAir'; onAir.hidden = true;
      $('#play').appendChild(onAir);
    }
    BC.bus.on('liveStart', function (d) {
      onAir.textContent = (d.from || 'Radio') + ' — on the air'; onAir.hidden = false;
    });
    BC.bus.on('liveEnd', function () { if (!Object.keys(BC.Radio.rx).length) onAir.hidden = true; });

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
          hint.textContent = ok ? 'Hold to talk. Everyone hears you as you speak.'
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
      '<p>Push-to-talk is optional. Choose <b>Department radios</b> when you set the session ' +
      'up and the transmit button disappears from every phone — the app still drives the ' +
      'pictures, the clock, the air and the board, and the instructor scores by ear.</p>' +
      '<h3>Air</h3>' +
      '<p>A crew working inside is on an air clock. The app follows NFPA 1404: a crew should ' +
      'be out <b>before</b> its low-air alarm, which sounds at a third of the cylinder. How ' +
      'many minutes a cylinder lasts a working crew is your department\'s figure — set it ' +
      'on the setup screen. It is a training setting, not a standard.</p>' +
      '<h3>Maps and drive times</h3>' +
      '<p>Station positions are a draft built from OpenStreetMap and the county\'s public ' +
      'station list. Drive times are estimates from a public routing service. Neither is a ' +
      'run card, and apparatus is only filled in where a member confirmed it.</p>' +
      '<p><a href="docs/Incident-Command-Board.pdf" target="_blank" rel="noopener">' +
      'Open the command board to print</a></p>' +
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
