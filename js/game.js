/* ============================================================================
   VICE HORIZON — an original GTA-inspired open-world browser game
   Canvas 2D · no dependencies
   ========================================================================== */
(() => {
  "use strict";

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
  const dist2 = (x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1;
    return dx * dx + dy * dy;
  };
  const angleDiff = (a, b) => {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  const hash01 = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const money = (n) => "$" + Math.max(0, Math.round(n)).toLocaleString("en-US");
  const meters = (px) => Math.max(0, Math.round(px / 10)) + " m";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* --------------------------------------------------------------------------
     DOM + viewport
     -------------------------------------------------------------------------- */
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const introScreen = document.getElementById("intro");
  const pauseScreen = document.getElementById("pause");
  const playBtn = document.getElementById("play-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const quitBtn = document.getElementById("quit-btn");
  const bestEl = document.getElementById("best-score");
  const siteHeader = document.getElementById("site-header");
  const joystick = document.getElementById("joystick");
  const joystickStick = document.getElementById("joystick-stick");
  const isTouch = window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;

  let W = 1, H = 1, DPR = 1;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
  }

  if (isTouch) document.body.classList.add("touch");

  /* --------------------------------------------------------------------------
     Audio — tiny WebAudio synth
     -------------------------------------------------------------------------- */
  const Sound = {
    ctx: null,
    master: null,
    sfxGain: null,
    musicGain: null,
    engineGain: null,
    engineOsc: null,
    engineSub: null,
    noiseBuffer: null,
    muted: false,
    musicOn: false,
    nextStep: 0,
    step: 0,

    init() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      this.ctx = ac;
      this.master = ac.createGain();
      this.master.gain.value = this.muted ? 0 : 0.62;
      this.master.connect(ac.destination);

      this.sfxGain = ac.createGain();
      this.sfxGain.gain.value = 1;
      this.sfxGain.connect(this.master);

      this.musicGain = ac.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.master);

      const len = Math.floor(ac.sampleRate * 1.5);
      this.noiseBuffer = ac.createBuffer(1, len, ac.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      const eg = ac.createGain();
      eg.gain.value = 0;
      const elp = ac.createBiquadFilter();
      elp.type = "lowpass";
      elp.frequency.value = 520;
      elp.Q.value = 1.4;
      elp.connect(eg);
      eg.connect(this.master);
      const osc = ac.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 48;
      osc.connect(elp);
      osc.start();
      const sub = ac.createOscillator();
      sub.type = "square";
      sub.frequency.value = 24;
      const subGain = ac.createGain();
      subGain.gain.value = 0.32;
      sub.connect(subGain);
      subGain.connect(elp);
      sub.start();
      this.engineGain = eg;
      this.engineOsc = osc;
      this.engineSub = sub;
    },

    setMuted(m) {
      this.muted = m;
      if (!this.ctx) return;
      this.master.gain.setTargetAtTime(m ? 0 : 0.62, this.ctx.currentTime, 0.04);
    },

    setMusic(on) {
      if (!this.ctx) return;
      this.musicOn = on;
      this.musicGain.gain.setTargetAtTime(on ? 0.75 : 0.0001, this.ctx.currentTime, 0.25);
      if (on) this.nextStep = Math.max(this.nextStep, this.ctx.currentTime + 0.08);
    },

    updateEngine(speed, on) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const sp = Math.abs(speed);
      const target = on && !this.muted ? 0.045 + Math.min(sp / 460, 1) * 0.085 : 0;
      this.engineGain.gain.setTargetAtTime(target, t, 0.11);
      const freq = 42 + sp * 0.23;
      this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
      this.engineSub.frequency.setTargetAtTime(freq * 0.5, t, 0.08);
    },

    stopEngine() {
      if (!this.ctx) return;
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    },

    tone(freq, dur, vol, type = "sine", slide = null, when = 0, dest = null) {
      if (!this.ctx || this.muted) return;
      const t = when || this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(20, freq), t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(dest || this.sfxGain);
      o.start(t);
      o.stop(t + dur + 0.03);
    },

    noiseBurst(dur, vol, freq, type = "lowpass", when = 0, dest = null) {
      if (!this.ctx || this.muted) return;
      const t = when || this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(dest || this.sfxGain);
      src.start(t);
      src.stop(t + dur + 0.02);
    },

    shot(vol = 1) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.noiseBurst(0.075, 0.13 * vol, 2300, "highpass");
      this.tone(170, 0.11, 0.1 * vol, "square", 55);
      this.noiseBurst(0.2, 0.045 * vol, 700, "lowpass");
    },

    pickup() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(660, 0.12, 0.07, "sine", 880, t);
      this.tone(990, 0.18, 0.06, "sine", 1320, t + 0.1);
    },

    crash(power = 1) {
      if (!this.ctx) return;
      this.noiseBurst(0.28, 0.16 * clamp(power, 0.3, 1.5), 460);
      this.tone(80, 0.18, 0.12 * clamp(power, 0.3, 1.3), "sawtooth", 40);
    },

    explosion() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.noiseBurst(0.9, 0.38, 380);
      this.tone(110, 0.8, 0.32, "sawtooth", 28, t);
      this.tone(55, 1.1, 0.22, "sine", 22, t + 0.05);
    },

    hit() {
      if (!this.ctx) return;
      this.tone(150, 0.14, 0.16, "square", 45);
      this.noiseBurst(0.1, 0.1, 900);
    },

    jumpIn() {
      if (!this.ctx) return;
      this.tone(180, 0.06, 0.06, "square", 120);
      this.tone(90, 0.11, 0.06, "sine", 60);
    },

    siren() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(760, 0.21, 0.022, "triangle", 980, t);
      this.tone(980, 0.21, 0.022, "triangle", 760, t + 0.23);
    },

    wasted() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(160, 1.1, 0.12, "sawtooth", 40, t);
      this.tone(80, 1.3, 0.1, "sine", 28, t + 0.1);
    },

    tickMusic() {
      if (!this.ctx || !this.musicOn || this.muted) return;
      const now = this.ctx.currentTime;
      if (this.nextStep < now) this.nextStep = now + 0.06;
      while (this.nextStep < now + 0.28) {
        this.playStep(this.step, this.nextStep);
        this.nextStep += 0.235;
        this.step = (this.step + 1) % 16;
      }
    },

    playStep(step, t) {
      const bass = [55, 0, 55, 82.4, 65.4, 0, 65.4, 98, 55, 0, 55, 73.4, 65.4, 0, 49, 82.4];
      if (step % 2 === 0) {
        const f = bass[step];
        if (f) this.tone(f, 0.2, 0.028, "sawtooth", null, t, this.musicGain);
      }
      if (step % 4 === 0) {
        this.tone(120, 0.2, 0.12, "sine", 42, t, this.musicGain);
      }
      if (step % 2 === 1) {
        this.noiseBurst(0.035, 0.02, 6800, "highpass", t, this.musicGain);
      }
      if (step === 0) {
        [220, 261.63, 329.63].forEach((f) => this.tone(f, 1.9, 0.008, "triangle", null, t, this.musicGain));
      }
      if (step === 8) {
        [174.61, 220, 261.63].forEach((f) => this.tone(f, 1.9, 0.006, "triangle", null, t, this.musicGain));
      }
    },
  };

  /* --------------------------------------------------------------------------
     World constants + data
     -------------------------------------------------------------------------- */
  const WORLD = { w: 4200, h: 2800 };
  const ROAD_W = 150;
  const roadXs = [250, 900, 1550, 2200, 2850, 3500];
  const roadYs = [250, 900, 1550, 2200];
  const WATER_X = 3900;
  const SAND_X = 3575;

  const buildings = [];
  const blocks = [];
  const parks = [];
  const palms = [];
  const lamps = [];
  const beachProps = [];
  const decals = [];
  const cars = [];
  const peds = [];
  const pickups = [];
  const bullets = [];
  const particles = [];
  const floaters = [];
  const effects = [];
  const nodes = [];

  const CAR_TYPES = {
    sedan: { w: 46, h: 23, maxSpeed: 330, accel: 260, turn: 2.15, hp: 100 },
    sports: { w: 49, h: 23, maxSpeed: 455, accel: 380, turn: 2.45, hp: 84 },
    muscle: { w: 52, h: 25, maxSpeed: 405, accel: 330, turn: 2.1, hp: 120 },
    suv: { w: 56, h: 27, maxSpeed: 325, accel: 245, turn: 1.95, hp: 150 },
    police: { w: 51, h: 24, maxSpeed: 425, accel: 345, turn: 2.35, hp: 140 },
  };

  const CAR_COLORS = ["#ff3d6e", "#56e8ff", "#ffd166", "#b084ff", "#f4f1ea", "#ff7a3d", "#42d392", "#8d93a8", "#ff5e9c"];
  const SHIRTS = ["#ff5a8a", "#52c9e8", "#ffd166", "#8e7cff", "#f4f1ea", "#ff8a3d", "#7bd88f", "#e05252"];
  const SKINS = ["#8a5a3b", "#c68b5e", "#e0ae7d", "#6b432b", "#a9744f"];
  const PALETTES = [
    { base: "#2c3450", roof: "#465274", accent: "#56e8ff" },
    { base: "#3b2a49", roof: "#5b466f", accent: "#ff2e88" },
    { base: "#463241", roof: "#654a60", accent: "#ffd166" },
    { base: "#263d49", roof: "#3b5f70", accent: "#56e8ff" },
    { base: "#302c52", roof: "#48417a", accent: "#7b61ff" },
    { base: "#4a3232", roof: "#6b4b4b", accent: "#ff9838" },
    { base: "#243636", roof: "#3e5a58", accent: "#42d392" },
  ];
  const MISSIONS = ["NEON COURIER", "MIDNIGHT DROP", "HOT CARGO", "AFTER HOURS RUN", "PALM RUN"];

  const GLOW = {
    warm: [255, 190, 110],
    cyan: [86, 232, 255],
    pink: [255, 46, 136],
    gold: [255, 209, 102],
    red: [255, 64, 84],
    blue: [80, 140, 255],
    green: [66, 211, 146],
  };

  const player = {
    x: 940,
    y: 1585,
    angle: -Math.PI / 2,
    aim: -Math.PI / 2,
    health: 100,
    armor: 0,
    car: null,
    walkPhase: 0,
    moving: false,
    shootCd: 0,
    hitCd: 0,
  };

  const game = {
    mode: "menu",
    started: false,
    t: 0,
    clock: 19.9,
    night: 0.65,
    warm: 0.2,
    cash: 500,
    uiCash: 500,
    best: 0,
    wanted: 0,
    wantedFlash: 0,
    evade: 0,
    copTimer: 0,
    sirenTimer: 0,
    shake: 0,
    flash: 0,
    flashColor: "255,46,136",
    toast: null,
    prompt: null,
    district: "",
    districtTimer: 0,
    muted: false,
    deliveries: 0,
    copKills: 0,
    wastedTimer: 0,
    lastLost: 0,
    pausedFrame: 0,
  };

  const mission = {
    state: "idle",
    marker: null,
    drop: null,
    timer: 0,
    timeLimit: 60,
    stay: 0,
    reward: 0,
    title: "",
    cooldown: 0,
  };

  const camera = { x: 1800, y: 1300, zoom: 0.92 };
  const input = {
    mouse: { x: 0, y: 0 },
    mouseInside: false,
    shooting: false,
    touchFire: false,
    joy: { x: 0, y: 0, mag: 0, active: false },
  };
  const keys = Object.create(null);

  /* --------------------------------------------------------------------------
     City generation
     -------------------------------------------------------------------------- */
  function splitLot(rect, depth, rand, out) {
    if (depth <= 0 || (rect.w < 190 && rect.h < 190)) {
      out.push(rect);
      return;
    }
    const vertical = rect.w > rect.h ? true : rect.w === rect.h ? rand() < 0.5 : false;
    const gap = 18;
    const t = 0.42 + rand() * 0.16;
    if (vertical) {
      const cut = Math.floor(rect.w * t);
      if (cut < 100 || rect.w - cut < 100) { out.push(rect); return; }
      splitLot({ x: rect.x, y: rect.y, w: cut - gap / 2, h: rect.h }, depth - 1, rand, out);
      splitLot({ x: rect.x + cut + gap / 2, y: rect.y, w: rect.w - cut - gap / 2, h: rect.h }, depth - 1, rand, out);
    } else {
      const cut = Math.floor(rect.h * t);
      if (cut < 100 || rect.h - cut < 100) { out.push(rect); return; }
      splitLot({ x: rect.x, y: rect.y, w: rect.w, h: cut - gap / 2 }, depth - 1, rand, out);
      splitLot({ x: rect.x, y: rect.y + cut + gap / 2, w: rect.w, h: rect.h - cut - gap / 2 }, depth - 1, rand, out);
    }
  }

  function buildCity() {
    const rand = mulberry32(0x56c3a1);
    let id = 0;

    for (let i = 0; i < roadXs.length - 1; i++) {
      for (let j = 0; j < roadYs.length - 1; j++) {
        const x0 = roadXs[i] + ROAD_W / 2;
        const x1 = roadXs[i + 1] - ROAD_W / 2;
        const y0 = roadYs[j] + ROAD_W / 2;
        const y1 = roadYs[j + 1] - ROAD_W / 2;
        blocks.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });

        const inner = { x: x0 + 27, y: y0 + 27, w: x1 - x0 - 54, h: y1 - y0 - 54 };
        const lots = [];
        splitLot(inner, rand() < 0.58 ? 2 : 1, rand, lots);

        for (const lot of lots) {
          const pad = 8 + rand() * 7;
          const r = { x: lot.x + pad, y: lot.y + pad, w: lot.w - pad * 2, h: lot.h - pad * 2 };
          if (r.w < 58 || r.h < 58) continue;
          if (rand() < 0.11) {
            parks.push({ ...r });
            for (let p = 0; p < 3; p++) {
              palms.push({ x: r.x + 18 + rand() * (r.w - 36), y: r.y + 18 + rand() * (r.h - 36), s: 0.85 + rand() * 0.4 });
            }
            continue;
          }
          const pal = PALETTES[Math.floor(rand() * PALETTES.length)];
          buildings.push({
            id: id++,
            x: r.x, y: r.y, w: r.w, h: r.h,
            base: pal.base, roof: pal.roof, accent: pal.accent,
            neon: rand() < 0.42,
            wide: r.w > 220 && r.h > 170,
          });
        }

        // Sidewalk palms
        const edges = [
          { x: x0, y: y0 + 14, w: x1 - x0, h: 0 },
          { x: x0, y: y1 - 14, w: x1 - x0, h: 0 },
          { x: x0 + 14, y: y0, w: 0, h: y1 - y0 },
          { x: x1 - 14, y: y0, w: 0, h: y1 - y0 },
        ];
        for (const e of edges) {
          const horizontal = e.w > 0;
          const length = horizontal ? e.w : e.h;
          for (let d = 34; d < length - 24; d += 92) {
            if (rand() < 0.42) continue;
            const px = horizontal ? e.x + d + rand() * 12 : e.x;
            const py = horizontal ? e.y : e.y + d + rand() * 12;
            palms.push({ x: px, y: py, s: 0.8 + rand() * 0.45 });
          }
        }
      }
    }

    // Beach palms
    for (let y = 60; y < WORLD.h - 40; y += 125 + rand() * 90) {
      palms.push({ x: rnd(SAND_X + 30, WATER_X - 55), y, s: 0.9 + rand() * 0.55 });
    }
    // South promenade palms
    for (let x = 80; x < SAND_X - 20; x += 110 + rand() * 90) {
      palms.push({ x, y: rnd(2340, WORLD.h - 35), s: 0.85 + rand() * 0.6 });
    }
    // Beach umbrellas + towels
    for (let i = 0; i < 16; i++) {
      beachProps.push({
        x: rnd(SAND_X + 55, WATER_X - 70),
        y: rnd(80, WORLD.h - 60),
        color: pick(["#ff2e88", "#56e8ff", "#ffd166", "#ff7a3d", "#b084ff"]),
        towel: pick(["#f4f1ea", "#ff5e9c", "#42d392", "#ffd166"]),
        rot: rnd(0, TAU),
      });
    }

    // Street lamps at intersection corners
    for (const rx of roadXs) {
      for (const ry of roadYs) {
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const lx = rx + sx * (ROAD_W / 2 + 19);
            const ly = ry + sy * (ROAD_W / 2 + 19);
            if (lx > 10 && lx < WORLD.w - 10 && ly > 10 && ly < WORLD.h - 10) {
              lamps.push({ x: lx, y: ly });
            }
          }
        }
      }
    }

    // Road graph
    let nid = 0;
    for (let j = 0; j < roadYs.length; j++) {
      for (let i = 0; i < roadXs.length; i++) {
        nodes.push({ x: roadXs[i], y: roadYs[j], id: nid++, neighbors: [], i, j });
      }
    }
    for (const n of nodes) {
      const left = nodes.find((m) => m.j === n.j && m.i === n.i - 1);
      const right = nodes.find((m) => m.j === n.j && m.i === n.i + 1);
      const up = nodes.find((m) => m.i === n.i && m.j === n.j - 1);
      const down = nodes.find((m) => m.i === n.i && m.j === n.j + 1);
      if (left) n.neighbors.push(left.id);
      if (right) n.neighbors.push(right.id);
      if (up) n.neighbors.push(up.id);
      if (down) n.neighbors.push(down.id);
    }
  }

  function nearestNodeIndex(x, y) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const d = dist2(x, y, nodes[i].x, nodes[i].y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function findPath(start, goal) {
    if (start === goal) return [goal];
    const prev = new Int16Array(nodes.length).fill(-1);
    const seen = new Uint8Array(nodes.length);
    const queue = [start];
    seen[start] = 1;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      if (cur === goal) break;
      for (const next of nodes[cur].neighbors) {
        if (!seen[next]) {
          seen[next] = 1;
          prev[next] = cur;
          queue.push(next);
        }
      }
    }
    if (!seen[goal]) return null;
    const path = [];
    let cur = goal;
    while (cur !== -1) {
      path.push(cur);
      if (cur === start) break;
      cur = prev[cur];
    }
    return path.reverse();
  }

  /* --------------------------------------------------------------------------
     Geometry / collision helpers
     -------------------------------------------------------------------------- */
  function pointInBuilding(x, y, pad = 0) {
    for (const b of buildings) {
      if (x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad) return true;
    }
    return false;
  }

  function circleBlocked(x, y, r) {
    if (x < r || y < r || x > WATER_X - r || y > WORLD.h - r) return true;
    for (const b of buildings) {
      const nx = clamp(x, b.x, b.x + b.w);
      const ny = clamp(y, b.y, b.y + b.h);
      const dx = x - nx, dy = y - ny;
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }

  function pushCircleRect(x, y, r, rect) {
    const nx = clamp(x, rect.x, rect.x + rect.w);
    const ny = clamp(y, rect.y, rect.y + rect.h);
    let dx = x - nx, dy = y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return null;
    if (d2 > 0.0001) {
      const d = Math.sqrt(d2);
      return { x: (dx / d) * (r - d), y: (dy / d) * (r - d) };
    }
    const left = x - rect.x;
    const right = rect.x + rect.w - x;
    const top = y - rect.y;
    const bottom = rect.y + rect.h - y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) return { x: -(left + r), y: 0 };
    if (m === right) return { x: right + r, y: 0 };
    if (m === top) return { x: 0, y: -(top + r) };
    return { x: 0, y: bottom + r };
  }

  function resolveCircleWorld(ent, r) {
    for (const b of buildings) {
      if (Math.abs(ent.x - (b.x + b.w / 2)) > b.w / 2 + r + 4) continue;
      if (Math.abs(ent.y - (b.y + b.h / 2)) > b.h / 2 + r + 4) continue;
      const push = pushCircleRect(ent.x, ent.y, r, b);
      if (push) {
        ent.x += push.x;
        ent.y += push.y;
      }
    }
    ent.x = clamp(ent.x, r + 4, WATER_X - r - 2);
    ent.y = clamp(ent.y, r + 4, WORLD.h - r - 4);
  }

  function lineHitsRect(x1, y1, x2, y2, rect) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 - rect.x, rect.x + rect.w - x1, y1 - rect.y, rect.y + rect.h - y1];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const r = q[i] / p[i];
        if (p[i] < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return true;
  }

  function lineOfSight(x1, y1, x2, y2) {
    for (const b of buildings) {
      if (lineHitsRect(x1, y1, x2, y2, b)) return false;
    }
    return true;
  }

  /* --------------------------------------------------------------------------
     Spawn helpers
     -------------------------------------------------------------------------- */
  function randomRoadPoint() {
    if (Math.random() < 0.5) {
      const x = pick(roadXs) + pick([-36, 36]);
      return { x, y: rnd(330, WORLD.h - 330) };
    }
    const y = pick(roadYs) + pick([-36, 36]);
    return { x: rnd(330, 3400), y };
  }

  function roadPointAway(x, y, minD, maxD) {
    let best = randomRoadPoint();
    for (let i = 0; i < 32; i++) {
      const p = randomRoadPoint();
      const d = dist(x, y, p.x, p.y);
      if (d >= minD && d <= maxD) return p;
      if (d > dist(x, y, best.x, best.y)) best = p;
    }
    return best;
  }

  function randomSidewalkPoint() {
    const b = pick(blocks);
    const side = rndInt(0, 3);
    const pad = 16;
    if (side === 0) return { x: rnd(b.x + 28, b.x + b.w - 28), y: b.y + pad };
    if (side === 1) return { x: rnd(b.x + 28, b.x + b.w - 28), y: b.y + b.h - pad };
    if (side === 2) return { x: b.x + pad, y: rnd(b.y + 28, b.y + b.h - 28) };
    return { x: b.x + b.w - pad, y: rnd(b.y + 28, b.y + b.h - 28) };
  }

  function makeCar(x, y, angle, type, color, mode = "parked") {
    const spec = CAR_TYPES[type] || CAR_TYPES.sedan;
    return {
      x, y, angle, type, color, mode,
      speed: 0, health: spec.hp, maxHealth: spec.hp,
      w: spec.w, h: spec.h,
      hitCd: 0, stun: 0, alpha: 1, smokeT: 0,
      aiTimer: 0, path: null, pathIdx: 1, shootCd: rnd(0.8, 1.8),
      axis: null, dir: 1, cruise: 0, stuck: 0, wreckT: 0,
      hero: false,
    };
  }

  function spawnParkedCars() {
    let attempts = 0;
    while (cars.filter((c) => c.mode === "parked").length < 13 && attempts++ < 80) {
      const vertical = Math.random() < 0.5;
      let x, y, angle;
      if (vertical) {
        const rx = pick(roadXs);
        const side = pick([-1, 1]);
        x = rx + side * 54;
        y = rnd(380, WORLD.h - 380);
        angle = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        const ry = pick(roadYs);
        const side = pick([-1, 1]);
        y = ry + side * 54;
        x = rnd(380, 3380);
        angle = side > 0 ? Math.PI : 0;
      }
      if (dist(x, y, player.x, player.y) < 170) continue;
      if (cars.some((c) => dist(x, y, c.x, c.y) < 70)) continue;
      const type = pick(["sedan", "sports", "muscle", "suv"]);
      const car = makeCar(x, y, angle, type, pick(CAR_COLORS));
      cars.push(car);
    }
  }

  function spawnTraffic() {
    for (let n = 0; n < 14; n++) {
      const vertical = Math.random() < 0.5;
      const dir = Math.random() < 0.5 ? 1 : -1;
      let x, y, angle, axis;
      if (vertical) {
        x = pick(roadXs) + (dir > 0 ? -30 : 30);
        y = rnd(260, WORLD.h - 260);
        angle = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        axis = "y";
      } else {
        y = pick(roadYs) + (dir > 0 ? 30 : -30);
        x = rnd(260, WORLD.w - 700);
        angle = dir > 0 ? 0 : Math.PI;
        axis = "x";
      }
      const car = makeCar(x, y, angle, pick(["sedan", "sports", "muscle", "suv"]), pick(CAR_COLORS), "traffic");
      car.axis = axis;
      car.dir = dir;
      car.cruise = rnd(105, 185);
      car.speed = car.cruise;
      cars.push(car);
    }
  }

  function spawnPeds() {
    for (let i = 0; i < 46; i++) {
      const p = randomSidewalkPoint();
      peds.push({
        x: p.x, y: p.y,
        angle: rnd(0, TAU),
        speed: rnd(24, 44),
        timer: rnd(1, 4),
        phase: rnd(0, TAU),
        shirt: pick(SHIRTS),
        skin: pick(SKINS),
        down: 0,
        vx: 0, vy: 0,
        panic: 0,
        seed: rnd(0, 100),
      });
    }
  }

  function spawnPickups() {
    const addPickup = (type, x, y, value = 0) => {
      pickups.push({ type, x, y, value, active: true, respawn: 0, phase: rnd(0, TAU) });
    };
    for (let i = 0; i < 20; i++) {
      const p = randomRoadPoint();
      addPickup("cash", p.x, p.y, Math.round(rnd(120, 620) / 20) * 20);
    }
    for (let i = 0; i < 3; i++) {
      const p = randomRoadPoint();
      addPickup("health", p.x, p.y);
    }
    for (let i = 0; i < 3; i++) {
      const p = randomRoadPoint();
      addPickup("armor", p.x, p.y);
    }
    addPickup("cash", 1030, 1682, 300);
    addPickup("health", 720, 1585);
  }

  function resetMission() {
    mission.state = "idle";
    mission.marker = roadPointAway(player.x, player.y, 350, 1200);
    mission.drop = null;
    mission.timer = 0;
    mission.stay = 0;
    mission.reward = 0;
    mission.title = "";
    mission.cooldown = 0;
  }

  function setupEntities() {
    cars.length = 0;
    peds.length = 0;
    pickups.length = 0;
    bullets.length = 0;
    particles.length = 0;
    floaters.length = 0;
    effects.length = 0;
    decals.length = 0;

    player.x = 940;
    player.y = 1585;
    player.angle = -Math.PI / 2;
    player.aim = -Math.PI / 2;
    player.health = 100;
    player.armor = 0;
    player.car = null;
    player.shootCd = 0;
    player.hitCd = 0;

    game.cash = 500;
    game.uiCash = 500;
    game.wanted = 0;
    game.evade = 0;
    game.copTimer = 0;
    game.deliveries = 0;
    game.copKills = 0;
    game.district = "NEON HEIGHTS";
    game.districtTimer = 3;
    game.toast = null;

    const hero = makeCar(1020, 1585, 0, "sports", "#f4f1ea");
    hero.hero = true;
    cars.push(hero);
    spawnParkedCars();
    spawnTraffic();
    spawnPeds();
    spawnPickups();
    resetMission();

    camera.x = 1800;
    camera.y = 1300;
    camera.zoom = 0.92;
    input.mouse.x = W / 2;
    input.mouse.y = H / 2;
    input.mouseInside = false;
  }

  /* --------------------------------------------------------------------------
     Common state helpers
     -------------------------------------------------------------------------- */
  function loadBest() {
    try {
      return Number(localStorage.getItem("vice-horizon-best") || 0) || 0;
    } catch (e) { return 0; }
  }

  function saveBest() {
    try { localStorage.setItem("vice-horizon-best", String(game.best)); } catch (e) { /* ignore */ }
  }

  function refreshBest() {
    if (bestEl) bestEl.textContent = money(game.best);
  }

  function updateBest() {
    if (game.cash > game.best) {
      game.best = Math.floor(game.cash);
      saveBest();
      refreshBest();
    }
  }

  function getPlayerPoint() {
    return player.car ? { x: player.car.x, y: player.car.y } : { x: player.x, y: player.y };
  }

  function addWanted(n) {
    const prev = game.wanted;
    game.wanted = clamp(game.wanted + n, 0, 5);
    if (n > 0 && game.wanted > prev) {
      game.wantedFlash = 1.8;
      game.evade = 0;
      game.copTimer = Math.min(game.copTimer, 1.1);
    }
  }

  function addFloater(x, y, text, color = "#ffd166", size = 15) {
    floaters.push({ x, y, text, color, size, life: 1.2, max: 1.2 });
  }

  function addDecal(x, y, r, color) {
    decals.push({ x, y, r, color, life: 55, max: 55 });
    if (decals.length > 55) decals.shift();
  }

  function spawnParticles(x, y, count, colors, speed = 120, life = 0.6, size = 3, glow = false) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, TAU);
      const s = rnd(speed * 0.25, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rnd(life * 0.5, life),
        max: life,
        size: rnd(size * 0.5, size),
        color: pick(colors),
        glow,
        drag: rnd(1.5, 4),
      });
    }
    if (particles.length > 420) particles.splice(0, particles.length - 420);
  }

  function ringEffect(x, y, color, maxR = 90) {
    effects.push({ x, y, r: 8, maxR, life: 0.55, max: 0.55, color });
  }

  function showToast(title, sub = "", color = "#ffd166", life = 3.6) {
    game.toast = { title, sub, color, life, max: life };
  }

  /* --------------------------------------------------------------------------
     Player actions
     -------------------------------------------------------------------------- */
  function nearestCar(maxDist = 85) {
    let best = null, bd = maxDist;
    const p = getPlayerPoint();
    for (const c of cars) {
      if (c.mode === "wreck" || c.mode === "player" || c.alpha <= 0.2) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function enterVehicle(car) {
    if (!car) return;
    const was = car.mode;
    car.mode = "player";
    car.speed = 0;
    car.stun = 0;
    player.car = car;
    player.x = car.x;
    player.y = car.y;
    player.aim = car.angle;
    Sound.jumpIn();
    if (was === "traffic") addWanted(1);
    if (was === "cop") addWanted(2);
    if (!game.startedCar) {
      game.startedCar = true;
      showToast("ENGINE ON", "WASD TO DRIVE · SPACE HANDBRAKE · F TO EXIT", "#56e8ff", 2.8);
    }
  }

  function exitVehicle() {
    if (!player.car) return;
    const car = player.car;
    car.mode = "parked";
    car.speed = 0;
    let ex = car.x + Math.cos(car.angle + Math.PI / 2) * 38;
    let ey = car.y + Math.sin(car.angle + Math.PI / 2) * 38;
    if (circleBlocked(ex, ey, 11)) {
      ex = car.x - Math.cos(car.angle + Math.PI / 2) * 38;
      ey = car.y - Math.sin(car.angle + Math.PI / 2) * 38;
    }
    if (circleBlocked(ex, ey, 11)) {
      ex = car.x - Math.cos(car.angle) * 40;
      ey = car.y - Math.sin(car.angle) * 40;
    }
    player.car = null;
    player.x = ex;
    player.y = ey;
    player.angle = car.angle;
    player.aim = car.angle;
    Sound.stopEngine();
    Sound.jumpIn();
  }

  function toggleVehicle() {
    if (game.mode !== "playing") return;
    if (player.car) exitVehicle();
    else {
      const car = nearestCar(90);
      if (car) enterVehicle(car);
    }
  }

  function interact() {
    if (game.mode !== "playing") return;
    const p = getPlayerPoint();
    if (mission.state === "idle" && mission.marker && dist(p.x, p.y, mission.marker.x, mission.marker.y) < 76) {
      startMission();
    }
  }

  function toggleMute() {
    game.muted = !game.muted;
    Sound.setMuted(game.muted);
    if (Sound.ctx) Sound.setMusic(game.mode === "playing" && !game.muted);
    showToast(game.muted ? "AUDIO MUTED" : "AUDIO ON", "PRESS M TO TOGGLE", "#56e8ff", 1.4);
  }

  function getAimAngle() {
    const p = getPlayerPoint();
    if (isTouch && input.touchFire) {
      const cop = nearestHostile(820);
      if (cop) return Math.atan2(cop.y - p.y, cop.x - p.x);
    }
    const wx = camera.x + (input.mouse.x - W / 2) / camera.zoom;
    const wy = camera.y + (input.mouse.y - H / 2) / camera.zoom;
    let angle = Math.atan2(wy - p.y, wx - p.x);
    if (!Number.isFinite(angle)) angle = player.car ? player.car.angle : player.angle;
    return angle;
  }

  function nearestHostile(maxDist = 900) {
    const p = getPlayerPoint();
    let best = null, bd = maxDist;
    for (const c of cars) {
      if (c.mode !== "cop") continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function shootPlayer() {
    const p = getPlayerPoint();
    const a = player.aim;
    const bx = p.x + Math.cos(a) * (player.car ? 28 : 15);
    const by = p.y + Math.sin(a) * (player.car ? 28 : 15);
    bullets.push({
      x: bx, y: by,
      vx: Math.cos(a) * 1450,
      vy: Math.sin(a) * 1450,
      life: 0.72,
      owner: "player",
      damage: 28,
    });
    player.shootCd = player.car ? 0.3 : 0.2;
    game.shake = Math.max(game.shake, player.car ? 2 : 3.2);
    spawnParticles(bx, by, 5, ["#fff3b0", "#ffd166", "#ff9838"], 90, 0.18, 2.2, true);
    Sound.shot(player.car ? 0.7 : 0.9);
    for (const ped of peds) {
      if (ped.down > 0) continue;
      if (dist(ped.x, ped.y, p.x, p.y) < 470) {
        ped.panic = 3.4;
        ped.angle = Math.atan2(ped.y - p.y, ped.x - p.x) + rnd(-0.4, 0.4);
      }
    }
  }

  function damagePlayer(amount, source = "") {
    if (game.mode !== "playing") return;
    if (player.hitCd > 0 && source !== "fall") return;
    if (player.armor > 0) {
      const absorbed = Math.min(player.armor, amount * 0.68);
      player.armor -= absorbed;
      amount -= absorbed;
    }
    player.health -= amount;
    game.flash = Math.max(game.flash, 0.22);
    game.flashColor = "255,42,60";
    game.shake = Math.max(game.shake, 5);
    Sound.hit();
    if (player.health <= 0) wastePlayer();
  }

  function damageCar(car, amount) {
    if (!car || car.mode === "wreck") return;
    car.health -= amount;
    if (car.health <= 0) explodeCar(car);
  }

  function explodeCar(car) {
    if (car.mode === "wreck") return;
    const wasPlayer = player.car === car;
    car.mode = "wreck";
    car.health = 0;
    car.speed = 0;
    car.wreckT = 28;
    ringEffect(car.x, car.y, [255, 160, 70], 120);
    spawnParticles(car.x, car.y, 34, ["#ffd166", "#ff8a3d", "#ff2e88", "#f4f1ea"], 260, 1.1, 6, true);
    spawnParticles(car.x, car.y, 18, ["#2a2a33", "#111118", "#4b4b58"], 130, 1.6, 9);
    game.shake = Math.max(game.shake, 16);
    game.flash = Math.max(game.flash, 0.28);
    game.flashColor = "255,120,50";
    Sound.explosion();
    if (wasPlayer) {
      player.car = null;
      const a = car.angle + rnd(-0.8, 0.8);
      player.x = car.x + Math.cos(a) * 42;
      player.y = car.y + Math.sin(a) * 42;
      damagePlayer(38, "fall");
      player.hitCd = 0.5;
      if (game.mode === "playing") showToast("RIDE TOTALED", "FIND ANOTHER SET OF WHEELS", "#ff9838", 2.6);
    }
    if (car.mode === "wreck" && wasPlayer) player.aim = car.angle;
  }

  function downPed(ped, cause = "hit") {
    if (ped.down > 0) return;
    ped.down = 5.5;
    ped.panic = 0;
    const p = getPlayerPoint();
    if (cause === "car" && player.car) {
      ped.vx = Math.cos(player.car.angle) * 190;
      ped.vy = Math.sin(player.car.angle) * 190;
    } else if (cause === "shot") {
      const a = ped.angle + rnd(-0.6, 0.6);
      ped.vx = Math.cos(a) * 70;
      ped.vy = Math.sin(a) * 70;
    } else {
      ped.vx = Math.cos(ped.angle) * 110;
      ped.vy = Math.sin(ped.angle) * 110;
    }
    addDecal(ped.x, ped.y, rnd(9, 16), "rgba(120,8,26,0.45)");
    spawnParticles(ped.x, ped.y, 8, ["#a3112b", "#7a0a1e", "#ff2e88"], 110, 0.7, 3);
    game.shake = Math.max(game.shake, 3);
    if (cause === "car" || cause === "shot") addWanted(1);
    if (cause === "shot") Sound.hit();
  }

  /* --------------------------------------------------------------------------
     Mission flow
     -------------------------------------------------------------------------- */
  function startMission() {
    if (mission.state !== "idle" || !mission.marker) return;
    const p = getPlayerPoint();
    const drop = roadPointAway(mission.marker.x, mission.marker.y, 650, 1750);
    const trip = dist(p.x, p.y, drop.x, drop.y);
    mission.title = pick(MISSIONS);
    mission.drop = drop;
    mission.state = "active";
    mission.timer = 48 + trip / 52;
    mission.timeLimit = mission.timer;
    mission.stay = 0;
    mission.reward = Math.round(1200 + trip * 1.15);
    mission.cooldown = 0;
    showToast("JOB ACCEPTED", `${mission.title} · DROP ${meters(trip)} · DON'T MISS THE CLOCK`, "#56e8ff", 3.4);
    Sound.pickup();
    addWanted(0);
  }

  function completeMission() {
    if (mission.state !== "active") return;
    const p = getPlayerPoint();
    const payout = mission.reward + Math.max(0, Math.round(mission.timer)) * 26;
    game.cash += payout;
    game.deliveries++;
    updateBest();
    addFloater(p.x, p.y - 40, "+" + money(payout), "#ffd166", 20);
    ringEffect(p.x, p.y, [255, 209, 102], 100);
    Sound.pickup();
    game.shake = Math.max(game.shake, 4);
    if (game.wanted > 0) addWanted(-1);
    mission.state = "cooldown";
    mission.cooldown = 5.5;
    mission.marker = null;
    mission.drop = null;
    showToast("DELIVERY COMPLETE", `+${money(payout)} · CLEAN DROP · HEAT -1`, "#ffd166", 4);
  }

  function failMission() {
    mission.state = "cooldown";
    mission.cooldown = 4;
    mission.marker = null;
    mission.drop = null;
    mission.stay = 0;
    showToast("JOB FAILED", "THE CLOCK RAN OUT. FIND ANOTHER RUN.", "#ff5a7a", 3.2);
  }

  function updateMission(dt) {
    if (mission.state === "cooldown") {
      mission.cooldown -= dt;
      if (mission.cooldown <= 0) {
        mission.state = "idle";
        mission.marker = roadPointAway(player.x, player.y, 330, 1250);
      }
      return;
    }
    if (mission.state === "idle") return;
    if (mission.state !== "active") return;

    mission.timer -= dt;
    if (mission.timer <= 0) { failMission(); return; }
    if (!mission.drop) return;
    const p = getPlayerPoint();
    const d = dist(p.x, p.y, mission.drop.x, mission.drop.y);
    if (d < 64) {
      mission.stay += dt;
      if (mission.stay >= 1.3) completeMission();
    } else {
      mission.stay = Math.max(0, mission.stay - dt * 2.2);
    }
  }

  /* --------------------------------------------------------------------------
     Player update
     -------------------------------------------------------------------------- */
  function readDriveInput() {
    let throttle = 0, steer = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) throttle += 1;
    if (keys["KeyS"] || keys["ArrowDown"]) throttle -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) steer += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) steer -= 1;
    if (input.joy.active) {
      if (Math.abs(input.joy.y) > 0.12) throttle = -input.joy.y;
      if (Math.abs(input.joy.x) > 0.12) steer = input.joy.x;
    }
    return {
      throttle: clamp(throttle, -1, 1),
      steer: clamp(steer, -1, 1),
      handbrake: !!keys["Space"],
    };
  }

  function stepCar(car, throttle, steer, handbrake, dt) {
    const spec = CAR_TYPES[car.type] || CAR_TYPES.sedan;
    if (throttle > 0) car.speed += spec.accel * throttle * dt;
    else if (throttle < 0) car.speed += spec.accel * 0.92 * throttle * dt;
    car.speed -= car.speed * (handbrake ? 2.6 : 0.72) * dt;
    if (throttle === 0) {
      const roll = 56 * dt;
      if (Math.abs(car.speed) <= roll) car.speed = 0;
      else car.speed -= Math.sign(car.speed) * roll;
    }
    const max = spec.maxSpeed;
    car.speed = clamp(car.speed, -max * 0.34, max);
    const turn = clamp(Math.abs(car.speed) / 150, 0, 1) * (handbrake ? 1.38 : 1);
    car.angle += steer * spec.turn * turn * dt * (car.speed < 0 ? -1 : 1);
    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;
  }

  function collideCarWorld(car) {
    let collided = false;
    const offsets = [-0.3, 0.3];
    for (const off of offsets) {
      for (const b of buildings) {
        const px = car.x + Math.cos(car.angle) * car.w * off;
        const py = car.y + Math.sin(car.angle) * car.w * off;
        if (Math.abs(car.x - (b.x + b.w / 2)) > b.w / 2 + 34) continue;
        if (Math.abs(car.y - (b.y + b.h / 2)) > b.h / 2 + 34) continue;
        const push = pushCircleRect(px, py, 13, b);
        if (push) {
          car.x += push.x;
          car.y += push.y;
          collided = true;
        }
      }
    }
    if (car.x < 30) { car.x = 30; collided = true; }
    if (car.x > WATER_X - 34) { car.x = WATER_X - 34; collided = true; }
    if (car.y < 30) { car.y = 30; collided = true; }
    if (car.y > WORLD.h - 30) { car.y = WORLD.h - 30; collided = true; }

    if (collided) {
      const power = Math.abs(car.speed);
      if (power > 55 && car.hitCd <= 0) {
        car.hitCd = 0.35;
        if (car.hero || car.mode === "player") {
          damageCar(car, clamp(power * 0.05, 2, 18));
        } else if (car.mode === "cop") {
          damageCar(car, clamp(power * 0.03, 1, 9));
        }
        game.shake = Math.max(game.shake, clamp(power * 0.025, 3, 11));
        spawnParticles(
          car.x + Math.cos(car.angle) * car.w * 0.4,
          car.y + Math.sin(car.angle) * car.w * 0.4,
          7, ["#fff3b0", "#ffd166", "#ff9838"], 120, 0.35, 2.6, true
        );
        Sound.crash(clamp(power / 300, 0.25, 1.2));
      }
      car.speed *= -0.16;
    }
    car.hitCd = Math.max(0, car.hitCd - 1 / 60);
  }

  function collidePlayerCarWithCars() {
    const car = player.car;
    if (!car) return;
    for (const other of cars) {
      if (other === car || other.mode === "wreck") continue;
      const d = dist(car.x, car.y, other.x, other.y);
      const minD = 30;
      if (d < minD && d > 0.001) {
        const nx = (other.x - car.x) / d;
        const ny = (other.y - car.y) / d;
        const overlap = minD - d;
        car.x -= nx * overlap * 0.55;
        car.y -= ny * overlap * 0.55;
        other.x += nx * overlap * 0.45;
        other.y += ny * overlap * 0.45;
        if (other.mode === "traffic") {
          other.stun = 1.1;
          other.speed = 0;
        }
        if (Math.abs(car.speed) > 110 && car.hitCd <= 0) {
          car.hitCd = 0.28;
          damageCar(car, clamp(Math.abs(car.speed) * 0.028, 2, 10));
          if (other.mode === "cop") damageCar(other, 12);
          game.shake = Math.max(game.shake, 5);
          Sound.crash(0.75);
          spawnParticles((car.x + other.x) / 2, (car.y + other.y) / 2, 6, ["#fff3b0", "#ff8a3d"], 110, 0.3, 2.2, true);
        }
        car.speed *= 0.72;
        other.speed *= 0.5;
      }
    }
  }

  function updatePlayer(dt) {
    player.shootCd = Math.max(0, player.shootCd - dt);
    player.hitCd = Math.max(0, player.hitCd - dt);

    if (player.car) {
      const car = player.car;
      const drive = readDriveInput();
      stepCar(car, drive.throttle, drive.steer, drive.handbrake, dt);
      car.hitCd = Math.max(0, car.hitCd - dt);
      collideCarWorld(car);
      collidePlayerCarWithCars();
      if (drive.handbrake && Math.abs(car.speed) > 190 && Math.random() < 0.55) {
        spawnParticles(
          car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20,
          1, ["rgba(200,200,210,0.5)", "rgba(150,150,170,0.35)"], 40, 0.7, 6
        );
      }
      player.x = car.x;
      player.y = car.y;
      player.moving = Math.abs(car.speed) > 5;
      if (player.moving) player.walkPhase += dt * 8;
      player.aim = getAimAngle();

      if (Math.abs(car.speed) > 55) {
        for (const ped of peds) {
          if (ped.down > 0) continue;
          if (dist(car.x, car.y, ped.x, ped.y) < 27) {
            downPed(ped, "car");
            car.speed *= 0.965;
            game.shake = Math.max(game.shake, 6);
          }
        }
      }
    } else {
      let ix = 0, iy = 0;
      if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
      if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
      if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
      if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
      if (input.joy.active) { ix += input.joy.x; iy += input.joy.y; }
      const len = Math.hypot(ix, iy);
      let moving = false;
      if (len > 0.001) {
        moving = true;
        const nx = ix / len, ny = iy / len;
        const sprint = keys["ShiftLeft"] || keys["ShiftRight"] || len > 0.94;
        const speed = (sprint ? 285 : 168) * Math.min(1, len);
        player.x += nx * speed * dt;
        player.y += ny * speed * dt;
        player.walkPhase += dt * (sprint ? 13 : 9);
        if (isTouch && !input.touchFire) player.angle = Math.atan2(ny, nx);
      }
      resolveCircleWorld(player, 11);
      for (const c of cars) {
        if (c.mode === "wreck") continue;
        if (Math.abs(c.x - player.x) > 60 || Math.abs(c.y - player.y) > 60) continue;
        const d = dist(player.x, player.y, c.x, c.y);
        if (d < 26 && d > 0.001) {
          const nx = (player.x - c.x) / d, ny = (player.y - c.y) / d;
          player.x += nx * (26 - d);
          player.y += ny * (26 - d);
        }
      }
      player.moving = moving;
      player.aim = getAimAngle();
      if (!isTouch || input.touchFire) player.angle = player.aim;
    }

    if (input.shooting || input.touchFire) {
      if (player.shootCd <= 0) shootPlayer();
    }
  }

  /* --------------------------------------------------------------------------
     Traffic, peds, pickups
     -------------------------------------------------------------------------- */
  function updateWrecks(dt) {
    const p = getPlayerPoint();
    for (let i = cars.length - 1; i >= 0; i--) {
      const car = cars[i];
      if (car.mode !== "wreck") continue;
      car.wreckT -= dt;
      if (car.wreckT <= 0 && dist(car.x, car.y, p.x, p.y) > 480) {
        cars.splice(i, 1);
      }
    }
  }

  function updateTraffic(dt) {
    for (const car of cars) {
      if (car.mode !== "traffic") continue;
      if (car.stun > 0) {
        car.stun -= dt;
        continue;
      }
      if (car.axis === "x") {
        car.x += car.dir * car.cruise * dt;
        if (car.x > WORLD.w + 90) car.x = -90;
        if (car.x < -90) car.x = WORLD.w + 90;
      } else {
        car.y += car.dir * car.cruise * dt;
        if (car.y > WORLD.h + 90) car.y = -90;
        if (car.y < -90) car.y = WORLD.h + 90;
      }
      car.speed = car.cruise;
      if (!player.car && player.hitCd <= 0 && dist(car.x, car.y, player.x, player.y) < 24) {
        player.hitCd = 1.3;
        damagePlayer(16, "traffic");
        player.x += Math.cos(car.angle) * 24;
        player.y += Math.sin(car.angle) * 24;
      }
    }
  }

  function respawnPed(ped) {
    const p = getPlayerPoint();
    for (let i = 0; i < 24; i++) {
      const s = randomSidewalkPoint();
      if (dist(s.x, s.y, p.x, p.y) > 280) {
        ped.x = s.x;
        ped.y = s.y;
        ped.angle = rnd(0, TAU);
        ped.down = 0;
        ped.vx = 0;
        ped.vy = 0;
        ped.panic = 0;
        return;
      }
    }
    ped.x = randomSidewalkPoint().x;
    ped.y = randomSidewalkPoint().y;
    ped.down = 0;
  }

  function updatePeds(dt) {
    for (const ped of peds) {
      if (ped.down > 0) {
        ped.down -= dt;
        ped.x += ped.vx * dt;
        ped.y += ped.vy * dt;
        ped.vx *= 1 - 3.2 * dt;
        ped.vy *= 1 - 3.2 * dt;
        if (ped.down <= 0) respawnPed(ped);
        continue;
      }
      if (ped.panic > 0) ped.panic -= dt;
      ped.timer -= dt;
      if (ped.timer <= 0) {
        ped.timer = rnd(1.6, 5);
        ped.angle += rnd(-0.9, 0.9);
      }
      const speed = ped.panic > 0 ? 92 : ped.speed;
      const nx = ped.x + Math.cos(ped.angle) * speed * dt;
      const ny = ped.y + Math.sin(ped.angle) * speed * dt;
      if (circleBlocked(nx, ny, 10)) {
        ped.angle += Math.PI * rnd(0.55, 0.9);
      } else {
        ped.x = nx;
        ped.y = ny;
      }
      ped.phase += speed * dt * 0.18;
    }
  }

  function updatePickups(dt, collect) {
    const p = getPlayerPoint();
    for (const item of pickups) {
      item.phase += dt;
      if (!item.active) {
        item.respawn -= dt;
        if (item.respawn <= 0) item.active = true;
        continue;
      }
      if (!collect) continue;
      if (dist(p.x, p.y, item.x, item.y) > 36) continue;
      if (item.type === "health" && player.health >= 100) continue;
      if (item.type === "armor" && player.armor >= 100) continue;
      item.active = false;
      item.respawn = rnd(65, 105);
      Sound.pickup();
      game.shake = Math.max(game.shake, 1.5);
      if (item.type === "cash") {
        game.cash += item.value;
        addFloater(item.x, item.y - 18, "+" + money(item.value), "#42d392", 16);
        updateBest();
      } else if (item.type === "health") {
        player.health = clamp(player.health + 38, 0, 100);
        addFloater(item.x, item.y - 18, "+38 HP", "#ff6b8a", 16);
      } else {
        player.armor = clamp(player.armor + 50, 0, 100);
        addFloater(item.x, item.y - 18, "+50 ARMOR", "#56e8ff", 16);
      }
      spawnParticles(item.x, item.y, 8, [item.type === "cash" ? "#42d392" : item.type === "health" ? "#ff5a7a" : "#56e8ff"], 90, 0.5, 2, true);
    }
  }

  /* --------------------------------------------------------------------------
     Police
     -------------------------------------------------------------------------- */
  function spawnCop() {
    const p = getPlayerPoint();
    const pt = roadPointAway(p.x, p.y, 700, 1500);
    const car = makeCar(pt.x, pt.y, Math.atan2(p.y - pt.y, p.x - pt.x), "police", "#f4f1ea", "cop");
    car.health = 160;
    car.alpha = 1;
    car.path = null;
    car.pathIdx = 1;
    car.repath = 0;
    car.stuck = 0;
    car.shootCd = rnd(1.2, 2.2);
    cars.push(car);
    game.copTimer = 2.4;
    Sound.siren();
  }

  function copFire(car) {
    const p = getPlayerPoint();
    const a = Math.atan2(p.y - car.y, p.x - car.x) + rnd(-0.09, 0.09);
    bullets.push({
      x: car.x + Math.cos(a) * 28,
      y: car.y + Math.sin(a) * 28,
      vx: Math.cos(a) * 1050,
      vy: Math.sin(a) * 1050,
      life: 1.05,
      owner: "cop",
      damage: 8,
    });
    spawnParticles(car.x + Math.cos(a) * 28, car.y + Math.sin(a) * 28, 4, ["#fff3b0", "#ffd166"], 80, 0.16, 2, true);
    Sound.shot(0.34);
  }

  function updateCops(dt) {
    const p = getPlayerPoint();
    let active = 0;
    for (const c of cars) if (c.mode === "cop") active++;

    if (game.wanted > 0) {
      game.copTimer -= dt;
      if (active < Math.min(game.wanted, 5) && game.copTimer <= 0) spawnCop();
    } else {
      game.copTimer = 0;
    }

    game.sirenTimer -= dt;
    if (game.wanted > 0 && game.sirenTimer <= 0) {
      let near = false;
      for (const c of cars) {
        if (c.mode === "cop" && dist(c.x, c.y, p.x, p.y) < 900) { near = true; break; }
      }
      if (near) { Sound.siren(); game.sirenTimer = 2.7; }
    }

    for (let i = cars.length - 1; i >= 0; i--) {
      const car = cars[i];
      if (car.mode !== "cop") continue;

      if (game.wanted === 0) {
        car.alpha -= dt * 0.45;
        car.speed = 0;
        if (car.alpha <= 0) cars.splice(i, 1);
        continue;
      }
      car.alpha = 1;
      const target = player.car || player;
      const d = dist(car.x, car.y, target.x, target.y);

      let tx = target.x, ty = target.y;
      const close = d < 480 && lineOfSight(car.x, car.y, target.x, target.y);
      if (!close) {
        car.aiTimer -= dt;
        if (car.aiTimer <= 0) {
          car.aiTimer = 1.25;
          const from = nearestNodeIndex(car.x, car.y);
          const to = nearestNodeIndex(target.x, target.y);
          car.path = findPath(from, to);
          car.pathIdx = 1;
        }
        if (car.path && car.pathIdx < car.path.length) {
          const node = nodes[car.path[car.pathIdx]];
          if (dist(car.x, car.y, node.x, node.y) < 78) {
            car.pathIdx++;
          } else {
            tx = node.x;
            ty = node.y;
          }
        }
      }

      const desired = Math.atan2(ty - car.y, tx - car.x);
      const diff = angleDiff(desired, car.angle);
      let steer = clamp(diff * 1.8, -1, 1);
      let wantSpeed = 350;
      if (Math.abs(diff) > 1.15) wantSpeed = 135;
      if (d < 105) wantSpeed = player.car ? 200 : 0;
      let throttle = car.speed < wantSpeed ? 1 : -0.8;
      if (wantSpeed === 0) throttle = car.speed > 8 ? -0.9 : 0;
      stepCar(car, throttle, steer, false, dt);
      collideCarWorld(car);

      if (Math.abs(car.speed) < 14 && throttle > 0.2) {
        car.stuck += dt;
        if (car.stuck > 1.25) {
          car.angle += rnd(-1.1, 1.1);
          car.speed = -105;
          car.stuck = 0;
        }
      } else {
        car.stuck = 0;
      }

      car.shootCd -= dt;
      if (car.shootCd <= 0 && d < 450 && lineOfSight(car.x, car.y, target.x, target.y)) {
        car.shootCd = rnd(1.25, 2.2);
        copFire(car);
      }

      if (!player.car && d < 30 && Math.abs(car.speed) > 70 && player.hitCd <= 0) {
        player.hitCd = 1.2;
        damagePlayer(22, "cop");
        player.x += Math.cos(car.angle) * 30;
        player.y += Math.sin(car.angle) * 30;
        game.shake = Math.max(game.shake, 8);
      }
    }
  }

  function updateWanted(dt) {
    game.wantedFlash = Math.max(0, game.wantedFlash - dt);
    if (game.wanted <= 0) return;
    let seen = false;
    const p = getPlayerPoint();
    for (const c of cars) {
      if (c.mode === "cop" && dist(c.x, c.y, p.x, p.y) < 880) { seen = true; break; }
    }
    if (seen) {
      game.evade = 0;
    } else {
      game.evade += dt;
      if (game.evade >= 18) {
        game.evade = 0;
        addWanted(-1);
        if (game.wanted === 0) {
          showToast("YOU'RE CLEAN", "THE HEAT IS OFF. KEEP IT THAT WAY.", "#42d392", 3);
        } else {
          showToast("HEAT DROPPED", `WANTED LEVEL ${game.wanted}`, "#ffd166", 2.2);
        }
      }
    }
  }

  /* --------------------------------------------------------------------------
     Bullets, particles, clock, wasted
     -------------------------------------------------------------------------- */
  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let dead = b.life <= 0 || b.x < 0 || b.y < 0 || b.x > WORLD.w || b.y > WORLD.h;
      if (!dead && pointInBuilding(b.x, b.y)) {
        spawnParticles(b.x, b.y, 4, ["#fff3b0", "#ffd166"], 70, 0.3, 1.8, true);
        dead = true;
      }
      if (!dead && b.owner === "player") {
        for (const ped of peds) {
          if (ped.down > 0) continue;
          if (dist(b.x, b.y, ped.x, ped.y) < 17) {
            downPed(ped, "shot");
            dead = true;
            break;
          }
        }
        if (!dead) {
          for (const car of cars) {
            if (car === player.car || car.mode === "wreck") continue;
            if (dist(b.x, b.y, car.x, car.y) < Math.max(car.w, car.h) * 0.42) {
              damageCar(car, b.damage);
              if (car.mode === "cop") addWanted(1);
              spawnParticles(b.x, b.y, 7, ["#fff3b0", "#ff8a3d", "#f4f1ea"], 120, 0.3, 2.4, true);
              game.shake = Math.max(game.shake, 2);
              dead = true;
              break;
            }
          }
        }
      } else if (!dead && b.owner === "cop") {
        if (player.car && dist(b.x, b.y, player.car.x, player.car.y) < 25) {
          damageCar(player.car, b.damage);
          spawnParticles(b.x, b.y, 5, ["#fff3b0", "#ff8a3d"], 90, 0.3, 2, true);
          game.shake = Math.max(game.shake, 3.5);
          dead = true;
        } else if (!player.car && dist(b.x, b.y, player.x, player.y) < 17) {
          damagePlayer(b.damage, "cop");
          spawnParticles(b.x, b.y, 5, ["#a3112b", "#ff2e88"], 90, 0.4, 2.2);
          dead = true;
        }
      }
      if (dead) bullets.splice(i, 1);
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - p.drag * dt;
      p.vy *= 1 - p.drag * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 26 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.life -= dt;
      e.r = lerp(e.r, e.maxR, 1 - Math.exp(-4 * dt));
      if (e.life <= 0) effects.splice(i, 1);
    }
    for (let i = decals.length - 1; i >= 0; i--) {
      decals[i].life -= dt;
      if (decals[i].life <= 0) decals.splice(i, 1);
    }
    if (game.toast) {
      game.toast.life -= dt;
      if (game.toast.life <= 0) game.toast = null;
    }
  }

  function updateClock(dt) {
    game.clock = (game.clock + dt * (24 / 600)) % 24;
    game.night = (1 + Math.cos((game.clock / 24) * TAU)) / 2;
    game.warm = clamp(1 - Math.abs(game.clock - 18.2) / 2.1, 0, 1);
  }

  function wastePlayer() {
    if (game.mode !== "playing") return;
    game.mode = "wasted";
    game.wastedTimer = 4;
    game.lastLost = Math.min(game.cash, Math.round(game.cash * 0.1));
    game.cash -= game.lastLost;
    game.wanted = 0;
    game.evade = 0;
    if (player.car) {
      player.car.mode = "parked";
      player.car.speed = 0;
    }
    player.car = null;
    player.health = 0;
    input.shooting = false;
    input.touchFire = false;
    releaseJoystick();
    keysClear();
    Sound.stopEngine();
    Sound.setMusic(false);
    Sound.wasted();
    game.shake = 12;
    game.flash = 0.4;
    game.flashColor = "180,10,30";
    document.body.classList.add("wasted");
    if (mission.state === "active") {
      mission.state = "cooldown";
      mission.cooldown = 3;
      mission.marker = null;
      mission.drop = null;
      mission.stay = 0;
    }
  }

  function respawnPlayer() {
    player.x = 940;
    player.y = 985;
    player.angle = -Math.PI / 2;
    player.aim = -Math.PI / 2;
    player.health = 100;
    player.armor = 0;
    player.hitCd = 1.5;
    player.car = null;
    game.wanted = 0;
    game.evade = 0;
    game.copTimer = 0;
    for (let i = cars.length - 1; i >= 0; i--) {
      if (cars[i].mode === "cop") cars.splice(i, 1);
    }
    resetMission();
    game.mode = "playing";
    game.wastedTimer = 0;
    document.body.classList.remove("wasted");
    camera.x = player.x;
    camera.y = player.y;
    Sound.setMusic(!game.muted);
    showToast("BACK ON THE STREET", "ST. MARCO MEDICAL PATCHED YOU UP", "#56e8ff", 3);
    refreshBest();
  }

  function updateWasted(dt) {
    game.wastedTimer -= dt;
    game.shake *= Math.exp(-3 * dt);
    if (game.wastedTimer <= 0) respawnPlayer();
  }

  /* --------------------------------------------------------------------------
     Camera
     -------------------------------------------------------------------------- */
  function getZoom() {
    return clamp(Math.min(W / 1150, H / 780), 0.62, 1.16);
  }

  function clampCamera() {
    const hw = W / (2 * camera.zoom);
    const hh = H / (2 * camera.zoom);
    camera.x = WORLD.w > hw * 2 ? clamp(camera.x, hw, WORLD.w - hw) : WORLD.w / 2;
    camera.y = WORLD.h > hh * 2 ? clamp(camera.y, hh, WORLD.h - hh) : WORLD.h / 2;
  }

  function updateCamera(dt) {
    if (game.mode === "menu") {
      camera.zoom = lerp(camera.zoom, 0.82, 1 - Math.exp(-2 * dt));
      camera.x = 2580 + Math.sin(game.t * 0.055) * 430;
      camera.y = 1430 + Math.cos(game.t * 0.042) * 250;
      clampCamera();
      return;
    }
    const zoom = getZoom();
    camera.zoom = lerp(camera.zoom, zoom, 1 - Math.exp(-2.4 * dt));
    const focus = player.car || player;
    let tx = focus.x, ty = focus.y;
    if (player.car) {
      tx += Math.cos(player.car.angle) * clamp(player.car.speed * 0.22, -70, 90);
      ty += Math.sin(player.car.angle) * clamp(player.car.speed * 0.22, -70, 90);
    } else if (input.mouseInside) {
      tx += clamp((input.mouse.x - W / 2) / camera.zoom * 0.14, -55, 55);
      ty += clamp((input.mouse.y - H / 2) / camera.zoom * 0.14, -55, 55);
    }
    const k = 1 - Math.exp(-6.2 * dt);
    camera.x = lerp(camera.x, tx, k);
    camera.y = lerp(camera.y, ty, k);
    clampCamera();
  }

  function worldToScreen(x, y) {
    return {
      x: (x - camera.x) * camera.zoom + W / 2,
      y: (y - camera.y) * camera.zoom + H / 2,
    };
  }

  /* --------------------------------------------------------------------------
     Game state transitions
     -------------------------------------------------------------------------- */
  function startGame() {
    if (game.mode === "playing") return;
    Sound.init();
    Sound.setMuted(game.muted);
    Sound.setMusic(!game.muted);
    game.mode = "playing";
    const wasStarted = game.started;
    game.started = true;
    introScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    document.body.classList.add("playing");
    document.body.classList.remove("paused", "wasted");
    const p = player.car || player;
    camera.x = p.x;
    camera.y = p.y;
    camera.zoom = getZoom();
    input.mouse.x = W / 2 + 90;
    input.mouse.y = H / 2 - 60;
    input.mouseInside = true;
    if (!wasStarted) {
      showToast("WELCOME TO VICE HORIZON", "FIND A RIDE · PRESS F · TAKE A JOB WITH E", "#ffd166", 4);
      game.startedCar = false;
    }
    updateBest();
    refreshBest();
  }

  function pauseGame() {
    if (game.mode !== "playing") return;
    game.mode = "paused";
    pauseScreen.classList.remove("hidden");
    document.body.classList.add("paused");
    keysClear();
    input.shooting = false;
    input.touchFire = false;
    releaseJoystick();
    Sound.stopEngine();
    Sound.setMusic(false);
  }

  function resumeGame() {
    if (game.mode !== "paused") return;
    game.mode = "playing";
    pauseScreen.classList.add("hidden");
    document.body.classList.remove("paused");
    Sound.setMusic(!game.muted);
    camera.zoom = getZoom();
  }

  function quitGame() {
    game.mode = "menu";
    document.body.classList.remove("playing", "paused", "wasted");
    pauseScreen.classList.add("hidden");
    introScreen.classList.remove("hidden");
    keysClear();
    input.shooting = false;
    input.touchFire = false;
    releaseJoystick();
    Sound.stopEngine();
    Sound.setMusic(false);
    saveBest();
    refreshBest();
    camera.zoom = 0.92;
  }

  function keysClear() {
    for (const k in keys) keys[k] = false;
  }

  /* --------------------------------------------------------------------------
     Rendering helpers
     -------------------------------------------------------------------------- */
  function rr(x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fillRound(x, y, w, h, r, color) {
    ctx.fillStyle = color;
    rr(x, y, w, h, r);
    ctx.fill();
  }

  function strokeRound(x, y, w, h, r, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    rr(x, y, w, h, r);
    ctx.stroke();
  }

  function drawText(str, x, y, size, color, opts = {}) {
    const { align = "left", weight = 500, display = false, alpha = 1, glow = 0, baseline = "alphabetic" } = opts;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.font = `${weight} ${size}px ${display ? '"Bebas Neue", Impact, sans-serif' : '"Chakra Petch", sans-serif'}`;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function drawBar(x, y, w, h, pct, color) {
    fillRound(x, y, w, h, h / 2, "rgba(255,255,255,0.12)");
    const fw = clamp(pct, 0, 1) * w;
    if (fw > 1) fillRound(x, y, fw, h, h / 2, color);
  }

  function panel(x, y, w, h, fill = "rgba(6,6,12,0.55)", border = "rgba(247,241,232,0.09)", r = 3) {
    fillRound(x, y, w, h, r, fill);
    if (border) strokeRound(x, y, w, h, r, border, 1);
  }

  const glowCache = new Map();
  function getGlowSprite(rgb) {
    const key = rgb.join(",");
    if (glowCache.has(key)) return glowCache.get(key);
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, `rgba(${key},0.85)`);
    grad.addColorStop(0.35, `rgba(${key},0.28)`);
    grad.addColorStop(1, `rgba(${key},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    glowCache.set(key, c);
    return c;
  }

  function drawGlow(rgb, x, y, size, alpha) {
    if (alpha <= 0.003) return;
    const sprite = getGlowSprite(rgb);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
  }

  function starPath(cx, cy, outer, inner, rot = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = rot + (i * Math.PI) / 5;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /* --------------------------------------------------------------------------
     World rendering
     -------------------------------------------------------------------------- */
  function drawWater(view, time) {
    if (view.x + view.w < WATER_X - 80) return;
    ctx.fillStyle = "#081c29";
    ctx.fillRect(WATER_X, 0, WORLD.w - WATER_X, WORLD.h);
    ctx.strokeStyle = "rgba(91,194,212,0.2)";
    ctx.lineWidth = 1.4;
    const startY = Math.floor(view.y / 38) * 38;
    for (let y = startY; y < view.y + view.h + 40; y += 38) {
      ctx.beginPath();
      for (let x = WATER_X + 16; x <= WORLD.w + 40; x += 42) {
        const yy = y + Math.sin(x * 0.021 + time * 1.4 + y * 0.03) * 4;
        if (x === WATER_X + 16) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let y = Math.floor(view.y / 34) * 34; y < view.y + view.h + 34; y += 34) {
      const x = WATER_X + Math.sin(y * 0.051 + time * 1.6) * 5;
      if (y === Math.floor(view.y / 34) * 34) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(86,232,255,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = Math.floor(view.y / 34) * 34; y < view.y + view.h + 34; y += 34) {
      const x = WATER_X + 7 + Math.sin(y * 0.051 + time * 1.6) * 5;
      if (y === Math.floor(view.y / 34) * 34) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawBeach(view, time) {
    // East beach
    if (view.x + view.w > SAND_X && view.x < WATER_X) {
      ctx.fillStyle = "#b39468";
      ctx.fillRect(SAND_X, 0, WATER_X - SAND_X, WORLD.h);
      ctx.fillStyle = "rgba(255,235,190,0.07)";
      for (let y = 40; y < WORLD.h; y += 80) {
        ctx.fillRect(SAND_X + 40, y, WATER_X - SAND_X - 80, 2);
      }
      ctx.fillStyle = "#4c4757";
      ctx.fillRect(SAND_X + 8, 0, 40, WORLD.h);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(SAND_X + 8, 0, 2, WORLD.h);
    }
    // South promenade / beach park
    if (view.y + view.h > 2275) {
      ctx.fillStyle = "#9c8259";
      ctx.fillRect(0, 2275, SAND_X, WORLD.h - 2275);
      ctx.fillStyle = "#474254";
      ctx.fillRect(0, 2296, SAND_X, 54);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(0, 2296, SAND_X, 2);
      ctx.fillRect(0, 2348, SAND_X, 2);
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 2;
      ctx.setLineDash([18, 22]);
      ctx.beginPath();
      ctx.moveTo(0, 2323);
      ctx.lineTo(SAND_X, 2323);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(63,140,118,0.28)";
      for (let x = 80; x < SAND_X; x += 300) {
        ctx.beginPath();
        ctx.arc(x, 2550, 90, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawSidewalks(view) {
    for (const b of blocks) {
      if (b.x + b.w < view.x || b.x > view.x + view.w || b.y + b.h < view.y || b.y > view.y + view.h) continue;
      ctx.fillStyle = "#2b2939";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = "rgba(255,255,255,0.055)";
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      ctx.strokeStyle = "rgba(255,255,255,0.028)";
      ctx.beginPath();
      for (let x = b.x + 54; x < b.x + b.w; x += 54) {
        ctx.moveTo(x, b.y + 4);
        ctx.lineTo(x, b.y + b.h - 4);
      }
      for (let y = b.y + 54; y < b.y + b.h; y += 54) {
        ctx.moveTo(b.x + 4, y);
        ctx.lineTo(b.x + b.w - 4, y);
      }
      ctx.stroke();
    }
    for (const p of parks) {
      if (p.x + p.w < view.x || p.x > view.x + view.w || p.y + p.h < view.y || p.y > view.y + view.h) continue;
      ctx.fillStyle = "#1d4437";
      rr(p.x, p.y, p.w, p.h, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(110,210,170,0.12)";
      ctx.lineWidth = 1.5;
      rr(p.x + 6, p.y + 6, p.w - 12, p.h - 12, 3);
      ctx.stroke();
      ctx.strokeStyle = "rgba(180,220,190,0.1)";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(p.x + p.w * 0.5, p.y + 10);
      ctx.lineTo(p.x + p.w * 0.5, p.y + p.h - 10);
      ctx.stroke();
    }
  }

  function drawRoads(view, night) {
    const asphalt = "#1a1924";
    for (const x of roadXs) {
      if (x + ROAD_W / 2 < view.x || x - ROAD_W / 2 > view.x + view.w) continue;
      ctx.fillStyle = asphalt;
      ctx.fillRect(x - ROAD_W / 2, 0, ROAD_W, WORLD.h);
      ctx.fillStyle = "rgba(255,255,255,0.075)";
      ctx.fillRect(x - ROAD_W / 2 + 8, 0, 2, WORLD.h);
      ctx.fillRect(x + ROAD_W / 2 - 10, 0, 2, WORLD.h);
    }
    for (const y of roadYs) {
      if (y + ROAD_W / 2 < view.y || y - ROAD_W / 2 > view.y + view.h) continue;
      ctx.fillStyle = asphalt;
      ctx.fillRect(0, y - ROAD_W / 2, WORLD.w, ROAD_W);
      ctx.fillStyle = "rgba(255,255,255,0.075)";
      ctx.fillRect(0, y - ROAD_W / 2 + 8, WORLD.w, 2);
      ctx.fillRect(0, y + ROAD_W / 2 - 10, WORLD.w, 2);
    }
    // Center dashes, broken at intersections
    ctx.strokeStyle = night > 0.45 ? "rgba(255,209,102,0.6)" : "rgba(255,209,102,0.4)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([24, 26]);
    for (const x of roadXs) {
      if (x < view.x - 20 || x > view.x + view.w + 20) continue;
      for (let j = -1; j < roadYs.length; j++) {
        const y1 = j < 0 ? 0 : roadYs[j] + ROAD_W / 2 + 8;
        const y2 = j >= roadYs.length - 1 ? WORLD.h : roadYs[j + 1] - ROAD_W / 2 - 8;
        if (y2 <= y1) continue;
        if (y2 < view.y || y1 > view.y + view.h) continue;
        ctx.beginPath();
        ctx.moveTo(x, y1);
        ctx.lineTo(x, y2);
        ctx.stroke();
      }
    }
    for (const y of roadYs) {
      if (y < view.y - 20 || y > view.y + view.h + 20) continue;
      for (let i = -1; i < roadXs.length; i++) {
        const x1 = i < 0 ? 0 : roadXs[i] + ROAD_W / 2 + 8;
        const x2 = i >= roadXs.length - 1 ? WORLD.w : roadXs[i + 1] - ROAD_W / 2 - 8;
        if (x2 <= x1) continue;
        if (x2 < view.x || x1 > view.x + view.w) continue;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // Crosswalks
    for (const rx of roadXs) {
      for (const ry of roadYs) {
        if (rx + 130 < view.x || rx - 130 > view.x + view.w || ry + 130 < view.y || ry - 130 > view.y + view.h) continue;
        const half = ROAD_W / 2;
        ctx.fillStyle = "rgba(235,235,245,0.13)";
        for (let s = rx - half + 14; s < rx + half - 14; s += 19) {
          ctx.fillRect(s, ry - half - 22, 10, 15);
          ctx.fillRect(s, ry + half + 7, 10, 15);
        }
        for (let s = ry - half + 14; s < ry + half - 14; s += 19) {
          ctx.fillRect(rx - half - 22, s, 15, 10);
          ctx.fillRect(rx + half + 7, s, 15, 10);
        }
      }
    }
  }

  function drawBuilding(b, night) {
    // long shadow
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    rr(b.x + 11, b.y + 15, b.w, b.h, 5);
    ctx.fill();
    // body
    ctx.fillStyle = b.base;
    rr(b.x, b.y, b.w, b.h, 4);
    ctx.fill();
    // roof
    ctx.fillStyle = b.roof;
    rr(b.x + 6, b.y + 6, b.w - 12, b.h - 12, 3);
    ctx.fill();
    // roof grid
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = b.x + 24; x < b.x + b.w - 12; x += 38) {
      ctx.moveTo(x, b.y + 10);
      ctx.lineTo(x, b.y + b.h - 10);
    }
    for (let y = b.y + 24; y < b.y + b.h - 12; y += 38) {
      ctx.moveTo(b.x + 10, y);
      ctx.lineTo(b.x + b.w - 10, y);
    }
    ctx.stroke();

    // Roof edge highlight
    ctx.strokeStyle = "rgba(255,255,255,0.085)";
    ctx.lineWidth = 1;
    rr(b.x + 6.5, b.y + 6.5, b.w - 13, b.h - 13, 3);
    ctx.stroke();

    // Windows around the perimeter, lit at night
    ctx.save();
    const winWarm = `rgba(255,214,148,${0.10 + night * 0.82})`;
    for (let x = b.x + 16; x < b.x + b.w - 16; x += 20) {
      if (hash01(b.id * 31 + x * 0.7) > 0.32) {
        ctx.fillStyle = hash01(b.id * 53 + x * 0.3) > 0.82 ? b.accent : winWarm;
        ctx.globalAlpha = 0.55 + night * 0.45;
        ctx.fillRect(x, b.y + 2, 8, 4);
        ctx.fillRect(x, b.y + b.h - 6, 8, 4);
      }
    }
    for (let y = b.y + 16; y < b.y + b.h - 16; y += 20) {
      if (hash01(b.id * 37 + y * 0.7) > 0.32) {
        ctx.fillStyle = hash01(b.id * 59 + y * 0.3) > 0.82 ? b.accent : winWarm;
        ctx.globalAlpha = 0.55 + night * 0.45;
        ctx.fillRect(b.x + 2, y, 4, 8);
        ctx.fillRect(b.x + b.w - 6, y, 4, 8);
      }
    }
    ctx.restore();

    // Neon strips / storefront trim
    if (b.neon) {
      ctx.save();
      ctx.globalAlpha = 0.45 + night * 0.5;
      ctx.fillStyle = b.accent;
      const side = b.id % 4;
      if (side === 0) ctx.fillRect(b.x + 12, b.y + 5, b.w - 24, 3);
      else if (side === 1) ctx.fillRect(b.x + b.w - 9, b.y + 12, 3, b.h - 24);
      else if (side === 2) ctx.fillRect(b.x + 12, b.y + b.h - 8, b.w - 24, 3);
      else ctx.fillRect(b.x + 6, b.y + 12, 3, b.h - 24);
      ctx.fillRect(b.x + b.w * 0.24, b.y + 11, b.w * 0.52, 2.5);
      ctx.globalAlpha = 0.22 + night * 0.35;
      ctx.fillStyle = "#f4f1ea";
      ctx.fillRect(b.x + 10, b.y + b.h - 9, b.w - 20, 1.5);
      ctx.restore();
    }

    // Rooftop units
    for (let k = 0; k < 2; k++) {
      const px = b.x + 22 + hash01(b.id * 17 + k * 4) * Math.max(20, b.w - 64);
      const py = b.y + 22 + hash01(b.id * 23 + k * 5) * Math.max(20, b.h - 64);
      ctx.fillStyle = "rgba(6,8,14,0.42)";
      ctx.fillRect(px + 2, py + 3, 16, 11);
      ctx.fillStyle = "#596074";
      ctx.fillRect(px, py, 16, 9);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(px, py, 16, 2);
    }

    // Helipad on some big roofs
    if (b.wide && hash01(b.id * 71) > 0.58) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      ctx.strokeStyle = "rgba(247,241,232,0.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(b.w, b.h) * 0.22, 0, TAU);
      ctx.stroke();
      drawText("H", cx, cy, Math.min(b.w, b.h) * 0.24, "rgba(247,241,232,0.22)", { align: "center", display: true, baseline: "middle" });
    }
  }

  function drawBuildings(view, night) {
    for (const b of buildings) {
      if (b.x + b.w + 30 < view.x || b.x - 30 > view.x + view.w || b.y + b.h + 30 < view.y || b.y - 30 > view.y + view.h) continue;
      drawBuilding(b, night);
    }
  }

  function drawPalm(p, time) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(4, 5, 16 * p.s, 7 * p.s, 0, 0, TAU);
    ctx.fill();
    const sway = Math.sin(time * 0.9 + p.x * 0.02) * 0.12;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + sway;
      const len = (16 + (i % 2) * 5) * p.s;
      ctx.strokeStyle = i % 2 === 0 ? "#1e6d52" : "#2f946d";
      ctx.lineWidth = 2.2 * p.s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a) * len * 0.55, Math.sin(a) * len * 0.55, Math.cos(a + 0.2) * len, Math.sin(a + 0.2) * len);
      ctx.stroke();
    }
    ctx.fillStyle = "#4a3420";
    ctx.beginPath();
    ctx.arc(0, 0, 4.2 * p.s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#78522d";
    ctx.beginPath();
    ctx.arc(-1, -1, 2.2 * p.s, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawLampPole(l, time) {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(l.x + 5, l.y + 6, 9, 4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#5e6272";
    ctx.beginPath();
    ctx.arc(l.x, l.y, 3.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#5e6272";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(l.x + 9, l.y - 4);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,216,150,0.9)";
    ctx.beginPath();
    ctx.arc(l.x + 9, l.y - 4, 2, 0, TAU);
    ctx.fill();
  }

  function drawUmbrella(p, time) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(5, 7, 22, 12, 0, 0, TAU);
    ctx.fill();
    // towel
    ctx.rotate(0.5);
    ctx.fillStyle = p.towel;
    ctx.fillRect(20, -6, 32, 14);
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.fillRect(24, -6, 3, 14);
    ctx.fillRect(34, -6, 3, 14);
    ctx.rotate(-0.5);
    const r = 17;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? p.color : "rgba(245,240,230,0.92)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, (i / 8) * TAU, ((i + 1) / 8) * TAU);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#3a2f28";
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawProps(view, time) {
    for (const p of palms) {
      if (p.x < view.x - 30 || p.x > view.x + view.w + 30 || p.y < view.y - 30 || p.y > view.y + view.h + 30) continue;
      drawPalm(p, time);
    }
    for (const u of beachProps) {
      if (u.x < view.x - 40 || u.x > view.x + view.w + 40 || u.y < view.y - 40 || u.y > view.y + view.h + 40) continue;
      drawUmbrella(u, time);
    }
    for (const l of lamps) {
      if (l.x < view.x - 20 || l.x > view.x + view.w + 20 || l.y < view.y - 20 || l.y > view.y + view.h + 20) continue;
      drawLampPole(l, time);
    }
  }

  function drawDecals(view) {
    for (const d of decals) {
      if (d.x < view.x || d.x > view.x + view.w || d.y < view.y || d.y > view.y + view.h) continue;
      const a = (d.life / d.max) * 0.7;
      ctx.fillStyle = d.color;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r, d.r * 0.65, 0.3, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawWorld(view, night, time) {
    ctx.fillStyle = "#0d0c15";
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    drawWater(view, time);
    drawBeach(view, time);
    drawSidewalks(view);
    drawRoads(view, night);
    drawDecals(view);
    drawBuildings(view, night);
    drawProps(view, time);
  }

  /* --------------------------------------------------------------------------
     Entity rendering
     -------------------------------------------------------------------------- */
  function drawPickups(view, time) {
    for (const item of pickups) {
      if (!item.active) continue;
      if (item.x < view.x - 40 || item.x > view.x + view.w + 40 || item.y < view.y - 40 || item.y > view.y + view.h + 40) continue;
      const bob = Math.sin(time * 2.4 + item.phase) * 4;
      const color = item.type === "cash" ? "#42d392" : item.type === "health" ? "#ff5a7a" : "#56e8ff";
      const rgb = item.type === "cash" ? GLOW.green : item.type === "health" ? GLOW.red : GLOW.cyan;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawGlow(rgb, item.x, item.y + bob, 46, 0.18);
      ctx.restore();
      ctx.save();
      ctx.translate(item.x, item.y + bob);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
      drawText(item.type === "cash" ? "$" : item.type === "health" ? "+" : "◇", item.x, item.y + bob + 4, 12, "#08060d", { align: "center", weight: 700, baseline: "middle" });
    }
  }

  function drawBeacon(x, y, color, time, progress = 0) {
    const pulse = 1 + Math.sin(time * 3) * 0.08;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawGlow(color === "gold" ? GLOW.gold : GLOW.cyan, x, y, 150, 0.22);
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color === "gold" ? "rgba(255,209,102,0.5)" : "rgba(86,232,255,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 48 * pulse, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = color === "gold" ? "rgba(255,209,102,0.2)" : "rgba(86,232,255,0.2)";
    ctx.beginPath();
    ctx.arc(0, 0, 62 * pulse, 0, TAU);
    ctx.stroke();
    if (progress > 0) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 54, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(progress, 0, 1));
      ctx.stroke();
    }
    ctx.rotate(time * 1.2);
    ctx.fillStyle = color === "gold" ? "#ffd166" : "#56e8ff";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 16;
    ctx.fillRect(-10, -10, 20, 20);
    ctx.rotate(-time * 1.2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#081018";
    ctx.font = '700 12px "Chakra Petch", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(color === "gold" ? "◈" : "$", 0, 1);
    ctx.restore();
    if (dist(camera.x, camera.y, x, y) < 420) {
      drawText(color === "gold" ? "DROP" : "COURIER JOB", x, y - 68, 10, color === "gold" ? "rgba(255,209,102,0.85)" : "rgba(86,232,255,0.85)", { align: "center", weight: 600 });
    }
  }

  function drawBeacons(time) {
    if (mission.state === "idle" && mission.marker) {
      drawBeacon(mission.marker.x, mission.marker.y, "cyan", time, 0);
    }
    if (mission.state === "active" && mission.drop) {
      drawBeacon(mission.drop.x, mission.drop.y, "gold", time, mission.stay / 1.3);
    }
  }

  function drawCar(car, time, night) {
    if (car.alpha <= 0) return;
    const w = car.w, h = car.h;
    ctx.save();
    ctx.globalAlpha = car.alpha;
    ctx.translate(car.x, car.y);
    // shadow
    ctx.save();
    ctx.translate(5, 7);
    ctx.rotate(car.angle);
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    rr(-w / 2, -h / 2, w, h, 6);
    ctx.fill();
    ctx.restore();

    ctx.rotate(car.angle);
    if (car.mode === "wreck") {
      ctx.fillStyle = "rgba(18,18,24,0.95)";
      rr(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(255,120,40,0.4)";
      ctx.beginPath();
      ctx.arc(-w * 0.1, 0, 7, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    const isCop = car.type === "police";
    const body = isCop ? "#e9edf2" : car.color;
    // wheels
    ctx.fillStyle = "#0a0a0f";
    for (const wx of [-w * 0.3, w * 0.3]) {
      ctx.fillRect(wx - 5, -h / 2 - 2, 10, 4);
      ctx.fillRect(wx - 5, h / 2 - 2, 10, 4);
    }
    // body
    const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    grad.addColorStop(0, body);
    grad.addColorStop(1, isCop ? "#b9c0ca" : body);
    ctx.fillStyle = grad;
    rr(-w / 2, -h / 2, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // hood / trunk accents
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    rr(-w * 0.48, -h * 0.34, w * 0.18, h * 0.68, 3);
    ctx.fill();
    // cabin
    ctx.fillStyle = isCop ? "#1b1f28" : "rgba(8,12,20,0.82)";
    rr(-w * 0.18, -h * 0.32, w * 0.38, h * 0.64, 4);
    ctx.fill();
    // windshield
    ctx.fillStyle = "rgba(120,220,255,0.22)";
    rr(w * 0.11, -h * 0.24, w * 0.1, h * 0.48, 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    rr(-w * 0.22, -h * 0.25, w * 0.08, h * 0.5, 2);
    ctx.fill();
    if (isCop) {
      ctx.fillStyle = "#171b22";
      ctx.fillRect(-w * 0.06, -h / 2, w * 0.12, h);
      // light bar
      const flash = Math.sin(time * 14) > 0;
      ctx.fillStyle = flash ? "#ff3b4f" : "#3d6bff";
      ctx.fillRect(-2, -h * 0.2, w * 0.2, h * 0.16);
      ctx.fillStyle = flash ? "#3d6bff" : "#ff3b4f";
      ctx.fillRect(-2, h * 0.04, w * 0.2, h * 0.16);
    }
    // headlights / tail lights
    ctx.fillStyle = "#fff3c4";
    ctx.fillRect(w / 2 - 2, -h * 0.34, 2.5, h * 0.18);
    ctx.fillRect(w / 2 - 2, h * 0.16, 2.5, h * 0.18);
    ctx.fillStyle = "rgba(255,50,70,0.85)";
    ctx.fillRect(-w / 2, -h * 0.34, 2.5, h * 0.16);
    ctx.fillRect(-w / 2, h * 0.18, 2.5, h * 0.16);
    // hero stripe
    if (car.hero) {
      ctx.fillStyle = "rgba(86,232,255,0.7)";
      ctx.fillRect(-w * 0.5, -1.5, w, 3);
    }
    // damage smoke indicator
    if (car.health < car.maxHealth * 0.35) {
      ctx.fillStyle = "rgba(20,20,25,0.55)";
      ctx.beginPath();
      ctx.arc(-w * 0.25, -h * 0.2, 5 + Math.sin(time * 4) * 2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCars(view, time, night) {
    for (const car of cars) {
      if (car.x < view.x - 80 || car.x > view.x + view.w + 80 || car.y < view.y - 80 || car.y > view.y + view.h + 80) continue;
      drawCar(car, time, night);
    }
  }

  function drawPed(ped, time) {
    ctx.save();
    ctx.translate(ped.x, ped.y);
    if (ped.down > 0) {
      ctx.rotate(ped.angle + 1.2);
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(4, 4, 13, 7, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = ped.shirt;
      rr(-9, -5, 18, 10, 4);
      ctx.fill();
      ctx.fillStyle = ped.skin;
      ctx.beginPath();
      ctx.arc(10, 0, 4.5, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    const walk = Math.sin(ped.phase) * 2;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(2, 5, 9, 4, 0, 0, TAU);
    ctx.fill();
    ctx.rotate(ped.angle);
    ctx.strokeStyle = "#121019";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-1, -3); ctx.lineTo(-7 + walk, -4);
    ctx.moveTo(-1, 3); ctx.lineTo(-7 - walk, 4);
    ctx.stroke();
    ctx.fillStyle = ped.shirt;
    rr(-6, -6, 11, 12, 4);
    ctx.fill();
    ctx.fillStyle = ped.skin;
    ctx.beginPath();
    ctx.arc(4, 0, 4.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(10,8,16,0.75)";
    ctx.beginPath();
    ctx.arc(2.8, 0, 4.3, Math.PI * 0.9, Math.PI * 1.55);
    ctx.fill();
    ctx.restore();
  }

  function drawPeds(view) {
    const time = game.t;
    for (const ped of peds) {
      if (ped.x < view.x - 30 || ped.x > view.x + view.w + 30 || ped.y < view.y - 30 || ped.y > view.y + view.h + 30) continue;
      drawPed(ped, time);
    }
  }

  function drawPlayer(time) {
    if (player.car) return;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.scale(1.14, 1.14);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(3, 6, 11, 5, 0, 0, TAU);
    ctx.fill();
    ctx.rotate(player.angle);
    const walk = player.moving ? Math.sin(player.walkPhase) * 2.6 : 0;
    ctx.strokeStyle = "#14121c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-2, -3.5); ctx.lineTo(-9 + walk, -5);
    ctx.moveTo(-2, 3.5); ctx.lineTo(-9 - walk, 5);
    ctx.stroke();
    // jacket
    ctx.fillStyle = "#f4f1ea";
    rr(-7, -7, 14, 14, 5);
    ctx.fill();
    ctx.fillStyle = "rgba(255,46,136,0.85)";
    ctx.fillRect(-3, -7, 5, 14);
    // arms
    ctx.strokeStyle = "#d9a066";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(2, -4); ctx.lineTo(10, -3);
    ctx.moveTo(2, 4); ctx.lineTo(11, 4);
    ctx.stroke();
    // head
    ctx.fillStyle = "#d9a066";
    ctx.beginPath();
    ctx.arc(2, 0, 5.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#17121c";
    ctx.beginPath();
    ctx.arc(1, 0, 4.8, Math.PI * 0.86, Math.PI * 1.58);
    ctx.fill();
    // weapon
    ctx.fillStyle = "#22232b";
    ctx.fillRect(9, 2, 9, 3);
    ctx.fillStyle = "#5c6070";
    ctx.fillRect(14, 4.4, 4, 4);
    ctx.restore();
  }

  function drawBullets(view) {
    for (const b of bullets) {
      if (b.x < view.x || b.x > view.x + view.w || b.y < view.y || b.y > view.y + view.h) continue;
      const len = 0.014;
      ctx.strokeStyle = b.owner === "player" ? "rgba(255,244,180,0.95)" : "rgba(255,120,110,0.9)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * len, b.y - b.vy * len);
      ctx.stroke();
    }
  }

  function drawParticles(view) {
    ctx.save();
    for (const p of particles) {
      if (p.x < view.x || p.x > view.x + view.w || p.y < view.y || p.y > view.y + view.h) continue;
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = p.glow ? a : a * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.7), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    for (const e of effects) {
      const a = clamp(e.life / e.max, 0, 1);
      ctx.globalAlpha = a * 0.5;
      ctx.strokeStyle = `rgba(${e.color.join(",")},0.9)`;
      ctx.lineWidth = 3 * a + 1;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawFloaters(view) {
    for (const f of floaters) {
      if (f.x < view.x - 40 || f.x > view.x + view.w + 40 || f.y < view.y - 40 || f.y > view.y + view.h + 40) continue;
      const a = clamp(f.life / f.max, 0, 1);
      drawText(f.text, f.x, f.y, f.size, f.color, { align: "center", weight: 700, alpha: a, glow: 6 });
    }
  }

  /* --------------------------------------------------------------------------
     Night lighting
     -------------------------------------------------------------------------- */
  function drawLights(view, night, time) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of lamps) {
      if (l.x < view.x - 120 || l.x > view.x + view.w + 120 || l.y < view.y - 120 || l.y > view.y + view.h + 120) continue;
      drawGlow(GLOW.warm, l.x + 9, l.y - 4, 260, night * 0.34);
      drawGlow(GLOW.warm, l.x + 9, l.y - 4, 90, night * 0.5);
    }
    for (const b of buildings) {
      if (!b.neon) continue;
      if (b.x < view.x - 160 || b.x > view.x + view.w + 160 || b.y < view.y - 160 || b.y > view.y + view.h + 160) continue;
      const rgb = b.accent === "#ff2e88" ? GLOW.pink : b.accent === "#56e8ff" ? GLOW.cyan : b.accent === "#ffd166" ? GLOW.gold : b.accent === "#7b61ff" ? [123, 97, 255] : b.accent === "#ff9838" ? [255, 152, 56] : GLOW.green;
      drawGlow(rgb, b.x + b.w / 2, b.y + b.h - 8, 220, night * 0.22);
      drawGlow(rgb, b.x + b.w / 2, b.y + 8, 140, night * 0.14);
    }
    for (const car of cars) {
      if (car.mode === "wreck" || car.alpha <= 0.2) continue;
      if (car.x < view.x - 180 || car.x > view.x + view.w + 180 || car.y < view.y - 180 || car.y > view.y + view.h + 180) continue;
      const fx = car.x + Math.cos(car.angle) * (car.w / 2 + 2);
      const fy = car.y + Math.sin(car.angle) * (car.w / 2 + 2);
      const ox = Math.cos(car.angle + Math.PI / 2) * car.h * 0.3;
      const oy = Math.sin(car.angle + Math.PI / 2) * car.h * 0.3;
      drawGlow(GLOW.warm, fx + ox, fy + oy, 62, night * 0.5);
      drawGlow(GLOW.warm, fx - ox, fy - oy, 62, night * 0.5);
      if (car.mode === "cop") {
        const flash = Math.sin(time * 14) > 0;
        drawGlow(flash ? GLOW.red : GLOW.blue, car.x, car.y, 150, night * 0.65);
        drawGlow(flash ? GLOW.blue : GLOW.red, car.x, car.y, 80, night * 0.3);
      }
      if (car.hero || car.mode === "player") {
        drawGlow(GLOW.cyan, car.x, car.y, 100, night * 0.3);
      }
      if (car.mode === "player" || car.mode === "cop" || car.mode === "traffic") {
        const len = 135 + Math.abs(car.speed) * 0.22;
        const spread = 0.3;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(car.angle);
        const beam = ctx.createLinearGradient(0, 0, len, 0);
        beam.addColorStop(0, "rgba(255,240,190,0.34)");
        beam.addColorStop(0.35, "rgba(255,236,180,0.12)");
        beam.addColorStop(1, "rgba(255,232,170,0)");
        ctx.globalAlpha = night * 0.55;
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, -Math.tan(spread) * len);
        ctx.lineTo(len, Math.tan(spread) * len);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    if (!player.car) {
      drawGlow(GLOW.cyan, player.x, player.y, 70, night * 0.14);
    }
    if (mission.state === "idle" && mission.marker) {
      drawGlow(GLOW.cyan, mission.marker.x, mission.marker.y, 130, 0.18 + Math.sin(time * 3) * 0.03);
    }
    if (mission.state === "active" && mission.drop) {
      drawGlow(GLOW.gold, mission.drop.x, mission.drop.y, 150, 0.24 + Math.sin(time * 3) * 0.04);
    }
    ctx.restore();
  }

  /* --------------------------------------------------------------------------
     HUD
     -------------------------------------------------------------------------- */
  function getUi() {
    return clamp(Math.min(W, H) / 900, 0.7, 1.12) * (isTouch ? 0.92 : 1);
  }

  function drawStatus(ui) {
    const x = 24 * ui, y = 26 * ui;
    const w = 224 * ui;
    panel(x - 11 * ui, y - 16 * ui, w, 99 * ui, "rgba(5,5,10,0.42)", "rgba(247,241,232,0.075)");
    drawText("CASH", x, y + 2 * ui, 8.5 * ui, "rgba(247,241,232,0.45)", { weight: 600 });
    drawText(money(game.uiCash), x, y + 35 * ui, 35 * ui, "#ffd166", { display: true, glow: 10 });
    drawText("HP", x, y + 58 * ui, 8.5 * ui, "rgba(247,241,232,0.45)", { weight: 600 });
    drawBar(x + 22 * ui, y + 51 * ui, 165 * ui, 6 * ui, player.health / 100, player.health > 35 ? "#ff2e88" : "#ff5050");
    drawText("AP", x, y + 73 * ui, 8.5 * ui, "rgba(247,241,232,0.45)", { weight: 600 });
    drawBar(x + 22 * ui, y + 67 * ui, 165 * ui, 4 * ui, player.armor / 100, "#56e8ff");
    if (player.car) {
      drawText("RIDE", x + 194 * ui, y + 55 * ui, 8 * ui, "rgba(247,241,232,0.35)", { align: "right", weight: 600 });
      drawBar(x + 194 * ui - 34 * ui, y + 67 * ui, 34 * ui, 4 * ui, player.car.health / player.car.maxHealth, player.car.health > 35 ? "#ff9838" : "#ff5050");
    }
  }

  function drawClock(ui) {
    const h = Math.floor(game.clock) % 24;
    const m = Math.floor((game.clock % 1) * 60);
    const time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    drawText(time, W - 24 * ui, 38 * ui, 28 * ui, "#f7f1e8", { align: "right", display: true });
    drawText(game.district || "VICE CITY", W - 24 * ui, 55 * ui, 8.5 * ui, "rgba(247,241,232,0.5)", { align: "right", weight: 600 });
    if (game.muted) drawText("MUTED", W - 24 * ui, 69 * ui, 8 * ui, "rgba(255,46,136,0.7)", { align: "right", weight: 600 });
  }

  function drawWanted(ui, time) {
    if (game.wanted <= 0) return;
    const size = 13 * ui;
    const gap = 7 * ui;
    const y = 88 * ui;
    const startX = W - 24 * ui;
    drawText("WANTED", startX, y - 13 * ui, 8 * ui, "rgba(255,209,102,0.65)", { align: "right", weight: 700 });
    const pulse = game.wantedFlash > 0 ? 0.65 + Math.sin(time * 18) * 0.35 : 1;
    for (let i = 0; i < 5; i++) {
      const x = startX - (4 - i) * (size * 2 + gap);
      const filled = i < game.wanted;
      starPath(x, y, size, size * 0.45);
      if (filled) {
        ctx.fillStyle = `rgba(255,209,102,${pulse})`;
        ctx.shadowColor = "rgba(255,209,102,0.8)";
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        ctx.strokeStyle = "rgba(247,241,232,0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawMinimap(ui, time) {
    const r = 82 * ui;
    const cx = 24 * ui + r;
    const cy = H - 24 * ui - r;
    const p = getPlayerPoint();
    const sc = r / 940;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = "#07131c";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    // land
    ctx.fillStyle = "#171622";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    // sand + water
    const sandScreenX = cx + (SAND_X - p.x) * sc;
    const waterScreenX = cx + (WATER_X - p.x) * sc;
    ctx.fillStyle = "#6d5a40";
    ctx.fillRect(sandScreenX, cy - r, Math.max(0, waterScreenX - sandScreenX), r * 2);
    ctx.fillStyle = "#0a2836";
    ctx.fillRect(waterScreenX, cy - r, r * 2, r * 2);
    // blocks
    ctx.fillStyle = "#222030";
    for (const b of blocks) {
      const bx = cx + (b.x - p.x) * sc;
      const by = cy + (b.y - p.y) * sc;
      if (bx + b.w * sc < cx - r || bx > cx + r || by + b.h * sc < cy - r || by > cy + r) continue;
      ctx.fillRect(bx, by, b.w * sc, b.h * sc);
    }
    // roads
    ctx.strokeStyle = "rgba(210,205,225,0.3)";
    ctx.lineWidth = ROAD_W * sc;
    for (const rx of roadXs) {
      const sx = cx + (rx - p.x) * sc;
      if (sx < cx - r - 10 || sx > cx + r + 10) continue;
      ctx.beginPath();
      ctx.moveTo(sx, cy - r);
      ctx.lineTo(sx, cy + r);
      ctx.stroke();
    }
    for (const ry of roadYs) {
      const sy = cy + (ry - p.y) * sc;
      if (sy < cy - r - 10 || sy > cy + r + 10) continue;
      ctx.beginPath();
      ctx.moveTo(cx - r, sy);
      ctx.lineTo(cx + r, sy);
      ctx.stroke();
    }
    // mission
    if (mission.state === "idle" && mission.marker) {
      const mx = cx + (mission.marker.x - p.x) * sc;
      const my = cy + (mission.marker.y - p.y) * sc;
      if (dist(mx, my, cx, cy) < r - 5) {
        ctx.fillStyle = "#56e8ff";
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, TAU);
        ctx.fill();
      }
    }
    if (mission.state === "active" && mission.drop) {
      const mx = cx + (mission.drop.x - p.x) * sc;
      const my = cy + (mission.drop.y - p.y) * sc;
      if (dist(mx, my, cx, cy) < r - 5) {
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.arc(mx, my, 4.5, 0, TAU);
        ctx.fill();
      }
    }
    // cops
    for (const c of cars) {
      if (c.mode !== "cop") continue;
      const mx = cx + (c.x - p.x) * sc;
      const my = cy + (c.y - p.y) * sc;
      if (dist(mx, my, cx, cy) < r - 5) {
        ctx.fillStyle = "#ff3b4f";
        ctx.beginPath();
        ctx.arc(mx, my, 3.2, 0, TAU);
        ctx.fill();
      }
    }
    // player arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((player.car ? player.car.angle : player.angle) + Math.PI / 2);
    ctx.fillStyle = "#f7f1e8";
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // ring
    ctx.strokeStyle = "rgba(255,46,136,0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "rgba(86,232,255,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, TAU);
    ctx.stroke();
    drawText("N", cx, cy - r + 12 * ui, 9 * ui, "rgba(247,241,232,0.55)", { align: "center", weight: 600 });
  }

  function drawMissionBanner(ui) {
    if (mission.state !== "active" || !mission.drop) return;
    const p = getPlayerPoint();
    const d = dist(p.x, p.y, mission.drop.x, mission.drop.y);
    const timer = Math.max(0, mission.timer);
    const mm = Math.floor(timer / 60);
    const ss = Math.floor(timer % 60);
    const timeStr = `${mm}:${String(ss).padStart(2, "0")}`;
    const w = Math.min(W - 32, 380 * ui);
    const h = 62 * ui;
    const x = W / 2 - w / 2;
    const y = isTouch ? 112 * ui : 22 * ui;
    panel(x, y, w, h, "rgba(5,5,10,0.72)", "rgba(255,209,102,0.25)");
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(x, y, 3, h);
    drawText(mission.title, x + 16 * ui, y + 20 * ui, 9.5 * ui, "rgba(255,209,102,0.8)", { weight: 700 });
    drawText("DELIVER THE PACKAGE", x + 16 * ui, y + 40 * ui, 12 * ui, "#f7f1e8", { weight: 600 });
    drawText(meters(d), x + w - 16 * ui, y + 22 * ui, 11 * ui, "rgba(247,241,232,0.7)", { align: "right", weight: 600 });
    drawText(timeStr, x + w - 16 * ui, y + 42 * ui, 18 * ui, timer < 10 ? "#ff5a7a" : "#ffd166", { align: "right", display: true });
    const pct = clamp(timer / mission.timeLimit, 0, 1);
    drawBar(x + 16 * ui, y + h - 8 * ui, w - 32 * ui, 2.5 * ui, pct, timer < 10 ? "#ff5a7a" : "#ffd166");
  }

  function drawPrompt(ui) {
    const p = game.prompt;
    if (!p) return;
    const y = H - (isTouch ? 238 : 124) * ui;
    ctx.font = `600 ${11 * ui}px "Chakra Petch", sans-serif`;
    const textW = ctx.measureText(p.text).width;
    const keyW = p.key ? 31 * ui : 0;
    const w = textW + keyW + 38 * ui;
    const h = p.progress !== undefined ? 43 * ui : 35 * ui;
    const x = W / 2 - w / 2;
    panel(x, y, w, h, "rgba(5,5,10,0.72)", "rgba(247,241,232,0.14)");
    if (p.key) {
      const kx = x + 10 * ui;
      const ky = y + h / 2 - 12 * ui;
      fillRound(kx, ky, 24 * ui, 24 * ui, 3, "rgba(255,46,136,0.16)");
      strokeRound(kx, ky, 24 * ui, 24 * ui, 3, "rgba(255,46,136,0.6)");
      drawText(p.key, kx + 12 * ui, ky + 13 * ui, 9 * ui, "#ff8bbd", { align: "center", weight: 700, baseline: "middle" });
    }
    drawText(p.text, x + 12 * ui + keyW, y + h / 2, 10.5 * ui, "#f7f1e8", { weight: 600, baseline: "middle" });
    if (p.progress !== undefined) {
      drawBar(x + 12 * ui, y + h - 9 * ui, w - 24 * ui, 3 * ui, p.progress, "#ffd166");
    }
  }

  function drawSpeedo(ui) {
    if (!player.car) return;
    const car = player.car;
    const cx = W / 2;
    const cy = H - 16 * ui;
    const r = 58 * ui;
    const ratio = clamp(Math.abs(car.speed) / CAR_TYPES[car.type].maxSpeed, 0, 1);
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(247,241,232,0.14)";
    ctx.lineWidth = 5 * ui;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI, TAU);
    ctx.stroke();
    ctx.strokeStyle = ratio > 0.82 ? "#ff5a7a" : "#56e8ff";
    ctx.lineWidth = 5 * ui;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.max(0.01, ratio));
    ctx.stroke();
    const a = Math.PI + Math.PI * ratio;
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 15 * ui), cy + Math.sin(a) * (r - 15 * ui));
    ctx.lineTo(cx + Math.cos(a) * (r + 3 * ui), cy + Math.sin(a) * (r + 3 * ui));
    ctx.stroke();
    drawText(String(Math.round(Math.abs(car.speed) * 0.25)), cx, cy - 7 * ui, 24 * ui, "#f7f1e8", { align: "center", display: true });
    drawText("KM/H", cx, cy + 7 * ui, 8 * ui, "rgba(247,241,232,0.4)", { align: "center", weight: 600 });
    drawText(car.speed < -2 ? "R" : "D", cx + r - 10 * ui, cy - 6 * ui, 12 * ui, "rgba(255,209,102,0.7)", { align: "right", display: true });
    ctx.restore();
  }

  function drawHint(ui) {
    if (isTouch) return;
    const text = player.car
      ? "SPACE HANDBRAKE · LMB DRIVE-BY · F EXIT · M MUTE"
      : "SHIFT SPRINT · LMB FIRE · F ENTER CAR · E JOBS";
    drawText(text, W - 24 * ui, H - 22 * ui, 8.5 * ui, "rgba(247,241,232,0.3)", { align: "right", weight: 500 });
  }

  function drawToast(ui) {
    if (!game.toast) return;
    const t = game.toast;
    const fadeIn = clamp((t.max - t.life) * 5, 0, 1);
    const fadeOut = clamp(t.life * 2, 0, 1);
    const alpha = Math.min(fadeIn, fadeOut);
    const missionActive = mission.state === "active";
    const y = isTouch
      ? (missionActive ? 252 : 188) * ui
      : (missionActive ? 140 : 92) * ui;
    ctx.save();
    ctx.globalAlpha = alpha;
    const titleSize = 18 * ui;
    ctx.font = `400 ${titleSize}px "Bebas Neue", sans-serif`;
    const tw = ctx.measureText(t.title).width;
    const subSize = 9.5 * ui;
    ctx.font = `500 ${subSize}px "Chakra Petch", sans-serif`;
    const sw = t.sub ? ctx.measureText(t.sub).width : 0;
    const w = Math.max(tw, sw) + 44 * ui;
    panel(W / 2 - w / 2, y - 23 * ui, w, 44 * ui, "rgba(5,5,10,0.55)", "rgba(247,241,232,0.07)");
    drawText(t.title, W / 2, y - 2 * ui, titleSize, t.color || "#ffd166", { align: "center", display: true, glow: 8 });
    if (t.sub) drawText(t.sub, W / 2, y + 13 * ui, subSize, "rgba(247,241,232,0.5)", { align: "center", weight: 500 });
    ctx.restore();
  }

  function drawMissionArrow(ui) {
    let tx, ty, color, label;
    if (mission.state === "idle" && mission.marker) {
      tx = mission.marker.x; ty = mission.marker.y; color = "#56e8ff"; label = "JOB";
    } else if (mission.state === "active" && mission.drop) {
      tx = mission.drop.x; ty = mission.drop.y; color = "#ffd166"; label = "DROP";
    } else return;
    const s = worldToScreen(tx, ty);
    if (s.x > 30 && s.x < W - 30 && s.y > 30 && s.y < H - 30) return;
    const cx = W / 2, cy = H / 2;
    let dx = s.x - cx, dy = s.y - cy;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    dx /= len; dy /= len;
    const marginL = (isTouch ? 96 : 240) * ui;
    const marginR = 96 * ui;
    const marginT = (isTouch ? 232 : 122) * ui;
    const marginB = (isTouch ? 96 : 120) * ui;
    const txLimit = dx > 0 ? (W / 2 - marginR) / Math.max(dx, 0.001) : (W / 2 - marginL) / Math.max(-dx, 0.001);
    const tyLimit = dy > 0 ? (H / 2 - marginB) / Math.max(dy, 0.001) : (H / 2 - marginT) / Math.max(-dy, 0.001);
    const t = Math.min(txLimit, tyLimit);
    const x = cx + dx * t;
    const y = cy + dy * t;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-6, -7);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const p = getPlayerPoint();
    drawText(`${label} ${meters(dist(p.x, p.y, tx, ty))}`, x, y + 22 * ui, 9 * ui, color, { align: "center", weight: 700, alpha: 0.85 });
  }

  function drawCrosshair(ui) {
    if (isTouch || !input.mouseInside) return;
    const x = clamp(input.mouse.x, 0, W);
    const y = clamp(input.mouse.y, 0, H);
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x - 9, y); ctx.lineTo(x - 3, y);
    ctx.moveTo(x + 3, y); ctx.lineTo(x + 9, y);
    ctx.moveTo(x, y - 9); ctx.lineTo(x, y - 3);
    ctx.moveTo(x, y + 3); ctx.lineTo(x, y + 9);
    ctx.stroke();
    ctx.fillStyle = "#ff2e88";
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function updatePrompt() {
    const p = getPlayerPoint();
    let prompt = null;
    if (mission.state === "idle" && mission.marker && dist(p.x, p.y, mission.marker.x, mission.marker.y) < 82) {
      prompt = { key: isTouch ? "USE" : "E", text: "START COURIER JOB" };
    } else if (mission.state === "active" && mission.drop) {
      const d = dist(p.x, p.y, mission.drop.x, mission.drop.y);
      if (mission.stay > 0) prompt = { text: "HOLD POSITION TO DELIVER", progress: clamp(mission.stay / 1.3, 0, 1) };
      else if (d < 170) prompt = { text: "STOP IN THE DROP ZONE" };
    }
    if (!prompt && !player.car) {
      const car = nearestCar(90);
      if (car) {
        const isCop = car.mode === "cop";
        prompt = { key: isTouch ? "CAR" : "F", text: isCop ? "STEAL POLICE CRUISER" : "ENTER VEHICLE" };
      }
    } else if (!prompt && player.car && Math.abs(player.car.speed) < 55) {
      prompt = { key: isTouch ? "CAR" : "F", text: "EXIT VEHICLE" };
    }
    game.prompt = prompt;
  }

  function drawHUD(time) {
    const ui = getUi();
    drawMissionBanner(ui);
    drawStatus(ui);
    drawClock(ui);
    drawWanted(ui, time);
    if (!isTouch) drawMinimap(ui, time);
    drawSpeedo(ui);
    drawPrompt(ui);
    drawHint(ui);
    drawToast(ui);
    drawMissionArrow(ui);
    drawCrosshair(ui);
  }

  /* --------------------------------------------------------------------------
     Wasted overlay
     -------------------------------------------------------------------------- */
  function drawWasted() {
    const t = game.wastedTimer;
    const a = clamp(1 - t / 4, 0, 1);
    ctx.fillStyle = `rgba(8,3,7,${0.55 + a * 0.22})`;
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
    grad.addColorStop(0, "rgba(120,8,28,0.05)");
    grad.addColorStop(0.6, "rgba(120,8,28,0.18)");
    grad.addColorStop(1, "rgba(30,2,8,0.75)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const size = Math.min(W * 0.23, 165);
    const textGrad = ctx.createLinearGradient(0, H / 2 - size, 0, H / 2 + size * 0.3);
    textGrad.addColorStop(0, "#fff1e0");
    textGrad.addColorStop(0.35, "#ff8a3d");
    textGrad.addColorStop(1, "#ff2e88");
    ctx.save();
    ctx.fillStyle = textGrad;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `400 ${size}px "Bebas Neue", Impact, sans-serif`;
    ctx.shadowColor = "rgba(255,46,136,0.55)";
    ctx.shadowBlur = 40;
    ctx.fillText("WASTED", W / 2, H / 2 - size * 0.05);
    ctx.restore();
    drawText(`MEDICAL BILL  -${money(game.lastLost)}`, W / 2, H / 2 + size * 0.46, 15, "rgba(255,209,102,0.85)", { align: "center", weight: 600, glow: 6 });
    drawText(`BACK ON THE STREET IN ${Math.max(0, Math.ceil(t))}`, W / 2, H / 2 + size * 0.46 + 28, 10, "rgba(247,241,232,0.45)", { align: "center", weight: 500 });
  }

  /* --------------------------------------------------------------------------
     Render
     -------------------------------------------------------------------------- */
  function render(time) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = "#07070f";
    ctx.fillRect(0, 0, W, H);

    const shake = game.mode === "playing" ? game.shake : 0;
    const shakeX = shake ? (Math.random() * 2 - 1) * shake : 0;
    const shakeY = shake ? (Math.random() * 2 - 1) * shake : 0;

    const vw = W / camera.zoom;
    const vh = H / camera.zoom;
    const view = { x: camera.x - vw / 2, y: camera.y - vh / 2, w: vw, h: vh };

    ctx.save();
    ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    drawWorld(view, game.night, time);
    drawPickups(view, time);
    drawPeds(view);
    drawCars(view, time, game.night);
    drawPlayer(time);
    drawBeacons(time);
    drawBullets(view);
    drawParticles(view);
    drawFloaters(view);
    ctx.restore();

    // Night grade
    if (game.night > 0.02) {
      ctx.fillStyle = `rgba(5,7,24,${game.night * 0.27})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (game.warm > 0.02) {
      ctx.fillStyle = `rgba(255,96,48,${game.warm * 0.06})`;
      ctx.fillRect(0, 0, W, H);
    }
    const atmosphere = ctx.createLinearGradient(0, 0, W, H);
    atmosphere.addColorStop(0, "rgba(255,46,136,0.055)");
    atmosphere.addColorStop(0.48, "rgba(12,8,24,0)");
    atmosphere.addColorStop(1, "rgba(86,232,255,0.05)");
    ctx.fillStyle = atmosphere;
    ctx.fillRect(0, 0, W, H);

    // Lights on top
    if (game.night > 0.12) {
      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);
      drawLights(view, game.night, time);
      ctx.restore();
    }

    if (game.flash > 0) {
      ctx.fillStyle = `rgba(${game.flashColor},${game.flash})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (game.mode === "playing" || game.mode === "paused") {
      drawHUD(time);
    } else if (game.mode === "wasted") {
      drawWasted();
    }
  }

  /* --------------------------------------------------------------------------
     Update loop
     -------------------------------------------------------------------------- */
  function updateMenu(dt) {
    updateClock(dt);
    updateTraffic(dt);
    updatePeds(dt);
    updatePickups(dt, false);
    updateCamera(dt);
    Sound.updateEngine(0, false);
  }

  function updatePlaying(dt) {
    game.uiCash = lerp(game.uiCash, game.cash, 1 - Math.exp(-8 * dt));
    updateClock(dt);
    updatePlayer(dt);
    updateTraffic(dt);
    updateCops(dt);
    updateWrecks(dt);
    updateBullets(dt);
    updatePeds(dt);
    updatePickups(dt, true);
    updateMission(dt);
    updateWanted(dt);
    updatePrompt();
    updateCamera(dt);
    updateBest();
    const d = districtAt(player.car ? player.car.x : player.x, player.car ? player.car.y : player.y);
    if (d !== game.district) {
      game.district = d;
      game.districtTimer = 2.4;
    }
    Sound.updateEngine(player.car ? player.car.speed : 0, !!player.car && !game.muted);
    Sound.tickMusic();
  }

  function update(dt) {
    game.t += dt;
    game.shake *= Math.exp(-4.6 * dt);
    game.flash = Math.max(0, game.flash - dt * 2.4);
    updateParticles(dt);
    if (game.mode === "menu") {
      updateMenu(dt);
      return;
    }
    if (game.mode === "paused") return;
    if (game.mode === "wasted") {
      updateClock(dt);
      updateCamera(dt);
      updateWasted(dt);
      return;
    }
    updatePlaying(dt);
  }

  function districtAt(x, y) {
    if (x > 3440) return "VICE BEACH";
    if (y > 2250) return "OCEAN DRIVE";
    if (y < 720) return "DOWNTOWN";
    if (x < 1020) return "LITTLE HAVANA";
    return "NEON HEIGHTS";
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    render(now / 1000);
    requestAnimationFrame(loop);
  }

  /* --------------------------------------------------------------------------
     Input
     -------------------------------------------------------------------------- */
  function onKeyDown(e) {
    const code = e.code;
    if (e.repeat) {
      if (game.mode === "playing" && (code === "Space" || code.startsWith("Arrow") || code === "ShiftLeft" || code === "ShiftRight")) e.preventDefault();
      return;
    }
    keys[code] = true;

    if (code === "Escape") {
      e.preventDefault();
      if (game.mode === "playing") pauseGame();
      else if (game.mode === "paused") resumeGame();
      return;
    }
    if (game.mode === "menu") {
      if (code === "Enter" || code === "NumpadEnter") {
        e.preventDefault();
        startGame();
      }
      return;
    }
    if (game.mode === "paused") return;
    if (game.mode !== "playing") return;

    if (code === "KeyF") { e.preventDefault(); toggleVehicle(); }
    else if (code === "KeyE") { e.preventDefault(); interact(); }
    else if (code === "KeyM") { e.preventDefault(); toggleMute(); }
    else if (["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(code)) {
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function releaseJoystick() {
    input.joy.x = 0;
    input.joy.y = 0;
    input.joy.mag = 0;
    input.joy.active = false;
    if (joystickStick) joystickStick.style.transform = "translate(0px, 0px)";
  }

  function bindJoystick() {
    if (!joystick || !joystickStick) return;
    let pointerId = null;
    const max = 44;

    function move(e) {
      const rect = joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      joystickStick.style.transform = `translate(${dx}px, ${dy}px)`;
      input.joy.x = dx / max;
      input.joy.y = dy / max;
      input.joy.mag = clamp(Math.hypot(dx, dy) / max, 0, 1);
      input.joy.active = true;
    }

    joystick.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      pointerId = e.pointerId;
      joystick.setPointerCapture(pointerId);
      move(e);
    });
    joystick.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      move(e);
    });
    const end = (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      releaseJoystick();
    };
    joystick.addEventListener("pointerup", end);
    joystick.addEventListener("pointercancel", end);
    joystick.addEventListener("lostpointercapture", () => {
      pointerId = null;
      releaseJoystick();
    });
  }

  function bindUI() {
    playBtn.addEventListener("click", startGame);
    resumeBtn.addEventListener("click", resumeGame);
    quitBtn.addEventListener("click", quitGame);

    if (isTouch) document.body.classList.add("touch");

    document.querySelectorAll("[data-action]").forEach((btn) => {
      const action = btn.dataset.action;
      if (action === "fire") {
        btn.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          btn.classList.add("active");
          input.touchFire = true;
          Sound.init();
        });
        const off = (e) => {
          if (e) e.preventDefault();
          btn.classList.remove("active");
          input.touchFire = false;
        };
        btn.addEventListener("pointerup", off);
        btn.addEventListener("pointercancel", off);
        btn.addEventListener("pointerleave", off);
      } else {
        btn.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          if (action === "use") interact();
          else if (action === "vehicle") toggleVehicle();
          else if (action === "pause") {
            if (game.mode === "playing") pauseGame();
            else if (game.mode === "paused") resumeGame();
          }
        });
      }
    });

    bindJoystick();

    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const rect = canvas.getBoundingClientRect();
      input.mouse.x = e.clientX - rect.left;
      input.mouse.y = e.clientY - rect.top;
      input.mouseInside = true;
    });
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (game.mode === "playing") {
        input.shooting = true;
        input.mouseInside = true;
        Sound.init();
      }
    });
    canvas.addEventListener("pointerleave", () => {
      input.mouseInside = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("pointerup", () => {
      input.shooting = false;
    });

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", () => {
      keysClear();
      input.shooting = false;
      if (game.mode === "playing") pauseGame();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && game.mode === "playing") pauseGame();
    });
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    window.addEventListener("scroll", () => {
      if (siteHeader) siteHeader.classList.toggle("scrolled", window.scrollY > 28);
    }, { passive: true });

    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(() => resize());
      ro.observe(canvas);
    }

    // Reveal-on-scroll for the site sections
    const reveals = document.querySelectorAll(".reveal");
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            io.unobserve(entry.target);
          }
        }
      }, { threshold: 0.12 });
      reveals.forEach((el) => io.observe(el));
    } else {
      reveals.forEach((el) => el.classList.add("visible"));
    }
  }

  /* --------------------------------------------------------------------------
     Debug / modding handle
     -------------------------------------------------------------------------- */
  window.VICE = {
    player,
    game,
    mission,
    cars,
    peds,
    pickups,
    camera,
    input,
    addWanted,
    spawnCop,
    startMission,
    completeMission,
    wastePlayer,
    damagePlayer,
    teleport(x, y) {
      if (player.car) exitVehicle();
      player.x = x;
      player.y = y;
      camera.x = x;
      camera.y = y;
    },
  };

  /* --------------------------------------------------------------------------
     Boot
     -------------------------------------------------------------------------- */
  buildCity();
  game.best = loadBest();
  resize();
  setupEntities();
  refreshBest();
  bindUI();
  requestAnimationFrame(loop);
})();
