// All sounds are generated in code, so there are no audio files to download
let ctx, wind, muted = false;
try { muted = localStorage.getItem('jungle-muted') === '1'; } catch {}

function tone(from, to, time, volume = 0.12, type = 'sine', delay = 0) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + time);
}

const SOUNDS = {
  click: () => tone(600, 900, 0.07, 0.08),
  attack: () => tone(900, 120, 0.18, 0.1, 'sawtooth'),
  pickup: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.1, 'triangle', i * 0.1)),
  spell: () => { tone(200, 900, 0.3, 0.09, 'square'); tone(1200, 300, 0.4, 0.07); }
};

// Browsers only allow sound after the player touches or presses something
function unlock() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) data[i] = last = last * 0.97 + (Math.random() - 0.5) * 0.1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  wind = ctx.createGain();
  wind.gain.value = muted ? 0 : 0.25;
  source.connect(wind).connect(ctx.destination);
  source.start();
  setInterval(() => {   // occasional bird calls
    if (document.hidden || Math.random() < 0.5) return;
    const f = 1800 + Math.random() * 1500;
    for (let i = 0; i < 3; i++) tone(f, f * 1.3, 0.1, 0.03, 'sine', i * 0.14);
  }, 2500);
}
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);
addEventListener('sfx', e => SOUNDS[e.detail]?.());
addEventListener('click', e => { if (e.target.tagName === 'BUTTON') SOUNDS.click(); });
document.addEventListener('visibilitychange', () => { document.hidden ? ctx?.suspend() : ctx?.resume(); });

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  if (wind) wind.gain.value = muted ? 0 : 0.25;
  try { localStorage.setItem('jungle-muted', muted ? '1' : '0'); } catch {}
}
