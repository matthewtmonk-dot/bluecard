/* net.js — multiplayer over a public MQTT broker.
   No server to run, no accounts, nothing to install: the proctor's browser
   is authoritative and everyone else mirrors it. A minimal MQTT 3.1.1
   client is implemented here so there is no CDN dependency either.

   The broker is public and unauthenticated. Keep real names, addresses and
   anything security-sensitive out of a hosted session — see the README. */
(function (BC) {

  var DEFAULT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];

  /* ── tiny MQTT 3.1.1 client over WebSocket ─────────────────────── */
  function Mqtt(url, clientId) {
    this.url = url;
    this.clientId = clientId;
    this.ws = null;
    this.connected = false;
    this.subs = {};
    this.pid = 1;
    this.onMessage = null;
    this.onOpen = null;
    this.onClose = null;
    this.buf = new Uint8Array(0);
  }

  function enc(str) {
    var u = unescape(encodeURIComponent(str)), a = new Uint8Array(u.length);
    for (var i = 0; i < u.length; i++) a[i] = u.charCodeAt(i);
    return a;
  }
  function dec(arr) {
    var s = '';
    for (var i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }
  function lenPrefixed(bytes) {
    var out = new Uint8Array(bytes.length + 2);
    out[0] = (bytes.length >> 8) & 0xff; out[1] = bytes.length & 0xff;
    out.set(bytes, 2);
    return out;
  }
  function remainingLength(n) {
    var out = [];
    do { var b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; out.push(b); } while (n > 0);
    return new Uint8Array(out);
  }
  function concat(parts) {
    var total = parts.reduce(function (s, p) { return s + p.length; }, 0);
    var out = new Uint8Array(total), o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }

  Mqtt.prototype.packet = function (type, flags, payloadParts) {
    var body = concat(payloadParts);
    return concat([
      new Uint8Array([(type << 4) | flags]),
      remainingLength(body.length),
      body
    ]);
  };

  Mqtt.prototype.connect = function () {
    var self = this;
    try { this.ws = new WebSocket(this.url, 'mqtt'); }
    catch (e) { if (this.onClose) this.onClose(e); return; }
    this.ws.binaryType = 'arraybuffer';

    this.ws.onopen = function () {
      var cid = enc(self.clientId);
      var vh = concat([
        lenPrefixed(enc('MQTT')),
        new Uint8Array([4]),        // protocol level 3.1.1
        new Uint8Array([0x02]),     // clean session
        new Uint8Array([0x00, 0x3c])// keepalive 60 s
      ]);
      self.ws.send(self.packet(1, 0, [vh, lenPrefixed(cid)]));
    };

    this.ws.onmessage = function (ev) {
      var chunk = new Uint8Array(ev.data);
      var merged = new Uint8Array(self.buf.length + chunk.length);
      merged.set(self.buf); merged.set(chunk, self.buf.length);
      self.buf = merged;
      self.drain();
    };

    this.ws.onclose = function () {
      self.connected = false;
      clearInterval(self.pingTimer);
      if (self.onClose) self.onClose();
    };
    this.ws.onerror = function () { /* onclose follows */ };
  };

  Mqtt.prototype.drain = function () {
    var self = this;
    while (this.buf.length >= 2) {
      var mult = 1, value = 0, i = 1, b;
      do {
        if (i >= this.buf.length) return;           // need more bytes
        b = this.buf[i++];
        value += (b & 127) * mult;
        mult *= 128;
      } while ((b & 128) !== 0);
      var total = i + value;
      if (this.buf.length < total) return;          // incomplete packet

      var type = this.buf[0] >> 4;
      var payload = this.buf.subarray(i, total);
      this.buf = this.buf.subarray(total);

      if (type === 2) {                             // CONNACK
        this.connected = true;
        Object.keys(this.subs).forEach(function (t) { self.sendSub(t); });
        this.pingTimer = setInterval(function () {
          if (self.ws && self.ws.readyState === 1) self.ws.send(self.packet(12, 0, []));
        }, 30000);
        if (this.onOpen) this.onOpen();
      } else if (type === 3) {                      // PUBLISH
        var tl = (payload[0] << 8) | payload[1];
        var topic = dec(payload.subarray(2, 2 + tl));
        var msg = dec(payload.subarray(2 + tl));
        if (this.onMessage) this.onMessage(topic, msg);
      }
    }
  };

  Mqtt.prototype.sendSub = function (topic) {
    if (!this.ws || this.ws.readyState !== 1) return;
    var id = this.pid++ & 0xffff;
    this.ws.send(this.packet(8, 2, [
      new Uint8Array([(id >> 8) & 0xff, id & 0xff]),
      lenPrefixed(enc(topic)),
      new Uint8Array([0])
    ]));
  };

  Mqtt.prototype.subscribe = function (topic) {
    this.subs[topic] = true;
    if (this.connected) this.sendSub(topic);
  };

  Mqtt.prototype.publish = function (topic, text) {
    if (!this.ws || this.ws.readyState !== 1 || !this.connected) return false;
    try {
      this.ws.send(this.packet(3, 0, [lenPrefixed(enc(topic)), enc(text)]));
      return true;
    } catch (e) { return false; }
  };

  Mqtt.prototype.close = function () {
    clearInterval(this.pingTimer);
    try { if (this.ws) this.ws.close(); } catch (e) {}
    this.connected = false;
  };

  /* ── session layer ─────────────────────────────────────────────── */
  var Net = {
    mqtt: null, room: null, isHost: false, me: null,
    status: 'offline',          // offline | connecting | online | failed
    brokerIdx: 0,
    brokers: BC.store.get('brokers', DEFAULT_BROKERS),
    onPacket: null,
    peers: {},

    topic: function (ch) { return 'bluecard/v1/' + this.room + '/' + ch; },

    join: function (room, isHost, me) {
      var self = this;
      this.room = room; this.isHost = isHost; this.me = me;
      this.brokerIdx = 0;
      return this.dial();
    },

    dial: function () {
      var self = this;
      if (this.mqtt) this.mqtt.close();
      if (this.brokerIdx >= this.brokers.length) {
        this.setStatus('failed');
        return Promise.resolve(false);
      }
      var url = this.brokers[this.brokerIdx];
      this.setStatus('connecting');

      return new Promise(function (resolve) {
        var done = false;
        var m = new Mqtt(url, 'bc_' + BC.uid() + BC.uid());
        self.mqtt = m;

        var fail = function () {
          if (done) return; done = true;
          self.brokerIdx++;
          resolve(self.dial());
        };
        var timer = setTimeout(fail, 9000);

        m.onOpen = function () {
          clearTimeout(timer);
          if (done) return; done = true;
          self.setStatus('online');
          m.subscribe(self.topic(self.isHost ? 'c' : 's'));
          m.subscribe(self.topic('e'));
          m.subscribe(self.topic('a'));              /* live audio, device to device */
          /* announce ourselves so the host can seat us */
          self.send(self.isHost ? 'e' : 'c',
            { type: 'hello', from: self.me, host: self.isHost });
          resolve(true);
        };
        m.onClose = function () {
          clearTimeout(timer);
          if (!done) return fail();
          if (self.status === 'online') {
            self.setStatus('connecting');
            setTimeout(function () { if (self.room) self.dial(); }, 2500);
          }
        };
        m.onMessage = function (topic, text) {
          var msg;
          try { msg = JSON.parse(text); } catch (e) { return; }
          if (!msg || msg.src === self.me) return;       // ignore our own echo
          if (msg.type === 'pcm') { if (self.onAudio) self.onAudio(msg); return; }
          if (self.onPacket) self.onPacket(msg);
        };
        m.connect();
      });
    },

    send: function (ch, obj) {
      if (!this.mqtt || !this.mqtt.connected) return false;
      obj.src = this.me;
      obj.ts = Date.now();
      var s;
      try { s = JSON.stringify(obj); } catch (e) { return false; }
      if (s.length > 220000) return false;             // keep clips sane
      return this.mqtt.publish(this.topic(ch), s);
    },

    toAll: function (obj) { return this.send('e', obj); },
    toHost: function (obj) { return this.send('c', obj); },
    state:  function (obj) { return this.send('s', obj); },
    audio:  function (obj) { return this.send('a', obj); },

    setStatus: function (s) {
      this.status = s;
      BC.bus.emit('net', s);
    },

    leave: function () {
      if (this.mqtt) this.mqtt.close();
      this.mqtt = null; this.room = null;
      this.setStatus('offline');
    },

    /* join URL for the QR code */
    joinUrl: function (room) {
      var base = location.href.split('#')[0].split('?')[0];
      return base + '?r=' + room;
    }
  };

  BC.Net = Net;
  BC.Mqtt = Mqtt;

})(window.BC);
