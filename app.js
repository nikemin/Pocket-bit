/* ==========================================================================
 * Pocket-bit — app.js
 * UI state, preset patterns, localStorage persistence, JSON import/export,
 * 7-segment BPM display, knob controls, step grids and bass note editor.
 * ========================================================================== */
(function () {
  'use strict';

  var PB = window.PB;
  var AudioEngine = PB.AudioEngine;
  var Sequencer = PB.Sequencer;
  var midiToFreq = PB.midiToFreq;
  var noteName = PB.noteName;
  var NOTE_NAMES = PB.NOTE_NAMES;
  var DRUM_TRACKS = PB.DRUM_TRACKS;
  var clamp = PB.clamp;

  var STEPS = 32;
  var STORAGE_KEY = 'pocket-bit.pattern.v1';
  var THEME_KEY = 'pocket-bit.theme.v1';
  var THEMES = {
    orange: 'Orange (Classic)',
    blue: 'Cobalt Blue',
    green: 'AIRA Green',
    purple: 'Synth Purple'
  };

  var TRACK_META = {
    BD: { name: 'BD', sub: 'KICK', toneLabel: 'TUNE', level: 0.95 },
    SD: { name: 'SD', sub: 'SNARE', toneLabel: 'TUNE', level: 0.8 },
    CP: { name: 'CP', sub: 'CLAP', toneLabel: 'TONE', level: 0.65 },
    LT: { name: 'LT', sub: 'TOM', toneLabel: 'TUNE', level: 0.75 },
    CH: { name: 'CH', sub: 'CLOSED HAT', toneLabel: 'DECAY', level: 0.45 },
    OH: { name: 'OH', sub: 'OPEN HAT', toneLabel: 'DECAY', level: 0.45 }
  };

  var BASS_DEFAULTS = {
    muted: false,
    level: 0.8,
    wave: 'sawtooth',
    cutoff: 0.35,
    resonance: 0.5,
    decay: 0.22,
    envMod: 0.5
  };

  /* ------------------------------------------------------------------------ */
  /* Small helpers                                                            */
  /* ------------------------------------------------------------------------ */
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function numOr(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function pct(v) { return Math.round(v * 100) + '%'; }
  function ms(v) { return Math.round(v * 1000) + 'ms'; }
  function bassDecayMs(v) { return Math.round(50 + v * 700) + 'ms'; }

  /* ------------------------------------------------------------------------ */
  /* Preset pattern builders                                                  */
  /* ------------------------------------------------------------------------ */
  function drum(indices) {
    var a = new Array(STEPS);
    for (var i = 0; i < STEPS; i++) a[i] = 0;
    for (var j = 0; j < indices.length; j++) {
      var idx = indices[j];
      if (idx >= 0 && idx < STEPS) a[idx] = 1;
    }
    return a;
  }

  function bass(spec) {
    var a = [];
    for (var i = 0; i < STEPS; i++) a.push({ n: null, acc: 0, sld: 0 });
    for (var j = 0; j < spec.length; j++) {
      var item = spec[j];
      var step = item[0];
      var n = item[1];
      var flags = item[2] || '';
      if (step >= 0 && step < STEPS) {
        a[step] = { n: n, acc: flags.indexOf('a') >= 0 ? 1 : 0, sld: flags.indexOf('s') >= 0 ? 1 : 0 };
      }
    }
    return a;
  }

  function makeDrum(muted, level, tone, steps) {
    return { muted: !!muted, level: level, tone: tone, steps: steps };
  }

  function makeBass(overrides) {
    var b = {};
    for (var k in BASS_DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(BASS_DEFAULTS, k)) b[k] = BASS_DEFAULTS[k];
    }
    for (var o in overrides) {
      if (Object.prototype.hasOwnProperty.call(overrides, o)) b[o] = overrides[o];
    }
    return b;
  }

  /* Sub Step rolls: subSteps[track][step] = 1..4 (1 = normal hit).
     `spec` overrides only the steps that get a roll, e.g. { CH: { 2: 2, 15: 4 } }. */
  function makeSubSteps(spec) {
    var out = {};
    DRUM_TRACKS.forEach(function (name) {
      var a = new Array(STEPS);
      for (var i = 0; i < STEPS; i++) a[i] = 1;
      var ov = spec && spec[name];
      if (ov) {
        Object.keys(ov).forEach(function (k) {
          var idx = Number(k);
          if (idx >= 0 && idx < STEPS) a[idx] = clamp(Math.round(ov[k]), 1, 4);
        });
      }
      out[name] = a;
    });
    return out;
  }

  /* A = steps 0-15 (16-step mode), B = steps 16-31 (32-step A/B mode). */
  var PRESETS = {
    house: {
      label: 'HOUSE 125',
      pattern: {
        name: 'House 125',
        bpm: 125,
        swing: 10,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.55, drum([0, 4, 8, 12, 16, 20, 24, 28])),
          SD: makeDrum(false, 0.7, 0.5, drum([31])),
          CP: makeDrum(false, 0.62, 0.5, drum([4, 12, 20, 28])),
          LT: makeDrum(false, 0.7, 0.5, drum([30, 31])),
          CH: makeDrum(false, 0.42, 0.5, drum([1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31])),
          OH: makeDrum(false, 0.45, 0.45, drum([2, 6, 10, 14, 18, 22, 26, 30]))
        },
        bass: makeBass({
          wave: 'sawtooth',
          cutoff: 0.3,
          resonance: 0.45,
          decay: 0.2,
          envMod: 0.5,
          steps: bass([
            [0, 0, 'a'], [2, 0], [3, 12], [4, 0, 'a'], [6, 0], [7, 7], [8, 0],
            [10, 0], [11, 3], [12, 0, 'a'], [13, 0], [14, 10, 's'], [15, 12],
            [16, 0, 'a'], [18, 0], [19, 12], [20, 0, 'a'], [22, 0], [23, 7], [24, 0],
            [26, 0], [27, 3], [28, 0, 'a'], [29, 7], [30, 5, 's'], [31, 3]
          ])
        }),
        fx: { drive: 0.16, delayMix: 0.18, delayFeedback: 0.28, delayTime: 0.36, reverbMix: 0.16, sidechain: 0.4 },
        master: 0.8
      }
    },

    acid: {
      label: 'ACID 132',
      pattern: {
        name: 'Acid Techno 132',
        bpm: 132,
        swing: 0,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.62, drum([0, 4, 8, 12, 16, 20, 24, 28])),
          SD: makeDrum(false, 0.55, 0.55, drum([])),
          CP: makeDrum(false, 0.58, 0.55, drum([4, 12, 20, 28])),
          LT: makeDrum(false, 0.65, 0.55, drum([30, 31])),
          CH: makeDrum(false, 0.32, 0.35, drum([
            0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15,
            16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31
          ])),
          OH: makeDrum(false, 0.38, 0.4, drum([14, 30]))
        },
        bass: makeBass({
          wave: 'sawtooth',
          cutoff: 0.24,
          resonance: 0.8,
          decay: 0.16,
          envMod: 0.75,
          steps: bass([
            [0, 0, 'a'], [1, 0], [2, 12, 's'], [3, 0], [4, 3], [5, 0, 'a'], [6, 10, 's'], [7, 0],
            [8, 0, 'a'], [9, 0], [10, 7], [11, 12, 's'], [12, 3, 'a'], [13, 0], [14, 5, 's'], [15, 0],
            [16, 0, 'a'], [17, 0], [18, 12, 's'], [19, 0], [20, 0], [21, 3, 'a'], [22, 10, 's'], [23, 0],
            [24, 0, 'a'], [25, 12, 's'], [26, 0], [27, 7], [28, 0, 'a'], [29, 3], [30, 10, 's'], [31, 12]
          ])
        }),
        fx: { drive: 0.42, delayMix: 0.14, delayFeedback: 0.34, delayTime: 0.34, reverbMix: 0.1, sidechain: 0.28 },
        master: 0.8
      }
    },

    trap: {
      label: 'TRAP 140',
      pattern: {
        name: 'Trap 140',
        bpm: 140,
        swing: 0,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.4, drum([0, 3, 6, 10, 16, 19, 22, 26])),
          SD: makeDrum(false, 0.8, 0.55, drum([8, 24])),
          CP: makeDrum(false, 0.65, 0.55, drum([8, 24])),
          LT: makeDrum(false, 0.72, 0.6, drum([30, 31])),
          CH: makeDrum(false, 0.35, 0.3, drum([
            0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
            16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31
          ])),
          OH: makeDrum(false, 0.4, 0.35, drum([5, 13, 21, 29]))
        },
        bass: makeBass({
          wave: 'square',
          cutoff: 0.18,
          resonance: 0.3,
          decay: 0.55,
          envMod: 0.32,
          steps: bass([
            [0, 0, 'a'], [3, 0], [6, 0, 's'], [8, 12, 'a'], [10, 12], [11, 10, 's'], [12, 0, 'a'], [14, 0],
            [16, 0, 'a'], [19, 0], [22, 0, 's'], [24, 12, 'a'], [26, 12], [27, 3, 's'], [28, 0, 'a'], [30, 10, 's']
          ])
        }),
        fx: { drive: 0.18, delayMix: 0.12, delayFeedback: 0.25, delayTime: 0.321, reverbMix: 0.2, sidechain: 0 },
        master: 0.8
      }
    },

    break: {
      label: 'BREAK 118',
      pattern: {
        name: 'Minimal Break 118',
        bpm: 118,
        swing: 18,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.5, drum([0, 7, 10, 16, 23, 26])),
          SD: makeDrum(false, 0.8, 0.5, drum([4, 12, 20, 28])),
          CP: makeDrum(false, 0.5, 0.5, drum([])),
          LT: makeDrum(false, 0.72, 0.5, drum([13, 29, 31])),
          CH: makeDrum(false, 0.42, 0.5, drum([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30])),
          OH: makeDrum(false, 0.42, 0.45, drum([6, 14, 22, 30]))
        },
        bass: makeBass({
          wave: 'sawtooth',
          cutoff: 0.32,
          resonance: 0.45,
          decay: 0.24,
          envMod: 0.45,
          steps: bass([
            [0, 0, 'a'], [2, 0], [3, 7], [6, 0], [7, 3], [8, 0, 'a'], [10, 0], [11, 7], [14, 5], [15, 3, 's'],
            [16, 0, 'a'], [18, 0], [19, 7], [22, 0], [23, 3], [24, 0, 'a'], [26, 10], [27, 7], [30, 5, 's'], [31, 0]
          ])
        }),
        fx: { drive: 0.22, delayMix: 0.2, delayFeedback: 0.32, delayTime: 0.381, reverbMix: 0.18, sidechain: 0.22 },
        master: 0.8
      }
    },

    lofi82: {
      label: 'LO-FI 82',
      pattern: {
        name: 'Lo-Fi 82',
        bpm: 82,
        swing: 24,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.92, 0.42, drum([0, 7, 10, 16, 23, 26, 29])),
          SD: makeDrum(false, 0.68, 0.38, drum([4, 12, 20, 28])),
          CP: makeDrum(false, 0.4, 0.45, drum([12, 28])),
          LT: makeDrum(false, 0.58, 0.42, drum([14, 30])),
          CH: makeDrum(false, 0.36, 0.42, drum([0, 2, 3, 4, 6, 8, 10, 11, 12, 14, 16, 18, 19, 20, 22, 24, 26, 27, 28, 30])),
          OH: makeDrum(false, 0.32, 0.5, drum([6, 14, 22, 30]))
        },
        bass: makeBass({
          wave: 'square',
          cutoff: 0.2,
          resonance: 0.2,
          decay: 0.42,
          envMod: 0.3,
          steps: bass([
            [0, 0, 'a'], [3, 0], [6, 7, 's'], [8, 0], [11, 10], [14, 7, 's'],
            [16, 0, 'a'], [19, 0], [22, 7, 's'], [24, 3], [27, 10], [30, 7, 's']
          ])
        }),
        fx: { drive: 0.24, delayMix: 0.3, delayFeedback: 0.44, delayTime: 0.54, reverbMix: 0.34, sidechain: 0 },
        master: 0.8
      }
    },

    boombap92: {
      label: 'BOOM BAP 92',
      pattern: {
        name: 'Boom Bap 92',
        bpm: 92,
        swing: 28,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.46, drum([0, 7, 10, 13, 16, 19, 23, 26])),
          SD: makeDrum(false, 0.85, 0.48, drum([4, 12, 20, 28])),
          CP: makeDrum(false, 0.45, 0.5, drum([12, 28])),
          LT: makeDrum(false, 0.66, 0.45, drum([15, 31])),
          CH: makeDrum(false, 0.42, 0.48, drum([0, 2, 4, 6, 8, 10, 11, 12, 16, 18, 20, 22, 24, 26, 27, 28])),
          OH: makeDrum(false, 0.36, 0.38, drum([14, 30]))
        },
        bass: makeBass({
          wave: 'square',
          cutoff: 0.16,
          resonance: 0.32,
          decay: 0.55,
          envMod: 0.36,
          steps: bass([
            [0, 0, 'a'], [3, 0], [6, 7, 's'], [8, 0, 'a'], [11, 0], [14, 12, 's'],
            [16, 0, 'a'], [19, 7], [22, 0, 's'], [24, 0, 'a'], [27, 10], [30, 7, 's'], [31, 0]
          ])
        }),
        fx: { drive: 0.3, delayMix: 0.1, delayFeedback: 0.2, delayTime: 0.326, reverbMix: 0.14, sidechain: 0 },
        master: 0.8
      }
    },

    techhouse126: {
      label: 'TECH HOUSE 126',
      pattern: {
        name: 'Tech House 126',
        bpm: 126,
        swing: 14,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.58, drum([0, 4, 8, 12, 16, 20, 24, 28])),
          SD: makeDrum(false, 0.62, 0.52, drum([12, 28])),
          CP: makeDrum(false, 0.6, 0.55, drum([4, 12, 20, 28])),
          LT: makeDrum(false, 0.72, 0.62, drum([3, 6, 11, 14, 17, 21, 26, 30, 31])),
          CH: makeDrum(false, 0.36, 0.4, drum([0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15, 16, 17, 19, 20, 21, 23, 24, 25, 27, 28, 29, 31])),
          OH: makeDrum(false, 0.42, 0.38, drum([2, 6, 10, 14, 18, 22, 26, 30]))
        },
        bass: makeBass({
          wave: 'sawtooth',
          cutoff: 0.3,
          resonance: 0.7,
          decay: 0.18,
          envMod: 0.65,
          steps: bass([
            [0, 0, 'a'], [1, 0], [3, 12, 's'], [4, 0, 'a'], [6, 7, 's'], [7, 0],
            [8, 0, 'a'], [10, 10, 's'], [11, 0], [12, 0, 'a'], [13, 3], [14, 7, 's'], [15, 12],
            [16, 0, 'a'], [18, 12, 's'], [19, 0], [20, 0, 'a'], [22, 7, 's'], [23, 0],
            [24, 0, 'a'], [25, 12, 's'], [26, 3], [28, 0, 'a'], [30, 10, 's'], [31, 7]
          ])
        }),
        fx: { drive: 0.3, delayMix: 0.2, delayFeedback: 0.34, delayTime: 0.357, reverbMix: 0.18, sidechain: 0.45 },
        master: 0.8
      }
    },

    electro128: {
      label: 'ELECTRO 128',
      pattern: {
        name: 'Electro 128',
        bpm: 128,
        swing: 0,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.6, drum([0, 3, 6, 10, 16, 19, 22, 25, 28])),
          SD: makeDrum(false, 0.82, 0.52, drum([4, 12, 20, 28])),
          CP: makeDrum(false, 0.58, 0.55, drum([4, 12, 20, 28])),
          LT: makeDrum(false, 0.68, 0.58, drum([13, 15, 29, 31])),
          CH: makeDrum(false, 0.4, 0.42, drum([0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31])),
          OH: makeDrum(false, 0.42, 0.4, drum([2, 10, 18, 26]))
        },
        bass: makeBass({
          wave: 'square',
          cutoff: 0.28,
          resonance: 0.55,
          decay: 0.2,
          envMod: 0.6,
          steps: bass([
            [0, 0, 'a'], [1, 12], [3, 0, 'a'], [5, 7, 's'], [6, 0, 'a'], [7, 12],
            [10, 0, 'a'], [11, 7, 's'], [12, 0, 'a'], [14, 12, 's'], [15, 0],
            [16, 0, 'a'], [17, 12], [19, 0, 'a'], [21, 7, 's'], [22, 0, 'a'], [23, 12],
            [26, 0, 'a'], [27, 7, 's'], [28, 0, 'a'], [30, 12, 's'], [31, 7]
          ])
        }),
        fx: { drive: 0.26, delayMix: 0.16, delayFeedback: 0.3, delayTime: 0.352, reverbMix: 0.14, sidechain: 0.22 },
        master: 0.8
      }
    },

    garage130: {
      label: 'GARAGE 130',
      pattern: {
        name: 'Garage 130',
        bpm: 130,
        swing: 34,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.54, drum([0, 6, 10, 16, 22, 26, 30])),
          SD: makeDrum(false, 0.82, 0.5, drum([4, 12, 20, 28])),
          CP: makeDrum(false, 0.5, 0.55, drum([4, 12, 20, 28])),
          LT: makeDrum(false, 0.62, 0.55, drum([7, 15, 23, 31])),
          CH: makeDrum(false, 0.38, 0.42, drum([0, 1, 3, 4, 6, 8, 9, 11, 12, 13, 15, 16, 17, 19, 20, 22, 24, 25, 27, 28, 29, 31])),
          OH: makeDrum(false, 0.42, 0.36, drum([2, 5, 10, 14, 18, 21, 26, 30]))
        },
        bass: makeBass({
          wave: 'sawtooth',
          cutoff: 0.26,
          resonance: 0.52,
          decay: 0.15,
          envMod: 0.6,
          steps: bass([
            [0, 0, 'a'], [2, 12], [3, 0, 's'], [6, 0, 'a'], [8, 7, 's'], [10, 0, 'a'], [12, 12, 's'], [14, 7], [15, 0],
            [16, 0, 'a'], [18, 12], [19, 0, 's'], [22, 0, 'a'], [24, 7, 's'], [26, 0, 'a'], [28, 12, 's'], [30, 7], [31, 0]
          ])
        }),
        fx: { drive: 0.18, delayMix: 0.22, delayFeedback: 0.34, delayTime: 0.346, reverbMix: 0.22, sidechain: 0.3 },
        master: 0.8
      }
    },

    dnb174: {
      label: 'DNB 174',
      pattern: {
        name: 'DnB 174',
        bpm: 174,
        swing: 0,
        length: 16,
        root: 36,
        tracks: {
          BD: makeDrum(false, 0.95, 0.62, drum([0, 10, 16, 22, 26])),
          SD: makeDrum(false, 0.9, 0.55, drum([4, 12, 15, 20, 28, 31])),
          CP: makeDrum(false, 0.48, 0.55, drum([4, 12, 20, 28])),
          LT: makeDrum(false, 0.7, 0.58, drum([14, 30])),
          CH: makeDrum(false, 0.4, 0.3, drum([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31])),
          OH: makeDrum(false, 0.38, 0.34, drum([2, 6, 10, 14, 18, 22, 26, 30]))
        },
        bass: makeBass({
          wave: 'sawtooth',
          cutoff: 0.2,
          resonance: 0.42,
          decay: 0.14,
          envMod: 0.55,
          steps: bass([
            [0, 0, 'a'], [2, 0], [3, 12, 's'], [4, 0, 'a'], [6, 7, 's'], [7, 0],
            [8, 0, 'a'], [9, 0], [10, 0, 'a'], [11, 12, 's'], [12, 0, 'a'], [14, 7, 's'], [15, 0],
            [16, 0, 'a'], [18, 7, 's'], [19, 0], [20, 0, 'a'], [22, 12, 's'], [23, 0],
            [24, 0, 'a'], [26, 7, 's'], [28, 0, 'a'], [29, 3], [30, 12, 's'], [31, 10]
          ])
        }),
        fx: { drive: 0.35, delayMix: 0.12, delayFeedback: 0.22, delayTime: 0.259, reverbMix: 0.12, sidechain: 0 },
        master: 0.8
      }
    }
  };

  /* Sub Step rolls baked into presets — only Trap 140 carries built-in
     hi-hat rolls (×2 32nd rolls with a ×4 64th flurry at the end of each bar). */
  var PRESET_SUBSTEPS = {
    trap: { CH: { 2: 2, 6: 2, 10: 2, 14: 2, 15: 4, 18: 2, 22: 2, 26: 2, 30: 2, 31: 4 } }
  };
  Object.keys(PRESETS).forEach(function (key) {
    PRESETS[key].pattern.subSteps = makeSubSteps(PRESET_SUBSTEPS[key]);
  });

  /* ------------------------------------------------------------------------ */
  /* Pattern normalization (used for localStorage, import, presets)           */
  /* ------------------------------------------------------------------------ */
  function normalizePattern(raw) {
    var out;
    if (!raw || typeof raw !== 'object') raw = clone(PRESETS.house.pattern);

    out = {
      name: typeof raw.name === 'string' && raw.name ? raw.name : 'Custom',
      bpm: clamp(Math.round(numOr(raw.bpm, 125)), 60, 200),
      swing: clamp(Math.round(numOr(raw.swing, 0)), 0, 60),
      length: raw.length === 32 ? 32 : 16,
      root: clamp(Math.round(numOr(raw.root, 36)), 24, 48),
      tracks: {},
      bass: null,
      fx: null,
      master: clamp(numOr(raw.master, 0.8), 0, 1)
    };

    DRUM_TRACKS.forEach(function (name) {
      var src = (raw.tracks && raw.tracks[name] && typeof raw.tracks[name] === 'object') ? raw.tracks[name] : {};
      var meta = TRACK_META[name];
      var steps = new Array(STEPS);
      var ss = Array.isArray(src.steps) ? src.steps : [];
      for (var i = 0; i < STEPS; i++) steps[i] = ss[i] ? 1 : 0;
      out.tracks[name] = {
        muted: !!src.muted,
        level: clamp(numOr(src.level, meta.level), 0, 1),
        tone: clamp(numOr(src.tone, 0.5), 0, 1),
        steps: steps
      };
    });

    /* Sub Step rolls (missing in older saved/imported patterns -> all 1) */
    out.subSteps = {};
    DRUM_TRACKS.forEach(function (name) {
      var srcSub = (raw.subSteps && Array.isArray(raw.subSteps[name])) ? raw.subSteps[name] : [];
      var subs = new Array(STEPS);
      for (var k = 0; k < STEPS; k++) subs[k] = clamp(Math.round(numOr(srcSub[k], 1)), 1, 4);
      out.subSteps[name] = subs;
    });

    var bsrc = (raw.bass && typeof raw.bass === 'object') ? raw.bass : {};
    var bsteps = [];
    var bsarr = Array.isArray(bsrc.steps) ? bsrc.steps : [];
    for (var i = 0; i < STEPS; i++) {
      var s = bsarr[i];
      if (s && typeof s === 'object') {
        var n = (typeof s.n === 'number' && isFinite(s.n)) ? clamp(Math.round(s.n), -24, 36) : null;
        bsteps.push({ n: n, acc: s.acc ? 1 : 0, sld: s.sld ? 1 : 0 });
      } else {
        bsteps.push({ n: null, acc: 0, sld: 0 });
      }
    }
    out.bass = {
      muted: !!bsrc.muted,
      level: clamp(numOr(bsrc.level, BASS_DEFAULTS.level), 0, 1),
      wave: bsrc.wave === 'square' ? 'square' : 'sawtooth',
      cutoff: clamp(numOr(bsrc.cutoff, BASS_DEFAULTS.cutoff), 0, 1),
      resonance: clamp(numOr(bsrc.resonance, BASS_DEFAULTS.resonance), 0, 1),
      decay: clamp(numOr(bsrc.decay, BASS_DEFAULTS.decay), 0, 1),
      envMod: clamp(numOr(bsrc.envMod, BASS_DEFAULTS.envMod), 0, 1),
      steps: bsteps
    };

    var fsrc = (raw.fx && typeof raw.fx === 'object') ? raw.fx : {};
    out.fx = {
      drive: clamp(numOr(fsrc.drive, 0.16), 0, 1),
      delayMix: clamp(numOr(fsrc.delayMix, 0.18), 0, 1),
      delayFeedback: clamp(numOr(fsrc.delayFeedback, 0.3), 0, 0.9),
      delayTime: clamp(numOr(fsrc.delayTime, 0.36), 0.05, 0.8),
      reverbMix: clamp(numOr(fsrc.reverbMix, 0.16), 0, 1),
      sidechain: clamp(numOr(fsrc.sidechain, 0), 0, 1)
    };

    return out;
  }

  /* ------------------------------------------------------------------------ */
  /* Runtime state                                                           */
  /* ------------------------------------------------------------------------ */
  var engine = new AudioEngine();
  var seq = new Sequencer(engine);

  var state = {
    pattern: null,
    presetKey: null,
    selectedBassStep: null,
    editorOctave: 2,
    playing: false,
    currentStep: -1,
    subMode: false,
    wavBusy: false,
    els: {},
    knobs: {},
    drumUI: {},
    bassUI: { noteButtons: [], accButtons: [], sldButtons: [] },
    noteKeyButtons: [],
    presetBtns: {}
  };

  var saveTimer = null;
  var toastTimer = null;
  var clearConfirmTimer = null;
  var clearArmed = false;

  /* Knob definitions */
  var FX_DEFS = [
    { key: 'drive', label: 'DRIVE', min: 0, max: 1, step: 0.01, def: 0.16, fmt: pct },
    { key: 'delayMix', label: 'DELAY', min: 0, max: 1, step: 0.01, def: 0.18, fmt: pct },
    { key: 'delayFeedback', label: 'FEEDBACK', min: 0, max: 0.9, step: 0.01, def: 0.3, fmt: pct },
    { key: 'delayTime', label: 'TIME', min: 0.05, max: 0.8, step: 0.005, def: 0.36, fmt: ms },
    { key: 'reverbMix', label: 'REVERB', min: 0, max: 1, step: 0.01, def: 0.16, fmt: pct },
    { key: 'sidechain', label: 'SIDECHAIN', min: 0, max: 1, step: 0.01, def: 0, fmt: pct }
  ];

  var BASS_KNOB_DEFS = [
    { key: 'level', label: 'LEVEL', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'cutoff', label: 'CUTOFF', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'resonance', label: 'RESO', min: 0, max: 1, step: 0.01, fmt: pct },
    { key: 'decay', label: 'DECAY', min: 0, max: 1, step: 0.01, fmt: bassDecayMs },
    { key: 'envMod', label: 'ENV MOD', min: 0, max: 1, step: 0.01, fmt: pct }
  ];

  /* ------------------------------------------------------------------------ */
  /* 7-segment BPM display                                                    */
  /* ------------------------------------------------------------------------ */
  var SEG_POLYS = {
    a: '4,3 7,0 27,0 30,3 27,6 7,6',
    b: '31,4 34,7 34,26 31,29 28,26 28,7',
    c: '31,31 34,34 34,53 31,56 28,53 28,34',
    d: '4,57 7,54 27,54 30,57 27,60 7,60',
    e: '3,31 6,34 6,53 3,56 0,53 0,34',
    f: '3,4 6,7 6,26 3,29 0,26 0,7',
    g: '4,30 7,27 27,27 30,30 27,33 7,33'
  };
  var DIGIT_SEGS = {
    '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
    '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
    '-': 'g', ' ': ''
  };
  var segDigits = [];

  function buildSevenSeg() {
    var svg = state.els.bpmDisplay;
    var NS = 'http://www.w3.org/2000/svg';
    if (!svg) return;
    svg.innerHTML = '';
    segDigits = [];
    for (var i = 0; i < 3; i++) {
      var g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', 'translate(' + (i * 42) + ',0)');
      var map = {};
      Object.keys(SEG_POLYS).forEach(function (seg) {
        var poly = document.createElementNS(NS, 'polygon');
        poly.setAttribute('points', SEG_POLYS[seg]);
        poly.setAttribute('class', 'seg');
        g.appendChild(poly);
        map[seg] = poly;
      });
      svg.appendChild(g);
      segDigits.push(map);
    }
  }

  function updateBpmDisplay(n) {
    var val = Math.round(clamp(n, 0, 999));
    var s = String(val);
    while (s.length < 3) s = ' ' + s;
    for (var i = 0; i < 3; i++) {
      var active = DIGIT_SEGS[s.charAt(i)] || '';
      var map = segDigits[i];
      if (!map) continue;
      Object.keys(map).forEach(function (seg) {
        if (active.indexOf(seg) >= 0) map[seg].classList.add('on');
        else map[seg].classList.remove('on');
      });
    }
    if (state.els.bpmDisplay) state.els.bpmDisplay.setAttribute('aria-label', 'BPM ' + val);
  }

  /* ------------------------------------------------------------------------ */
  /* Knob widget (drag vertically / wheel / arrow keys / double-click reset)  */
  /* ------------------------------------------------------------------------ */
  function createKnob(host, opts) {
    var o = {
      min: 0,
      max: 1,
      step: 0.01,
      value: 0,
      size: 'md',
      label: '',
      format: function (v) { return String(Math.round(v * 100)); },
      onInput: null
    };
    for (var k in opts) {
      if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    }
    if (o.defaultValue === undefined) o.defaultValue = o.value;

    var wrap = document.createElement('div');
    wrap.className = 'knob-wrap knob-' + o.size;
    wrap.innerHTML =
      '<div class="knob" role="slider" tabindex="0">' +
        '<span class="knob-line"></span>' +
      '</div>' +
      '<div class="knob-label"></div>' +
      '<div class="knob-val"></div>';

    var knobEl = wrap.querySelector('.knob');
    var labelEl = wrap.querySelector('.knob-label');
    var valEl = wrap.querySelector('.knob-val');
    labelEl.textContent = o.label;
    knobEl.setAttribute('aria-label', o.label);
    knobEl.setAttribute('aria-valuemin', String(o.min));
    knobEl.setAttribute('aria-valuemax', String(o.max));
    host.appendChild(wrap);

    var value = o.value;

    function quantize(v) {
      var steps = Math.round((v - o.min) / o.step);
      return clamp(o.min + steps * o.step, o.min, o.max);
    }

    function paint() {
      var p = (o.max === o.min) ? 0 : (value - o.min) / (o.max - o.min);
      wrap.style.setProperty('--pct', p.toFixed(4));
      knobEl.style.setProperty('--angle', (-135 + p * 270).toFixed(2) + 'deg');
      valEl.textContent = o.format(value);
      knobEl.setAttribute('aria-valuenow', value.toFixed(3));
      knobEl.setAttribute('aria-valuetext', o.format(value));
    }

    function set(v, fire) {
      var next = quantize(Number(v));
      if (isNaN(next)) next = quantize(o.min);
      value = next;
      paint();
      if (fire && o.onInput) o.onInput(value);
    }

    var drag = null;
    knobEl.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (knobEl.setPointerCapture) {
        try { knobEl.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      }
      drag = { id: e.pointerId, y: e.clientY, start: value };
      knobEl.classList.add('dragging');
    });
    knobEl.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var range = o.max - o.min;
      var dy = drag.y - e.clientY;
      var fine = e.shiftKey ? 0.25 : 1;
      var delta = (dy / 160) * range * fine;
      set(drag.start + delta, true);
    });
    function endDrag(e) {
      if (drag && e.pointerId === drag.id) {
        drag = null;
        knobEl.classList.remove('dragging');
      }
    }
    knobEl.addEventListener('pointerup', endDrag);
    knobEl.addEventListener('pointercancel', endDrag);
    knobEl.addEventListener('dblclick', function () { set(o.defaultValue, true); });
    knobEl.addEventListener('keydown', function (e) {
      var mult = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault(); set(value + o.step * mult, true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault(); set(value - o.step * mult, true);
      } else if (e.key === 'Home') {
        e.preventDefault(); set(o.min, true);
      } else if (e.key === 'End') {
        e.preventDefault(); set(o.max, true);
      }
    });
    knobEl.addEventListener('wheel', function (e) {
      e.preventDefault();
      var dir = e.deltaY < 0 ? 1 : -1;
      set(value + dir * o.step * 2, true);
    }, { passive: false });

    paint();
    return {
      el: wrap,
      knobEl: knobEl,
      set: function (v) { set(v, false); },
      get: function () { return value; }
    };
  }

  /* ------------------------------------------------------------------------ */
  /* Storage                                                                  */
  /* ------------------------------------------------------------------------ */
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 250);
  }

  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ pattern: state.pattern, presetKey: state.presetKey }));
    } catch (err) { /* storage unavailable (private mode, quota) */ }
  }

  function readStorage() {
    try {
      var txt = localStorage.getItem(STORAGE_KEY);
      if (!txt) return null;
      var obj = JSON.parse(txt);
      if (!obj || typeof obj !== 'object' || !obj.pattern) return null;
      return obj;
    } catch (err) {
      return null;
    }
  }

  /* ------------------------------------------------------------------------ */
  /* UI builders                                                              */
  /* ------------------------------------------------------------------------ */
  function cacheEls() {
    var ids = [
      'playBtn', 'playIcon', 'playLabel', 'bpmDisplay', 'lcd', 'lcdStep', 'bpmRange',
      'masterKnob', 'presetButtons', 'lengthBtn', 'subBtn', 'swingRange', 'swingVal',
      'clearAllBtn', 'exportBtn', 'importBtn', 'wavBtn', 'importFile', 'fxKnobs',
      'drumTracks', 'bassCard', 'bassMuteBtn', 'bassClrBtn', 'waveSaw', 'waveSquare',
      'bassKnobs', 'bassGrid', 'accentGrid', 'slideGrid',
      'neStep', 'neNote', 'neOct', 'neRest', 'neKeys', 'neOctDown', 'neOctUp', 'neAcc', 'neSlide',
      'themePicker', 'toast'
    ];
    var els = {};
    ids.forEach(function (id) { els[id] = document.getElementById(id); });
    state.els = els;
  }

  function buildPresetButtons() {
    var host = state.els.presetButtons;
    host.innerHTML = '';
    state.presetBtns = {};
    Object.keys(PRESETS).forEach(function (key) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'preset-btn';
      b.dataset.preset = key;
      b.textContent = PRESETS[key].label;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        loadPattern(clone(PRESETS[key].pattern), key);
        showToast('Loaded preset: ' + PRESETS[key].pattern.name);
      });
      host.appendChild(b);
      state.presetBtns[key] = b;
    });
  }

  function buildKnobs() {
    var p = state.pattern;

    state.knobs.master = createKnob(state.els.masterKnob, {
      label: 'MASTER',
      min: 0, max: 1, step: 0.01,
      value: p.master, defaultValue: 0.8,
      format: pct,
      onInput: function (v) {
        state.pattern.master = v;
        engine.setMasterVolume(v);
        scheduleSave();
      }
    });

    FX_DEFS.forEach(function (d) {
      state.knobs['fx.' + d.key] = createKnob(state.els.fxKnobs, {
        label: d.label,
        min: d.min, max: d.max, step: d.step,
        value: p.fx[d.key],
        defaultValue: d.def,
        format: d.fmt,
        onInput: function (v) {
          state.pattern.fx[d.key] = v;
          var fx = {};
          fx[d.key] = v;
          engine.setFx(fx);
          scheduleSave();
        }
      });
    });

    BASS_KNOB_DEFS.forEach(function (d) {
      state.knobs['bass.' + d.key] = createKnob(state.els.bassKnobs, {
        label: d.label,
        min: d.min, max: d.max, step: d.step,
        value: p.bass[d.key],
        defaultValue: BASS_DEFAULTS[d.key],
        format: d.fmt,
        onInput: function (v) {
          state.pattern.bass[d.key] = v;
          if (d.key === 'level') engine.setTrackLevel('BASS', v);
          else engine.setBassParams(defineSingle(d.key, v));
          scheduleSave();
        }
      });
    });
  }

  function defineSingle(key, v) {
    var o = {};
    o[key] = v;
    return o;
  }

  function makeStepButton(cls, step, label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'step' + (cls ? ' ' + cls : '') + (step % 4 === 0 ? ' beat-start' : '');
    b.dataset.step = String(step);
    b.dataset.num = String(step + 1);
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', 'false');
    return b;
  }

  function buildDrumTracks() {
    var host = state.els.drumTracks;
    host.innerHTML = '';
    state.drumUI = {};
    var p = state.pattern;

    DRUM_TRACKS.forEach(function (name) {
      var meta = TRACK_META[name];
      var card = document.createElement('div');
      card.className = 'panel track-card';
      card.dataset.track = name;

      var ctl = document.createElement('div');
      ctl.className = 'track-ctl';

      var head = document.createElement('div');
      head.className = 'track-head';
      head.innerHTML =
        '<div class="track-id"><span class="track-name">' + meta.name + '</span><small>' + meta.sub + '</small></div>' +
        '<button class="mute-btn" type="button" aria-pressed="false">MUTE</button>' +
        '<button class="chip-mini clr-btn" type="button" title="Clear all ' + meta.name + ' steps">CLR</button>';
      ctl.appendChild(head);

      var knobs = document.createElement('div');
      knobs.className = 'knob-row';
      ctl.appendChild(knobs);
      card.appendChild(ctl);

      var grid = document.createElement('div');
      grid.className = 'step-grid grid-32';
      grid.dataset.track = name;
      var buttons = [];
      var badges = [];
      for (var i = 0; i < STEPS; i++) {
        var b = makeStepButton('', i, name + ' step ' + (i + 1));
        var badge = document.createElement('span');
        badge.className = 'sub-badge';
        badge.setAttribute('aria-hidden', 'true');
        b.appendChild(badge);
        (function (step) {
          b.addEventListener('click', function (ev) { onDrumStep(name, step, ev); });
        })(i);
        grid.appendChild(b);
        buttons.push(b);
        badges.push(badge);
      }
      card.appendChild(grid);
      host.appendChild(card);

      var muteBtn = head.querySelector('.mute-btn');
      var clrBtn = head.querySelector('.clr-btn');
      muteBtn.addEventListener('click', function () { toggleMute(name); });
      clrBtn.addEventListener('click', function () { clearTrack(name); });

      var levelKnob = createKnob(knobs, {
        label: 'LEVEL',
        min: 0, max: 1, step: 0.01,
        value: p.tracks[name].level,
        defaultValue: meta.level,
        format: pct,
        onInput: function (v) {
          state.pattern.tracks[name].level = v;
          engine.setTrackLevel(name, v);
          scheduleSave();
        }
      });
      var toneKnob = createKnob(knobs, {
        label: meta.toneLabel,
        min: 0, max: 1, step: 0.01,
        value: p.tracks[name].tone,
        defaultValue: 0.5,
        format: pct,
        onInput: function (v) {
          state.pattern.tracks[name].tone = v;
          engine.setTrackTone(name, v);
          scheduleSave();
        }
      });

      state.drumUI[name] = {
        card: card, grid: grid, buttons: buttons, badges: badges,
        muteBtn: muteBtn, clrBtn: clrBtn,
        levelKnob: levelKnob, toneKnob: toneKnob
      };
    });
  }

  function buildBassGrid() {
    var noteGrid = state.els.bassGrid;
    var accGrid = state.els.accentGrid;
    var sldGrid = state.els.slideGrid;
    noteGrid.innerHTML = '';
    accGrid.innerHTML = '';
    sldGrid.innerHTML = '';
    state.bassUI = { noteButtons: [], accButtons: [], sldButtons: [] };

    for (var i = 0; i < STEPS; i++) {
      (function (step) {
        var nb = makeStepButton('bass-step', step, 'Bass step ' + (step + 1));
        nb.addEventListener('click', function () { selectBassStep(step); });
        noteGrid.appendChild(nb);
        state.bassUI.noteButtons.push(nb);

        var ab = makeStepButton('tog acc-tog', step, 'Accent step ' + (step + 1));
        ab.addEventListener('click', function () { toggleBassFlag(step, 'acc'); });
        accGrid.appendChild(ab);
        state.bassUI.accButtons.push(ab);

        var sb = makeStepButton('tog sld-tog', step, 'Slide step ' + (step + 1));
        sb.addEventListener('click', function () { toggleBassFlag(step, 'sld'); });
        sldGrid.appendChild(sb);
        state.bassUI.sldButtons.push(sb);
      })(i);
    }
  }

  function buildNoteEditorKeys() {
    var host = state.els.neKeys;
    host.innerHTML = '';
    state.noteKeyButtons = [];
    NOTE_NAMES.forEach(function (nm, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ne-key' + (nm.indexOf('#') >= 0 ? ' sharp' : '');
      b.textContent = nm;
      b.setAttribute('aria-label', nm + ' note');
      b.addEventListener('click', function () {
        var midi = (state.editorOctave + 1) * 12 + idx;
        setSelectedNote(midi);
      });
      host.appendChild(b);
      state.noteKeyButtons.push(b);
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Rendering                                                                */
  /* ------------------------------------------------------------------------ */
  function renderAll() {
    var p = state.pattern;

    /* Transport */
    state.els.bpmRange.value = String(p.bpm);
    updateBpmDisplay(p.bpm);
    state.els.swingRange.value = String(p.swing);
    state.els.swingVal.textContent = p.swing + '%';
    renderLengthBtn();

    /* Master & FX knobs */
    state.knobs.master.set(p.master);
    FX_DEFS.forEach(function (d) {
      state.knobs['fx.' + d.key].set(p.fx[d.key]);
    });

    /* Bass knobs, wave, mute */
    BASS_KNOB_DEFS.forEach(function (d) {
      state.knobs['bass.' + d.key].set(p.bass[d.key]);
    });
    renderBassWave();
    state.els.bassMuteBtn.classList.toggle('active', p.bass.muted);
    state.els.bassMuteBtn.setAttribute('aria-pressed', p.bass.muted ? 'true' : 'false');
    state.els.bassCard.classList.toggle('muted', p.bass.muted);

    /* Drum tracks */
    DRUM_TRACKS.forEach(renderDrumTrack);

    /* Bass grid + note editor */
    renderBassGrid();
    renderNoteEditor();
    applyGridLength();
    updatePresetActive();
    syncSubModeUI();
    refreshPlayheadClasses();
  }

  function renderLengthBtn() {
    var is32 = state.pattern.length === 32;
    state.els.lengthBtn.textContent = is32 ? '32 STEPS (A/B)' : '16 STEPS';
    state.els.lengthBtn.setAttribute('aria-pressed', is32 ? 'true' : 'false');
    state.els.lengthBtn.classList.toggle('active', is32);
  }

  function renderBassWave() {
    var isSquare = state.pattern.bass.wave === 'square';
    state.els.waveSaw.classList.toggle('active', !isSquare);
    state.els.waveSquare.classList.toggle('active', isSquare);
    state.els.waveSaw.setAttribute('aria-pressed', !isSquare ? 'true' : 'false');
    state.els.waveSquare.setAttribute('aria-pressed', isSquare ? 'true' : 'false');
  }

  function syncSubModeUI() {
    if (state.els.subBtn) {
      state.els.subBtn.classList.toggle('active', state.subMode);
      state.els.subBtn.setAttribute('aria-pressed', state.subMode ? 'true' : 'false');
    }
    if (state.els.drumTracks) state.els.drumTracks.classList.toggle('sub-mode', state.subMode);
  }

  function renderDrumTrack(name) {
    var tr = state.pattern.tracks[name];
    var ui = state.drumUI[name];
    if (!ui) return;
    var subs = (state.pattern.subSteps && state.pattern.subSteps[name]) || [];
    for (var i = 0; i < STEPS; i++) {
      var on = !!tr.steps[i];
      var sub = subs[i] || 1;
      var b = ui.buttons[i];
      b.classList.toggle('on', on);
      b.classList.toggle('has-sub', sub > 1);
      b.dataset.sub = String(sub);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', name + ' step ' + (i + 1) + (sub > 1 ? ' ×' + sub : ''));
      var badge = ui.badges && ui.badges[i];
      if (badge) badge.textContent = sub > 1 ? '×' + sub : '';
    }
    ui.muteBtn.classList.toggle('active', tr.muted);
    ui.muteBtn.setAttribute('aria-pressed', tr.muted ? 'true' : 'false');
    ui.card.classList.toggle('muted', tr.muted);
    ui.levelKnob.set(tr.level);
    ui.toneKnob.set(tr.tone);
  }

  function renderBassGrid() {
    var p = state.pattern;
    for (var i = 0; i < STEPS; i++) {
      var bs = p.bass.steps[i];
      var has = bs.n !== null && bs.n !== undefined;
      var nb = state.bassUI.noteButtons[i];
      var text = has ? noteName(p.root + bs.n) : '·';
      nb.textContent = text;
      nb.classList.toggle('on', has);
      nb.classList.toggle('selected', state.selectedBassStep === i);
      nb.setAttribute('aria-pressed', has ? 'true' : 'false');
      nb.setAttribute('aria-label', 'Bass step ' + (i + 1) + ' ' + (has ? noteName(p.root + bs.n) : 'rest'));

      var ab = state.bassUI.accButtons[i];
      ab.classList.toggle('on', !!bs.acc);
      ab.setAttribute('aria-pressed', bs.acc ? 'true' : 'false');

      var sb = state.bassUI.sldButtons[i];
      sb.classList.toggle('on', !!bs.sld);
      sb.setAttribute('aria-pressed', bs.sld ? 'true' : 'false');
    }
    state.els.bassCard.classList.toggle('muted', p.bass.muted);
    state.els.bassMuteBtn.classList.toggle('active', p.bass.muted);
    state.els.bassMuteBtn.setAttribute('aria-pressed', p.bass.muted ? 'true' : 'false');
  }

  function renderNoteEditor() {
    var p = state.pattern;
    var els = state.els;
    var step = state.selectedBassStep;

    if (step === null) {
      els.neStep.textContent = '--';
      els.neNote.textContent = 'Select a step';
      els.neOct.textContent = 'OCT ' + state.editorOctave;
      els.neRest.disabled = true;
      els.neAcc.disabled = true;
      els.neSlide.disabled = true;
      els.neAcc.classList.remove('active');
      els.neSlide.classList.remove('active');
      els.neAcc.setAttribute('aria-pressed', 'false');
      els.neSlide.setAttribute('aria-pressed', 'false');
      state.noteKeyButtons.forEach(function (b) { b.classList.remove('current'); });
      return;
    }

    var bs = p.bass.steps[step];
    var has = bs.n !== null && bs.n !== undefined;
    els.neStep.textContent = String(step + 1).padStart(2, '0');
    if (has) {
      var midi = p.root + bs.n;
      els.neNote.textContent = noteName(midi) + ' · ' + midiToFreq(midi).toFixed(1) + ' Hz';
    } else {
      els.neNote.textContent = 'REST';
    }
    els.neOct.textContent = 'OCT ' + state.editorOctave;
    els.neRest.disabled = !has;
    els.neAcc.disabled = false;
    els.neSlide.disabled = false;
    els.neAcc.classList.toggle('active', !!bs.acc);
    els.neSlide.classList.toggle('active', !!bs.sld);
    els.neAcc.setAttribute('aria-pressed', bs.acc ? 'true' : 'false');
    els.neSlide.setAttribute('aria-pressed', bs.sld ? 'true' : 'false');

    var pc = has ? (((p.root + bs.n) % 12) + 12) % 12 : -1;
    state.noteKeyButtons.forEach(function (b, idx) {
      b.classList.toggle('current', idx === pc);
    });
  }

  function applyGridLength() {
    var is32 = state.pattern.length === 32;
    var grids = state.els.drumTracks.querySelectorAll('.step-grid');
    for (var i = 0; i < grids.length; i++) grids[i].classList.toggle('grid-32', is32);
    [state.els.bassGrid, state.els.accentGrid, state.els.slideGrid].forEach(function (g) {
      g.classList.toggle('grid-32', is32);
    });
  }

  function updatePresetActive() {
    Object.keys(state.presetBtns).forEach(function (k) {
      var on = state.presetKey === k;
      state.presetBtns[k].classList.toggle('active', on);
      state.presetBtns[k].setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setStepPlaying(step, on) {
    if (step < 0 || step >= STEPS) return;
    for (var i = 0; i < DRUM_TRACKS.length; i++) {
      var ui = state.drumUI[DRUM_TRACKS[i]];
      if (ui && ui.buttons[step]) ui.buttons[step].classList.toggle('playing', on);
    }
    if (state.bassUI.noteButtons[step]) state.bassUI.noteButtons[step].classList.toggle('playing', on);
    if (state.bassUI.accButtons[step]) state.bassUI.accButtons[step].classList.toggle('playing', on);
    if (state.bassUI.sldButtons[step]) state.bassUI.sldButtons[step].classList.toggle('playing', on);
  }

  function refreshPlayheadClasses() {
    var step = state.playing ? state.currentStep : -1;
    DRUM_TRACKS.forEach(function (name) {
      state.drumUI[name].buttons.forEach(function (b, i) { b.classList.toggle('playing', i === step); });
    });
    state.bassUI.noteButtons.forEach(function (b, i) { b.classList.toggle('playing', i === step); });
    state.bassUI.accButtons.forEach(function (b, i) { b.classList.toggle('playing', i === step); });
    state.bassUI.sldButtons.forEach(function (b, i) { b.classList.toggle('playing', i === step); });
  }

  function updateStepHighlight(step) {
    var prev = state.currentStep;
    if (prev !== step) {
      if (prev >= 0) setStepPlaying(prev, false);
      setStepPlaying(step, true);
      state.currentStep = step;
    }
    var p = state.pattern;
    var ab = p.length === 32 ? (step < 16 ? 'A' : 'B') : 'A';
    state.els.lcdStep.textContent = 'STEP ' + String(step + 1).padStart(2, '0') + ' · ' + ab;
  }

  function clearStepHighlight() {
    if (state.currentStep >= 0) setStepPlaying(state.currentStep, false);
    state.currentStep = -1;
    state.els.lcdStep.textContent = 'STEP --';
  }

  /* ------------------------------------------------------------------------ */
  /* Engine sync & pattern loading                                            */
  /* ------------------------------------------------------------------------ */
  function configureEngine(eng, p) {
    DRUM_TRACKS.forEach(function (name) {
      eng.setTrackLevel(name, p.tracks[name].level);
      eng.setTrackMute(name, p.tracks[name].muted);
      eng.setTrackTone(name, p.tracks[name].tone);
    });
    eng.setTrackLevel('BASS', p.bass.level);
    eng.setTrackMute('BASS', p.bass.muted);
    eng.setBassParams({
      wave: p.bass.wave,
      cutoff: p.bass.cutoff,
      resonance: p.bass.resonance,
      decay: p.bass.decay,
      envMod: p.bass.envMod
    });
    eng.setFx(p.fx);
    eng.setMasterVolume(p.master);
    eng.setBpm(p.bpm);
  }

  function applyPatternToEngine() {
    configureEngine(engine, state.pattern);
  }

  function loadPattern(raw, presetKey) {
    disarmClearAll();
    state.pattern = normalizePattern(raw);
    state.presetKey = presetKey || null;
    state.selectedBassStep = null;
    state.editorOctave = Math.floor(state.pattern.root / 12) - 1;
    applyPatternToEngine();
    renderAll();
    if (state.playing) seq.resetTiming();
    saveNow();
  }

  function touch() {
    if (state.presetKey) {
      state.presetKey = null;
      updatePresetActive();
    }
    scheduleSave();
  }

  /* ------------------------------------------------------------------------ */
  /* Editing actions                                                          */
  /* ------------------------------------------------------------------------ */
  function onDrumStep(name, step, ev) {
    /* Shift+click (desktop) or SUB edit mode (touch/desktop) cycles 1→2→3→4→1 */
    if (state.subMode || (ev && ev.shiftKey)) {
      cycleSubStep(name, step);
      return;
    }
    var tr = state.pattern.tracks[name];
    tr.steps[step] = tr.steps[step] ? 0 : 1;
    touch();
    renderDrumTrack(name);
    if (tr.steps[step] && !tr.muted) previewDrum(name);
  }

  function cycleSubStep(name, step) {
    var tr = state.pattern.tracks[name];
    var arr = state.pattern.subSteps && state.pattern.subSteps[name];
    if (!arr) return;
    var cur = arr[step] || 1;
    var next = cur >= 4 ? 1 : cur + 1;
    arr[step] = next;
    /* A roll only sounds on an active step — switch it on automatically. */
    if (next > 1 && !tr.steps[step]) tr.steps[step] = 1;
    touch();
    renderDrumTrack(name);
    if (tr.steps[step] && !tr.muted) previewDrumSub(name, next);
    var meta = TRACK_META[name];
    showToast(meta.name + ' step ' + (step + 1) + ': ' + (next > 1 ? '×' + next + ' roll' : 'normal hit'));
  }

  function toggleSubMode() {
    state.subMode = !state.subMode;
    syncSubModeUI();
    showToast(state.subMode ? 'SUB mode ON — tap drum steps to cycle ×2/×3/×4 rolls' : 'SUB mode OFF');
  }

  function toggleMute(name) {
    if (name === 'BASS') {
      state.pattern.bass.muted = !state.pattern.bass.muted;
      engine.setTrackMute('BASS', state.pattern.bass.muted);
      touch();
      renderBassGrid();
    } else {
      var tr = state.pattern.tracks[name];
      tr.muted = !tr.muted;
      engine.setTrackMute(name, tr.muted);
      touch();
      renderDrumTrack(name);
    }
  }

  function clearTrack(name) {
    if (name === 'BASS') {
      state.pattern.bass.steps.forEach(function (s) { s.n = null; s.acc = 0; s.sld = 0; });
      if (state.selectedBassStep !== null) state.editorOctave = Math.floor(state.pattern.root / 12) - 1;
      touch();
      renderBassGrid();
      renderNoteEditor();
    } else {
      for (var i = 0; i < STEPS; i++) state.pattern.tracks[name].steps[i] = 0;
      var subs = state.pattern.subSteps && state.pattern.subSteps[name];
      if (subs) for (var j = 0; j < STEPS; j++) subs[j] = 1;
      touch();
      renderDrumTrack(name);
    }
    showToast('Cleared ' + name + ' steps');
  }

  function disarmClearAll() {
    if (clearConfirmTimer) {
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = null;
    }
    clearArmed = false;
    if (state.els.clearAllBtn) {
      state.els.clearAllBtn.textContent = 'CLEAR ALL';
      state.els.clearAllBtn.classList.remove('confirming');
    }
  }

  function clearAllSteps() {
    if (!clearArmed) {
      clearArmed = true;
      if (state.els.clearAllBtn) {
        state.els.clearAllBtn.textContent = 'CONFIRM?';
        state.els.clearAllBtn.classList.add('confirming');
      }
      showToast('Tap CLEAR ALL again to clear all steps');
      clearConfirmTimer = setTimeout(disarmClearAll, 3000);
      return;
    }
    disarmClearAll();
    DRUM_TRACKS.forEach(function (name) {
      for (var i = 0; i < STEPS; i++) state.pattern.tracks[name].steps[i] = 0;
      var subs = state.pattern.subSteps && state.pattern.subSteps[name];
      if (subs) for (var j = 0; j < STEPS; j++) subs[j] = 1;
    });
    state.pattern.bass.steps.forEach(function (s) { s.n = null; s.acc = 0; s.sld = 0; });
    touch();
    DRUM_TRACKS.forEach(renderDrumTrack);
    renderBassGrid();
    renderNoteEditor();
    showToast('Cleared all steps');
  }

  function selectBassStep(step) {
    state.selectedBassStep = step;
    var bs = state.pattern.bass.steps[step];
    if (bs && bs.n !== null) {
      var midi = state.pattern.root + bs.n;
      state.editorOctave = Math.floor(midi / 12) - 1;
      previewBass(bs);
    }
    renderBassGrid();
    renderNoteEditor();
  }

  function setSelectedNote(midi) {
    if (state.selectedBassStep === null) {
      showToast('Select a bass step first');
      return;
    }
    var step = state.selectedBassStep;
    var root = state.pattern.root;
    var clamped = clamp(Math.round(midi), root - 24, root + 36);
    var bs = state.pattern.bass.steps[step];
    bs.n = clamped - root;
    state.editorOctave = Math.floor(clamped / 12) - 1;
    touch();
    renderBassGrid();
    renderNoteEditor();
    previewBass(bs);
  }

  function shiftOctave(delta) {
    if (state.selectedBassStep === null) {
      state.editorOctave = clamp(state.editorOctave + delta, 0, 6);
      renderNoteEditor();
      return;
    }
    var bs = state.pattern.bass.steps[state.selectedBassStep];
    if (bs.n === null || bs.n === undefined) {
      state.editorOctave = clamp(state.editorOctave + delta, 0, 6);
      renderNoteEditor();
      return;
    }
    setSelectedNote(state.pattern.root + bs.n + delta * 12);
  }

  function setSelectedRest() {
    if (state.selectedBassStep === null) return;
    var bs = state.pattern.bass.steps[state.selectedBassStep];
    bs.n = null;
    bs.acc = 0;
    bs.sld = 0;
    touch();
    renderBassGrid();
    renderNoteEditor();
  }

  function toggleBassFlag(step, flag) {
    var bs = state.pattern.bass.steps[step];
    bs[flag] = bs[flag] ? 0 : 1;
    touch();
    renderBassGrid();
    if (state.selectedBassStep === step) renderNoteEditor();
  }

  function toggleSelectedFlag(flag) {
    if (state.selectedBassStep === null) return;
    toggleBassFlag(state.selectedBassStep, flag);
  }

  function setBassWave(wave) {
    state.pattern.bass.wave = wave === 'square' ? 'square' : 'sawtooth';
    engine.setBassParams({ wave: state.pattern.bass.wave });
    touch();
    renderBassWave();
  }

  function toggleLength() {
    var p = state.pattern;
    p.length = p.length === 16 ? 32 : 16;
    touch();
    renderLengthBtn();
    applyGridLength();
    showToast(p.length === 32 ? '32-step (A/B) mode' : '16-step mode');
  }

  function setBpm(v) {
    var bpm = clamp(Math.round(Number(v) || 125), 60, 200);
    state.pattern.bpm = bpm;
    engine.setBpm(bpm);
    updateBpmDisplay(bpm);
    touch();
  }

  function setSwing(v) {
    var swing = clamp(Math.round(Number(v) || 0), 0, 60);
    state.pattern.swing = swing;
    state.els.swingVal.textContent = swing + '%';
    touch();
  }

  /* ------------------------------------------------------------------------ */
  /* Import / export                                                          */
  /* ------------------------------------------------------------------------ */
  function patternSlug() {
    return (state.pattern.name || 'pattern').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pattern';
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportPattern() {
    try {
      var data = JSON.stringify(state.pattern, null, 2);
      var blob = new Blob([data], { type: 'application/json' });
      var stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      downloadBlob(blob, 'pocket-bit-' + patternSlug() + '-' + stamp + '.json');
      showToast('Exported pattern as JSON');
    } catch (err) {
      showToast('Failed to export pattern');
    }
  }

  /* Offline WAV render: rebuild the same synthesis graph on an
     OfflineAudioContext, schedule 2 bars (32 steps) of the current pattern,
     add 1.5 s for reverb/delay tails, then encode 16-bit PCM WAV.
     Shares PB.scheduleStep + AudioEngine with real-time playback. */
  function exportWav() {
    if (state.wavBusy) return;
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) {
      showToast('WAV rendering is not supported in this browser');
      return;
    }
    var p = state.pattern;
    var sampleRate = 44100;
    var stepDur = 60 / p.bpm / 4;
    var len = p.length === 32 ? 32 : 16;
    var loops = Math.max(1, Math.round(32 / len)); // 2 bars total (32 steps)
    var leadIn = 0.05;
    var tail = 1.5;
    var totalSteps = len * loops;
    var duration = leadIn + totalSteps * stepDur + tail;
    var frames = Math.ceil(duration * sampleRate);
    var offCtx;
    try {
      offCtx = new OAC(2, frames, sampleRate);
    } catch (err) {
      showToast('Could not start WAV rendering');
      return;
    }

    state.wavBusy = true;
    if (state.els.wavBtn) {
      state.els.wavBtn.disabled = true;
      state.els.wavBtn.classList.add('busy');
    }
    showToast('Rendering WAV…');

    var offline = new AudioEngine(offCtx);
    configureEngine(offline, p);
    var seqState = { _lastNoteMidi: null };
    for (var l = 0; l < loops; l++) {
      for (var s = 0; s < len; s++) {
        var nominal = leadIn + (l * len + s) * stepDur;
        var t = nominal + PB.getSwingDelay(s, stepDur, p.swing);
        PB.scheduleStep(offline, p, s, t, stepDur, seqState);
      }
    }

    function finish() {
      state.wavBusy = false;
      if (state.els.wavBtn) {
        state.els.wavBtn.disabled = false;
        state.els.wavBtn.classList.remove('busy');
      }
    }

    var renderPromise;
    try {
      renderPromise = offCtx.startRendering();
    } catch (err) {
      renderPromise = null;
    }
    if (!renderPromise || typeof renderPromise.then !== 'function') {
      finish();
      showToast('Could not start WAV rendering');
      return;
    }
    renderPromise.then(function (buffer) {
      try {
        var blob = PB.encodeWav(buffer);
        downloadBlob(blob, 'pocket-bit-' + patternSlug() + '-' + p.bpm + 'bpm.wav');
        finish();
        showToast('WAV exported!');
      } catch (err) {
        finish();
        showToast('Failed to encode WAV');
      }
    }, function () {
      finish();
      showToast('WAV rendering failed');
    });
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var raw = JSON.parse(String(reader.result));
        var pat = normalizePattern(raw && raw.pattern ? raw.pattern : raw);
        loadPattern(pat, null);
        showToast('Imported pattern: ' + (pat.name || 'Imported'));
      } catch (err) {
        showToast('Could not read JSON file');
      }
      state.els.importFile.value = '';
    };
    reader.onerror = function () {
      showToast('Could not read file');
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------------ */
  /* Audio helpers                                                            */
  /* ------------------------------------------------------------------------ */
  function ensureAudio() {
    return engine.ensure().then(function () { return true; }, function () {
      showToast('Web Audio API is not supported in this browser');
      return false;
    });
  }

  function previewDrum(name) {
    ensureAudio().then(function (ok) {
      if (!ok || !engine.ctx) return;
      engine.triggerDrum(name, engine.ctx.currentTime + 0.005, 1);
    });
  }

  /* Audition a sub-step roll (the same spacing/velocity the sequencer uses). */
  function previewDrumSub(name, n) {
    ensureAudio().then(function (ok) {
      if (!ok || !engine.ctx) return;
      var count = Math.max(1, Math.min(4, n || 1));
      var stepDur = 60 / (state.pattern.bpm || 125) / 4;
      var t0 = engine.ctx.currentTime + 0.005;
      for (var k = 0; k < count; k++) {
        var vel = count === 1 ? 1 : 0.7 + 0.3 * (k / (count - 1));
        engine.triggerDrum(name, t0 + k * (stepDur / count), vel);
      }
    });
  }

  function previewBass(bs) {
    if (!bs || bs.n === null || bs.n === undefined) return;
    ensureAudio().then(function (ok) {
      if (!ok || !engine.ctx) return;
      engine.triggerBass(engine.ctx.currentTime + 0.005, state.pattern.root + bs.n, {
        accent: !!bs.acc,
        slide: false,
        prevMidi: null,
        gateDur: 0.16
      });
    });
  }

  function togglePlay() {
    if (state.playing) {
      seq.stop();
      return;
    }
    ensureAudio().then(function (ok) {
      if (!ok) return;
      seq.start();
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Toast                                                                    */
  /* ------------------------------------------------------------------------ */
  function showToast(msg) {
    var el = state.els.toast;
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2000);
  }

  /* ------------------------------------------------------------------------ */
  /* Event wiring                                                             */
  /* ------------------------------------------------------------------------ */
  function bindEvents() {
    var els = state.els;

    els.playBtn.addEventListener('click', togglePlay);

    els.bpmRange.addEventListener('input', function () { setBpm(els.bpmRange.value); });
    els.swingRange.addEventListener('input', function () { setSwing(els.swingRange.value); });
    els.lengthBtn.addEventListener('click', toggleLength);
    els.subBtn.addEventListener('click', toggleSubMode);
    els.clearAllBtn.addEventListener('click', clearAllSteps);
    els.exportBtn.addEventListener('click', exportPattern);
    els.importBtn.addEventListener('click', function () { els.importFile.click(); });
    els.wavBtn.addEventListener('click', exportWav);
    els.importFile.addEventListener('change', function () {
      handleImportFile(els.importFile.files && els.importFile.files[0]);
    });

    els.bassMuteBtn.addEventListener('click', function () { toggleMute('BASS'); });
    els.bassClrBtn.addEventListener('click', function () { clearTrack('BASS'); });
    els.waveSaw.addEventListener('click', function () { setBassWave('sawtooth'); });
    els.waveSquare.addEventListener('click', function () { setBassWave('square'); });

    els.neRest.addEventListener('click', setSelectedRest);
    els.neOctDown.addEventListener('click', function () { shiftOctave(-1); });
    els.neOctUp.addEventListener('click', function () { shiftOctave(1); });
    els.neAcc.addEventListener('click', function () { toggleSelectedFlag('acc'); });
    els.neSlide.addEventListener('click', function () { toggleSelectedFlag('sld'); });

    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.key === ' ') {
        var el = e.target;
        var tag = (el && el.tagName) || '';
        if (tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (tag === 'INPUT' && el.type !== 'range') return;
        if (el && el.isContentEditable) return;
        if (e.repeat) return;
        e.preventDefault();
        togglePlay();
      }
    });

    /* Sequencer callbacks */
    seq.setPatternProvider(function () { return state.pattern; });
    seq.onStep = function (step) {
      updateStepHighlight(step);
    };
    seq.onStateChange = function (playing) {
      state.playing = playing;
      els.playBtn.classList.toggle('playing', playing);
      els.playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      els.playBtn.setAttribute('aria-label', playing ? 'Stop' : 'Play');
      els.playIcon.textContent = playing ? '■' : '▶';
      els.playLabel.textContent = playing ? 'STOP' : 'PLAY';
      if (!playing) clearStepHighlight();
    };
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function (err) {
        if (window.console) console.warn('Pocket-bit: service worker registration failed', err);
      });
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Color themes (Orange / Cobalt Blue / AIRA Green / Synth Purple)          */
  /* ------------------------------------------------------------------------ */
  function applyTheme(themeKey, persist) {
    var key = (themeKey && THEMES[themeKey]) ? themeKey : 'orange';
    if (key === 'orange') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', key);
    }
    var picker = state.els.themePicker;
    if (picker) {
      var dots = picker.querySelectorAll('.theme-dot');
      for (var i = 0; i < dots.length; i++) {
        var on = dots[i].dataset.theme === key;
        dots[i].classList.toggle('active', on);
        dots[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    if (persist) {
      try { localStorage.setItem(THEME_KEY, key); } catch (err) { /* noop */ }
      showToast('Theme: ' + THEMES[key]);
    }
  }

  function initTheme() {
    var saved = 'orange';
    try {
      var stored = localStorage.getItem(THEME_KEY);
      if (stored && THEMES[stored]) saved = stored;
    } catch (err) { /* noop */ }
    applyTheme(saved, false);

    var picker = state.els.themePicker;
    if (!picker) return;
    picker.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.theme-dot') : null;
      if (!btn || !btn.dataset.theme) return;
      applyTheme(btn.dataset.theme, true);
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Init                                                                     */
  /* ------------------------------------------------------------------------ */
  function init() {
    cacheEls();
    initTheme();

    var restored = readStorage();
    if (restored && restored.pattern) {
      state.pattern = normalizePattern(restored.pattern);
      state.presetKey = (restored.presetKey && PRESETS[restored.presetKey]) ? restored.presetKey : null;
    } else {
      state.pattern = normalizePattern(clone(PRESETS.house.pattern));
      state.presetKey = 'house';
    }
    state.editorOctave = Math.floor(state.pattern.root / 12) - 1;

    buildSevenSeg();
    buildPresetButtons();
    buildKnobs();
    buildDrumTracks();
    buildBassGrid();
    buildNoteEditorKeys();
    bindEvents();

    applyPatternToEngine();
    renderAll();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
