'use strict';

/* ================= AUDIO ENGINE ================= */
const AudioEngine = {
  ctx: null,
  master: null,
  noiseBuf: null,

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 1;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  },

  resume() {
    this.init();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  now() { return this.ctx ? this.ctx.currentTime : 0; },

  _noise(t, dur, filterType, freq, q, peak, decay) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  },

  _tone(t, type, f0, f1, peak, decay) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + decay + 0.05);
  },

  kick(t)  { this._tone(t, 'sine', 160, 45, 1.0, 0.28); },
  snare(t) { this._noise(t, 0.2, 'bandpass', 1800, 0.8, 0.7, 0.18); this._tone(t, 'triangle', 190, 120, 0.5, 0.12); },
  clap(t)  { for (const dt of [0, 0.012, 0.026]) this._noise(t + dt, 0.25, 'bandpass', 1200, 1.5, 0.55, 0.22); },
  hat(t, open) { this._noise(t, open ? 0.35 : 0.06, 'highpass', 7500, 1, 0.4, open ? 0.3 : 0.05); },
  cowbell(t) {
    for (const f of [540, 800]) this._tone(t, 'square', f, null, 0.25, 0.3);
    this._noise(t, 0.3, 'bandpass', 1000, 3, 0.2, 0.25);
  },
  tom(t)   { this._tone(t, 'sine', 220, 85, 0.8, 0.3); },
  rim(t)   { this._tone(t, 'square', 1050, null, 0.3, 0.035); this._noise(t, 0.05, 'highpass', 5000, 1, 0.25, 0.03); },
};

const PADS = [
  { name: 'KICK',    key: 'A', color: '#ff9f1c', play: t => AudioEngine.kick(t) },
  { name: 'SNARE',   key: 'S', color: '#ff4d8d', play: t => AudioEngine.snare(t) },
  { name: 'CLAP',    key: 'D', color: '#2ee6d6', play: t => AudioEngine.clap(t) },
  { name: 'HIHAT',   key: 'F', color: '#b6f34c', play: t => AudioEngine.hat(t, false) },
  { name: 'OPEN HAT',key: 'G', color: '#ffd23c', play: t => AudioEngine.hat(t, true) },
  { name: 'COWBELL', key: 'H', color: '#8d7bff', play: t => AudioEngine.cowbell(t) },
  { name: 'TOM',     key: 'J', color: '#ff6b4a', play: t => AudioEngine.tom(t) },
  { name: 'RIM',     key: 'K', color: '#4ac8ff', play: t => AudioEngine.rim(t) },
];

function playPad(i, when = 0) {
  AudioEngine.resume();
  const t = when > 0 ? when : AudioEngine.now();
  PADS[i].play(t);
  flashPad(i);
}

/* ================= SEQUENCER (STUDIO) ================= */
const Sequencer = {
  steps: [],       // steps[pad][16]
  bpm: 104,
  playing: false,
  current: 0,
  nextTime: 0,
  timer: null,

  init() {
    // pattern par défaut façon classique
    const def = {
      0: [0, 4, 8, 12],        // kick 4-on-floor
      1: [4, 12],              // snare 2 & 4
      3: [0, 2, 4, 6, 8, 10, 12, 14], // hihat 8th
    };
    this.steps = PADS.map((_, p) => Array.from({ length: 16 }, (_, s) => !!(def[p] || []).includes(s)));
  },

  toggle() { this.playing ? this.stop() : this.start(); },

  start() {
    AudioEngine.resume();
    this.playing = true;
    this.current = 0;
    this.nextTime = AudioEngine.now() + 0.06;
    this.timer = setInterval(() => this._schedule(), 25);
    document.getElementById('btn-play').textContent = '■ STOP';
    document.getElementById('btn-play').classList.add('playing');
  },

  stop() {
    this.playing = false;
    clearInterval(this.timer);
    document.getElementById('btn-play').textContent = '▶ PLAY';
    document.getElementById('btn-play').classList.remove('playing');
    document.querySelectorAll('.step.playhead').forEach(el => el.classList.remove('playhead'));
  },

  _schedule() {
    const spb = 60 / this.bpm / 4; // 16e de note
    while (this.nextTime < AudioEngine.now() + 0.12) {
      const step = this.current;
      PADS.forEach((pad, p) => { if (this.steps[p][step]) pad.play(this.nextTime); });
      const t = this.nextTime;
      setTimeout(() => this._drawPlayhead(step), Math.max(0, (t - AudioEngine.now()) * 1000));
      this.nextTime += spb;
      this.current = (this.current + 1) % 16;
    }
  },

  _drawPlayhead(step) {
    if (!this.playing) return;
    document.querySelectorAll('.step.playhead').forEach(el => el.classList.remove('playhead'));
    document.querySelectorAll(`.step[data-step="${step}"]`).forEach(el => el.classList.add('playhead'));
  },

  toggleStep(p, s) {
    this.steps[p][s] = !this.steps[p][s];
    renderSequencer();
  },

  clear() { this.steps = PADS.map(() => Array(16).fill(false)); renderSequencer(); },

  setBpm(v) { this.bpm = v; },
};

