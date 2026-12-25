import * as THREE from 'three';
import { heightAt, pathX, LIMIT } from './world.js';
import { createThornback } from './monsters.js';

const CSS = `
.bar { position: fixed; top: calc(14px + env(safe-area-inset-top)); width: min(38vw, 220px); font: 700 13px system-ui; text-shadow: 0 1px 2px #000; pointer-events: none; }
.bar i { display: block; height: 12px; margin-top: 4px; background: #d9432f; border: 1px solid #fff; transform-origin: left; }
#hp { left: 14px; } #hp i { background: #58c04a; } #mhp { right: 14px; }
#attack { position: fixed; right: calc(28px + env(safe-area-inset-right)); bottom: calc(136px + env(safe-area-inset-bottom)); width: 84px; height: 84px; border-radius: 50%; border: 2px solid #fff; background: #9a2b1fcc; color: #fff; font: 700 16px system-ui; touch-action: none; }
@media (pointer: fine) { #attack { display: none; } }
#hurt { position: fixed; inset: 0; pointer-events: none; box-shadow: inset 0 0 90px 30px #c00; opacity: 0; }
#msg { position: fixed; top: 22%; width: 100%; text-align: center; font: 700 24px Georgia, serif; text-shadow: 0 2px 4px #000; pointer-events: none; }
#use { position: fixed; left: 50%; bottom: calc(190px + env(safe-area-inset-bottom)); transform: translateX(-50%); white-space: nowrap; padding: 13px 24px; border: 2px solid #fff; border-radius: 30px; background: #12281fee; color: #fff; font: 700 17px system-ui; touch-action: none; }
#retry { position: fixed; top: 58%; left: 50%; transform: translateX(-50%); padding: 14px 40px; border: 0; border-radius: 6px; background: #f2b23a; font: 700 20px system-ui; }`;

