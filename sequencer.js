/* ==========================================================================
 * Pocket-bit — sequencer.js
 * Look-ahead step sequencer driven by AudioContext.currentTime.
 *   - 16 steps (A) or 32 steps (A/B)
 *   - Swing: odd 16th steps are delayed
 *   - Schedules drum hits + bass notes (accent / slide) a little ahead of time
 *   - Sub Step rolls: a drum step can be split into 2/3/4 rapid hits
 *     (pattern.subSteps[track][step] = 1..4, default 1)
 *   - scheduleStep() is shared with app.js's OfflineAudioContext WAV render
 *   - Fires onStep(step, time) just when the step sounds (for the LED playhead)
 * ========================================================================== */
(function (global) {
  'use strict';

  var DRUM_TRACKS = ['BD', 'SD', 'CP', 'LT', 'CH', 'OH'];

  function clampInt(v, lo, hi, d) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) n = d;
    return Math.min(hi, Math.max(lo, n));
  }

  /* Schedule one step of the pattern on `engine` at time `t`.
     `stepDur` is the nominal 16th-note length in seconds.
     `state` holds the running bass slide state ({ _lastNoteMidi }). */
  function scheduleStep(engine, p, step, t, stepDur, state) {
    var i, name, tr;

    /* Drum tracks (with optional sub-step rolls) */
    for (i = 0; i < DRUM_TRACKS.length; i++) {
      name = DRUM_TRACKS[i];
      tr = p.tracks[name];
      if (!tr || tr.muted || !tr.steps[step]) continue;

      var n = 1;
      var subArr = p.subSteps && p.subSteps[name];
      if (subArr) n = clampInt(subArr[step], 1, 4, 1);

      if (n <= 1) {
        engine.triggerDrum(name, t, 1);
      } else {
        var iv = stepDur / n;
        for (var k = 0; k < n; k++) {
          /* Slight crescendo on the roll (0.70 -> 1.00) for a trap-roll feel. */
          var vel = 0.7 + 0.3 * (k / (n - 1));
          engine.triggerDrum(name, t + k * iv, vel);
        }
      }
    }

    /* Bass track */
    var b = p.bass;
    if (b) {
      var bs = b.steps[step];
      if (bs && bs.n !== null && bs.n !== undefined) {
        var midi = p.root + bs.n;
        var prevMidi = state ? state._lastNoteMidi : null;
        if (!b.muted) {
          engine.triggerBass(t, midi, {
            accent: !!bs.acc,
            slide: !!bs.sld,
            prevMidi: prevMidi,
            gateDur: stepDur * (bs.sld ? 0.86 : 0.62)
          });
        }
        if (state) state._lastNoteMidi = midi;
      }
    }
  }

  function Sequencer(engine) {
    this.engine = engine;
    this.getPattern = function () { return null; };
    this.onStep = null;        // function(step, time)
    this.onStateChange = null; // function(isPlaying)
    this.onStop = null;

    this.isPlaying = false;
    this.timerId = null;
    this.nextStepTime = 0;     // nominal (un-swung) grid time of next step
    this.currentStep = 0;      // next step index to schedule
    this._lastNoteMidi = null;
    this._visualTimers = [];

    this.lookahead = 0.12;     // seconds scheduled ahead of currentTime
    this.tickMs = 25;          // scheduler wake-up interval

    this._tick = this._tick.bind(this);
  }

  Sequencer.prototype.setPatternProvider = function (fn) {
    this.getPattern = fn;
  };

  Sequencer.prototype.start = function () {
    var self = this;
    if (this.isPlaying) return Promise.resolve();
    return this.engine.ensure().then(function (ctx) {
      if (self.isPlaying) return;
      self.isPlaying = true;
      self.currentStep = 0;
      self._lastNoteMidi = null;
      self.nextStepTime = ctx.currentTime + 0.06;
      self._clearVisualTimers();
      self.timerId = global.setInterval(self._tick, self.tickMs);
      self._tick();
      if (self.onStateChange) self.onStateChange(true);
    });
  };

  Sequencer.prototype.stop = function () {
    if (this.timerId !== null) {
      global.clearInterval(this.timerId);
      this.timerId = null;
    }
    var was = this.isPlaying;
    this.isPlaying = false;
    this._clearVisualTimers();
    if (was && this.onStateChange) this.onStateChange(false);
    if (this.onStop) this.onStop();
  };

  /* Keep playing, but restart the grid from step 0 (used after loading a pattern). */
  Sequencer.prototype.resetTiming = function () {
    if (!this.isPlaying || !this.engine.ctx) return;
    this._clearVisualTimers();
    this.currentStep = 0;
    this._lastNoteMidi = null;
    this.nextStepTime = this.engine.ctx.currentTime + 0.06;
  };

  Sequencer.prototype._clearVisualTimers = function () {
    for (var i = 0; i < this._visualTimers.length; i++) {
      global.clearTimeout(this._visualTimers[i]);
    }
    this._visualTimers = [];
  };

  function getSwingDelay(step, stepDur, swingPct) {
    var swing = Math.max(0, Math.min(60, Number(swingPct) || 0)) / 100;
    return (step % 2 === 1) ? swing * 0.5 * stepDur : 0;
  }

  /* Scheduler loop: schedule every step that falls inside the look-ahead window. */
  Sequencer.prototype._tick = function () {
    var ctx = this.engine.ctx;
    var p = this.getPattern();
    if (!this.isPlaying || !ctx || !p) return;
    if (typeof this.engine.setBpm === 'function') this.engine.setBpm(p.bpm);

    /* If the timer was stalled (e.g. background tab / screen lock), resync
       instead of firing a loud catch-up burst of past steps all at once. */
    if (this.nextStepTime < ctx.currentTime - 0.1) {
      this._clearVisualTimers();
      this.nextStepTime = ctx.currentTime + 0.05;
    }

    var horizon = ctx.currentTime + this.lookahead;
    var guard = 0;
    while (this.nextStepTime < horizon && guard < 64) {
      var len = p.length === 32 ? 32 : 16;
      if (this.currentStep >= len) this.currentStep = this.currentStep % len;
      this._scheduleStep(this.currentStep, this.nextStepTime, p);
      var stepDur = 60 / p.bpm / 4;
      this.nextStepTime += stepDur; // nominal grid; swing is added at schedule time
      this.currentStep = (this.currentStep + 1) % len;
      guard++;
    }
  };

  Sequencer.prototype._scheduleStep = function (step, nominalTime, p) {
    var ctx = this.engine.ctx;
    var stepDur = 60 / p.bpm / 4;
    var t = nominalTime + getSwingDelay(step, stepDur, p.swing);

    scheduleStep(this.engine, p, step, t, stepDur, this);

    /* Visual playhead callback, timed to the audio schedule */
    if (this.onStep) {
      var self = this;
      var delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
      var id = global.setTimeout(function () {
        var idx = self._visualTimers.indexOf(id);
        if (idx >= 0) self._visualTimers.splice(idx, 1);
        if (self.isPlaying && self.onStep) self.onStep(step, t);
      }, delayMs);
      this._visualTimers.push(id);
    }
  };

  global.PB = global.PB || {};
  global.PB.Sequencer = Sequencer;
  global.PB.scheduleStep = scheduleStep;
  global.PB.getSwingDelay = getSwingDelay;
})(typeof window !== 'undefined' ? window : this);