/* ================= UI : PADS & SEQUENCEUR ================= */
function flashPad(i) {
  const el = document.querySelector(`.pad[data-pad="${i}"]`);
  if (!el) return;
  el.classList.add('hit');
  setTimeout(() => el.classList.remove('hit'), 90);
}

function buildPads() {
  const wrap = document.getElementById('pads');
  PADS.forEach((pad, i) => {
    const el = document.createElement('button');
    el.className = 'pad';
    el.dataset.pad = i;
    el.innerHTML = `${pad.name}<small>${pad.key}</small>`;
    el.addEventListener('pointerdown', e => { e.preventDefault(); handlePadInput(i); });
    wrap.appendChild(el);
  });
}

function renderSequencer() {
  const wrap = document.getElementById('sequencer');
  wrap.innerHTML = '';
  PADS.forEach((pad, p) => {
    const row = document.createElement('div');
    row.className = 'seq-row';
    row.innerHTML = `<div class="seq-label">${pad.name}</div>`;
    for (let s = 0; s < 16; s++) {
      const cell = document.createElement('div');
      cell.className = 'step' + (s % 4 === 0 ? ' beat' : '') +
        (Sequencer.steps[p][s] ? ' on' + (p % 2 ? ' alt' : '') : '');
      cell.dataset.step = s;
      cell.addEventListener('pointerdown', () => Sequencer.toggleStep(p, s));
      row.appendChild(cell);
    }
    wrap.appendChild(row);
  });
}

/* ================= MODE JEU ================= */
const Song = {
  title: 'NÉON MINUIT',
  bpm: 104,
  bars: 8,
  // chart générée : [beat, pad]
  build() {
    const notes = [];
    const K = 0, S = 1, C = 2, H = 3, O = 4, T = 6;
    const add = (beat, pad) => notes.push({ beat, pad });
    for (let bar = 0; bar < this.bars; bar++) {
      const b = bar * 4;
      // kick
      if (bar < 4) { add(b, K); add(b + 2, K); }
      else { add(b, K); add(b + 1.5, K); add(b + 2, K); add(b + 3.5, K); }
      // snare / clap sur 2 et 4
      add(b + 1, bar >= 4 ? C : S);
      add(b + 3, bar >= 4 ? C : S);
      // hihat 8ths, open hat en fin de mesure
      for (let e = 0; e < 8; e++) add(b + e * 0.5, H);
      add(b + 3.5, O);
      // fills sur les 2 dernières mesures
      if (bar >= 6) { add(b + 2.5, T); add(b + 3, T); }
    }
    return notes.sort((a, b) => a.beat - b.beat);
  },
};

