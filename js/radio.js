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
    this.cutoff = setTimeout(function () { self.stopTx(); }, this.maxSec * 1000);
    BC.bus.emit('txStart');
    return true;
  };

  Radio.stopTx = function () {
    if (!this.live) return;
    clearTimeout(this.cutoff);
    this.live = false;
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
      var clip = { b64: b64, mime: blob.type, dur: Math.round(dur * 10) / 10 };
      if (self.onClip) self.onClip(clip);
    };
    fr.readAsDataURL(blob);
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
