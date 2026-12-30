/* ==========================================================================
 * Pocket-bit — audio.js
 * Pure Web Audio API real-time synthesis engine. No samples, no CDN, no libs.
 *   - 6 drum voices : BD, SD, CP, LT, CH, OH  (808/909 style synthesis)
 *   - 1 bass voice  : TB-303 style mono synth (saw/square + LPF + accent/slide)
 *   - master FX     : overdrive (WaveShaper), feedback delay, procedural reverb,
 *                     sidechain pumping (BD -> BASS/OH ducking), compressor +
 *                     limiter, master volume
 *   - The same graph can be built on an OfflineAudioContext (pass it to the
 *     constructor) for fast WAV rendering via PB.encodeWav().
 * ========================================================================== */
(function (global) {
  'use strict';

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var DRUM_TRACKS = ['BD', 'SD', 'CP', 'LT', 'CH', 'OH'];
  var ALL_TRACKS = DRUM_TRACKS.concat(['BASS']);
  /* Tracks whose output passes through the BD-triggered sidechain gain. */
  var SIDECHAIN_TRACKS = ['BASS', 'OH'];

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function noteName(midi) {
    var m = Math.round(midi);
    var pc = ((m % 12) + 12) % 12;
    var oct = Math.floor(m / 12) - 1;
    return NOTE_NAMES[pc] + oct;
  }

  /* Fixed send amounts per track (post-fader, so Mute also silences sends). */
  var SEND_DEFAULTS = {
    BD: { rev: 0.0, del: 0.0 },
    SD: { rev: 0.18, del: 0.08 },
    CP: { rev: 0.3, del: 0.22 },
    LT: { rev: 0.2, del: 0.14 },
    CH: { rev: 0.05, del: 0.0 },
    OH: { rev: 0.1, del: 0.0 },
    BASS: { rev: 0.06, del: 0.24 }
  };

  /* ------------------------------------------------------------------------ */
  /* AudioEngine                                                              */
  /* ------------------------------------------------------------------------ */
  /* `context` is optional: pass an OfflineAudioContext to build the same
     synthesis graph for offline rendering; omit it for real-time playback
     (the AudioContext is then created lazily by ensure()). */
  function AudioEngine(context) {
    this.ctx = context || null;
    this.ready = false;

    this.masterVolume = 0.8;
    this.bpm = 125;
    this.levels = { BD: 0.95, SD: 0.8, CP: 0.7, LT: 0.75, CH: 0.5, OH: 0.5, BASS: 0.8 };
    this.mutes = { BD: false, SD: false, CP: false, LT: false, CH: false, OH: false, BASS: false };
    this.tones = { BD: 0.5, SD: 0.5, CP: 0.5, LT: 0.5, CH: 0.5, OH: 0.5 };
    this.bass = { wave: 'sawtooth', cutoff: 0.35, resonance: 0.5, decay: 0.22, envMod: 0.5 };
    this.fx = { drive: 0.15, delayMix: 0.18, delayFeedback: 0.3, delayTime: 0.36, reverbMix: 0.16, sidechain: 0 };

    this._ohVoices = [];
    this._bassVoice = null;
    this._lastDrive = null;
    this._isOffline = false;
    this.sidechainGains = [];

    if (this.ctx) {
      this._isOffline = this._detectOffline(this.ctx);
      this._build();
      this.ready = true;
    }
  }

  AudioEngine.prototype._detectOffline = function (ctx) {
    if (!ctx) return false;
    if (typeof global.OfflineAudioContext === 'function' && ctx instanceof global.OfflineAudioContext) return true;
    if (typeof global.webkitOfflineAudioContext === 'function' && ctx instanceof global.webkitOfflineAudioContext) return true;
    return typeof ctx.startRendering === 'function';
  };

  /* Apply an AudioParam immediately on OfflineAudioContext at t=0 so WAV
     exports do not fade in or pitch-bend on step 1; smooth in real-time. */
  AudioEngine.prototype._setParam = function (param, value, tau) {
    var now = this.ctx.currentTime;
    if (this._isOffline && now === 0) {
      param.setValueAtTime(value, 0);
    } else {
      param.setTargetAtTime(value, now, tau);
    }
  };

  /* Lazily create the AudioContext (must be called from a user gesture the
     first time — iOS/Android autoplay policies) and resume if suspended. */
  AudioEngine.prototype.ensure = function () {
    var self = this;
    if (!this.ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return Promise.reject(new Error('Web Audio API is not supported in this browser'));
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch (err) {
        this.ctx = new AC();
      }
      this._build();
      this.ready = true;
    }
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      return this.ctx.resume().then(function () { return self.ctx; }, function () { return self.ctx; });
    }
    return Promise.resolve(this.ctx);
  };

  AudioEngine.prototype._build = function () {
    var ctx = this.ctx;
    var i;

    /* ----- master chain: sum -> drive -> comp -> limiter -> master -> out --- */
    this.masterIn = ctx.createGain();
    this.masterIn.gain.value = 1;

    this.drivePre = ctx.createGain();
    this.drivePre.gain.value = 1;

    this.shaper = ctx.createWaveShaper();
    this.shaper.oversample = '2x';

    this.drivePost = ctx.createGain();
    this.drivePost.gain.value = 1;

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -12;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 8;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.16;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.08;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;

    this.masterIn.connect(this.drivePre);
    this.drivePre.connect(this.shaper);
    this.shaper.connect(this.drivePost);
    this.drivePost.connect(this.comp);
    this.comp.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    /* ----- shared white-noise buffer (2 s) --------------------------------- */
    var sr = ctx.sampleRate;
    var noiseLen = Math.floor(sr * 2);
    this.noiseBuffer = ctx.createBuffer(1, noiseLen, sr);
    var nd = this.noiseBuffer.getChannelData(0);
    for (i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;

    /* ----- procedural reverb impulse response (stereo, ~1.9 s) ------------- */
    var irLen = Math.floor(sr * 1.9);
    var ir = ctx.createBuffer(2, irLen, sr);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch);
      var lp = 0;
      for (i = 0; i < irLen; i++) {
        var tt = i / irLen;
        var white = Math.random() * 2 - 1;
        lp += (white - lp) * 0.55; // darken the tail
        d[i] = lp * Math.pow(1 - tt, 3.0) * (i < 90 ? i / 90 : 1);
      }
    }

    /* ----- reverb bus ------------------------------------------------------ */
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1;
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = ir;
    this.reverbWet = ctx.createGain();
    this.reverbWet.gain.value = 0;
    this.reverbSend.connect(this.convolver);
    this.convolver.connect(this.reverbWet);
    this.reverbWet.connect(this.masterIn);

    /* ----- feedback delay bus ---------------------------------------------- */
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 1;
    this.delay = ctx.createDelay(1.5);
    this.delay.delayTime.value = clamp(this.fx.delayTime, 0.02, 1.4);
    this.delayTone = ctx.createBiquadFilter();
    this.delayTone.type = 'lowpass';
    this.delayTone.frequency.value = 4200;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = clamp(this.fx.delayFeedback, 0, 0.9) * 0.85;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0;

    this.delaySend.connect(this.delay);
    this.delay.connect(this.delayTone);
    this.delayTone.connect(this.delayWet);
    this.delayWet.connect(this.masterIn);
    this.delayTone.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delay);

    /* ----- per-track output gains + isolated sidechain + fixed FX sends ---- */
    this.trackGains = {};
    this.sidechainGains = [];
    for (i = 0; i < ALL_TRACKS.length; i++) {
      var name = ALL_TRACKS[i];
      var g = ctx.createGain();
      g.gain.value = this.mutes[name] ? 0 : this.levels[name];
      this.trackGains[name] = g;

      var sendTap = g;
      if (SIDECHAIN_TRACKS.indexOf(name) >= 0) {
        /* Dedicated sidechain gain per pumped track so FX sends stay isolated. */
        var sc = ctx.createGain();
        sc.gain.value = 1;
        g.connect(sc);
        sc.connect(this.masterIn);
        this.sidechainGains.push(sc);
        sendTap = sc;
      } else {
        g.connect(this.masterIn);
      }

      var s = SEND_DEFAULTS[name];
      if (s.rev > 0) {
        var rg = ctx.createGain();
        rg.gain.value = s.rev;
        sendTap.connect(rg);
        rg.connect(this.reverbSend);
      }
      if (s.del > 0) {
        var dg = ctx.createGain();
        dg.gain.value = s.del;
        sendTap.connect(dg);
        dg.connect(this.delaySend);
      }
    }

    this._lastDrive = null;
    this.setFx(this.fx);
  };

  /* ------------------------------------------------------------------------ */
  /* Parameters                                                               */
  /* ------------------------------------------------------------------------ */
  AudioEngine.prototype._makeDriveCurve = function (amount) {
    var n = 2048;
    var curve = new Float32Array(n);
    var k = 1 + amount * 24;
    var norm = Math.tanh(k);
    for (var i = 0; i < n; i++) {
      var x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / norm;
    }
    return curve;
  };

  AudioEngine.prototype.setFx = function (fx) {
    if (fx) {
      for (var key in fx) {
        if (Object.prototype.hasOwnProperty.call(fx, key)) this.fx[key] = fx[key];
      }
    }
    if (!this.ctx) return;
    var drive = clamp(Number(this.fx.drive) || 0, 0, 1);
    if (drive !== this._lastDrive) {
      this.shaper.curve = this._makeDriveCurve(drive);
      this._lastDrive = drive;
    }
    this._setParam(this.drivePre.gain, 1 + drive * 4.0, 0.02);
    this._setParam(this.drivePost.gain, 1 / (1 + drive * 1.3), 0.02);

    this._setParam(this.delayWet.gain, clamp(Number(this.fx.delayMix) || 0, 0, 1) * 1.5, 0.02);
    this._setParam(this.delayFeedback.gain, clamp(Number(this.fx.delayFeedback) || 0, 0, 0.9) * 0.85, 0.02);
    this._setParam(this.delay.delayTime, clamp(Number(this.fx.delayTime) || 0.3, 0.02, 1.4), 0.03);
    /* Web Audio normalizes the noise impulse response (ConvolverNode.normalize = true),
       which makes the raw wet path very quiet — scale up so the REVERB knob has usable range. */
    this._setParam(this.reverbWet.gain, clamp(Number(this.fx.reverbMix) || 0, 0, 1) * 6.0, 0.02);
  };

  AudioEngine.prototype.setMasterVolume = function (v) {
    this.masterVolume = clamp(v, 0, 1);
    if (this.ctx) this._setParam(this.masterGain.gain, this.masterVolume, 0.02);
  };

  AudioEngine.prototype.setBpm = function (v) {
    this.bpm = clamp(Number(v) || 125, 30, 300);
  };

  /* Sidechain pumping: on every BD hit, duck each sidechain track (BASS/OH) to
     1 - amount*0.92 and release with a BPM-proportional envelope
     (hold 0.08 beat, ~95% recovered after 0.42 beat). */
  AudioEngine.prototype._pumpSidechain = function (t) {
    if (!this.sidechainGains.length || !this.ctx) return;
    var amt = clamp(Number(this.fx.sidechain) || 0, 0, 1);
    if (amt <= 0.001) return;
    var beat = 60 / clamp(Number(this.bpm) || 125, 30, 300);
    var depth = 1 - amt * 0.92;      // 0% -> 1.0, 100% -> 0.08
    var attack = Math.min(0.006, beat * 0.02);
    var hold = beat * 0.08;
    var tau = (beat * 0.42) / 3;     // one time constant = 0.14 beat
    var when = Math.max(t, this.ctx.currentTime);
    for (var i = 0; i < this.sidechainGains.length; i++) {
      var g = this.sidechainGains[i].gain;
      if (typeof g.cancelAndHoldAtTime === 'function') {
        g.cancelAndHoldAtTime(when);
        g.linearRampToValueAtTime(depth, when + attack);
        g.setTargetAtTime(1, when + attack + hold, tau);
      } else {
        g.setValueAtTime(depth, when);
        g.setTargetAtTime(1, when + hold, tau);
      }
    }
  };

  AudioEngine.prototype._applyTrackGain = function (name) {
    if (!this.ctx || !this.trackGains[name]) return;
    var target = this.mutes[name] ? 0 : this.levels[name];
    this._setParam(this.trackGains[name].gain, target, 0.012);
  };

  AudioEngine.prototype.setTrackLevel = function (name, v) {
    this.levels[name] = clamp(v, 0, 1);
    this._applyTrackGain(name);
  };

  AudioEngine.prototype.setTrackMute = function (name, muted) {
    this.mutes[name] = !!muted;
    this._applyTrackGain(name);
  };

  AudioEngine.prototype.setTrackTone = function (name, v) {
    this.tones[name] = clamp(v, 0, 1);
  };

  AudioEngine.prototype.setBassParams = function (p) {
    if (!p) return;
    for (var key in p) {
      if (Object.prototype.hasOwnProperty.call(p, key)) this.bass[key] = p[key];
    }
  };

  /* ------------------------------------------------------------------------ */
  /* Voice helpers                                                            */
  /* ------------------------------------------------------------------------ */
  AudioEngine.prototype._percGain = function (t, peak, attack, decay) {
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  };

  AudioEngine.prototype._noise = function () {
    var src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    return src;
  };

  /* ------------------------------------------------------------------------ */
  /* Drum voices                                                              */
  /* ------------------------------------------------------------------------ */
  AudioEngine.prototype.triggerDrum = function (name, time, velocity) {
    if (!this.ctx) return;
    var t = Math.max(time, this.ctx.currentTime);
    var vel = (velocity == null) ? 1 : velocity;
    switch (name) {
      case 'BD': this._bd(t, vel); break;
      case 'SD': this._sd(t, vel); break;
      case 'CP': this._cp(t, vel); break;
      case 'LT': this._lt(t, vel); break;
      case 'CH': this._ch(t, vel); break;
      case 'OH': this._oh(t, vel); break;
      default: break;
    }
  };

  /* BD — Kick: pitch-enveloped sine + short click (also pumps the sidechain) */
  AudioEngine.prototype._bd = function (t, vel) {
    var ctx = this.ctx;
    var out = this.trackGains.BD;
    var tone = this.tones.BD;
    this._pumpSidechain(t);
    var startF = 105 + tone * 85;   // 105 .. 190 Hz
    var endF = 38 + tone * 24;      // 38 .. 62 Hz
    var decay = 0.42;

    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(endF, t + 0.085);
    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.95 * vel, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(env);
    env.connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.05);

    // beater click
    var click = this._noise();
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    var cenv = this._percGain(t, 0.2 * vel, 0.001, 0.022);
    click.connect(hp);
    hp.connect(cenv);
    cenv.connect(out);
    click.start(t, Math.random() * 0.4, 0.05);
  };

  /* SD — Snare: noise burst + tuned body tone */
  AudioEngine.prototype._sd = function (t, vel) {
    var ctx = this.ctx;
    var out = this.trackGains.SD;
    var tone = this.tones.SD;

    // body
    var bodyF = 175 + tone * 55;
    var osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(bodyF, t);
    osc.frequency.exponentialRampToValueAtTime(bodyF * 0.68, t + 0.07);
    var benv = this._percGain(t, 0.6 * vel, 0.002, 0.13);
    osc.connect(benv);
    benv.connect(out);
    osc.start(t);
    osc.stop(t + 0.2);

    // noise
    var noise = this._noise();
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1100 + tone * 800;
    var bp = ctx.createBiquadFilter();
    bp.type = 'peaking';
    bp.frequency.value = 1900 + tone * 900;
    bp.Q.value = 0.7;
    bp.gain.value = 4;
    var nenv = this._percGain(t, 0.85 * vel, 0.001, 0.17);
    noise.connect(hp);
    hp.connect(bp);
    bp.connect(nenv);
    nenv.connect(out);
    noise.start(t, Math.random() * 1.2, 0.3);
  };

  /* CP — Hand Clap: several tiny noise bursts + a short tail */
  AudioEngine.prototype._cp = function (t, vel) {
    var ctx = this.ctx;
    var out = this.trackGains.CP;
    var tone = this.tones.CP;
    var center = 950 + tone * 1050;
    var offsets = [0, 0.011, 0.023, 0.036];

    for (var i = 0; i < offsets.length; i++) {
      var isTail = i === offsets.length - 1;
      var noise = this._noise();
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = center * (i === 0 ? 1.12 : 1);
      bp.Q.value = 1.1;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      var peak = (isTail ? 0.4 : 0.62) * vel;
      var decay = isTail ? 0.2 : 0.018;
      var env = this._percGain(t + offsets[i], peak, 0.001, decay);
      noise.connect(bp);
      bp.connect(hp);
      hp.connect(env);
      env.connect(out);
      noise.start(t + offsets[i], Math.random() * 1.5, decay + 0.05);
    }
  };

  /* LT — Tom: tunable pitch-enveloped sine + slight click */
  AudioEngine.prototype._lt = function (t, vel) {
    var ctx = this.ctx;
    var out = this.trackGains.LT;
    var tone = this.tones.LT;
    var f = 82 + tone * 76; // 82 .. 158 Hz

    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * 1.35, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.14);
    var env = this._percGain(t, 0.9 * vel, 0.002, 0.32);
    osc.connect(env);
    env.connect(out);
    osc.start(t);
    osc.stop(t + 0.42);

    var click = this._noise();
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 600;
    bp.Q.value = 0.8;
    var cenv = this._percGain(t, 0.18 * vel, 0.001, 0.02);
    click.connect(bp);
    bp.connect(cenv);
    cenv.connect(out);
    click.start(t, Math.random() * 0.4, 0.04);
  };

  /* CH — Closed Hi-Hat: high-passed noise, short decay, chokes OH */
  AudioEngine.prototype._ch = function (t, vel) {
    var ctx = this.ctx;
    var out = this.trackGains.CH;
    var tone = this.tones.CH;
    this._chokeOH(t);

    var decay = 0.022 + tone * 0.055;
    var noise = this._noise();
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 9600;
    bp.Q.value = 0.8;
    var env = this._percGain(t, 0.55 * vel, 0.001, decay);
    noise.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(out);
    noise.start(t, Math.random() * 1.5, decay + 0.03);
  };

  /* OH — Open Hi-Hat: long decay, retrigger chokes itself */
  AudioEngine.prototype._oh = function (t, vel) {
    var ctx = this.ctx;
    var out = this.trackGains.OH;
    var tone = this.tones.OH;
    this._chokeOH(t);

    var decay = 0.16 + tone * 0.36;
    var noise = this._noise();
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6200;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 8600;
    bp.Q.value = 0.9;
    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.5 * vel, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    noise.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(out);
    noise.start(t, Math.random() * 0.8, decay + 0.05);

    this._ohVoices.push({ gain: env, end: t + decay });
    if (this._ohVoices.length > 8) this._ohVoices.shift();
  };

  /* Choke all ringing open hats at time t (called by CH and by OH retrigger). */
  AudioEngine.prototype._chokeOH = function (t) {
    if (!this._ohVoices.length) return;
    var now = this.ctx.currentTime;
    var killAt = Math.max(t, now);
    for (var i = 0; i < this._ohVoices.length; i++) {
      var v = this._ohVoices[i];
      if (v.end > killAt) {
        var g = v.gain.gain;
        if (typeof g.cancelAndHoldAtTime === 'function') {
          g.cancelAndHoldAtTime(killAt);
        } else {
          g.cancelScheduledValues(killAt);
        }
        g.setTargetAtTime(0.0001, killAt, 0.012);
      }
    }
    this._ohVoices = [];
  };

  /* ------------------------------------------------------------------------ */
  /* BASS — TB-303 style mono synth                                           */
  /* ------------------------------------------------------------------------ */
  AudioEngine.prototype.triggerBass = function (time, midi, opts) {
    if (!this.ctx) return;
    var ctx = this.ctx;
    var p = this.bass;
    var t = Math.max(time, ctx.currentTime);
    var o = opts || {};
    var accent = !!o.accent;
    var slide = !!o.slide;
    var prevMidi = o.prevMidi;
    var gateDur = Math.max(0.05, o.gateDur || 0.18);
    var freq = midiToFreq(midi);
    var out = this.trackGains.BASS;

    /* Mono voice choke: fade out any overlapping previous bass note at t. */
    var prev = this._bassVoice;
    if (prev && prev.end > t) {
      var pg = prev.amp.gain;
      if (typeof pg.cancelAndHoldAtTime === 'function') {
        pg.cancelAndHoldAtTime(t);
      } else {
        pg.cancelScheduledValues(t);
      }
      pg.setTargetAtTime(0.0001, t, 0.005);
    }

    var osc = ctx.createOscillator();
    osc.type = p.wave === 'square' ? 'square' : 'sawtooth';
    if (slide && prevMidi != null && prevMidi !== midi) {
      osc.frequency.setValueAtTime(midiToFreq(prevMidi), t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.06);
    } else {
      osc.frequency.setValueAtTime(freq, t);
    }

    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    var res = clamp(Number(p.resonance) || 0, 0, 1);
    filter.Q.value = 0.6 + res * 16 + (accent ? 2.2 : 0);

    var base = 60 * Math.pow(3600 / 60, clamp(Number(p.cutoff) || 0, 0, 1)); // 60 .. 3600 Hz
    var envAmt = clamp(Number(p.envMod) || 0, 0, 1) * 4600 * (accent ? 1.7 : 1);
    var peak = Math.min(15000, base + envAmt);
    var decay = 0.05 + clamp(Number(p.decay) || 0, 0, 1) * 0.7; // seconds
    filter.frequency.setValueAtTime(peak, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, base), t + decay);

    var amp = ctx.createGain();
    var vel = accent ? 1.0 : 0.68;
    var waveComp = p.wave === 'square' ? 0.62 : 1.0;
    var level = 0.78 * vel * waveComp;
    var gateEnd = t + gateDur;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.004);
    amp.gain.setTargetAtTime(level * 0.55, t + 0.004, Math.min(decay * 0.5, 0.25));
    amp.gain.setTargetAtTime(0.0001, gateEnd, 0.015);

    osc.connect(filter);
    filter.connect(amp);
    amp.connect(out);
    osc.start(t);
    osc.stop(gateEnd + 0.12);
    this._bassVoice = { amp: amp, end: gateEnd + 0.12 };
  };

  /* ------------------------------------------------------------------------ */
  /* WAV encoding — AudioBuffer -> RIFF/WAVE 16-bit PCM Blob                  */
  /* ------------------------------------------------------------------------ */
  function encodeWav(buffer) {
    var numCh = Math.max(1, buffer.numberOfChannels || 2);
    var sr = buffer.sampleRate;
    var frames = buffer.length;
    var bytesPerSample = 2;
    var dataSize = frames * numCh * bytesPerSample;
    var ab = new ArrayBuffer(44 + dataSize);
    var view = new DataView(ab);
    function writeStr(off, s) {
      for (var k = 0; k < s.length; k++) view.setUint8(off + k, s.charCodeAt(k));
    }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);          // fmt chunk size
    view.setUint16(20, 1, true);           // audio format: PCM
    view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * numCh * bytesPerSample, true); // byte rate
    view.setUint16(32, numCh * bytesPerSample, true);      // block align
    view.setUint16(34, 16, true);          // bits per sample
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    var chans = [];
    for (var c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
    var offset = 44;
    for (var i = 0; i < frames; i++) {
      for (var ch = 0; ch < numCh; ch++) {
        var v = chans[ch][i];
        if (!isFinite(v)) v = 0;
        v = Math.max(-1, Math.min(1, v));
        view.setInt16(offset, v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7FFF), true);
        offset += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  /* ------------------------------------------------------------------------ */
  global.PB = global.PB || {};
  global.PB.AudioEngine = AudioEngine;
  global.PB.encodeWav = encodeWav;
  global.PB.SIDECHAIN_TRACKS = SIDECHAIN_TRACKS;
  global.PB.DRUM_TRACKS = DRUM_TRACKS;
  global.PB.ALL_TRACKS = ALL_TRACKS;
  global.PB.NOTE_NAMES = NOTE_NAMES;
  global.PB.midiToFreq = midiToFreq;
  global.PB.noteName = noteName;
  global.PB.clamp = clamp;
})(typeof window !== 'undefined' ? window : this);