const Game = {
  state: 'idle', // idle | countdown | playing | done
  chart: [],
  startTime: 0,
  leadIn: 0,
  score: 0,
  combo: 0,
  maxCombo: 0,
  judgments: { perfect: 0, good: 0, miss: 0 },
  popups: [],
  raf: null,

  PERFECT: 0.07,
  GOOD: 0.14,
  MISS: 0.18,

  start() {
    AudioEngine.resume();
    this.chart = Song.build().map(n => ({
      ...n,
      time: 0, // rempli au start
      hit: false,
    }));
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.judgments = { perfect: 0, good: 0, miss: 0 };
    this.popups = [];
    this.state = 'countdown';
    this.leadIn = 4 * (60 / Song.bpm); // 4 temps d'intro
    this.startTime = AudioEngine.now() + this.leadIn;
    const spb = 60 / Song.bpm;
    this.chart.forEach(n => { n.time = this.startTime + n.beat * spb; });
    updateHud();
    showOverlay(false);
    this._loop();
  },

  songTime() { return AudioEngine.now() - this.startTime; },

  handleInput(pad) {
    if (this.state !== 'playing' && this.state !== 'countdown') { playPad(pad); return; }
    playPad(pad);
    if (this.state !== 'playing') return;
    const now = AudioEngine.now();
    // note la plus proche dans cette lane
    let best = null, bestDt = Infinity;
    for (const n of this.chart) {
      if (n.pad !== pad || n.hit) continue;
      const dt = Math.abs(n.time - now);
      if (dt < bestDt) { bestDt = dt; best = n; }
      if (n.time - now > this.MISS) break;
    }
    if (best && bestDt <= this.MISS) {
      best.hit = true;
      if (bestDt <= this.PERFECT) this._judge('PERFECT', 300, '#2ee6d6');
      else if (bestDt <= this.GOOD) this._judge('GOOD', 100, '#ffd23c');
      else this._judge('LATE/EARLY', 50, '#ff6b4a');
    } else {
      this._breakCombo();
    }
  },

  _judge(label, pts, color) {
    this.score += pts;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (label === 'PERFECT') this.judgments.perfect++;
    else this.judgments.good++;
    this.popups.push({ text: label, color, t: AudioEngine.now(), pad: null });
    updateHud();
  },

  _breakCombo() {
    this.combo = 0;
    updateHud();
  },

  _loop() {
    if (this.state === 'countdown' && AudioEngine.now() >= this.startTime) {
      this.state = 'playing';
    }
    if (this.state === 'playing' || this.state === 'countdown') {
      this._checkMisses();
      this._render();
      const last = this.chart[this.chart.length - 1];
      if (this.state === 'playing' && last && AudioEngine.now() > last.time + 1.5) {
        this._finish();
        return;
      }
      this.raf = requestAnimationFrame(() => this._loop());
    }
  },

  _checkMisses() {
    const now = AudioEngine.now();
    for (const n of this.chart) {
      if (!n.hit && now - n.time > this.MISS) {
        n.hit = true;
        this.judgments.miss++;
        this._breakCombo();
        this.popups.push({ text: 'MISS', color: '#ff4d8d', t: now });
        updateHud();
      }
      if (n.time - now > this.MISS) break;
    }
  },

  _finish() {
    this.state = 'done';
    const total = this.chart.length;
    const acc = total ? Math.round(100 * (this.judgments.perfect + this.judgments.good * 0.5) / total) : 0;
    showOverlay(true, `
      <h2>TERMINÉ !</h2>
      <div class="stats">
        SCORE <b>${this.score}</b><br>
        COMBO MAX <b>${this.maxCombo}</b><br>
        PERFECT <b>${this.judgments.perfect}</b> · GOOD <b>${this.judgments.good}</b> · MISS <b>${this.judgments.miss}</b><br>
        PRÉCISION <b>${acc}%</b>
      </div>
      <button id="btn-restart" class="big-btn">↻ REJOUER</button>
    `);
    document.getElementById('btn-restart').addEventListener('click', () => this.start());
  },

  _render() {
    const cv = document.getElementById('highway');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const lanes = PADS.length;
    const laneW = W / lanes;
    const hitY = H - 70;
    const travel = 2.0; // secondes de visibilité avant la ligne
    const speed = (hitY - 30) / travel;
    const now = AudioEngine.now();

    ctx.fillStyle = '#0a0a10';
    ctx.fillRect(0, 0, W, H);

    // lignes de voies
    for (let i = 0; i <= lanes; i++) {
      ctx.strokeStyle = '#1e1e2e';
      ctx.beginPath(); ctx.moveTo(i * laneW, 0); ctx.lineTo(i * laneW, H); ctx.stroke();
    }
    // ligne de hit
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, hitY); ctx.lineTo(W, hitY); ctx.stroke();
    ctx.lineWidth = 1;

    // pulsation de la mesure
    const spb = 60 / Song.bpm;
    const st = this.songTime();
    if (st >= 0) {
      const beatFrac = (st % spb) / spb;
      ctx.fillStyle = `rgba(255,255,255,${0.05 * (1 - beatFrac)})`;
      ctx.fillRect(0, hitY - 4, W, 8);
    }

    // notes
    for (const n of this.chart) {
      if (n.hit) continue;
      const dt = n.time - now;
      if (dt > travel || dt < -this.MISS) continue;
      const x = n.pad * laneW + laneW / 2;
      const y = hitY - dt * speed;
      ctx.fillStyle = PADS[n.pad].color;
      ctx.shadowColor = PADS[n.pad].color;
      ctx.shadowBlur = 12;
      const w = laneW * 0.7, h = 18;
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      ctx.shadowBlur = 0;
    }

    // compte à rebours
    if (this.state === 'countdown') {
      const remaining = Math.ceil((this.startTime - now) / spb);
      ctx.fillStyle = '#ff9f1c';
      ctx.font = '40px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(remaining > 0 ? remaining : 'GO!', W / 2, H / 2 - 40);
    }

    // popups
    this.popups = this.popups.filter(p => now - p.t < 0.7);
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px monospace';
    this.popups.forEach((p, i) => {
      const age = now - p.t;
      ctx.globalAlpha = 1 - age / 0.7;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, W / 2, 90 - i * 30 - age * 40);
      ctx.globalAlpha = 1;
    });
  },
};

