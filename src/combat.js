import * as THREE from 'three';
import { heightAt, pathX, LIMIT } from './world.js';

const CSS = `
.bar { position: fixed; top: calc(14px + env(safe-area-inset-top)); width: min(38vw, 220px); font: 700 13px system-ui; text-shadow: 0 1px 2px #000; pointer-events: none; }
.bar i { display: block; height: 12px; margin-top: 4px; background: #d9432f; border: 1px solid #fff; transform-origin: left; }
#hp { left: 14px; } #hp i { background: #58c04a; } #mhp { right: 14px; }
#attack { position: fixed; right: calc(28px + env(safe-area-inset-right)); bottom: calc(136px + env(safe-area-inset-bottom)); width: 84px; height: 84px; border-radius: 50%; border: 2px solid #fff; background: #9a2b1fcc; color: #fff; font: 700 16px system-ui; touch-action: none; }
@media (pointer: fine) { #attack { display: none; } }
#hurt { position: fixed; inset: 0; pointer-events: none; box-shadow: inset 0 0 90px 30px #c00; opacity: 0; }
#msg { position: fixed; top: 22%; width: 100%; text-align: center; font: 700 24px Georgia, serif; text-shadow: 0 2px 4px #000; pointer-events: none; }
#retry { position: fixed; top: 58%; left: 50%; transform: translateX(-50%); padding: 14px 40px; border: 0; border-radius: 6px; background: #f2b23a; font: 700 20px system-ui; }`;

export function createCombat({ scene, camera, canvas, pos, solids, getYaw, isPlaying, reset }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const hud = document.getElementById('hud');
  hud.insertAdjacentHTML('beforeend', `<div id="hurt"></div>
    <div class="bar" id="hp">You<i></i></div><div class="bar" id="mhp" hidden>Monster<i></i></div>
    <div id="msg"></div><button id="attack">Attack</button><button id="retry" hidden>Try again</button>`);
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

  const HOME = { x: pathX(16), z: 16 };
  const target = new THREE.Vector2();
  let hp, mhp, state, timer, bite, swing = 0, flash = 0, hurt = 0, walk = 0;

  function start() {
    hp = mhp = 100;
    state = 'idle';
    timer = 2;
    bite = hurt = 0;
    monster.position.set(HOME.x, heightAt(HOME.x, HOME.z), HOME.z);
    monster.rotation.set(0, 0, 0);
    monster.visible = true;
    $('msg').textContent = '';
    $('retry').hidden = true;
    bars();
  }
  function bars() {
    $('hp').lastElementChild.style.transform = `scaleX(${hp / 100})`;
    $('mhp').lastElementChild.style.transform = `scaleX(${mhp / 100})`;
  }

  function attack() {
    if (!isPlaying() || hp <= 0 || swing > 0) return;
    swing = 0.4;
    if (mhp <= 0) return;
    const dx = monster.position.x - pos.x, dz = monster.position.z - pos.z;
    const d = Math.hypot(dx, dz), yaw = getYaw();
    const facing = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / (d || 1);
    if (d > 2.8 || facing < 0.6) return;   // too far away, or not looking at it
    mhp -= 25;
    flash = 0.15;
    state = 'chase';
    bite = Math.max(bite, 0.6);            // a hit makes the monster flinch
    monster.position.x += dx / d * 0.7;
    monster.position.z += dz / d * 0.7;
    navigator.vibrate?.(30);
    if (mhp <= 0) {
      state = 'dead';
      timer = 2.5;
      $('msg').textContent = 'Monster defeated!';
    }
    bars();
  }

  // Moves the monster towards a point, going around by sliding off solid objects
  function moveTo(x, z, speed, dt) {
    const m = monster.position;
    const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz) || 1;
    monster.rotation.y = Math.atan2(dx, dz);
    m.x += dx / d * speed * dt;
    m.z += dz / d * speed * dt;
    for (const s of solids) {
      const ox = m.x - s.x, oz = m.z - s.z, o = Math.hypot(ox, oz), min = s.r + 0.5;
      if (o < min && o > 0) { m.x = s.x + ox / o * min; m.z = s.z + oz / o * min; }
    }
    m.x = THREE.MathUtils.clamp(m.x, -LIMIT, LIMIT);
    m.z = THREE.MathUtils.clamp(m.z, -LIMIT, LIMIT);
    walk += dt * speed * 4;
  }

  function update(dt) {
    swing = Math.max(0, swing - dt);
    flash = Math.max(0, flash - dt);
    hurt = Math.max(0, hurt - dt * 2);
    timer -= dt;
    const m = monster.position;
    const d = Math.hypot(pos.x - m.x, pos.z - m.z);

    if (state === 'dead') {
      monster.rotation.z = Math.min(Math.PI / 2, monster.rotation.z + dt * 4);
      if (timer <= 0) { monster.visible = false; $('msg').textContent = ''; }
    } else if (hp > 0) {
      if (d < 12) state = 'chase';
      else if (state === 'chase' && d > 20) { state = 'idle'; timer = 2; }

      if (state === 'chase') {
        if (d > 1.5) { moveTo(pos.x, pos.z, 3.2, dt); bite = Math.max(bite, 0.4); }
        else {
          monster.rotation.y = Math.atan2(pos.x - m.x, pos.z - m.z);
          bite -= dt;
          if (bite <= 0) {
            bite = 1.3;
            hp = Math.max(0, hp - 15);
            hurt = 1;
            navigator.vibrate?.(120);
            bars();
            if (hp === 0) {
              $('msg').textContent = 'You were defeated';
              $('retry').hidden = false;
              document.exitPointerLock?.();
            }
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

    // Animation and feedback
    const moving = state === 'walk' || (state === 'chase' && d > 1.5);
    legs.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(walk + (i === 1 || i === 2 ? Math.PI : 0)) * 0.6 : 0; });
    m.y = heightAt(m.x, m.z) + (state === 'idle' ? Math.sin(performance.now() / 350) * 0.03 : 0);
    skin.emissive.setHex(flash > 0 ? 0xffffff : 0);
    const s = Math.sin(swing / 0.4 * Math.PI);
    dagger.position.set(Math.min(0.32, camera.aspect * 0.3) - s * 0.15, -0.25, -0.6 - s * 0.25);
    dagger.rotation.set(-0.3 - s * 1.2, 0, 0.3 + s * 0.5);
    $('mhp').hidden = state === 'dead' || (state !== 'chase' && d > 14);
    $('hurt').style.opacity = hurt;
  }

  $('attack').addEventListener('pointerdown', attack);
  $('retry').addEventListener('click', () => { reset(); start(); });
  addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat) attack(); });
  addEventListener('mousedown', e => {
    if (e.button === 0 && document.pointerLockElement === canvas) attack();
  });

  start();
  return { update, get dead() { return hp <= 0; } };
}
