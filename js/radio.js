/* radio.js — push-to-talk capture, clip playback, and speech.
   Everything here is optional. If the mic is refused, or you are running the
   drill on real department portables, the app works exactly the same and the
   log is text. */
(function (BC) {

  var Radio = {
    clips: {},            // logSeq -> { url, b64, mime, dur }
    stream: null,
    rec: null,
    chunks: [],
    live: false,
    startedAt: 0,
    maxSec: 30,
    ttsOn: BC.store.get('ttsOn', true),
    voice: null,
    micReady: false,
    onClip: null          // set by app.js — where a finished clip goes
  };

  /* ── microphone ───────────────────────────────────────────────── */
  Radio.canRecord = function () {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
              window.MediaRecorder);
  };

  Radio.requestMic = function () {
    var self = this;
    if (!this.canRecord()) return Promise.resolve(false);
    if (this.stream) return Promise.resolve(true);
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(function (s) {
      self.stream = s; self.micReady = true;
      BC.bus.emit('micReady', true);
      return true;
    }).catch(function () {
      self.micReady = false;
      BC.bus.emit('micReady', false);
      return false;
    });
  };

  Radio.pickMime = function () {
    var opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < opts.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported &&
          MediaRecorder.isTypeSupported(opts[i])) return opts[i];
    }
    return '';
  };

  Radio.startTx = function () {
    var self = this;
    if (this.live || !this.stream) return false;
    var mime = this.pickMime();
    try {
      this.rec = mime ? new MediaRecorder(this.stream, { mimeType: mime, audioBitsPerSecond: 24000 })
                      : new MediaRecorder(this.stream);
    } catch (e) { return false; }
    this.chunks = [];
    this.rec.ondataavailable = function (e) { if (e.data && e.data.size) self.chunks.push(e.data); };
    this.rec.onstop = function () { self.finishTx(); };
    this.rec.start();
    this.live = true;
    this.startedAt = Date.now();
    this.liveStart();
    this.cutoff = setTimeout(function () { self.stopTx(); }, this.maxSec * 1000);
    BC.bus.emit('txStart');
    return true;
  };

  Radio.stopTx = function () {
    if (!this.live) return;
    clearTimeout(this.cutoff);
    this.live = false;
    this.liveStop();
    try { this.rec.stop(); } catch (e) { this.chunks = []; }
    BC.bus.emit('txStop');
  };

  Radio.finishTx = function () {
    var self = this;
    var dur = (Date.now() - this.startedAt) / 1000;
    if (!this.chunks.length || dur < 0.4) {
      BC.toast('Too short — hold the button while you talk.', 'warn');
      return;
    }
    var blob = new Blob(this.chunks, { type: this.chunks[0].type || 'audio/webm' });
    this.chunks = [];
    var fr = new FileReader();
    fr.onload = function () {
      var b64 = String(fr.result).split(',')[1];
      /* No blob: url here. A blob url only resolves in the document that made
         it, so putting one on the clip meant every other device stored a dead
         url, skipped the audio it had been sent, and played silence. The url
         is rebuilt from b64 on each device in store(). */
      var clip = { b64: b64, mime: blob.type, dur: Math.round(dur * 10) / 10, tx: self.lastTx || null };
      if (self.onClip) self.onClip(clip);
    };
    fr.readAsDataURL(blob);
  };

  /* ── live audio ─────────────────────────────────────────────────
     While the button is held, the microphone is also sent out as it happens:
     8 kHz mono, mu-law, a fifth of a second at a time, straight through the
     relay to every device. That is telephone quality, which is about what a
     portable sounds like, and it is small enough for a free relay. The
     recording still follows when the button is released, for the log and the
     replay; a device that heard the transmission live does not play it twice.
     A device that could not play the live audio gets the recording instead. */
  var RATE = 8000, CHUNK = 1600;

  function mulaw(s) {
    var x = (Math.max(-1, Math.min(1, s)) * 32767) | 0, sign = (x >> 8) & 0x80;
    if (sign) x = -x;
    if (x > 32635) x = 32635;
    x += 0x84;
    var exp = 7;
    for (var mask = 0x4000; (x & mask) === 0 && exp > 0; exp--, mask >>= 1) {}
    return ~(sign | (exp << 4) | ((x >> (exp + 3)) & 0x0F)) & 0xFF;
  }
  function unmulaw(b) {
    b = ~b & 0xFF;
    var x = ((((b & 0x0F) << 3) + 0x84) << ((b >> 4) & 7)) - 0x84;
    return ((b & 0x80) ? -x : x) / 32768;
  }
  Radio.mulaw = mulaw; Radio.unmulaw = unmulaw;

  Radio.audioCtx = function () {
    if (!this.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch (e) { return null; }
    }
    if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
    return this.ctx;
  };

  Radio.onLive = null;        // set by app.js — where a live chunk goes
  Radio.heardLive = {};       // transmission id -> true once we have played some of it
  Radio.rx = {};

  /* sending */
  Radio.liveStart = function () {
    var ctx = this.audioCtx(), self = this;
    this.tx = BC.uid(); this.txSeq = 0;
    this.txBuf = new Uint8Array(CHUNK); this.txLen = 0;
    this.ds = { pos: 0, sum: 0, cnt: 0 };
    if (!ctx || !this.stream || !this.onLive || !ctx.createScriptProcessor) return;
    try {
      if (!this.micNode) this.micNode = ctx.createMediaStreamSource(this.stream);
      var proc = ctx.createScriptProcessor(2048, 1, 1), mute = ctx.createGain();
      mute.gain.value = 0;                       /* we do not listen to ourselves */
      proc.onaudioprocess = function (ev) {
        self.livePush(ev.inputBuffer.getChannelData(0), ctx.sampleRate);
      };
      this.micNode.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      this.proc = proc; this.mute = mute;
    } catch (e) { this.proc = null; }
  };

  /* samples at the device's own rate in, 8 kHz mu-law chunks out */
  Radio.livePush = function (samples, rate) {
    var d = this.ds, step = RATE / rate;
    for (var i = 0; i < samples.length; i++) {
      d.sum += samples[i]; d.cnt++; d.pos += step;
      if (d.pos < 1) continue;
      d.pos -= 1;
      this.txBuf[this.txLen++] = mulaw(d.sum / d.cnt);
      d.sum = 0; d.cnt = 0;
      if (this.txLen >= CHUNK) this.liveFlush(false);
    }
  };

  Radio.liveFlush = function (end) {
    if (!this.onLive || !this.tx) return;
    var bin = '';
    for (var i = 0; i < this.txLen; i++) bin += String.fromCharCode(this.txBuf[i]);
    this.txLen = 0;
    var pkt = { tx: this.tx, n: this.txSeq++ };
    if (bin) pkt.d = btoa(bin);
    if (end) pkt.end = true;
    if (bin || end) this.onLive(pkt);
  };

  Radio.liveStop = function () {
    try {
      if (this.proc) { this.micNode.disconnect(this.proc); this.proc.disconnect(); this.mute.disconnect(); }
    } catch (e) {}
    this.proc = null;
    this.liveFlush(true);
    this.lastTx = this.tx; this.tx = null;
  };

  /* receiving */
  Radio.liveIn = function (m) {
    if (!m || !m.tx) return;
    var ctx = this.audioCtx(), self = this;
    var r = this.rx[m.tx];
    if (!r) {
      if (m.end) return;
      r = this.rx[m.tx] = { next: 0, last: 0, from: m.from || '' };
      this.stopSpeech();
      BC.bus.emit('liveStart', { tx: m.tx, from: r.from });
    }
    clearTimeout(r.timer);
    var close = function () {
      if (!self.rx[m.tx]) return;
      delete self.rx[m.tx];
      BC.bus.emit('liveEnd', { tx: m.tx });
    };
    if (m.d && ctx && ctx.state === 'running') {
      var bin;
      try { bin = atob(m.d); } catch (e) { bin = ''; }
      var up = ctx.sampleRate / RATE, n = Math.floor(bin.length * up);
      if (n > 0) {
        var buf = ctx.createBuffer(1, n, ctx.sampleRate), out = buf.getChannelData(0);
        var prev = r.last, k = 0, cur = 0;
        for (var j = 0; j < bin.length; j++) {
          cur = unmulaw(bin.charCodeAt(j));
          var until = Math.min(n, Math.floor((j + 1) * up));
          var span = until - k;
          for (var q = 0; k < until; k++, q++) out[k] = prev + (cur - prev) * ((q + 1) / span);
          prev = cur;
        }
        r.last = cur;
        var src = ctx.createBufferSource();
        src.buffer = buf; src.connect(ctx.destination);
        /* a short cushion at the start, and again after any gap, so an uneven
           network does not chop the words up */
        var now = ctx.currentTime;
        if (r.next < now + 0.03) r.next = now + 0.22;
        src.start(r.next);
        r.next += buf.duration;
        this.heardLive[m.tx] = true;
      }
    }
    if (m.end) {
      var wait = ctx && r.next ? Math.max(0, (r.next - ctx.currentTime) * 1000) : 0;
      r.timer = setTimeout(close, wait + 50);
    } else {
      r.timer = setTimeout(close, 2500);         /* the sender dropped off */
    }
  };

  /* ── clip store & playback ────────────────────────────────────── */
  Radio.store = function (seq, clip) {
    if (!clip) return false;
    var have = this.clips[seq];
    if (have && have.url) return true;              // already decoded here
    /* Build the playable url in THIS document. Never trust a url that came in
       over the wire: it belongs to the sender's page and resolves nowhere
       else. b64 is the thing that actually travels. */
    if (clip.b64) {
      try {
        var bin = atob(clip.b64), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        clip.url = URL.createObjectURL(new Blob([arr], { type: clip.mime || 'audio/webm' }));
      } catch (e) { return false; }
    } else if (!clip.url || clip.url.indexOf('blob:') === 0) {
      /* Nothing to play: a late joiner is told so rather than shown a button
         that does nothing. */
      clip.gone = true;
      this.clips[seq] = clip;
      return false;
    }
    this.clips[seq] = clip;
    return true;
  };

  /* A clip we recorded ourselves — we already heard it, so it is not replayed
     at us when it comes back around the room. */
  Radio.isMine = function (clip) {
    return !!(clip && Radio.meId && clip.src === Radio.meId);
  };

  /* Browsers refuse to play audio until the page has been interacted with.
     Every device here taps something to get into the exercise, so this is
     normally already satisfied — but if a clip is ever refused we say so
     instead of failing silently. */
  Radio.blocked = false;

  Radio.unlock = function () {
    this.audioCtx();                  /* live audio needs the same first tap */
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      var a = new Audio();
      a.muted = true;
      /* 50 ms of silence — enough to satisfy the gesture requirement */
      a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9' +
              'AAACABAAZGF0YQAAAAA=';
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  };

  Radio.play = function (seq) {
    var c = this.clips[seq];
    if (!c || !c.url || c.gone) return Promise.resolve(false);
    var self = this;
    return new Promise(function (res) {
      self.stopSpeech();
      if (self.playing) { try { self.playing.pause(); } catch (e) {} }
      var a = new Audio();
      self.playing = a;
      var done = false;
      var finish = function (ok) {
        if (done) return; done = true;
        if (self.playing === a) self.playing = null;
        BC.bus.emit('clipEnd', seq);
        res(ok);
      };
      a.onended = function () { finish(true); };
      a.onerror = function () { finish(false); };
      a.src = c.url;
      BC.bus.emit('clipStart', seq);
      var p = a.play();
      if (p && p.catch) {
        p.catch(function () {
          /* Blocked by autoplay policy, not broken. Tell the user once. */
          if (!self.blocked) {
            self.blocked = true;
            BC.bus.emit('audioBlocked');
          }
          finish(false);
        });
      }
    });
  };

  /* Incoming traffic plays itself, one at a time, in the order it arrived —
     a radio channel, not a pile of buttons to go and press. */
  Radio.queue = [];
  Radio.draining = false;

  Radio.enqueue = function (seq) {
    if (this.queue.indexOf(seq) >= 0) return;
    this.queue.push(seq);
    this.drainQueue();
  };

  Radio.drainQueue = function () {
    var self = this;
    if (this.draining || !this.queue.length) return;
    this.draining = true;
    var step = function () {
      var seq = self.queue.shift();
      if (seq == null) { self.draining = false; return; }
      self.play(seq).then(function () {
        setTimeout(step, 220);          // a beat between transmissions
      });
    };
    step();
  };

  Radio.replayAll = function (seqs) {
    var self = this, i = 0;
    seqs = (seqs || []).filter(function (n) {
      var c = self.clips[n];
      return c && c.url && !c.gone;
    });
    function next() {
      if (i >= seqs.length) return Promise.resolve();
      var s = seqs[i++];
      return self.play(s).then(function () {
        return new Promise(function (r) { setTimeout(r, 350); });
      }).then(next);
    }
    return next();
  };

  /* ── speech (reads traffic aloud when nobody is on a mic) ─────── */
  Radio.initVoice = function () {
    if (!('speechSynthesis' in window)) return;
    var pick = function () {
      var vs = speechSynthesis.getVoices();
      if (!vs.length) return;
      var pref = ['Google US English', 'Microsoft David', 'Microsoft Guy',
                  'Alex', 'Daniel', 'Samantha'];
      for (var i = 0; i < pref.length; i++) {
        var m = vs.filter(function (v) { return v.name.indexOf(pref[i]) >= 0; })[0];
        if (m) { Radio.voice = m; return; }
      }
      Radio.voice = vs.filter(function (v) { return /en[-_]/i.test(v.lang); })[0] || vs[0];
    };
    pick();
    speechSynthesis.onvoiceschanged = pick;
  };

  Radio.speak = function (text, opts) {
    if (!this.ttsOn || !('speechSynthesis' in window) || !text) return;
    opts = opts || {};
    try {
      var u = new SpeechSynthesisUtterance(String(text).slice(0, 420));
      if (this.voice) u.voice = this.voice;
      u.rate = opts.rate || 1.05;
      u.pitch = opts.pitch != null ? opts.pitch : 0.9;
      u.volume = 1;
      speechSynthesis.speak(u);
    } catch (e) {}
  };

  Radio.stopSpeech = function () {
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
  };

  Radio.setTts = function (on) {
    this.ttsOn = on;
    BC.store.set('ttsOn', on);
    if (!on) this.stopSpeech();
  };

  BC.Radio = Radio;

})(window.BC);