/* ================= HUD & OVERLAY ================= */
function updateHud() {
  document.getElementById('score').textContent = Game.score;
  document.getElementById('combo').textContent = Game.combo;
}

function showOverlay(show, html) {
  const ov = document.getElementById('game-overlay');
  if (!show) { ov.classList.add('hidden'); return; }
  ov.classList.remove('hidden');
  if (html) ov.innerHTML = `<div class="overlay-card">${html}</div>`;
}

/* ================= INPUT GLOBAL ================= */
function handlePadInput(i) {
  if (gameMode) Game.handleInput(i);
  else playPad(i);
}

const KEYMAP = { a: 0, s: 1, d: 2, f: 3, g: 4, h: 5, j: 6, k: 7 };
document.addEventListener('keydown', e => {
  const i = KEYMAP[e.key.toLowerCase()];
  if (i !== undefined && !e.repeat) handlePadInput(i);
});

/* ================= MODE SWITCH ================= */
let gameMode = false;
function setMode(game) {
  gameMode = game;
  document.getElementById('studio').classList.toggle('hidden', game);
  document.getElementById('game').classList.toggle('hidden', !game);
  document.getElementById('btn-studio').classList.toggle('active', !game);
  document.getElementById('btn-game').classList.toggle('active', game);
  if (game && Game.state === 'done') { Game.state = 'idle'; showOverlay(true, defaultOverlayHtml()); }
}
function defaultOverlayHtml() {
  return `
    <h2>NÉON MINUIT</h2>
    <p>Appuie sur les pads (ou les touches <b>A S D F G H J K</b>) quand une note atteint la ligne blanche.</p>
    <button id="btn-start" class="big-btn">▶ LANCER</button>
  `;
}

document.getElementById('btn-studio').addEventListener('click', () => setMode(false));
document.getElementById('btn-game').addEventListener('click', () => setMode(true));
document.getElementById('btn-start').addEventListener('click', () => Game.start());
document.getElementById('btn-play').addEventListener('click', () => Sequencer.toggle());
document.getElementById('btn-clear').addEventListener('click', () => Sequencer.clear());
document.getElementById('tempo').addEventListener('input', e => {
  Sequencer.setBpm(+e.target.value);
  document.getElementById('tempo-val').textContent = e.target.value;
});
document.addEventListener('pointerdown', () => AudioEngine.resume(), { once: true });

/* ================= INIT ================= */
Sequencer.init();
buildPads();
renderSequencer();
