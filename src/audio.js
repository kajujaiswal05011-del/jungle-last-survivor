// All sounds are generated in code (original, no audio files or licences needed)
let ctx, noiseBuffer, master, fxBus, ambBus, voice, voiceEnd = 0, voiceRank = 0;
let muted = false;
const volume = { effects: 0.8, ambience: 0.6 };
try {
  muted = localStorage.getItem('jungle-muted') === '1';
  Object.assign(volume, JSON.parse(localStorage.getItem('jungle-volume')));
} catch {}
const lastPlayed = {};
const rand = (a, b) => a + Math.random() * (b - a);

function node(type, to, settings = {}) {
  const n = ctx[type]();
  for (const [k, v] of Object.entries(settings)) n[k].value = v;
  n.connect(to);
  return n;
}
// Fade in and out so nothing clicks
function envelope(to, level, t, time) {
  const g = node('createGain', to);
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.04, time / 4));
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  return g;
}
function sweep(param, from, to, t, time) {
  param.setValueAtTime(from, t);
  param.exponentialRampToValueAtTime(to, t + time);
}
function tone(from, to, time, level = 0.12, type = 'sine', delay = 0, out = fxBus) {
  const o = ctx.createOscillator(), t = ctx.currentTime + delay;
  o.type = type;
  sweep(o.frequency, from, to, t, time);
  o.connect(envelope(out, level, t, time));
  o.start(t);
  o.stop(t + time);
}
function noise(from, to, time, level = 0.2, filter = 'bandpass', delay = 0, out = fxBus) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), t = ctx.currentTime + delay;
  s.buffer = noiseBuffer;
  s.loop = true;
  f.type = filter;
  sweep(f.frequency, from, to, t, time);
  s.connect(f).connect(envelope(out, level, t, time));
  s.start(t, Math.random() * 2);
  s.stop(t + time);
}
const chime = (notes, gap, length, level, delay = 0, out) =>
  notes.forEach((f, i) => tone(f, f * 1.01, length, level, 'triangle', delay + i * gap, out));
const crackle = (count, span, level, delay, high = 3000) => {
  for (let i = 0; i < count; i++) noise(rand(high * 0.5, high), high * 0.4, rand(0.02, 0.07), level, 'bandpass', delay + Math.random() * span);
};

