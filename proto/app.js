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

/* ================= MUSIQUE (piste de fond du mode jeu) ================= */
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

const Music = {
  gain: null,

  _bus() {
    if (!this.gain) {
      this.gain = AudioEngine.ctx.createGain();
      this.gain.gain.value = 0.45;
      this.gain.connect(AudioEngine.master);
    }
    return this.gain;
  },

  bass(t, freq) {
    const o = AudioEngine.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = AudioEngine.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 420;
    const g = AudioEngine.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(f); f.connect(g); g.connect(this._bus());
    o.start(t); o.stop(t + 0.3);
  },

  chord(t, freqs) {
    for (const fr of freqs) {
      const o = AudioEngine.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = fr;
      const g = AudioEngine.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g); g.connect(this._bus());
      o.start(t); o.stop(t + 0.6);
    }
  },

  lead(t, midi) {
    const o = AudioEngine.ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = mtof(midi);
    const g = AudioEngine.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(this._bus());
    o.start(t); o.stop(t + 0.25);
  },

  // Progression Am – F – C – G, une grille par mesure, 8 mesures
  schedule(startTime, spb) {
    const roots = [55, 43.65, 65.41, 49]; // A1 F1 C2 G1
    const chords = [
      [220.0, 261.63, 329.63],  // Am
      [174.61, 220.0, 261.63],  // F
      [261.63, 329.63, 392.0],  // C
      [196.0, 246.94, 293.66],  // G
    ];
    // mélodie (midi) sur les 4 dernières mesures : [beat, note]
    const leadLine = {
      4: [[0, 81], [0.5, 84], [1, 88], [1.5, 84], [2, 81], [2.5, 79], [3, 77], [3.5, 79]],
      5: [[0, 81], [0.5, 84], [1, 88], [2, 86], [2.5, 84], [3, 81], [3.5, 77]],
      6: [[0, 79], [0.5, 83], [1, 88], [1.5, 86], [2, 84], [2.5, 81], [3, 79], [3.5, 76]],
      7: [[0, 77], [0.5, 81], [1, 84], [2, 86], [2.5, 88], [3, 86], [3.5, 84]],
    };

    // count-in : 4 clics
    for (let i = 0; i < 4; i++) AudioEngine.rim(startTime - (4 - i) * spb);

    for (let bar = 0; bar < Song.bars; bar++) {
      const t0 = startTime + bar * 4 * spb;
      const prog = bar % 4;
      const root = roots[prog];
      // batterie
      AudioEngine.kick(t0); AudioEngine.kick(t0 + 2 * spb);
      if (bar >= 4) AudioEngine.kick(t0 + 3.5 * spb);
      AudioEngine.snare(t0 + spb); AudioEngine.snare(t0 + 3 * spb);
      for (let e = 0; e < 8; e++) AudioEngine.hat(t0 + e * 0.5 * spb, false);
      AudioEngine.hat(t0 + 3.5 * spb, true);
      // basse en 8ths avec octaves
      for (let e = 0; e < 8; e++) {
        const f = (e === 2 || e === 6) ? root * 2 : root;
        this.bass(t0 + e * 0.5 * spb, f);
      }
      // accords : temps 1 et contretemps
      this.chord(t0, chords[prog]);
      this.chord(t0 + 2.5 * spb, chords[prog]);
      // mélodie
      const line = leadLine[bar];
      if (line) for (const [b, note] of line) this.lead(t0 + b * spb, note);
    }
  },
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
  steps: [],
  bpm: 104,
  playing: false,
  current: 0,
  nextTime: 0,
  timer: null,

  init() {
    const def = {
      0: [0, 4, 8, 12],
      1: [4, 12],
      3: [0, 2, 4, 6, 8, 10, 12, 14],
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
    const spb = 60 / this.bpm / 4;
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

function flashGameBtn(btn) {
  const el = document.getElementById(btn === 0 ? 'gbtn1' : 'gbtn2');
  if (!el) return;
  el.classList.add('pressed');
  setTimeout(() => el.classList.remove('pressed'), 90);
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

/* ================= MODE JEU : MINI-SCÈNES ================= */
const Song = { title: 'NÉON MINUIT', bpm: 104, bars: 8 };

// Chaque scène dure 2 mesures. kind: every | backbeat | duo | offbeat
const SCENES = [
  { name: 'SCÈNE 1 · LE BONDISSANT',  kind: 'every',    bars: 2, btn: 0 },
  { name: 'SCÈNE 2 · LE CLIGNOTANT',  kind: 'backbeat', bars: 2, btn: 0 },
  { name: 'SCÈNE 3 · LE DUO',         kind: 'duo',      bars: 2 },
  { name: 'SCÈNE 4 · LE SWING',       kind: 'offbeat',  bars: 2, btn: 0 },
];

function buildChart() {
  const events = [];
  let bar = 0;
  for (const sc of SCENES) {
    for (let b = 0; b < sc.bars; b++) {
      const base = (bar + b) * 4;
      if (sc.kind === 'every') {
        for (let i = 0; i < 4; i++) events.push({ beat: base + i, btn: sc.btn });
      } else if (sc.kind === 'backbeat') {
        events.push({ beat: base + 1, btn: sc.btn });
        events.push({ beat: base + 3, btn: sc.btn });
      } else if (sc.kind === 'duo') {
        for (let i = 0; i < 4; i++) events.push({ beat: base + i, btn: i % 2 });
      } else if (sc.kind === 'offbeat') {
        for (let i = 0; i < 4; i++) events.push({ beat: base + i + 0.5, btn: sc.btn });
      }
    }
    bar += sc.bars;
  }
  return events.sort((a, b) => a.beat - b.beat);
}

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
  sceneBanner: 0, // timestamp d'apparition de la bannière de scène
  raf: null,

  PERFECT: 0.07,
  GOOD: 0.14,
  MISS: 0.18,

  start() {
    AudioEngine.resume();
    const spb = 60 / Song.bpm;
    this.chart = buildChart().map(n => ({ ...n, time: 0, hit: false }));
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.judgments = { perfect: 0, good: 0, miss: 0 };
    this.popups = [];
    this.state = 'countdown';
    this.leadIn = 4 * spb;
    this.startTime = AudioEngine.now() + this.leadIn;
    this.chart.forEach(n => { n.time = this.startTime + n.beat * spb; });
    Music.schedule(this.startTime, spb);
    this.sceneBanner = AudioEngine.now();
    updateHud();
    showOverlay(false);
    cancelAnimationFrame(this.raf);
    this._loop();
  },

  songTime() { return AudioEngine.now() - this.startTime; },
  spb() { return 60 / Song.bpm; },

  currentScene() {
    const beat = this.songTime() / this.spb();
    let bar = 0;
    for (const sc of SCENES) {
      if (beat < (bar + sc.bars) * 4 || sc === SCENES[SCENES.length - 1]) return { ...sc, index: SCENES.indexOf(sc), startBeat: bar * 4 };
      bar += sc.bars;
    }
    return { ...SCENES[0], index: 0, startBeat: 0 };
  },

  nextEvent(btn) {
    const now = AudioEngine.now();
    for (const n of this.chart) {
      if (n.hit) continue;
      if (btn !== undefined && n.btn !== btn) continue;
      if (n.time - now > this.MISS) return n;
    }
    return null;
  },

  handleInput(btn) {
    playPad(btn);
    flashGameBtn(btn);
    if (this.state !== 'playing') return;
    const now = AudioEngine.now();
    let best = null, bestDt = Infinity;
    for (const n of this.chart) {
      if (n.btn !== btn || n.hit) continue;
      const dt = Math.abs(n.time - now);
      if (dt < bestDt) { bestDt = dt; best = n; }
      if (n.time - now > this.MISS) break;
    }
    if (best && bestDt <= this.MISS) {
      best.hit = true;
      if (bestDt <= this.PERFECT) this._judge('PERFECT', 300, '#2ee6d6');
      else if (bestDt <= this.GOOD) this._judge('GOOD', 100, '#ffd23c');
      else this._judge('±', 50, '#ff6b4a');
    } else {
      this._breakCombo();
    }
  },

  _judge(label, pts, color) {
    this.score += pts;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (label === 'PERFECT') this.judgments.perfect++; else this.judgments.good++;
    this.popups.push({ text: label, color, t: AudioEngine.now() });
    updateHud();
  },

  _breakCombo() { this.combo = 0; updateHud(); },

  _loop() {
    if (this.state === 'countdown' && AudioEngine.now() >= this.startTime) this.state = 'playing';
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

  /* ---------- rendu des scènes ---------- */
  _render() {
    const cv = document.getElementById('stage');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const now = AudioEngine.now();
    const spb = this.spb();
    const st = this.songTime();
    const beat = st / spb;
    const scene = this.currentScene();

    ctx.fillStyle = '#0a0a10';
    ctx.fillRect(0, 0, W, H);

    // décor : grille de fond
    ctx.strokeStyle = '#14141f';
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // bannière de scène
    if (now - this.sceneBanner < 2 && beat >= 0) {
      ctx.globalAlpha = Math.min(1, (2 - (now - this.sceneBanner)) / 0.5);
      ctx.fillStyle = '#ff9f1c';
      ctx.font = '16px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(scene.name, W / 2, 50);
      ctx.globalAlpha = 1;
    }
    if (beat >= 0 && Math.floor(beat / 4) !== Math.floor((beat - 0.001) / 4)) this.sceneBanner = now;

    if (scene.kind === 'every' || scene.kind === 'offbeat') this._drawBounce(ctx, W, H, beat, scene.kind === 'offbeat' ? 0.5 : 0);
    else if (scene.kind === 'backbeat') this._drawFlash(ctx, W, H, now);
    else if (scene.kind === 'duo') this._drawDuo(ctx, W, H, now);

    this._drawTickStrip(ctx, W, H, beat);

    // compte à rebours
    if (this.state === 'countdown') {
      const remaining = Math.ceil((this.startTime - now) / spb);
      ctx.fillStyle = '#ff9f1c';
      ctx.font = '40px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(remaining > 0 ? remaining : 'GO!', W / 2, H / 2 - 60);
    }

    // popups
    this.popups = this.popups.filter(p => now - p.t < 0.7);
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px monospace';
    this.popups.forEach((p, i) => {
      const age = now - p.t;
      ctx.globalAlpha = 1 - age / 0.7;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, W / 2, 120 - i * 30 - age * 40);
      ctx.globalAlpha = 1;
    });
  },

  // boule qui tombe sur les temps (offset 0) ou sur les "et" (offset 0.5)
  _drawBounce(ctx, W, H, beat, offset) {
    const ground = H - 110;
    const phase = (((beat - offset) % 1) + 1) % 1;
    const h = Math.sin(Math.PI * phase) * 220;
    const x = W / 2, y = ground - h;
    // sol
    ctx.strokeStyle = '#2a2a3a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(60, ground + 20); ctx.lineTo(W - 60, ground + 20); ctx.stroke();
    ctx.lineWidth = 1;
    // ombre
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.beginPath(); ctx.ellipse(x, ground + 20, 40 - h / 10, 8, 0, 0, Math.PI * 2); ctx.fill();
    // personnage
    ctx.fillStyle = '#ff9f1c';
    ctx.shadowColor = '#ff9f1c'; ctx.shadowBlur = 16;
    ctx.fillRect(x - 30, y - 30, 60, 60);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 18, y - 12, 12, 12);
    ctx.fillRect(x + 6, y - 12, 12, 12);
    // indication d'appui quand la boule va toucher le sol
    if (phase > 0.75) {
      ctx.fillStyle = '#2ee6d6';
      ctx.font = 'bold 26px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('A !', x, y - 50);
    }
  },

  // anneau qui se resserre sur une cible : appuie quand il coincide
  _drawFlash(ctx, W, H, now) {
    const cx = W / 2, cy = H / 2 - 20;
    const target = 60;
    const next = this.nextEvent(0);
    ctx.strokeStyle = '#2ee6d6';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, target, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;
    if (next) {
      const dt = next.time - now;
      const travel = 2 * this.spb();
      const r = target + Math.max(0, dt / travel) * 280;
      ctx.strokeStyle = '#ffd23c';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      if (Math.abs(dt) < 0.08) {
        ctx.fillStyle = 'rgba(255,210,60,.35)';
        ctx.beginPath(); ctx.arc(cx, cy, target, 0, Math.PI * 2); ctx.fill();
      }
      if (dt < 0.5 && dt > -0.2) {
        ctx.fillStyle = '#2ee6d6';
        ctx.font = 'bold 26px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('A !', cx, cy - target - 30);
      }
    }
  },

  // deux plots : A à gauche, S à droite, flèche au-dessus de celui visé
  _drawDuo(ctx, W, H, now) {
    const y = H / 2 + 30;
    const xs = [W / 3, (2 * W) / 3];
    const labels = ['A', 'S'];
    const colors = ['#ff9f1c', '#ff4d8d'];
    xs.forEach((x, i) => {
      ctx.fillStyle = '#1c1c2a';
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = colors[i];
      ctx.font = 'bold 24px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(labels[i], x, y + 8);
    });
    const next = this.nextEvent();
    if (next) {
      const dt = next.time - now;
      const x = xs[next.btn];
      const s = 1 + Math.max(0, 1 - Math.abs(dt) / (0.5 * this.spb())) * 0.4;
      ctx.fillStyle = colors[next.btn];
      ctx.save();
      ctx.translate(x, y - 80);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(0, 20); ctx.lineTo(-18, -6); ctx.lineTo(18, -6);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  },

  // bande de temps en bas : les événements à venir comme repères
  _drawTickStrip(ctx, W, H, beat) {
    const y = H - 28;
    const from = Math.floor(beat) - 1, to = from + 5;
    const x = b => ((b - from) / (to - from)) * (W - 120) + 60;
    ctx.strokeStyle = '#2a2a3a';
    ctx.beginPath(); ctx.moveTo(60, y); ctx.lineTo(W - 60, y); ctx.stroke();
    for (let b = from; b <= to; b++) {
      if (b % 1 !== 0) continue;
      ctx.strokeStyle = '#3a3a52';
      ctx.beginPath(); ctx.moveTo(x(b), y - 5); ctx.lineTo(x(b), y + 5); ctx.stroke();
    }
    for (const n of this.chart) {
      if (n.hit || n.beat < from || n.beat > to) continue;
      ctx.fillStyle = n.btn === 0 ? '#ff9f1c' : '#ff4d8d';
      ctx.beginPath(); ctx.arc(x(n.beat), y, 6, 0, Math.PI * 2); ctx.fill();
    }
    // curseur "maintenant"
    if (beat >= from && beat <= to) {
      ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(x(beat), y - 9); ctx.lineTo(x(beat), y + 9); ctx.stroke();
    }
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
  if (gameMode) {
    if (i < 2) Game.handleInput(i);
    else playPad(i);
  } else {
    playPad(i);
  }
}

const STUDIO_KEYS = { a: 0, s: 1, d: 2, f: 3, g: 4, h: 5, j: 6, k: 7 };
document.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (gameMode) {
    if (k === 'a' || k === ' ') { e.preventDefault(); Game.handleInput(0); }
    else if (k === 's') Game.handleInput(1);
  } else if (k in STUDIO_KEYS) {
    handlePadInput(STUDIO_KEYS[k]);
  }
});

document.getElementById('gbtn1').addEventListener('pointerdown', e => { e.preventDefault(); if (gameMode) Game.handleInput(0); });
document.getElementById('gbtn2').addEventListener('pointerdown', e => { e.preventDefault(); if (gameMode) Game.handleInput(1); });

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
    <p>Des mini-scènes défilent : appuie sur <b>A</b> (ou <b>ESPACE</b>) et <b>S</b> au bon moment, quand l'action atteint son point culminant.</p>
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
