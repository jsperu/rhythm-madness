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

/* ================= MUSIQUE : « MINOU GROOVE » (composition originale) ================= */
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

  // Progression I–V–vi–IV (C–G–Am–F), 8 mesures, funk avec swing sur les hi-hats
  schedule(startTime, spb) {
    const roots  = [65.41, 49.0, 55.0, 43.65];   // C2 G1 A1 F1
    const chords = [
      [261.63, 329.63, 392.0],   // C
      [196.0, 246.94, 293.66],  // G
      [220.0, 261.63, 329.63],   // Am
      [174.61, 220.0, 261.63],   // F
    ];
    // mélodie originale (midi) sur les 4 dernières mesures
    const leadLine = {
      4: [[0,72],[0.5,76],[1,79],[1.5,76],[2,74],[2.5,72],[3,69],[3.5,67]],
      5: [[0,71],[0.5,74],[1,77],[1.5,74],[2,72],[2.5,71],[3,67],[3.5,69]],
      6: [[0,69],[0.5,72],[1,76],[1.5,72],[2,74],[2.5,76],[3,79],[3.5,76]],
      7: [[0,65],[0.5,69],[1,72],[1.5,74],[2,76],[2.5,74],[3,72],[3.5,69]],
    };
    const swing = off => off % 1 === 0.5 ? off + 0.16 : off; // croches swinguées

    for (let i = 0; i < 4; i++) AudioEngine.rim(startTime - (4 - i) * spb); // count-in

    for (let bar = 0; bar < Song.bars; bar++) {
      const t0 = startTime + bar * 4 * spb;
      const prog = bar % 4;
      const root = roots[prog];
      // batterie
      AudioEngine.kick(t0); AudioEngine.kick(t0 + 2 * spb);
      if (bar >= 4) AudioEngine.kick(t0 + 3.5 * spb);
      AudioEngine.snare(t0 + spb); AudioEngine.snare(t0 + 3 * spb);
      for (let e = 0; e < 8; e++) AudioEngine.hat(t0 + swing(e * 0.5) * spb, false);
      AudioEngine.hat(t0 + swing(3.5) * spb, true);
      // basse en 8ths droites avec octaves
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

function flashGameBtn() {
  const el = document.getElementById('gbtn1');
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

/* ================= MINI-JEU UNIQUE : « LE CHAT BATTEUR » ================= */
const Song = { title: 'MINOU GROOVE', bpm: 112, bars: 8 };

// Un seul bouton (A). Mesures 1-4 : chaque temps. 5-6 : temps 2 & 4. 7-8 : les « et ».
function buildChart() {
  const events = [];
  for (let bar = 0; bar < Song.bars; bar++) {
    const base = bar * 4;
    if (bar < 4) {
      for (let i = 0; i < 4; i++) events.push({ beat: base + i, btn: 0 });
    } else if (bar < 6) {
      events.push({ beat: base + 1, btn: 0 });
      events.push({ beat: base + 3, btn: 0 });
    } else {
      for (let i = 0; i < 4; i++) events.push({ beat: base + i + 0.5, btn: 0 });
    }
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
  catPose: 'idle',       // idle | hit | miss
  catPoseT: 0,
  drumFlash: 0,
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
    this.catPose = 'idle';
    this.state = 'countdown';
    this.leadIn = 4 * spb;
    this.startTime = AudioEngine.now() + this.leadIn;
    this.chart.forEach(n => { n.time = this.startTime + n.beat * spb; });
    Music.schedule(this.startTime, spb);
    updateHud();
    showOverlay(false);
    cancelAnimationFrame(this.raf);
    this._loop();
  },

  songTime() { return AudioEngine.now() - this.startTime; },
  spb() { return 60 / Song.bpm; },

  handleInput() {
    playPad(0); // le chat frappe la grosse caisse
    flashGameBtn();
    if (this.state !== 'playing') return;
    const now = AudioEngine.now();
    let best = null, bestDt = Infinity;
    for (const n of this.chart) {
      if (n.hit) continue;
      const dt = Math.abs(n.time - now);
      if (dt < bestDt) { bestDt = dt; best = n; }
      if (n.time - now > this.MISS) break;
    }
    if (best && bestDt <= this.MISS) {
      best.hit = true;
      this.drumFlash = now;
      if (bestDt <= this.PERFECT) this._judge('PERFECT', 300, '#2ee6d6');
      else if (bestDt <= this.GOOD) this._judge('GOOD', 100, '#ffd23c');
      else this._judge('±', 50, '#ff6b4a');
    } else {
      this._breakCombo();
      this._setPose('miss');
    }
  },

  _setPose(p) { this.catPose = p; this.catPoseT = AudioEngine.now(); },

  _judge(label, pts, color) {
    this.score += pts;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (label === 'PERFECT') this.judgments.perfect++; else this.judgments.good++;
    this._setPose('hit');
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
        this._setPose('miss');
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

  /* ---------- rendu ---------- */
  _render() {
    const cv = document.getElementById('stage');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const now = AudioEngine.now();
    const spb = this.spb();
    const st = this.songTime();
    const beat = st / spb;

    ctx.fillStyle = '#0a0a10';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#14141f';
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const ground = H - 110;
    // sol
    ctx.strokeStyle = '#2a2a3a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(40, ground + 60); ctx.lineTo(W - 40, ground + 60); ctx.stroke();
    ctx.lineWidth = 1;

    this._drawDrum(ctx, W, H, now, ground, beat);
    this._drawSticks(ctx, W, H, now, ground);
    this._drawCat(ctx, W, H, beat, now, ground);
    this._drawTickStrip(ctx, W, H, beat);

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
      ctx.fillText(p.text, W / 2, 90 - i * 30 - age * 40);
      ctx.globalAlpha = 1;
    });
  },

  // grosse caisse avec le logo
  _drawDrum(ctx, W, H, now, ground, beat) {
    const cx = W * 0.68, cy = ground + 10, r = 55;
    const flash = Math.max(0, 1 - (now - this.drumFlash) / 0.15);
    ctx.fillStyle = flash > 0 ? '#5a3a1a' : '#241a30';
    ctx.strokeStyle = flash > 0 ? '#ffd23c' : '#ff9f1c';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = flash > 0 ? '#ffd23c' : '#ff9f1c';
    ctx.font = '9px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RYTHM', cx, cy - 4);
    ctx.fillText('//BOX', cx, cy + 10);
    // anneau de pulsation au temps fort
    if (beat >= 0) {
      const frac = (beat % 1 + 1) % 1;
      ctx.strokeStyle = `rgba(255,159,28,${0.5 * (1 - frac)})`;
      ctx.beginPath(); ctx.arc(cx, cy, r + 8 + frac * 18, 0, Math.PI * 2); ctx.stroke();
    }
  },

  // baguettes qui arrivent sur le tambour, une par événement à venir
  _drawSticks(ctx, W, H, now, ground) {
    const targetX = W * 0.68 - 55, targetY = ground - 20;
    const travel = 2 * this.spb();
    for (const n of this.chart) {
      if (n.hit) continue;
      const dt = n.time - now;
      if (dt > travel || dt < -0.1) continue;
      const p = Math.max(0, 1 - dt / travel); // 0 = loin, 1 = sur le tambour
      const x = W + 40 - p * (W + 40 - targetX);
      const y = targetY - 120 - Math.sin(p * Math.PI) * 60;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.6 + p * 0.6);
      ctx.fillStyle = p > 0.9 ? '#ffd23c' : '#c9a06a';
      ctx.fillRect(-22, -4, 40, 8);
      ctx.fillStyle = '#8a6a42';
      ctx.beginPath(); ctx.arc(20, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // indication
    const next = this.chart.find(n => !n.hit && n.time - now > -0.2);
    if (next && next.time - now < 0.6 && next.time - now > -0.2) {
      ctx.fillStyle = '#2ee6d6';
      ctx.font = 'bold 26px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('A !', W * 0.68, ground - 100);
    }
  },

  // pixel-cat orange inspiré du Chat Mistral
  _drawCat(ctx, W, H, beat, now, ground) {
    const bob = beat >= 0 ? Math.sin(beat * Math.PI * 2) * 3 : 0;
    const poseAge = now - this.catPoseT;
    const pose = poseAge > 0.45 ? 'idle' : this.catPose;
    const squash = pose === 'hit' ? 1 - Math.min(1, poseAge / 0.12) * 0.25 : 1;
    const x = W * 0.3, y = ground + 58 + bob;
    const s = 1.6; // échelle pixel

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s * (2 - squash) / 2 + 0.5, s * squash);
    const ORANGE = '#ff9f1c', DARK = '#e07f00';
    // queue
    ctx.fillStyle = ORANGE;
    ctx.fillRect(26, -34, 14, 8);
    ctx.fillRect(36, -42, 8, 12);
    // pattes
    ctx.fillStyle = DARK;
    ctx.fillRect(-14, -10, 10, 10);
    ctx.fillRect(6, -10, 10, 10);
    // corps
    ctx.fillStyle = ORANGE;
    ctx.fillRect(-20, -34, 42, 26);
    // tête
    ctx.fillRect(-16, -62, 34, 28);
    // oreilles
    ctx.beginPath(); ctx.moveTo(-16, -62); ctx.lineTo(-12, -74); ctx.lineTo(-4, -62); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, -62); ctx.lineTo(12, -74); ctx.lineTo(18, -62); ctx.closePath(); ctx.fill();
    // yeux
    if (pose === 'miss') {
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      for (const ex of [-8, 8]) {
        ctx.beginPath();
        ctx.moveTo(ex - 4, -54); ctx.lineTo(ex + 4, -46);
        ctx.moveTo(ex + 4, -54); ctx.lineTo(ex - 4, -46);
        ctx.stroke();
      }
      // goutte de sueur
      ctx.fillStyle = '#4ac8ff';
      ctx.beginPath(); ctx.arc(24, -58, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#fff';
      ctx.fillRect(-12, -56, 8, 8);
      ctx.fillRect(4, -56, 8, 8);
      ctx.fillStyle = '#111';
      ctx.fillRect(-9, -54, 3, 4);
      ctx.fillRect(7, -54, 3, 4);
      // sourire
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(1, -46, 6, 0.2, Math.PI - 0.2); ctx.stroke();
    }
    // bras qui frappe
    ctx.fillStyle = ORANGE;
    if (pose === 'hit') {
      ctx.save();
      ctx.rotate(-1.2);
      ctx.fillRect(14, -52, 18, 8);
      ctx.restore();
      // baguette en main
      ctx.strokeStyle = '#c9a06a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(28, -56); ctx.lineTo(44, -70); ctx.stroke();
    } else {
      ctx.fillRect(14, -34, 14, 8);
    }
    ctx.restore();
  },

  // bande de temps en bas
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
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath(); ctx.arc(x(n.beat), y, 6, 0, Math.PI * 2); ctx.fill();
    }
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
    if (i === 0) Game.handleInput();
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
    if (k === 'a' || k === ' ') { e.preventDefault(); Game.handleInput(); }
  } else if (k in STUDIO_KEYS) {
    handlePadInput(STUDIO_KEYS[k]);
  }
});

document.getElementById('gbtn1').addEventListener('pointerdown', e => { e.preventDefault(); if (gameMode) Game.handleInput(); });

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
    <h2>LE CHAT BATTEUR</h2>
    <p>Le chat attend derrière sa batterie. Quand une baguette atteint le tambour, appuie sur <b>A</b> (ou <b>ESPACE</b>) pile sur le temps !</p>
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