const SOUNDS = {
  click: () => tone(600, 900, 0.07, 0.08),
  select: () => chime([880, 1320], 0.05, 0.15, 0.08),
  attack: () => tone(900, 120, 0.18, 0.1, 'sawtooth'),
  pickup: () => chime([523, 659, 784, 1047], 0.1, 0.3, 0.1),
  lowmana: () => chime([330, 247], 0.14, 0.2, 0.12),
  hum: () => chime([392, 587, 784], 0.4, 1.8, 0.025, 0, ambBus),

  'charge-Fire': () => { tone(90, 420, 0.55, 0.12, 'sawtooth'); noise(200, 1800, 0.55, 0.15); },
  'launch-Fire': () => { noise(1600, 250, 0.5, 0.45); tone(260, 80, 0.4, 0.12, 'sawtooth'); },
  'impact-Fire': () => {
    noise(1200, 60, 0.9, 0.7, 'lowpass');
    tone(110, 35, 0.6, 0.35);
    noise(700, 500, 2.2, 0.07, 'lowpass', 0.4);   // lingering burn
    crackle(14, 2.2, 0.09, 0.4);
  },
  'charge-Ice': () => chime([1047, 1319, 1568, 2093], 0.1, 0.35, 0.07),
  'launch-Ice': () => { noise(3000, 7000, 0.5, 0.2, 'highpass'); tone(1400, 500, 0.45, 0.08); },
  'impact-Ice': () => {
    noise(5000, 900, 0.5, 0.3);
    tone(300, 90, 0.4, 0.15, 'triangle');
    crackle(12, 0.35, 0.25, 0.3, 8000);                       // shatter
    chime([2637, 2093, 3136, 1760], 0.05, 0.25, 0.06, 0.3);
  },
  'charge-Bolt': () => { tone(60, 240, 0.7, 0.1, 'square'); crackle(16, 0.7, 0.14, 0, 5000); },
  'launch-Bolt': () => { noise(9000, 2000, 0.15, 0.6, 'highpass'); tone(2400, 90, 0.18, 0.15, 'sawtooth'); },
  'impact-Bolt': () => {
    noise(900, 50, 1.6, 0.8, 'lowpass', 0.05);   // thunder
    tone(70, 28, 1.3, 0.35, 'sine', 0.05);
    crackle(20, 0.6, 0.18, 0.1, 6000);
  },
  // Book ritual, timed to match the animation
  ritual: () => {
    for (const f of [110, 165.5, 221]) tone(f, f * 1.02, 4.8, 0.06, 'triangle');
    noise(300, 900, 4.8, 0.05);
    noise(1500, 4000, 0.35, 0.25, 'bandpass', 0.6);      // pages
    noise(2500, 1200, 0.3, 0.2, 'bandpass', 0.95);
    for (let i = 0; i < 8; i++) tone(440 * 2 ** (i / 6), 450 * 2 ** (i / 6), 0.6, 0.06, 'sine', 1.6 + i * 0.35);
  },
  unlock: () => { chime([523, 659, 784, 1047, 1319, 1568], 0.08, 1.4, 0.09); noise(2000, 9000, 1.2, 0.12, 'highpass'); },
  // Temple crystal awakening
  crystal: () => {
    for (const f of [220, 330, 440]) tone(f, f * 2, 3.5, 0.05);
    chime([784, 988, 1175, 1568, 1976], 0.35, 1.4, 0.08, 0.3);
    noise(3000, 8000, 2.5, 0.06, 'highpass', 0.5);
  },
  // Temple awakening: deep boom, rising choir, then a bright wave
  awaken: () => {
    SOUNDS.crystal();
    tone(60, 30, 2, 0.35);
    for (const f of [131, 196, 262, 330]) tone(f, f * 1.5, 4.5, 0.05, 'triangle', 0.3);
    noise(200, 5000, 1.6, 0.2, 'bandpass', 0.8);
    chime([1047, 1319, 1568, 2093], 0.12, 1.8, 0.07, 2.4);
  },
  // Ancient Shield: raise, block and fade
  shield: () => { tone(180, 540, 0.5, 0.14, 'triangle'); chime([659, 988, 1319], 0.06, 0.8, 0.07); noise(800, 4000, 0.5, 0.1); },
  block: () => { tone(1200, 500, 0.25, 0.2, 'triangle'); noise(5000, 2000, 0.12, 0.25, 'highpass'); },
  shieldend: () => chime([988, 659, 440], 0.1, 0.35, 0.07),
  // Hidden stone door: a shudder, long grinding, then a heavy thud
  door: () => {
    noise(180, 90, 0.6, 0.5, 'lowpass');
    noise(420, 160, 2.5, 0.45, 'lowpass', 0.5);
    noise(900, 600, 2.3, 0.08, 'bandpass', 0.6);
    crackle(30, 2.4, 0.14, 0.5, 1500);
    tone(48, 34, 2.8, 0.18, 'triangle');
    noise(250, 50, 0.6, 0.7, 'lowpass', 2.85);
    tone(80, 30, 0.6, 0.35, 'sine', 2.85);
  },
  // Ruins inscription: grinding stone, then a low call
  inscription: () => {
    noise(300, 60, 2.5, 0.5, 'lowpass');
    crackle(14, 2, 0.12, 0.1, 1200);
    for (const f of [98, 147]) tone(f, f * 0.98, 3.5, 0.1, 'triangle', 0.4);
    chime([392, 466, 587], 0.5, 1.6, 0.06, 1);
  }
};

