import { isMuted, toggleMute, getVolume, setVolume } from './audio.js';
import { pathX } from './world.js';

const CSS = `
#menu { z-index: 6; align-items: center; text-align: center; gap: 12px; padding: 16px; overflow: auto; justify-content: safe center; background: radial-gradient(#0000 20%, #04120ccc); animation: rise .8s ease; }
@keyframes rise { from { opacity: 0; transform: translateY(14px); } }
#menu h1 { font-size: clamp(24px, 8vmin, 60px); letter-spacing: 3px; text-transform: uppercase; color: #ffe2a0; text-shadow: 0 0 22px #f2a43a88, 0 3px 4px #000; }
#menu button, #pause button.big { width: min(260px, 80vw); padding: 11px; font: 700 18px Georgia, serif; color: #fff3d0; background: linear-gradient(#2f5a3ee6, #132a1fe6); border: 2px solid #d9a93a; border-radius: 8px; transition: transform .15s; }
#menu button:active, #pause button:active { transform: scale(.95); }
#menu button:disabled { opacity: .4; }
#pause { position: fixed; inset: 0; z-index: 7; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 12px; overflow: auto; background: #04120ce6; animation: rise .25s ease; }
#settings { display: flex; flex-direction: column; align-items: center; gap: 12px; }
#panel { position: static !important; transform: none !important; }
.bar { font-family: Georgia, serif !important; letter-spacing: 1px; }
.bar i { height: 11px !important; border: 1px solid #e8c56a !important; border-radius: 8px; box-shadow: 0 0 0 2px #0008, inset 0 3px 3px #fff6; }
.spell, #attack, #jump { border: 2px solid #e8c56a !important; box-shadow: 0 3px 8px #0009, inset 0 0 12px #fff5; }
#pausebtn { position: fixed; left: 50%; transform: translateX(-50%); top: calc(8px + env(safe-area-inset-top)); width: 40px; height: 40px; border-radius: 50%; border: 1px solid #e8c56a; background: #0008; color: #fff; }
#weapon { position: fixed; left: 14px; top: calc(142px + env(safe-area-inset-top)); padding: 7px 10px; border-radius: 8px; border: 1px solid #e8c56a; background: #0008; color: #fff; font-size: 12px; }
@media (max-width: 360px) { .spell { right: 116px; width: 50px !important; height: 50px !important; } }`;
const KEY = 'jungle-save';

export function createUI({ pos, combat, magic, getYaw, setYaw, lock }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const $ = id => document.getElementById(id);
  const start = $('play').onclick;
  let save = null, mode = null, paused = false, timer = 0;
  try { save = JSON.parse(localStorage.getItem(KEY)); } catch {}

  $('menu').innerHTML = `<h1>Jungle<br>The Last Survivor</h1>
    <button id="play">New Game</button><button id="cont">Continue</button>
    <button id="surv">Survival Mode</button><button id="opts">Settings</button>`;
  $('hud').insertAdjacentHTML('beforeend', '<button id="pausebtn" aria-label="Pause">❚❚</button>');
  document.body.insertAdjacentHTML('beforeend', `<div id="pause" hidden><h2 id="ptitle"></h2>
    <button class="big" id="resume"></button><div id="settings"><button class="big" id="sound"></button></div>
    <button class="big" id="open">Settings</button><button class="big" id="home">Main Menu</button></div>`);
  for (const [kind, label] of [['effects', 'Effects volume'], ['ambience', 'Ambience volume']]) {
    $('settings').insertAdjacentHTML('beforeend', `<label style="text-align:center">${label}<br><input type="range" min="0" max="1" step="0.05" style="width:min(240px,75vw);touch-action:pan-x"></label>`);
    const slider = $('settings').lastElementChild.querySelector('input');
    slider.value = getVolume(kind);
    slider.oninput = () => setVolume(kind, Number(slider.value));
  }
  const panel = $('panel');
  $('gear').remove();
  $('settings').prepend(panel);
  panel.addEventListener('click', () => { panel.hidden = false; });

  function show(title, settingsOnly) {
    $('pause').hidden = false;
    $('ptitle').textContent = title;
    $('resume').textContent = settingsOnly ? 'Back' : 'Resume';
    $('settings').hidden = !settingsOnly;
    panel.hidden = false;
    $('open').hidden = $('home').hidden = settingsOnly;
    $('sound').textContent = isMuted() ? 'Sound: Off' : 'Sound: On';
  }
  function pause() {
    if (!mode || paused || combat.dead) return;
    paused = true;
    document.exitPointerLock?.();
    show('Paused', false);
  }
  function store() {
    if (mode !== 'story' || combat.dead) return;
    const data = { ...combat.state(), magic: magic.unlocked, x: pos.x, z: pos.z, yaw: getYaw() };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  }
  function begin(kind) {
    mode = kind;
    start();
  }

  $('cont').disabled = !save;
  $('play').onclick = () => {
    if (save && !confirm('Start a new story? Your saved progress will be replaced.')) return;
    begin('story');
    store();
  };
  $('cont').onclick = () => {
    combat.load(save);
    if (save.magic) magic.unlock();
    pos.set(save.x, 0, save.z);
    setYaw(save.yaw);
    begin('story');
  };
  $('surv').onclick = () => {
    combat.load({ opened: true, armed: true });
    magic.unlock();
    combat.survive();
    pos.set(pathX(2), 0, 2);
    begin('survival');
  };
  $('opts').onclick = () => show('Settings', true);
  $('pausebtn').onclick = pause;
  $('open').onclick = () => show('Settings', true);
  $('sound').onclick = () => { toggleMute(); show('Settings', true); };
  $('resume').onclick = () => {
    if ($('resume').textContent === 'Back' && mode) return show('Paused', false);
    $('pause').hidden = true;
    paused = false;
    if (mode) lock();
  };
  // Reloading gives a completely clean world for the next choice
  $('home').onclick = () => { store(); location.reload(); };
  addEventListener('keydown', e => { if (e.code === 'KeyP') pause(); });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { store(); pause(); } });

  return {
    get paused() { return paused; },
    update(dt, camera, now) {
      if (!mode) {   // slow cinematic camera behind the main menu
        camera.position.y += 0.8;
        camera.rotation.set(-0.02, Math.sin(now * 0.00012) * 0.8, 0);
      } else if (!paused && (timer += dt) > 2) { timer = 0; store(); }
    }
  };
}
