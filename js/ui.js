/* ui.js — everything that gets drawn inside a running exercise. */
(function (BC) {

  var $ = BC.$, esc = BC.esc;

  var UI = {
    eng: null, role: 'proctor', unitId: null, ai: null,
    side: 'A', draft: {}, lastPhase: '', viewed: { A: true },
    sendFn: null                 // app.js hands us the transmit function
  };

  /* ── helpers ──────────────────────────────────────────────────── */
  function opts(list, cur, placeholder) {
    var h = placeholder ? '<option value="">' + esc(placeholder) + '</option>' : '';
    list.forEach(function (o) {
      var v = typeof o === 'string' ? o : o.code;
      var l = typeof o === 'string' ? o : (o.code + ' — ' + o.label);
      h += '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' +
           esc(l) + '</option>';
    });
    return h;
  }

  function sel(id, label, list, cur, placeholder) {
    return '<div class="sel-row"><select id="' + id + '" aria-label="' + esc(label) + '">' +
           opts(list, cur, placeholder || label) + '</select></div>';
  }

  UI.phase = function () {
    var e = this.eng, c = e.command;
    if (e.ended) return 'ended';
    if (!c.irr) return 'irr';
    if (!c.followup) return 'followup';
    if (c.transferredTo) return 'post';
    return 'running';
  };

  /* ══════════════════════════════════════════════════════════════
     SCENE
     ══════════════════════════════════════════════════════════════ */
  UI.renderScene = function () {
    var e = this.eng, scn = e.scn, v = scn.views[this.side];
    if (!v) return;

    /* side tabs */
    var tabs = $('#sideTabs'), self = this;
    tabs.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach(function (k) {
      var view = scn.views[k];
      if (!view) return;
      var b = BC.el('button', 'side-tab' + (k === self.side ? ' active' : ''));
      b.innerHTML = '<span>' + esc(view.name) + '</span><small>' +
                    (view.blocked && self.viewed[k] ? 'blocked'
                     : !self.viewed[k] ? 'not seen'
                     : view.needsUnitOnSide && !self.unitOnSide(k) ? 'no eyes'
                     : 'seen') + '</small>';
      b.onclick = function () { self.side = k; self.viewed[k] = true; self.renderScene(); };
      tabs.appendChild(b);
    });

    $('#sceneMeta').textContent = e.address + ' · ' + v.label;

    var note = $('#sceneNote'), blocked = $('#sceneBlocked');

    var hidden = v.needsUnitOnSide && !this.unitOnSide(this.side);
    var photo = this.viewPhoto(v), out = !hidden && v.descOut && this.stageNow() === 0;
    var words = hidden ? v.desc : out ? v.descOut : (v.desc2 || v.desc);
    if (photo) {
      this.showPhoto(photo, v.label + ' — ' + scn.title);
    } else {
      this.hidePhoto();
    }

    /* no photo to show for this side right now → draw the description as the view */
    if (!photo) {
      blocked.hidden = false;
      blocked.innerHTML = '<div class="sb-in"><h3>' +
        esc(v.blocked ? (v.blockedTitle || 'Obstructed') : v.label) + '</h3><p>' +
        esc(v.blocked ? (v.blockedText || v.desc) : words) + '</p></div>';
    } else {
      blocked.hidden = true;
    }

    /* conditions line */
    var worst = e.worstComp();
    note.hidden = false;
    note.textContent = (photo && v.blocked && v.blockedText) ? v.desc + ' ' + v.blockedText : words;
    note.title = 'Click to collapse or expand';
    note.onclick = function () { note.classList.toggle('min'); };

    /* fire effects, keyed to how bad it actually is */
    var zones = v.fx || BC.FX.defaultZones(scn, this.side);
    var lvl = e.sceneLevel();
    if (!photo) BC.FX.set([], 0);
    else BC.FX.set(zones, this.side === 'A' || this.side === 'D' ? lvl : Math.min(2, lvl));

    this.renderSceneFoot();
  };

  /* Keep the picture honest as the fire changes. The photograph itself is
     fixed, so once it is knocked down we stop the flames and cool the frame. */
  UI.updateConditions = function () {
    var e = this.eng, v = e.scn.views[this.side];
    if (!v) return;
    var lvl = e.sceneLevel();
    var shown = (this.side === 'A' || this.side === 'D') ? lvl : Math.min(2, lvl);
    var photo = this.viewPhoto(v);
    /* a side whose picture comes or goes with the stage needs the whole
       panel redrawn, not just the photo swapped */
    if (!!photo !== !!this.photoSrc) { this.renderScene(); return; }
    if (!photo) { BC.FX.setIntensity(0); return; }
    BC.FX.setIntensity(shown);
    /* With a stage ladder the picture already carries the smoke, soot and
       grade for this level, so the canvas only has to supply movement. */
    BC.FX.damp = (v.stages || v.baked) ? 0.5 : 1;
    this.showPhoto(photo, null);
  };


  /* ── the condition ladder ────────────────────────────────────────────────
     Five derived stills per scenario, from knocked down to lost. The engine
     has six fire levels, so two of them share the "smoke showing" picture:
     light smoke and smoke under pressure look the same from the street, and
     the difference between them is what the officer is told, not what is
     visible. */
  var STAGE_FOR = [0, 1, 1, 2, 3, 4];

  UI.shownLevel = function () {
    var lvl = this.eng.sceneLevel();
    return (this.side === 'A' || this.side === 'D') ? lvl : Math.min(2, lvl);
  };

  /* Which of the five pictures the fire is at right now. */
  UI.stageNow = function () {
    return this.eng.sceneStage();
  };

  /* The picture for this side at this moment, or null when there is none to
     show: no picture made, nobody on that side to see it, or no picture of
     that side for the stage the fire is at. */
  UI.viewPhoto = function (v) {
    if (!v.img) return null;
    if (v.needsUnitOnSide && !this.unitOnSide(this.side)) return null;
    var st = this.stageNow();
    if (v.photoStages && v.photoStages.indexOf(st) < 0) return null;
    /* the small image ladder is for phones — same test as the layout */
    var sm = BC.App && BC.App.isNarrow ? BC.App.isNarrow() : window.innerWidth < 860;
    if (v.stages) return v.stages + '-s' + st + (sm ? '-sm' : '') + '.jpg';
    return (sm && v.imgSm) ? v.imgSm : v.img;
  };

  /* Decode first, then swap, so conditions never flash white mid-exercise. */
  UI.showPhoto = function (src, alt) {
    var a = $('#sceneImg'), b = $('#sceneImgB');
    a.style.display = b.style.display = '';
    if (alt) a.alt = alt;
    if (!src || src === this.photoSrc) return;
    this.photoSrc = src;
    var self = this;
    var back = this.photoB ? a : b, front = this.photoB ? b : a;
    var pre = new Image();
    var put = function () {
      if (self.photoSrc !== src) return;      /* a newer stage won the race */
      /* the picture and the smoke drawn over it share one box in the
         picture's own shape, so the whole building is always in view and the
         smoke sits where the fire is */
      if (pre.naturalWidth && pre.naturalHeight) {
        var ar = (pre.naturalWidth / pre.naturalHeight).toFixed(4), st = $('#sceneStage');
        if (st && st.style.getPropertyValue('--ar') !== ar) {
          st.style.setProperty('--ar', ar);
          if (BC.FX && BC.FX.size) BC.FX.size();
        }
      }
      back.src = src;
      back.style.opacity = '1';
      front.style.opacity = '0';
      self.photoB = !self.photoB;
      self.preloadNear(src);
    };
    pre.onload = put;
    pre.onerror = put;
    pre.src = src;
  };

  UI.hidePhoto = function () {
    $('#sceneImg').style.display = 'none';
    $('#sceneImgB').style.display = 'none';
    this.photoSrc = null;
  };

  /* Fetch the stage either side of this one while nothing is happening, so
     the picture is already there when the fire moves. */
  UI.preloadNear = function (src) {
    var m = /-s(\d)(-sm)?\.jpg$/.exec(src || '');
    var v = this.eng && this.eng.scn.views[this.side];
    /* only a side with a full ladder has neighbours to fetch */
    if (!m || !v || !v.stages || src.indexOf(v.stages + '-s') !== 0) return;
    var n = +m[1];
    [n - 1, n + 1].forEach(function (k) {
      if (k < 0 || k > 4) return;
      var im = new Image();
      im.src = src.replace(/-s\d(-sm)?\.jpg$/, '-s' + k + (m[2] || '') + '.jpg');
    });
  };

  UI.unitOnSide = function (side) {
    var e = this.eng, scn = e.scn, found = false;
    var want = { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta' }[side];
    Object.keys(e.units).forEach(function (id) {
      var u = e.units[id];
      if (u.status === 'working' && u.assignment &&
          u.assignment.location.indexOf(want) >= 0) found = true;
    });
    return found;
  };

  UI.renderSceneFoot = function () {
    var e = this.eng, foot = $('#sceneFoot');
    var bits = [];
    Object.keys(e.fire.comps).forEach(function (id) {
      var c = e.fire.comps[id];
      if (c.level <= 0) return;
      var cls = c.level >= 4 ? 'hot' : c.level >= 3 ? 'warn' : '';
      bits.push('<span class="chip ' + cls + '">' + esc(c.label) + ': ' +
                esc(e.levelWord(c.level)) + '</span>');
    });
    Object.keys(e.victims).forEach(function (vid) {
      var v = e.victims[vid];
      if (!v.known && v.status === 'inside') return;        // you don't know yet
      var map = { inside: ['warn', 'reported inside'], located: ['warn', 'located'],
                  removed: ['ok', 'removed'], deceased: ['hot', 'deceased'] };
      var m = map[v.status];
      bits.push('<span class="chip ' + m[0] + '">' + esc(v.label) + ': ' + m[1] + '</span>');
    });
    if (e.command.name) bits.unshift('<span class="chip ok">' + esc(e.command.name) + '</span>');
    if (e.command.strategy) bits.push('<span class="chip">' + esc(e.command.strategy) + '</span>');
    if (!bits.length) bits.push('<span class="chip">Nothing showing</span>');
    foot.innerHTML = bits.join('');
  };

  /* ══════════════════════════════════════════════════════════════
     LOG
     ══════════════════════════════════════════════════════════════ */
  UI.addLog = function (entry) {
    var ol = $('#log'), self = this;
    var li = BC.el('li', 'k-' + (entry.kind || 'unit'));
    li.dataset.n = entry.n;
    var head = BC.el('div', 'lg-head');
    head.innerHTML = '<span class="lg-from">' + esc(entry.from) + '</span>' +
                     '<span class="lg-t">' + BC.fmtClock(entry.t) + '</span>';
    li.appendChild(head);
    if (entry.text) {
      var tx = BC.el('div', 'lg-txt', entry.text);
      li.appendChild(tx);
    }
    if (entry.photo) {
      var ph = BC.el('img', 'lg-shot');
      ph.src = entry.photo;
      ph.alt = 'What the crew is looking at';
      ph.loading = 'lazy';
      ph.title = 'Click to enlarge';
      ph.onclick = function () {
        BC.modal.open('<img class="shot-big" src="' + esc(entry.photo) + '" alt="">' +
                      '<p class="shot-cap">' + esc(entry.from) + ' · ' +
                      BC.fmtClock(entry.t) + '</p>');
      };
      li.appendChild(ph);
    }
    if (entry.clip) {
      var playable = BC.Radio.store(entry.n, entry.clip);
      var secs = entry.clip.dur ? entry.clip.dur + 's' : '';
      var b = BC.el('button', 'lg-play', playable ? '▶ ' + secs
                                                  : '⃠ audio not captured here');
      if (!playable) {
        b.classList.add('gone');
        b.title = 'This was transmitted before you joined, so the audio was ' +
                  'not sent to this device. The proctor still has it.';
      } else {
        b.onclick = function () {
          b.classList.add('playing');
          BC.Radio.play(entry.n).then(function () { b.classList.remove('playing'); });
        };
        li.dataset.seq = entry.n;     /* UI.wireAir() lights it while it plays */
      }
      li.appendChild(b);
    }
    ol.appendChild(li);
    ol.scrollTop = ol.scrollHeight;
    var any = Object.keys(BC.Radio.clips).some(function (k) {
      return BC.Radio.clips[k] && BC.Radio.clips[k].url && !BC.Radio.clips[k].gone;
    });
    if (any) $('#btnReplayAll').hidden = false;
  };

  /* One pair of listeners for the whole channel. Registering them per log row
     would add two more every time the transcript was rebuilt. */
  UI.wireAir = function () {
    if (this.airWired) return;
    this.airWired = true;
    var mark = function (n, on) {
      var row = document.querySelector('#log li[data-seq="' + n + '"]');
      if (row) row.classList.toggle('on-air', on);
    };
    BC.bus.on('clipStart', function (n) { mark(n, true); });
    BC.bus.on('clipEnd', function (n) { mark(n, false); });
  };

  UI.rebuildLog = function () {
    $('#log').innerHTML = '';
    var self = this;
    this.eng.log.forEach(function (l) { self.addLog(l); });
  };

  /* ══════════════════════════════════════════════════════════════
     ACTIONS — the pane that differs by seat
     ══════════════════════════════════════════════════════════════ */
  UI.renderActions = function () {
    var e = this.eng, body = $('#actBody');
    $('#actTitle').textContent =
      this.role === 'proctor' ? 'Instructor controls'
      : this.role === 'command' ? 'Command'
      : this.role === 'chief' ? 'Battalion chief'
      : (e.units[this.unitId] ? e.units[this.unitId].label : 'Unit');

    /* a phone in an instructor-led session: the cards, and nothing else */
    if (BC.Player && BC.Player.active()) { BC.Player.render(body); return; }
    body.innerHTML = '';
    body.classList.remove('pv');
    if (BC.App && BC.App.fullTools && !e.ended) {
      var back = BC.el('button', 'link-btn', '‹ Back to the simple view');
      back.onclick = function () { BC.App.setFullTools(false); };
      body.appendChild(back);
    }

    if (e.ended) { this.blockReport(body); return; }
    if (this.role === 'proctor') {
      /* an instructor who is also riding a unit gets that seat's controls first */
      var mine = e.units[this.unitId];
      if (mine) {
        block(body, 'Your seat — ' + mine.label);
        if (mine.isChief) this.renderChief(body);
        else if (mine.isCommand) this.renderCommand(body);
        else this.renderUnit(body);
      }
      return this.renderProctor(body);
    }
    if (this.role === 'command') return this.renderCommand(body);
    if (this.role === 'chief')   return this.renderChief(body);
    return this.renderUnit(body);
  };

  function block(parent, title, tag) {
    var b = BC.el('div', 'block');
    var h = BC.el('h4');
    h.innerHTML = '<span>' + esc(title) + '</span>' +
                  (tag ? '<span class="tagnum">' + esc(tag) + '</span>' : '');
    b.appendChild(h);
    parent.appendChild(b);
    return b;
  }

  /* ── COMMAND ──────────────────────────────────────────────────── */
  UI.renderCommand = function (body) {
    var e = this.eng, self = this, lvl = e.promptLevel;

    if (lvl === 'radio') {
      var r = block(body, 'Radio-only mode');
      r.insertAdjacentHTML('beforeend',
        '<div class="prompt-box">You are commanding on the radio. The app is not ' +
        'prompting you and is not scoring your wording — the proctor is marking the ' +
        'sheet by ear. Use the controls below only to move units on the board.</div>');
    }

    this.blockAir(body, e.units[this.unitId]);
    if (!e.command.irr) this.blockIRR(body);
    else if (!e.command.followup) this.blockFollowup(body);

    if (e.command.irr) {
      this.blockOrders(body);
      this.blockPending(body);
      this.blockBenchmarks(body);
      this.blockCommandExtras(body);
      if (this.chiefOnScene()) this.blockTransfer(body);
    }
  };

  UI.blockIRR = function (body) {
    var e = this.eng, scn = e.scn, self = this, d = this.draft, lvl = e.promptLevel;
    var b = block(body, 'Initial radio report', '1 of 4');

    if (lvl === 'coach') {
      b.insertAdjacentHTML('beforeend',
        '<div class="prompt-box"><b>Six elements, in board order:</b><ol>' +
        '<li>Building — size, height, occupancy</li>' +
        '<li>Problem <b>and where it is</b></li>' +
        '<li>Plan — task, location, objective</li>' +
        '<li>Strategy, as its own beat</li>' +
        '<li>Resource determination</li>' +
        '<li>Assume <b>and name</b> command</li></ol>' +
        (scn.truth.reportedOccupant
          ? '<div class="say" style="margin-top:7px">Dispatch gave you a reported ' +
            'occupant. That is priority traffic and it belongs in this report.</div>' : '') +
        '</div>');
    }

    b.insertAdjacentHTML('beforeend',
      sel('irrSize', 'Size', BC.VOCAB.size, d.size, 'Size…') +
      sel('irrHeight', 'Height', BC.VOCAB.height, d.height, 'Height…') +
      sel('irrOcc', 'Occupancy', BC.VOCAB.occupancy, d.occupancy, 'Occupancy type…') +
      sel('irrProblem', 'Problem', BC.VOCAB.problem, d.problem, 'Problem…') +
      sel('irrProbLoc', 'Location of the problem', BC.VOCAB.location, d.problemLocation,
          'Location of the problem…') +
      '<div style="height:6px"></div>' +
      sel('irrTask', 'Task', BC.VOCAB.task, d.task, 'Our task…') +
      sel('irrPlanLoc', 'Plan location', BC.VOCAB.location, d.planLocation, 'Task location…') +
      sel('irrObj', 'Objective', BC.VOCAB.objective, d.planObjective, 'Objective…') +
      '<div style="height:6px"></div>' +
      sel('irrStrategy', 'Strategy', BC.VOCAB.strategy, d.strategy, 'Strategy…') +
      sel('irrResource', 'Resource determination', BC.VOCAB.resource, d.resource,
          'Resource determination…') +
      '<div class="sel-row"><input id="irrName" class="text-tx" placeholder="Command name, e.g. ' +
      esc(scn.commandNameHint) + '" value="' + esc(d.commandName || '') + '"></div>' +
      '<div class="order-preview" id="irrPreview"></div>' +
      '<button class="full-btn" id="irrSend">Transmit initial radio report</button>');

    var ids = ['irrSize', 'irrHeight', 'irrOcc', 'irrProblem', 'irrProbLoc', 'irrTask',
               'irrPlanLoc', 'irrObj', 'irrStrategy', 'irrResource', 'irrName'];
    var keys = ['size', 'height', 'occupancy', 'problem', 'problemLocation', 'task',
                'planLocation', 'planObjective', 'strategy', 'resource', 'commandName'];

    function collect() {
      ids.forEach(function (id, i) {
        var el = $('#' + id);
        if (el) d[keys[i]] = el.value;
      });
      var p = $('#irrPreview');
      if (p) p.textContent = self.irrSentence(d);
    }
    ids.forEach(function (id) {
      var el = $('#' + id);
      if (el) el.addEventListener('change', collect), el.addEventListener('input', collect);
    });
    collect();

    $('#irrSend').onclick = function () {
      collect();
      var missing = keys.filter(function (k) { return !d[k]; });
      if (missing.length) {
        BC.toast('Still missing ' + missing.length + ' element' +
                 (missing.length > 1 ? 's' : '') + '. The board says nothing gets left out.', 'warn');
        return;
      }
      self.sendFn({ kind: 'irr', irr: Object.assign({}, d), text: self.irrSentence(d) });
    };
  };

  UI.irrSentence = function (d) {
    var e = this.eng, scn = e.scn;
    var unit = e.units[this.unitId] || e.units[scn.units[0].id];
    var parts = [];
    parts.push(unit.label + ' to Central, ' + unit.label + ' is on the scene at ' + e.address + '.');
    if (d.size || d.height || d.occupancy)
      parts.push('We have a ' + [d.size, d.height, d.occupancy].filter(Boolean).join(', ') +
                 ' structure' + (d.problem ? ' with a ' + d.problem : '') +
                 (d.problemLocation ? ' on ' + d.problemLocation : '') + '.');
    if (d.task) parts.push(unit.label + ' is ' + BC.taskGer(d.task) +
                 (d.planLocation ? ' ' + BC.taskPrep(d.task) + ' ' + d.planLocation : '') +
                 (d.planObjective ? ' for ' + BC.objLabel(d.planObjective) : '') + '.');
    if (d.strategy) parts.push('We are ' + d.strategy.toLowerCase() + '.');
    if (d.resource) parts.push(BC.RESOURCE_PHRASE[d.resource] || (d.resource + '.'));
    if (d.commandName) parts.push(unit.label + ' will be ' + d.commandName + ' Command.');
    if (scn.truth.reportedOccupant)
      parts.push('Priority traffic — we have a report of one occupant still inside.');
    return parts.join(' ');
  };

  UI.blockFollowup = function (body) {
    var e = this.eng, scn = e.scn, self = this, d = this.draft, lvl = e.promptLevel;
    var b = block(body, 'Follow-up report', '2 of 4');

    if (lvl === 'coach') {
      b.insertAdjacentHTML('beforeend',
        '<div class="prompt-box"><b>Five elements:</b> result of the 360 · basement · ' +
        'immediate safety concerns · confirm strategy or changes · accountability location.' +
        '<div class="say" style="margin-top:7px">Accountability is a <b>location</b>, ' +
        'one of four letters. Naming a unit does not answer the card.</div></div>');
    }

    var walked = this.viewed.B && this.viewed.D;
    b.insertAdjacentHTML('beforeend',
      '<div class="prompt-box" style="border-style:solid">' +
      (walked ? 'You have been down the Bravo and Delta sides.'
              : 'You have not walked the building yet. Use the Scene tabs to go around before ' +
                'you report a 360.') + '</div>' +
      sel('fuThree', '360 result', ['360 complete', '360 not complete'], d.threeSixty, '360 result…') +
      sel('fuObstruct', 'If not complete, which side',
          ['Alpha side obstructed', 'Bravo side obstructed', 'Charlie side obstructed',
           'Delta side obstructed', 'Not applicable'], d.obstruct, 'Obstruction…') +
      sel('fuBasement', 'Basement', ['No basement', 'Basement — window well',
          'Basement — look-out', 'Basement — walk-out'], d.basement, 'Basement…') +
      sel('fuSafety', 'Immediate safety concerns',
          ['Fire in the attic or a concealed space', 'Fire auto-exposing to the floor above',
           'Structural concern', 'Utilities — gas or electric', 'Exposure problem',
           'No immediate safety concerns'], d.safety, 'Safety concerns…') +
      sel('fuStrategy', 'Confirm strategy', BC.VOCAB.strategy, d.fuStrategy, 'Confirm strategy…') +
      sel('fuAccount', 'Accountability location', BC.VOCAB.accountability, d.accountability,
          'Accountability location…') +
      '<div class="order-preview" id="fuPreview"></div>' +
      '<button class="full-btn" id="fuSend">Transmit follow-up report</button>');

    var ids = ['fuThree', 'fuObstruct', 'fuBasement', 'fuSafety', 'fuStrategy', 'fuAccount'];
    var keys = ['threeSixty', 'obstruct', 'basement', 'safety', 'fuStrategy', 'accountability'];
    function collect() {
      ids.forEach(function (id, i) { var el = $('#' + id); if (el) d[keys[i]] = el.value; });
      var p = $('#fuPreview'); if (p) p.textContent = self.fuSentence(d);
    }
    ids.forEach(function (id) { var el = $('#' + id); if (el) el.addEventListener('change', collect); });
    collect();

    $('#fuSend').onclick = function () {
      collect();
      if (!d.threeSixty || !d.basement || !d.safety || !d.fuStrategy || !d.accountability) {
        BC.toast('The follow-up has five elements. Fill them all in.', 'warn'); return;
      }
      self.sendFn({
        kind: 'followup',
        followup: { threeSixty: d.threeSixty, obstruct: d.obstruct, basement: d.basement,
                    safety: d.safety, strategy: d.fuStrategy, accountability: d.accountability },
        text: self.fuSentence(d)
      });
    };
  };

  UI.fuSentence = function (d) {
    var e = this.eng, cname = e.command.name || 'Command', parts = [];
    parts.push(cname + ' to Central,');
    if (d.threeSixty) parts.push(
      (d.threeSixty === '360 complete' ? 'the 360 is complete' : 'the 360 is not complete') +
      (d.obstruct && d.obstruct !== 'Not applicable' ? ', ' + d.obstruct : '') + '.');
    if (d.basement) parts.push(d.basement + '.');
    if (d.safety) parts.push(d.safety === 'No immediate safety concerns'
      ? 'No immediate safety concerns.'
      : 'Immediate safety concern — ' + d.safety.toLowerCase() + '. Priority traffic to all units.');
    if (d.fuStrategy) parts.push('Confirming the ' + d.fuStrategy.toLowerCase() + ' strategy.');
    if (d.accountability) parts.push('Accountability location is ' + d.accountability + '.');
    return parts.join(' ');
  };

  UI.blockOrders = function (body) {
    var e = this.eng, self = this, d = this.draft;
    var b = block(body, 'Assign a unit', '3 of 4');

    var avail = Object.keys(e.units).map(function (k) { return e.units[k]; })
      .filter(function (u) {
        return u.status !== 'responding' && u.status !== 'recycle' && u.status !== 'rehab' &&
               !u.isCommand && !u.isChief;
      });

    if (!avail.length) {
      b.insertAdjacentHTML('beforeend',
        '<div class="empty-note">No units on scene yet. They are coming in on their own ' +
        'timing — watch the clock.</div>');
      return;
    }

    if (e.promptLevel === 'coach') {
      b.insertAdjacentHTML('beforeend',
        '<div class="prompt-box"><b>Order Model — three transmissions:</b> you send it, ' +
        'they repeat it back, <b>you confirm</b>. Skip the confirmation and the order is ' +
        'not complete.<div class="say" style="margin-top:6px">Every assignment needs a ' +
        'task, a location and an objective.</div></div>');
    }

    b.insertAdjacentHTML('beforeend',
      '<div class="sel-row"><select id="ordUnit">' +
      avail.map(function (u) {
        return '<option value="' + esc(u.id) + '"' + (d.ordUnit === u.id ? ' selected' : '') +
               '>' + esc(u.label) + ' — ' + esc(u.role) +
               (u.assignment ? ' (assigned)' : ' (available)') + '</option>';
      }).join('') + '</select></div>' +
      sel('ordTask', 'Task', BC.VOCAB.task, d.ordTask, 'Task…') +
      sel('ordLoc', 'Location', BC.VOCAB.location, d.ordLoc, 'Location…') +
      sel('ordObj', 'Objective', BC.VOCAB.objective, d.ordObj, 'Objective…') +
      '<div class="order-preview" id="ordPreview">Pick a task, a location and an objective.</div>' +
      '<button class="full-btn" id="ordSend">Transmit the order</button>');

    function collect() {
      d.ordUnit = $('#ordUnit').value; d.ordTask = $('#ordTask').value;
      d.ordLoc = $('#ordLoc').value;   d.ordObj = $('#ordObj').value;
      var u = e.units[d.ordUnit], cname = e.command.name || 'Command';
      $('#ordPreview').textContent = (d.ordTask && d.ordLoc && d.ordObj && u)
        ? cname + ' to ' + u.label + '. ' + d.ordTask.charAt(0).toUpperCase() +
          d.ordTask.slice(1) + ' ' + BC.taskPrep(d.ordTask) + ' ' + d.ordLoc +
          '. Your objective is ' + BC.objLabel(d.ordObj) + '.'
        : 'Pick a task, a location and an objective.';
    }
    ['ordUnit', 'ordTask', 'ordLoc', 'ordObj'].forEach(function (id) {
      $('#' + id).addEventListener('change', collect);
    });
    collect();

    $('#ordSend').onclick = function () {
      collect();
      if (!d.ordTask || !d.ordLoc || !d.ordObj) {
        BC.toast('An assignment is task, location and objective. All three.', 'warn'); return;
      }
      self.sendFn({ kind: 'order', to: d.ordUnit, task: d.ordTask,
                    location: d.ordLoc, objective: d.ordObj });
      d.ordTask = ''; d.ordLoc = ''; d.ordObj = '';
    };
  };

  UI.blockPending = function (body) {
    var e = this.eng, self = this;
    var waiting = e.orders.filter(function (o) { return o.state === 'readback'; });
    if (!waiting.length) return;
    var b = block(body, 'Repeat-back received — confirm or correct');
    waiting.forEach(function (o) {
      var u = e.units[o.to];
      var rb = e.log.filter(function (l) { return l.orderId === o.id && l.readback; }).pop();
      var card = BC.el('div', 'script-card pending');
      card.innerHTML = '<div class="sc-lead">' + esc(u.label) + ' read back</div>' +
                       '<div class="sc-txt">' + esc(rb ? rb.text : '') + '</div>';
      b.appendChild(card);
      var row = BC.el('div', 'btn-stack');
      var ok = BC.el('button', 'full-btn green', '“That’s correct”');
      ok.onclick = function () { self.sendFn({ kind: 'confirm', orderId: o.id }); };
      var no = BC.el('button', 'full-btn ghost', 'Negative — send it again');
      no.onclick = function () { self.sendFn({ kind: 'correct', orderId: o.id }); };
      row.appendChild(ok); row.appendChild(no);
      b.appendChild(row);
    });
  };

  UI.blockBenchmarks = function (body) {
    var e = this.eng, self = this;
    var b = block(body, 'Tactical benchmarks', 'announce them');
    var wrap = BC.el('div', 'benchmarks');
    BC.VOCAB.benchmarks.forEach(function (def) {
      var st = e.benchmarks[def.id];
      var row = BC.el('div', 'bm' + (st.announcedAt != null ? ' done' : ''));
      row.innerHTML = '<span>' + esc(def.label) + '</span><span class="bm-t">' +
        (st.announcedAt != null ? BC.fmtClock(st.announcedAt)
          : st.reachedAt != null ? 'ready' : '—') + '</span>';
      if (st.announcedAt == null) {
        row.style.cursor = 'pointer';
        row.onclick = function () { self.sendFn({ kind: 'benchmark', id: def.id }); };
      }
      wrap.appendChild(row);
    });
    b.appendChild(wrap);
    b.insertAdjacentHTML('beforeend',
      '<div class="ptt-hint" style="margin-top:8px">Reaching a benchmark and never ' +
      'announcing it is on the error list. Tap one to put it on the air.</div>');
  };

  UI.blockCommandExtras = function (body) {
    var e = this.eng, self = this;
    var b = block(body, 'Other traffic');
    var stack = BC.el('div', 'btn-stack');

    if (e.unackedPriority()) {
      var ap = BC.el('button', 'full-btn amber', 'Acknowledge the priority traffic');
      ap.onclick = function () { self.sendFn({ kind: 'ackPriority' }); };
      b.appendChild(ap);
      b.insertAdjacentHTML('beforeend',
        '<div class="ptt-hint" style="margin:6px 0 10px">Priority traffic is information ' +
        'that may change the plan. Unacknowledged priority traffic is a scored miss.</div>');
    }

    var onScene = Object.keys(e.units).map(function (k) { return e.units[k]; })
      .filter(function (u) { return u.status !== 'responding' && !u.isCommand; });
    if (onScene.length) {
      var canSel = BC.el('div', 'sel-row');
      canSel.innerHTML = '<select id="canUnit">' + onScene.map(function (u) {
        return '<option value="' + esc(u.id) + '">' + esc(u.label) + '</option>';
      }).join('') + '</select>';
      b.appendChild(canSel);
      var canBtn = BC.el('button', 'full-btn ghost', 'Ask that unit for a CAN report');
      canBtn.onclick = function () { self.sendFn({ kind: 'askCan', to: $('#canUnit').value }); };
      stack.appendChild(canBtn);
    }

    var par = BC.el('button', 'full-btn ghost', 'Take a PAR from all units');
    par.onclick = function () { self.sendFn({ kind: 'par' }); };
    stack.appendChild(par);

    if (e.mayday && !e.mayday.acknowledged) {
      var ack = BC.el('button', 'full-btn red', 'Acknowledge the MAYDAY, control the channel');
      ack.onclick = function () { self.sendFn({ kind: 'ackMayday' }); };
      stack.appendChild(ack);
    }

    var shift = BC.el('button', 'full-btn amber', 'Strategic shift to defensive');
    shift.onclick = function () {
      if (!confirm('Announce emergency traffic, shift to defensive and pull everyone out?')) return;
      self.sendFn({ kind: 'shift' });
    };
    stack.appendChild(shift);
    b.appendChild(stack);
  };

  UI.chiefOnScene = function () {
    var e = this.eng, yes = false;
    Object.keys(e.units).forEach(function (k) {
      if (e.units[k].isChief && e.units[k].status !== 'responding') yes = true;
    });
    return yes;
  };

  UI.blockTransfer = function (body) {
    var e = this.eng, self = this;
    if (e.command.transferredTo) return;
    var b = block(body, 'Transfer of command', '4 of 4');

    if (e.promptLevel === 'coach') {
      b.insertAdjacentHTML('beforeend',
        '<div class="prompt-box">Your two jobs are the <b>unit rundown</b> and the ' +
        '<b>CAN report</b>. The chief assumes command, confirms the strategy and makes ' +
        'the resource call — those are <b>not</b> your lines. Saying them is as wrong as ' +
        'leaving out the rundown.</div>');
    }

    var rundown = Object.keys(e.units).map(function (k) { return e.units[k]; })
      .filter(function (u) { return u.status !== 'responding' && !u.isChief; })
      .map(function (u) {
        return u.label + ' — ' + (u.assignment
          ? u.assignment.task + ' on ' + u.assignment.location + ', ' +
            BC.objLabel(u.assignment.objective)
          : 'staged, no assignment');
      });

    b.insertAdjacentHTML('beforeend',
      '<div class="order-preview">' + esc(rundown.join(' · ')) + '</div>');

    var stack = BC.el('div', 'btn-stack');
    var r = BC.el('button', 'full-btn' + (e.command.rundownGiven ? ' ghost' : ''),
                  e.command.rundownGiven ? '✓ Rundown given' : 'Give the unit rundown');
    r.onclick = function () { self.sendFn({ kind: 'rundown', text: rundown.join('. ') }); };
    var c = BC.el('button', 'full-btn' + (e.command.canGiven ? ' ghost' : ''),
                  e.command.canGiven ? '✓ CAN given' : 'Give the command CAN report');
    c.onclick = function () { self.sendFn({ kind: 'commandCan' }); };
    stack.appendChild(r); stack.appendChild(c);
    b.appendChild(stack);
  };

  /* ── CHIEF ────────────────────────────────────────────────────── */
  UI.renderChief = function (body) {
    var e = this.eng, self = this, u = e.units[this.unitId];
    var b = block(body, 'Taking the transfer');

    if (u && u.status === 'responding') {
      b.insertAdjacentHTML('beforeend',
        '<div class="empty-note">You are responding. On scene at ' +
        BC.fmtClock(u.arriveSec) + '. Listen to the channel on the way in — the rundown ' +
        'you are about to be given should match what you have been hearing.</div>');
      return;
    }

    if (e.promptLevel === 'coach') {
      b.insertAdjacentHTML('beforeend',
        '<div class="prompt-box">Printed in red on your board: <b>verify that current ' +
        'positions match current conditions.</b> You own: assume command, confirm the ' +
        'strategy, make the resource determination. The officer owes you a rundown and a CAN.</div>');
    }

    var got = e.command.rundownGiven, can = e.command.canGiven;
    b.insertAdjacentHTML('beforeend',
      '<div class="benchmarks">' +
      '<div class="bm' + (got ? ' done' : '') + '"><span>Unit rundown received</span>' +
      '<span class="bm-t">' + (got ? '✓' : 'waiting') + '</span></div>' +
      '<div class="bm' + (can ? ' done' : '') + '"><span>Command CAN received</span>' +
      '<span class="bm-t">' + (can ? '✓' : 'waiting') + '</span></div></div>');

    var stack = BC.el('div', 'btn-stack');
    stack.style.marginTop = '10px';

    if (!e.command.transferredTo) {
      var ask = BC.el('button', 'full-btn ghost', 'Ask: are you ready for a transfer?');
      ask.onclick = function () { self.sendFn({ kind: 'say',
        text: u.label + ' to Command, ' + u.label + ' is on the scene. Are you ready for a ' +
              'transfer of command?' }); };
      stack.appendChild(ask);

      var take = BC.el('button', 'full-btn', 'Assume command');
      take.disabled = !(got && can);
      take.title = got && can ? '' : 'Wait for the rundown and the CAN report first.';
      take.onclick = function () { self.sendFn({ kind: 'assume' }); };
      stack.appendChild(take);
    } else {
      var conf = BC.el('button', 'full-btn', 'Confirm strategy and resource determination');
      conf.onclick = function () { self.sendFn({ kind: 'chiefConfirm' }); };
      stack.appendChild(conf);
    }
    b.appendChild(stack);

    if (this.role !== 'proctor') this.blockUnitList(body);
  };

  /* A crew's air, in the full view: the gauge, and the way out. */
  UI.blockAir = function (body, u) {
    var e = this.eng, self = this;
    if (!u || !e.cfg.air.on || !u.air.on) return;
    var pct = Math.round(u.air.pct);
    var b = block(body, u.air.low ? 'LOW-AIR ALARM' : u.air.exit ? 'Air — time to come out' : 'Air',
                  pct + '%');
    b.insertAdjacentHTML('beforeend', '<div class="pv-air ' + (u.air.low ? 'low' : u.air.half ? 'half' : '') +
      '"><i style="width:' + pct + '%"></i><em>AIR ' + pct + '%</em></div>' +
      (e.promptLevel === 'coach' ? '<div class="ptt-hint" style="margin:6px 0">A crew is outside before its ' +
        'alarm sounds. When this crew leaves, its job stops until you send another company.</div>' : ''));
    var out = BC.el('button', 'full-btn ' + (u.air.exit ? 'amber' : 'ghost'), 'Bring the crew out to recycle');
    out.onclick = function () { self.sendFn({ kind: 'recycle', unitId: u.id }); };
    b.appendChild(out);
  };

  /* ── UNIT ─────────────────────────────────────────────────────── */
  UI.renderUnit = function (body) {
    var e = this.eng, self = this, u = e.units[this.unitId];
    if (!u) { body.innerHTML = '<div class="empty-note">No seat.</div>'; return; }

    /* lines this seat is scripted to transmit, waiting to be read */
    if (u.due && u.due.length) {
      var sb = block(body, 'Your line — transmit it', 'read it out');
      u.due.forEach(function (line) {
        var card = BC.el('div', 'script-card due');
        card.innerHTML = '<div class="sc-lead">Read this on the radio</div>' +
          '<div class="sc-txt">' + esc(line.text) + '</div>' +
          (line.hint && e.promptLevel === 'coach'
            ? '<div class="sc-hint">' + esc(line.hint) + '</div>' : '');
        sb.appendChild(card);
        var go = BC.el('button', 'full-btn blue', 'Transmit this');
        go.onclick = function () {
          self.sendFn({ kind: 'script', unitId: u.id, key: line.key });
        };
        sb.appendChild(go);
      });
    }

    if (u.status === 'responding') {
      var w = block(body, 'Responding');
      w.insertAdjacentHTML('beforeend',
        '<div class="empty-note">' + esc(u.label) + ' is en route. You arrive at ' +
        BC.fmtClock(u.arriveSec) + ' on the exercise clock.<br><br>Listen to the channel. ' +
        'What Command says now is what you are expected to act on.</div>');
      return;
    }

    /* pending order to read back */
    var mine = e.orders.filter(function (o) { return o.to === u.id && o.state === 'sent'; });
    if (mine.length) {
      var b = block(body, 'Order received — read it back');
      mine.forEach(function (o) {
        var card = BC.el('div', 'script-card pending');
        card.innerHTML = '<div class="sc-lead">Command assigned you</div>' +
          '<div class="sc-txt">' + esc(e.orderSentence(o)) + '</div>';
        b.appendChild(card);
        var stack = BC.el('div', 'btn-stack');
        var ok = BC.el('button', 'full-btn green', 'Read it back correctly');
        ok.onclick = function () { self.sendFn({ kind: 'readback', orderId: o.id, correct: true }); };
        stack.appendChild(ok);
        if (e.promptLevel !== 'radio') {
          var bad = BC.el('button', 'full-btn ghost', 'Read it back wrong (test Command)');
          bad.onclick = function () { self.sendFn({ kind: 'readback', orderId: o.id, correct: false }); };
          stack.appendChild(bad);
        }
        b.appendChild(stack);
      });
    }

    if (u.status === 'recycle' || u.status === 'rehab') {
      block(body, u.status === 'rehab' ? 'In rehab' : 'Changing cylinders').insertAdjacentHTML('beforeend',
        '<div class="empty-note">Available again at ' + BC.fmtClock(u.backAt) + ' on the exercise clock.</div>');
      return;
    }
    this.blockAir(body, u);

    /* current assignment */
    var a = block(body, 'Your assignment');
    if (u.assignment) {
      a.insertAdjacentHTML('beforeend',
        '<div class="order-preview">' + esc(u.assignment.task) + ' on ' +
        esc(u.assignment.location) + '<br><b>' + esc(u.assignment.objective) + ' — ' +
        esc(BC.objLabel(u.assignment.objective)) + '</b></div>' +
        '<div class="ptt-hint">Status: ' + esc(u.status) + '</div>');
    } else {
      a.insertAdjacentHTML('beforeend',
        '<div class="empty-note">Staged with no assignment.<br>If you sit here too long, ' +
        'say so on the radio. An unassigned unit is Command\'s problem to fix, but only ' +
        'if Command knows.</div>');
      var nag = BC.el('button', 'full-btn ghost', 'Report: staged and available');
      nag.onclick = function () { self.sendFn({ kind: 'say',
        text: u.label + ' to Command, ' + u.label + ' is staged on Alpha and available for ' +
              'assignment.' }); };
      a.appendChild(nag);
    }

    /* what this unit can report */
    var r = block(body, 'Report something');
    var stack = BC.el('div', 'btn-stack');
    var canned = [
      { t: 'Give a CAN report', f: function () {
          var worst = e.worstComp();
          return u.label + ' to Command. Conditions — ' +
            (worst ? worst.label.toLowerCase() + ' is ' + e.levelWord(worst.level)
                   : 'conditions improving') + '. Actions — ' +
            (u.assignment ? u.assignment.task + ' on ' + u.assignment.location
                          : 'staged, no assignment') +
            '. Needs — nothing at this time.'; } },
      { t: 'Water on the fire', f: function () {
          return u.label + ' to Command, we have water on the fire.'; } },
      { t: 'Primary all clear, our area', f: function () {
          return u.label + ' to Command, primary all clear on our area.'; } },
      { t: 'Priority traffic — fire in a concealed space', k: 'priority', f: function () {
          return 'Priority traffic — ' + u.label + ' to Command. We have fire in a ' +
                 'concealed space extending away from us.'; } },
      { t: 'Priority traffic — victim located', k: 'priority', f: function () {
          return 'Priority traffic — ' + u.label + ' to Command. We have a victim located. ' +
                 'We are removing.'; } },
      { t: 'Request a new assignment', f: function () {
          return u.label + ' to Command, our task is complete. Request a new assignment.'; } }
    ];
    canned.forEach(function (c) {
      var btn = BC.el('button', 'full-btn ghost', c.t);
      btn.onclick = function () { self.sendFn({ kind: 'say', text: c.f(), logKind: c.k || 'unit' }); };
      stack.appendChild(btn);
    });
    var md = BC.el('button', 'full-btn red', 'MAYDAY');
    md.onclick = function () {
      if (!confirm('Declare a Mayday for ' + u.label + '?')) return;
      self.sendFn({ kind: 'mayday', text:
        'Mayday, Mayday, Mayday. ' + u.label + '. ' +
        (u.assignment ? 'I am on ' + u.assignment.location : 'I am inside') +
        '. I am separated from my crew and I need help.' });
    };
    stack.appendChild(md);
    r.appendChild(stack);
  };

  /* ── PROCTOR ──────────────────────────────────────────────────── */
  UI.renderProctor = function (body) {
    var e = this.eng, self = this;

    var c = block(body, 'Exercise control');
    var stack = BC.el('div', 'btn-stack');
    var run = BC.el('button', 'full-btn' + (e.running ? ' amber' : ''),
                    e.running ? 'Pause the clock' : (e.clock ? 'Resume' : 'Start the exercise'));
    run.onclick = function () { self.sendFn({ kind: e.running ? 'pause' : 'start' }); };
    stack.appendChild(run);
    var end = BC.el('button', 'full-btn ghost', 'End and show the report card');
    end.onclick = function () {
      if (!confirm('End the exercise and score it?')) return;
      self.sendFn({ kind: 'end' });
    };
    stack.appendChild(end);
    c.appendChild(stack);

    this.blockStatus(body);
    this.blockUnitList(body);
    if (e.cfg.simple) this.blockByEar(body);

    var inj = block(body, 'Inject an event');
    var grid = BC.el('div', 'inject-grid');
    e.scn.injects.forEach(function (i) {
      var btn = BC.el('button', null, i.label);
      btn.onclick = function () { self.sendFn({ kind: 'inject', id: i.id }); };
      grid.appendChild(btn);
    });
    inj.appendChild(grid);

    this.blockRubric(body);
  };

  /* The truth, for the instructor only: what is really done, half done and
     not started, and who is on it. Compare it with what Command says. */
  UI.blockStatus = function (body) {
    var e = this.eng, b = block(body, 'What is really happening', 'instructor only');
    var h = '<table class="truth"><tr><th>Objective</th><th>Status</th><th>Company</th></tr>';
    e.objectives().forEach(function (r) {
      h += '<tr class="' + (r.tone || '') + '"><td>' + esc(r.what) + '</td><td>' + esc(r.status) +
           '</td><td>' + esc(r.who) + '</td></tr>';
    });
    b.insertAdjacentHTML('beforeend', h + '</table>');
  };

  UI.blockUnitList = function (body) {
    var e = this.eng, self = this, proctor = this.role === 'proctor';
    var b = block(body, 'Units', proctor ? 'click one to set it' : '');
    var list = BC.el('div', 'unit-list');
    Object.keys(e.units).sort(function (x, y) {
      return e.units[x].arriveSec - e.units[y].arriveSec;
    }).forEach(function (id) {
      var u = e.units[id];
      var row = BC.el('div', 'unit-row' + (u.air.low && u.air.on ? ' alarm' : ''));
      var col = u.assignment
        ? ({ 'F/C': '#ef4444', 'P/S': '#22d3ee', 'W/S': '#2f6df6',
             'L/C': '#f59e0b', 'O/D': '#a78bfa' })[u.assignment.objective]
        : (u.status === 'responding' ? '#475569' : '#94a3b8');
      var what = u.status === 'responding' ? 'responding, on scene ' + BC.fmtClock(u.arriveSec)
        : u.status === 'recycle' ? 'changing cylinders, ready ' + BC.fmtClock(u.backAt)
        : u.status === 'rehab' ? 'in rehab until ' + BC.fmtClock(u.backAt)
        : u.assignment ? u.assignment.task + ' — ' + u.assignment.location
        : 'staged, no assignment';
      var air = (e.cfg.air.on && u.air.on)
        ? '<span class="ur-air ' + (u.air.low ? 'low' : u.air.half ? 'half' : '') + '"><i style="width:' +
          Math.round(u.air.pct) + '%"></i></span>' : '';
      row.innerHTML =
        '<span class="ur-dot" style="background:' + col + '"></span>' +
        '<span class="ur-body"><b>' + esc(u.label) +
          (u.seatBy ? ' · ' + esc(u.seatBy) : '') + '</b><span>' + esc(what) +
          (u.air.on ? ' · air ' + Math.round(u.air.pct) + '%' : '') + '</span>' + air + '</span>' +
        (u.assignment ? '<span class="ur-obj">' + esc(u.assignment.objective) + '</span>' : '');
      if (proctor && u.status !== 'responding') {
        row.style.cursor = 'pointer';
        row.title = 'Set what this unit is doing';
        row.onclick = function () { self.unitModal(id); };
      }
      list.appendChild(row);
    });
    b.appendChild(list);
  };

  /* The instructor heard an assignment on the air and the unit has not tapped
     it in — or there is nobody in that seat. Set it here. */
  UI.unitModal = function (id) {
    var e = this.eng, u = e.units[id], self = this;
    var locs = Object.keys((e.scn.plan && e.scn.plan.spots) || {}).filter(function (k) {
      return k !== 'Level One staging';
    });
    BC.modal.open('<h2>' + esc(u.label) + '</h2><p>' + esc(u.assignment
        ? u.assignment.task + ' — ' + u.assignment.location : 'No assignment') + '</p>' +
      '<div class="field"><label>Assignment</label><select id="umT">' +
      BC.Player.TACTICS.map(function (t, i) {
        return '<option value="' + i + '">' + esc(t.label + (t.sub ? ' — ' + t.sub : '')) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>Location</label><select id="umL">' +
      locs.map(function (l) { return '<option>' + esc(l) + '</option>'; }).join('') + '</select></div>' +
      '<div class="btn-row"><button class="btn" id="umGo">Set assignment</button>' +
      '<button class="btn btn-ghost" id="umClear">Clear it</button>' +
      '<button class="btn btn-ghost" id="umRec">Send to recycle</button></div>');
    $('#umGo').onclick = function () {
      var t = BC.Player.TACTICS[+$('#umT').value];
      self.sendFn({ kind: 'selfAssign', unitId: id, task: t.task, location: $('#umL').value, objective: t.obj });
      BC.modal.close();
    };
    $('#umClear').onclick = function () {
      self.sendFn({ kind: 'taskDone', unitId: id, silent: true }); BC.modal.close();
    };
    $('#umRec').onclick = function () {
      self.sendFn({ kind: 'recycle', unitId: id, quiet: true }); BC.modal.close();
    };
  };

  /* What the instructor heard Command say, so the board and the computer-run
     chief keep up when the officer is commanding by voice. */
  UI.blockByEar = function (body) {
    var e = this.eng, self = this, c = e.command;
    var b = block(body, 'Heard on the radio', 'tap what was said');
    b.insertAdjacentHTML('beforeend',
      '<div class="pv-row"><input id="earName" class="text-tx" placeholder="Command name" value="' +
      esc((c.name || '').replace(/ Command$/, '')) + '"><button class="mini-btn" id="earGo">Set</button></div>');
    b.querySelector('#earGo').onclick = function () {
      var v = b.querySelector('#earName').value.trim();
      if (v) self.sendFn({ kind: 'cmdSet', name: v });
    };
    function chips(label, list, cur, key) {
      var w = BC.el('div', 'ear-row');
      w.innerHTML = '<span>' + label + '</span>';
      list.forEach(function (v) {
        var x = BC.el('button', 'mini-btn' + (cur === v ? ' on' : ''), v);
        x.onclick = function () { var a = { kind: 'cmdSet' }; a[key] = v; self.sendFn(a); };
        w.appendChild(x);
      });
      b.appendChild(w);
    }
    chips('Strategy', BC.VOCAB.strategy, c.strategy, 'strategy');
    chips('Accountability', BC.VOCAB.accountability, c.accountability, 'accountability');
    var w = BC.el('div', 'ear-row');
    w.innerHTML = '<span>Transfer</span>';
    [['rundown', 'Rundown given', c.rundownGiven], ['can', 'CAN given', c.canGiven]].forEach(function (t) {
      var x = BC.el('button', 'mini-btn' + (t[2] ? ' on' : ''), t[1]);
      x.onclick = function () { self.sendFn({ kind: 'cmdMark', what: t[0] }); };
      w.appendChild(x);
    });
    b.appendChild(w);
  };

  UI.blockRubric = function (body) {
    var e = this.eng, self = this, rep = e.report();
    var b = block(body, 'Scoring sheet', rep.passed + '/' + rep.scored);
    var wrap = BC.el('div', 'rubric');
    var stage = '';
    rep.lines.forEach(function (l) {
      if (l.stage !== stage) {
        stage = l.stage;
        var h = BC.el('div', 'rb-stage', stage);
        wrap.appendChild(h);
      }
      var row = BC.el('div', 'rub' + (l.value === true ? ' pass' : l.value === false ? ' fail' : ''));
      row.innerHTML = '<span class="rub-mark">' +
        (l.value === true ? '✓' : l.value === false ? '✕' : '·') + '</span>' +
        '<span>' + esc(l.text) + '</span>' +
        '<span class="rub-auto">' + (l.auto ? 'auto' : 'ear') + '</span>';
      if (self.role === 'proctor' || !l.auto) {
        row.style.cursor = 'pointer';
        row.title = 'Click to cycle: as scored → pass → fail';
        row.onclick = function () {
          var cur = e.manual[l.id];
          e.manual[l.id] = cur === 'pass' ? 'fail' : cur === 'fail' ? null : 'pass';
          self.renderActions();
        };
      }
      wrap.appendChild(row);
    });
    b.appendChild(wrap);
  };

  /* ── report card ──────────────────────────────────────────────── */
  UI.blockReport = function (body) {
    var e = this.eng, rep = e.report();
    var b = block(body, 'After-action report');
    b.insertAdjacentHTML('beforeend',
      '<div class="score-big">' + rep.pct + '%<small> · ' + rep.passed + ' of ' +
      rep.scored + ' scored lines</small></div>' +
      '<div class="ptt-hint" style="margin:8px 0 12px">' + esc(e.endReason || '') + '</div>');
    this.blockRubric(body);
    var dl = BC.el('button', 'full-btn ghost', 'Download the transcript and report');
    dl.onclick = function () { UI.download(); };
    b.appendChild(dl);
  };

  UI.download = function () {
    var e = this.eng, rep = e.report(), L = [];
    L.push('BLUE CARD COMMAND TRAINER — AFTER ACTION');
    L.push(e.scn.title);
    L.push(e.scn.address);
    L.push('Date: ' + new Date().toLocaleString());
    L.push('Elapsed: ' + BC.fmtClock(e.clock));
    L.push('Outcome: ' + (e.endReason || ''));
    L.push('');
    L.push('SCORING SHEET  (' + rep.passed + '/' + rep.scored + ' = ' + rep.pct + '%)');
    L.push('-----------------------------------------------------------');
    var stage = '';
    rep.lines.forEach(function (l) {
      if (l.stage !== stage) { stage = l.stage; L.push(''); L.push(stage.toUpperCase()); }
      L.push('  [' + (l.value === true ? 'YES' : l.value === false ? 'NO ' : ' - ') + '] ' + l.text);
    });
    L.push('');
    L.push('BENCHMARKS');
    L.push('-----------------------------------------------------------');
    BC.VOCAB.benchmarks.forEach(function (d) {
      var s = e.benchmarks[d.id];
      L.push('  ' + d.label + ': ' +
        (s.announcedAt != null ? 'announced ' + BC.fmtClock(s.announcedAt)
          : s.reachedAt != null ? 'REACHED BUT NEVER ANNOUNCED' : 'not reached'));
    });
    L.push('');
    L.push('VICTIMS');
    L.push('-----------------------------------------------------------');
    Object.keys(e.victims).forEach(function (k) {
      var v = e.victims[k];
      L.push('  ' + v.label + ': ' + v.status);
    });
    L.push('');
    L.push('RADIO TRANSCRIPT');
    L.push('-----------------------------------------------------------');
    e.log.forEach(function (l) {
      L.push(BC.fmtClock(l.t) + '  ' + l.from + ': ' + (l.text || '[voice transmission]'));
    });

    var blob = new Blob([L.join('\n')], { type: 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'bluecard-' + e.scn.id + '-' + Date.now() + '.txt';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  };

  /* ── per-tick light refresh ───────────────────────────────────── */
  UI.refresh = function () {
    var e = this.eng;
    $('#clock').textContent = BC.fmtClock(e.clock);
    $('#clock').className = 'clock' + (e.clock > 420 ? ' crit' : e.clock > 240 ? ' hot' : '');
    $('#clockSub').textContent = e.ended ? 'Complete' : e.running ? 'Running' :
      e.clock ? 'Paused' : 'Not started';
    this.renderSceneFoot();
    this.updateConditions();
    BC.Board.render(e);
    if (BC.Player) {
      BC.Player.approach();
      /* the cards carry countdowns and an air gauge, so keep them current */
      if (BC.Player.active()) BC.Player.render($('#actBody'));
    }
    var bs = $('#boardStatus');
    var strat = e.command.strategy ? e.command.strategy : 'no strategy declared';
    var acct = e.command.accountability ? 'Accountability ' + e.command.accountability
                                        : 'no accountability location';
    bs.innerHTML = '<span class="chip' + (e.command.strategy ? '' : ' warn') + '">' +
      esc(strat) + '</span><span class="chip' + (e.command.accountability ? '' : ' warn') +
      '">' + esc(acct) + '</span>' +
      (e.mayday ? '<span class="chip hot">MAYDAY active</span>' : '');
  };

  BC.UI = UI;

})(window.BC);