// Monster voice: a rough, wobbling growl
function growl(out, pitch, time, level, end = 0.7, delay = 0) {
  const p = pitch * rand(0.85, 1.18);
  for (const detune of [1, 1.07, 0.5]) tone(p * detune, p * detune * end, time, level * 0.5, 'sawtooth', delay, out);
  for (let i = 0; i < time / 0.07; i++) noise(p * 6, p * 3, 0.06, level * 0.5, 'bandpass', delay + i * 0.07, out);
}
// [priority, length in seconds, sound]
const MONSTER = {
  breathe: [1, 1.6, o => { noise(250, 450, 0.8, 0.18, 'lowpass', 0, o); noise(400, 180, 0.8, 0.12, 'lowpass', 0.8, o); }],
  grumble: [1, 0.9, o => growl(o, 65, 0.9, 0.14)],
  chase: [2, 0.8, o => growl(o, rand(95, 130), 0.7, 0.35, rand(0.6, 1.2))],
  spawn: [3, 2, o => { growl(o, 55, 1.9, 0.4, 1.5); noise(150, 60, 2, 0.3, 'lowpass', 0, o); }],
  alert: [3, 0.9, o => { growl(o, 90, 0.35, 0.35, 1.4); growl(o, 140, 0.5, 0.4, 0.6, 0.35); }],
  bite: [4, 0.4, o => { growl(o, 170, 0.2, 0.4); noise(3500, 500, 0.09, 0.6, 'bandpass', 0.16, o); tone(180, 50, 0.15, 0.3, 'square', 0.18, o); }],
  pain: [4, 0.4, o => growl(o, rand(210, 280), 0.3, 0.35, 0.55)],
  snort: [2, 0.5, o => { noise(700, 200, 0.18, 0.5, 'bandpass', 0, o); noise(600, 180, 0.2, 0.5, 'bandpass', 0.24, o); }],
  charge: [4, 1.2, o => { growl(o, 75, 1.2, 0.45, 1.8); noise(120, 80, 1.2, 0.5, 'lowpass', 0, o); }],
  squeal: [4, 0.5, o => { tone(rand(700, 900), 300, 0.4, 0.3, 'sawtooth', 0, o); noise(2500, 900, 0.3, 0.2, 'bandpass', 0, o); }],
  boarDeath: [5, 1.5, o => { tone(800, 90, 1.2, 0.35, 'sawtooth', 0, o); noise(400, 60, 0.6, 0.5, 'lowpass', 0.9, o); }],
  death: [5, 2, o => { growl(o, 200, 1.8, 0.5, 0.2); tone(90, 25, 0.8, 0.4, 'sine', 1.3, o); noise(500, 60, 0.6, 0.4, 'lowpass', 1.4, o); }]
};

function monsterSound({ name, level, pan }) {
  if (!ctx || muted || level <= 0.01) return;
  const now = ctx.currentTime;
  const channel = () => {
    const panner = ctx.createStereoPanner ? node('createStereoPanner', fxBus, { pan }) : fxBus;
    return node('createGain', panner, { gain: level });
  };
  if (name === 'step') {
    if (now - (lastPlayed.step ?? 0) < 0.18) return;
    lastPlayed.step = now;
    const out = channel();
    noise(rand(180, 320), 60, 0.12, 0.5, 'lowpass', 0, out);
    noise(rand(1500, 2500), 900, 0.05, 0.05, 'bandpass', 0.02, out);
    return;
  }
  const [rank, length, play] = MONSTER[name];
  if (now < voiceEnd && rank <= voiceRank) return;            // one voice at a time
  if (now < voiceEnd) voice.gain.setTargetAtTime(0, now, 0.03);
  voice = channel();
  voiceEnd = now + length;
  voiceRank = rank;
  play(voice);
}

function setLevels() {
  if (!ctx) return;
  master.gain.value = muted ? 0 : 1;
  fxBus.gain.value = volume.effects;
  ambBus.gain.value = volume.ambience;
}

// Browsers only allow sound after the player touches or presses something
function unlock() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  master = node('createGain', node('createDynamicsCompressor', ctx.destination));
  fxBus = node('createGain', master);
  ambBus = node('createGain', master);
  setLevels();
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuffer;
  wind.loop = true;
  wind.connect(node('createBiquadFilter', node('createGain', ambBus, { gain: 0.07 }), { frequency: 350 }));
  wind.start();
  setInterval(() => {   // occasional bird calls
    if (document.hidden || muted || Math.random() < 0.5) return;
    const f = rand(1800, 3300);
    for (let i = 0; i < 3; i++) tone(f, f * 1.3, 0.1, 0.05, 'sine', i * 0.14, ambBus);
  }, 2500);
}
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);
addEventListener('sfx', e => {
  if (!ctx || muted || ctx.currentTime - (lastPlayed[e.detail] ?? -9) < 0.12) return;
  lastPlayed[e.detail] = ctx.currentTime;
  SOUNDS[e.detail]?.();
});
addEventListener('msfx', e => monsterSound(e.detail));
addEventListener('click', e => {
  if (e.target.tagName === 'BUTTON') dispatchEvent(new CustomEvent('sfx', { detail: e.target.classList.contains('spell') ? 'select' : 'click' }));
});
document.addEventListener('visibilitychange', () => { document.hidden ? ctx?.suspend() : ctx?.resume(); });

export const isMuted = () => muted;
export const getVolume = kind => volume[kind];
export function setVolume(kind, value) {
  volume[kind] = value;
  setLevels();
  try { localStorage.setItem('jungle-volume', JSON.stringify(volume)); } catch {}
}
export function toggleMute() {
  muted = !muted;
  setLevels();
  try { localStorage.setItem('jungle-muted', muted ? '1' : '0'); } catch {}
}