export function createCombat({ scene, camera, canvas, pos, solids, getYaw, isPlaying, reset }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const hud = document.getElementById('hud');
  hud.insertAdjacentHTML('beforeend', `<div id="hurt"></div>
    <div class="bar" id="hp">You<i></i></div><div class="bar" id="mhp" hidden>Monster<i></i></div>
    <div id="msg"></div><button id="attack" hidden>Attack</button><button id="use" hidden></button><button id="retry" hidden>Try again</button>`);
  const $ = id => document.getElementById(id);

  const mat = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
  function part(parent, geometry, material, x, y, z) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // Monster (it faces +z)
  const skin = mat(0x6a3d7c), bone = mat(0xe8dcb5);
  const eye = new THREE.MeshBasicMaterial({ color: 0xffdd22 });
  const monster = new THREE.Group();
  part(monster, new THREE.DodecahedronGeometry(0.6), skin, 0, 0.8, 0);
  part(monster, new THREE.IcosahedronGeometry(0.4, 0), skin, 0, 1.25, 0.45);
  for (const x of [-0.16, 0.16]) {
    part(monster, box(0.12, 0.09, 0.08), eye, x, 1.33, 0.82);
    part(monster, new THREE.ConeGeometry(0.1, 0.45, 5), bone, x * 1.6, 1.7, 0.45).rotation.z = -x * 2;
    part(monster, box(0.07, 0.16, 0.07), bone, x * 0.8, 1.07, 0.8);
  }
  const legs = [-1, 1].flatMap(x => [-1, 1].map(z =>
    part(monster, box(0.2, 0.55, 0.2).translate(0, -0.27, 0), skin, x * 0.35, 0.55, z * 0.3)));
  scene.add(monster);

  // Dagger held in front of the camera
  const dagger = new THREE.Group();
  part(dagger, box(0.035, 0.28, 0.012), mat(0xdfe6ea), 0, 0.18, 0);
  part(dagger, box(0.12, 0.025, 0.035), mat(0xd9a93a), 0, 0.03, 0);
  part(dagger, box(0.035, 0.12, 0.035), mat(0x4a2c17), 0, -0.04, 0);
  camera.add(dagger);
  scene.add(camera);
  dagger.visible = false;

  // The same dagger lies in the chest until it is collected
  const chest = scene.getObjectByName('chest');
  const lid = chest.getObjectByName('lid');
  const loot = dagger.clone();
  loot.visible = false;
  loot.position.set(0, 0.76, 0.05);
  loot.rotation.set(0, 0, Math.PI / 2);
  loot.scale.setScalar(2);
  chest.add(loot);
  let opened = false, armed = false, cool = 0, note = 0;
  const nearChest = () => Math.hypot(pos.x - chest.position.x, pos.z - chest.position.z) < 2.6;

  function use() {
    if (!isPlaying() || hp <= 0 || armed || !nearChest()) return;
    if (!opened) { opened = loot.visible = true; return; }
    armed = dagger.visible = true;
    dispatchEvent(new CustomEvent('sfx', { detail: 'pickup' }));
    loot.visible = false;
    $('attack').hidden = false;
    $('msg').textContent = 'You found the Ancient Dagger!';
    note = 3;
    navigator.vibrate?.(60);
  }

  const HOME = { x: pathX(-20), z: -20 };   // far from the chest
  let MAX_HP = 200, wave = 0;   // wave stays 0 in story mode
  const target = new THREE.Vector2();
  let hp, mhp, state, timer, bite, swing = 0, flash = 0, hurt = 0, walk = 0, slowed = 0;
  let announced = false, before = 'idle', voiceTimer = 2, stride = 0;
  let shieldUnlocked = false, guard = () => false;   // Ancient Shield
  // Louder when close, and panned towards the monster's side
  function cry(name, at = monster.position) {
    const dx = at.x - pos.x, dz = at.z - pos.z, d = Math.hypot(dx, dz) || 1, yaw = getYaw();
    let level = Math.max(0, 1 - d / 32) ** 1.5;
    if (name === 'spawn' || name === 'death') level = Math.max(level, 0.3);
    const pan = THREE.MathUtils.clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d, -0.9, 0.9);
    dispatchEvent(new CustomEvent('msfx', { detail: { name, level, pan } }));
  }

  function start(keepSlain = false) {
    const slain = keepSlain && mhp <= 0;
    hp = 100;
    mhp = MAX_HP;
    state = 'idle';
    timer = 2;
    announced = false;
    before = 'idle';
    bite = hurt = slowed = 0;
    monster.position.set(HOME.x, heightAt(HOME.x, HOME.z), HOME.z);
    monster.rotation.set(0, 0, 0, 'YXZ');
    monster.visible = true;
    $('msg').textContent = '';
    $('retry').hidden = true;
    if (slain) { mhp = 0; state = 'dead'; timer = 0; }
    bars();
  }
  function bars() {
    $('hp').lastElementChild.style.transform = `scaleX(${hp / 100})`;
  }

  // All enemies share one list
  const purple = {
    name: 'Monster', radius: 0.9, root: monster,
    get hp() { return mhp; },
    get maxHp() { return MAX_HP; },
    get alive() { return mhp > 0; },
    get engaged() { return state === 'chase'; },
    center: () => monster.position.clone().setY(monster.position.y + 0.9),
    damage: amount => damage(amount),
    slow: seconds => { slowed = seconds; },
    push(x, z) {
      bite = Math.max(bite, 0.45);   // a hit makes the monster flinch
      monster.position.x += x * 0.7;
      monster.position.z += z * 0.7;
    }
  };
  function hitPlayer(amount) {
    if (hp <= 0 || guard()) return;   // blocked by the Ancient Shield
    hp = Math.max(0, hp - amount);
    hurt = 1;
    navigator.vibrate?.(120);
    bars();
    if (hp === 0) {
      $('msg').textContent = 'You were defeated';
      $('retry').hidden = false;
      document.exitPointerLock?.();
    }
  }
  const boar = createThornback({
    scene, pos, solids, hitPlayer, cry: (name, at) => cry(name, at),
    onDeath: text => { $('msg').textContent = text; note = 3; }
  });
  const enemies = [purple, boar];

  function attack() {
    if (!armed || !isPlaying() || hp <= 0 || cool > 0) return;
    cool = 0.7;
    swing = 0.3;
    dispatchEvent(new CustomEvent('sfx', { detail: 'attack' }));
    const yaw = getYaw();
    let target = null, best = Infinity, tx = 0, tz = 0;
    for (const e of enemies) {
      if (!e.alive) continue;
      const dx = e.root.position.x - pos.x, dz = e.root.position.z - pos.z, d = Math.hypot(dx, dz) || 1;
      const facing = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
      if (d <= 1.9 + e.radius && facing >= 0.6 && d < best) { target = e; best = d; tx = dx / d; tz = dz / d; }
    }
    if (!target) return;
    target.damage(25);
    target.push(tx, tz);
    navigator.vibrate?.(30);
  }

  // The health bar shows the closest enemy that is fighting or nearby
  function enemyBar() {
    let shown = null, best = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.root.position.x - pos.x, e.root.position.z - pos.z);
      if (e.alive && (e.engaged || d < 14) && d < best) { shown = e; best = d; }
    }
    $('mhp').hidden = !shown;
    if (!shown) return;
    $('mhp').firstChild.textContent = shown.name;
    $('mhp').lastElementChild.style.transform = `scaleX(${shown.hp / shown.maxHp})`;
  }

  // Shared by the dagger and the spells
  function damage(amount) {
    if (mhp <= 0) return;
    mhp = Math.max(0, mhp - amount);
    flash = 0.15;
    state = 'chase';
    cry(mhp <= 0 ? 'death' : 'pain');
    if (mhp <= 0) {
      state = 'dead';
      timer = 2.5;
      $('msg').textContent = 'Monster defeated!';
    }
    bars();
  }

  // Moves the monster towards a point, going around by sliding off solid objects
  function moveTo(x, z, speed, dt) {
    if (slowed > 0) speed *= 0.4;
    const m = monster.position;
    const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz) || 1;
    monster.rotation.y = Math.atan2(dx, dz);
    m.x += dx / d * speed * dt;
    m.z += dz / d * speed * dt;
    solids.resolve(m, 0.5);
    m.x = THREE.MathUtils.clamp(m.x, -LIMIT, LIMIT);
    m.z = THREE.MathUtils.clamp(m.z, -LIMIT, LIMIT);
    walk += dt * speed * 4;
  }

  function update(dt) {
    swing = Math.max(0, swing - dt);
    flash = Math.max(0, flash - dt);
    hurt = Math.max(0, hurt - dt * 2);
    timer -= dt;
    cool = Math.max(0, cool - dt);
    slowed = Math.max(0, slowed - dt);
    $('attack').style.opacity = cool > 0 ? 0.45 : 1;
    if (note > 0 && (note -= dt) <= 0 && hp > 0) $('msg').textContent = '';
    lid.rotation.x += ((opened ? -1.9 : 0) - lid.rotation.x) * Math.min(1, dt * 6);
    $('use').hidden = armed || hp <= 0 || !nearChest();
    $('use').textContent = (opened ? 'Take dagger' : 'Open chest') + (matchMedia('(pointer: fine)').matches ? ' (E)' : '');
    const m = monster.position;
    const d = Math.hypot(pos.x - m.x, pos.z - m.z);

    if (state === 'dead') {
      monster.rotation.z = Math.min(Math.PI / 2, monster.rotation.z + dt * 4);
      if (timer <= 0 && wave) nextWave(wave + 1);
      else if (timer <= 0) { monster.visible = false; $('msg').textContent = ''; }
    } else if (hp > 0) {
      if (d < 18) state = 'chase';
      else if (state === 'chase' && d > 26) { state = 'idle'; timer = 2; }

      if (state === 'chase') {
        if (d > 1.7) { moveTo(pos.x, pos.z, 4.2, dt); bite = Math.max(bite, 0.55); }   // wind-up before a bite
        else {
          monster.rotation.y = Math.atan2(pos.x - m.x, pos.z - m.z);
          bite -= slowed > 0 ? dt * 0.5 : dt;
          if (bite <= 0) {
            bite = 1.1;
            cry('bite');
            hitPlayer(20);
          }
        }
      } else if (state === 'idle' && timer <= 0) {
        target.set(HOME.x + Math.random() * 10 - 5, HOME.z + Math.random() * 10 - 5);
        state = 'walk';
        timer = 5;
      } else if (state === 'walk') {
        moveTo(target.x, target.y, 1.3, dt);
        if (timer <= 0 || Math.hypot(target.x - m.x, target.y - m.z) < 0.6) { state = 'idle'; timer = 2; }
      }
    }

    // Sounds follow what the monster is doing
    if (mhp > 0 && hp > 0) {
      if (!announced) { announced = true; cry('spawn'); }
      if (state === 'chase' && before !== 'chase') { cry('alert'); voiceTimer = 1.5; }
      if ((voiceTimer -= dt) <= 0) {
        const hunting = state === 'chase';
        cry(hunting ? 'chase' : Math.random() < 0.65 ? 'breathe' : 'grumble');
        voiceTimer = hunting ? 1.4 + Math.random() * 1.6 : 2.5 + Math.random() * 3;
      }
      const step = Math.floor(walk / 4.4);
      if (step !== stride) { stride = step; cry('step'); }
      before = state;
    }

    // Animation and feedback
    const moving = state === 'walk' || (state === 'chase' && d > 1.7);
    legs.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(walk + (i === 1 || i === 2 ? Math.PI : 0)) * 0.6 : 0; });
    m.y = heightAt(m.x, m.z) + (state === 'idle' ? Math.sin(performance.now() / 350) * 0.03 : 0);
    // Red glow and a lean backwards warn that a bite is coming
    const warn = state === 'chase' && d <= 1.7 && bite < 0.5 && hp > 0;
    if (state !== 'dead') monster.rotation.x = warn ? -0.35 : 0;
    skin.emissive.setHex(flash > 0 ? 0xffffff : warn ? 0x881100 : slowed > 0 ? 0x1166aa : 0);
    const s = Math.sin(swing / 0.3 * Math.PI);
    dagger.position.set(Math.min(0.32, camera.aspect * 0.3) - s * 0.15, -0.25, -0.6 - s * 0.25);
    dagger.rotation.set(-0.3 - s * 1.2, 0, 0.3 + s * 0.5);
    boar.update(dt, hp > 0);
    enemyBar();
    $('hurt').style.opacity = hurt;
  }

  $('attack').addEventListener('pointerdown', attack);
  $('use').addEventListener('click', use);
  addEventListener('keydown', e => { if (e.code === 'KeyE' && !e.repeat) use(); });
  function nextWave(n) {
    wave = n;
    boar.setActive(false);   // Survival gets new enemy types in Step 2
    MAX_HP = 200 + (n - 1) * 50;
    start();
    $('msg').textContent = `Survival: wave ${n}`;
    note = 3;
  }
  // Restore saved story progress
  function load(s) {
    opened = !!s.opened;
    armed = dagger.visible = !!s.armed;
    loot.visible = opened && !armed;
    shieldUnlocked = !!s.shield;   // older saves simply do not have it yet
    $('attack').hidden = !armed;
    if (s.boarSlain) boar.kill();
    if (s.slain) { mhp = 0; state = 'dead'; timer = 0; bars(); }
  }
  $('retry').addEventListener('click', () => { reset(); if (wave) nextWave(1); else { start(true); boar.reset(true); } });
  addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat) attack(); });
  addEventListener('mousedown', e => {
    if (e.button === 0 && document.pointerLockElement === canvas) attack();
  });

  start();
  return {
    update, damage, monster, load, dagger, loot,
    state: () => ({ opened, armed, slain: mhp <= 0, boarSlain: boar.hp <= 0, shield: shieldUnlocked }),
    unlockShield: () => { shieldUnlocked = true; },
    get shieldUnlocked() { return shieldUnlocked; },
    protect: fn => { guard = fn; },
    enemies,
    survive: () => { shieldUnlocked = true; nextWave(1); },
    slow: seconds => { slowed = seconds; },
    get alive() { return mhp > 0; },
    get dead() { return hp <= 0; }
  };
}
