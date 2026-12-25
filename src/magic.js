import * as THREE from 'three';
import { heightAt, ALTAR } from './world.js';
import { createFx } from './fx.js';

const CSS = `
.spell { position: fixed; right: calc(128px + env(safe-area-inset-right)); width: 56px; height: 56px; border-radius: 50%; border: 2px solid #fff; color: #fff; font: 700 13px system-ui; text-shadow: 0 1px 2px #000; touch-action: none; }
#use, #take { z-index: 5; }
#take { position: fixed; left: 50%; bottom: calc(190px + env(safe-area-inset-bottom)); transform: translateX(-50%); white-space: nowrap; padding: 13px 24px; border: 2px solid #7ff; border-radius: 30px; background: #12281fee; color: #fff; font: 700 17px system-ui; }
#veil, #flash { position: fixed; inset: 0; pointer-events: none; opacity: 0; }
#veil { box-shadow: inset 0 0 110px 45px #8a2be2; } #flash { background: #efe2ff; }
#hud.ritual button { visibility: hidden; }
#magicmsg { position: fixed; top: 32%; width: 100%; text-align: center; font: 700 22px Georgia, serif; color: #bff; text-shadow: 0 2px 4px #000; pointer-events: none; }
@media (pointer: fine) { .spell { right: auto; bottom: 20px !important; width: 68px; height: 68px; } }`;

const SPELLS = [
  { name: 'Fire', color: 0xff6a1a, cost: 25, cooldown: 1.5, damage: 35, bottom: 116 },
  { name: 'Ice', color: 0x58c8ff, cost: 30, cooldown: 5, damage: 15, bottom: 180 },
  { name: 'Bolt', color: 0xa56bff, cost: 50, cooldown: 10, damage: 70, bottom: 244 }
];

export function createMagic({ scene, camera, pos, solids, combat, isPlaying }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const hud = document.getElementById('hud');
  const add = html => { hud.insertAdjacentHTML('beforeend', html); return hud.lastElementChild; };
  const bar = add('<div class="bar" hidden style="left:14px;top:calc(98px + env(safe-area-inset-top))">Magic<i style="background:#a56bff"></i></div>');
  const take = add('<button id="take" hidden></button>');
  const message = add('<div id="magicmsg"></div>');
  const fine = matchMedia('(pointer: fine)').matches;

  const glow = color => new THREE.MeshBasicMaterial({ color });
  const stone = new THREE.MeshLambertMaterial({ color: 0x6f7570, flatShading: true });
  function part(parent, geometry, material, x, y, z) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // Altar with glowing symbols
  const altar = new THREE.Group();
  altar.position.set(ALTAR.x, heightAt(ALTAR.x, ALTAR.z), ALTAR.z);
  scene.add(altar);
  part(altar, new THREE.CylinderGeometry(1.5, 1.8, 0.35, 8), stone, 0, 0.17, 0);
  part(altar, new THREE.CylinderGeometry(0.6, 0.8, 0.9, 8), stone, 0, 0.75, 0);
  part(altar, box(1.4, 0.2, 1.4), stone, 0, 1.3, 0);
  const rune = glow(0x4dffe0);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, x = Math.sin(a) * 3, z = Math.cos(a) * 3;
    part(altar, box(0.6, 2.2, 0.4), stone, x, 1.1, z).rotation.y = a;
    const mark = part(altar, new THREE.TorusGeometry(0.17, 0.035, 4, 3 + i % 3), rune, x * 0.92, 1.5, z * 0.92);
    mark.rotation.y = a;
    solids.push({ x: ALTAR.x + x, z: ALTAR.z + z, r: 0.35 });
  }
  part(altar, new THREE.TorusGeometry(2.3, 0.05, 4, 32), rune, 0, 0.06, 0).rotation.x = Math.PI / 2;
  solids.push({ x: ALTAR.x, z: ALTAR.z, r: 1.3 });

  const book = new THREE.Group();
  part(book, box(0.7, 0.06, 0.9), glow(0x5b2a86), 0, -0.09, 0);
  part(book, box(0.64, 0.12, 0.84), glow(0xf3e9c6), 0, 0, 0);
  part(book, box(0.7, 0.06, 0.9), glow(0x5b2a86), 0, 0.09, 0);
  part(book, new THREE.OctahedronGeometry(0.14), rune, 0, 0.17, 0);
  altar.add(book);
  // A faint beam of light helps the player find the altar
  const beam = part(altar, new THREE.CylinderGeometry(0.25, 0.25, 30, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x4dffe0, transparent: true, opacity: 0.25, depthWrite: false, fog: false }), 0, 16, 0);

  const sound = detail => dispatchEvent(new CustomEvent('sfx', { detail }));
  let humTime = 4;
  const dagger = camera.children[0];
  const fx = createFx(scene, camera);
  const veil = add('<div id="veil"></div>');
  const flash = add('<div id="flash"></div>');
  let ritual = null, casting = null, flashing = 0, lowered = 0;

  // Ice crystals that cover a slowed monster
  const ice = new THREE.Group();
  const iceMat = new THREE.MeshBasicMaterial({ color: 0xbdeeff, transparent: true, opacity: 0.75 });
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4;
    const c = part(ice, new THREE.OctahedronGeometry(0.13), iceMat, Math.cos(a) * 0.55, 0.4 + i * 0.11, Math.sin(a) * 0.55);
    c.scale.y = 2;
    c.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
  }
  const { enemies } = combat;
  for (const enemy of enemies) {
    enemy.ice = ice.clone();
    enemy.ice.visible = false;
    enemy.frost = 0;
    enemy.root.add(enemy.ice);
  }

  let unlocked = false, energy = 100, note = 0, shots = [], effects = [];
  const near = () => Math.hypot(pos.x - ALTAR.x, pos.z - ALTAR.z) < 3;
  const say = (text, time = 3) => { message.textContent = text; note = time; };

  function collect() {
    if (!isPlaying() || combat.dead || unlocked || ritual !== null || !near()) return;
    ritual = 0;
    sound('ritual');
    casting = null;
    book.visible = beam.visible = false;
    hud.classList.add('ritual');
  }
  function unlock() {
    book.visible = beam.visible = false;
    awaken();
  }
  function awaken() {
    sound('unlock');
    ritual = null;
    unlocked = true;
    bar.hidden = false;
    hud.classList.remove('ritual');
    fx.ritualBook(-1);
    fx.pose('rest');
    flashing = 1;
    SPELLS.forEach(s => { s.button.hidden = false; });
    say('THE ANCIENT MAGIC HAS AWAKENED!', 4);
    navigator.vibrate?.([60, 60, 120]);
  }
  take.addEventListener('click', collect);

  function effect(mesh, life, grow) {
    scene.add(mesh);
    effects.push({ mesh, life, max: life, grow });
  }
  // Soft glow texture, shock rings and one shared light for spell flashes
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.3, '#fff9');
  fade.addColorStop(1, '#fff0');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  const soft = new THREE.CanvasTexture(c);
  const sprite = (color, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size);
    return s;
  };
  const light = new THREE.PointLight(0xffffff, 0, 14, 1.5);
  scene.add(light);
  const lowQuality = () => scene.fog.far < 55;   // the Low preset has short fog
  function shine(point, color, power) {
    if (lowQuality()) return;
    light.position.copy(point);
    light.color.set(color);
    light.intensity = power;
  }
  function impact(point, name, color) {
    sound('impact-' + name);
    const flare = sprite(color, 2);
    flare.position.copy(point);
    effect(flare, 0.4, 9);
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    wave.position.set(point.x, heightAt(point.x, point.z) + 0.12, point.z);
    effect(wave, 0.6, 6);
    shine(point, color, 40);
    const count = lowQuality() ? 3 : 8;
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2, x = point.x + Math.cos(a), z = point.z + Math.sin(a);
      if (name === 'Ice') {   // ice spikes burst from the ground
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.1, 5),
          new THREE.MeshBasicMaterial({ color: 0xbdeeff, transparent: true }));
        spike.position.set(x, heightAt(x, z) + 0.45, z);
        spike.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
        effect(spike, 1.1, 0);
      } else if (name === 'Fire') {   // flames and smoke
        const puff = sprite(i % 2 ? 0xff5a10 : 0xffb020, 0.8);
        puff.position.set(point.x + Math.cos(a) * 0.5, point.y + Math.random() * 0.8, point.z + Math.sin(a) * 0.5);
        effect(puff, 0.7, 2);
        fx.spawn(puff.position, 0x4a3a34, 1, 0.5, 1.2, 0.16, -1.2);
      } else {   // ground arcs
        arc(wave.position, new THREE.Vector3(x + Math.cos(a), heightAt(x, z) + 0.1, z + Math.sin(a)), 0.035, 0.25, 0.35);
      }
    }
  }

  function burst(point, color) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.copy(point);
    effect(m, 0.35, 6);
  }

  function aim() {
    const eye = camera.position;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    let target = null, distance = Infinity;   // the nearest enemy close to the crosshair
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      const to = enemy.center().sub(eye), d = to.length();
      if (d < distance && dir.dot(to.normalize()) > 0.9) { target = enemy; distance = d; }
    }
    return { dir, distance, target };
  }

  // Step 1: check and pay, then start the hand sign
  function cast(spell) {
    if (!unlocked || !isPlaying() || combat.dead || casting || spell.wait > 0) return;
    if (energy < spell.cost) return sound('lowmana'), say('Not enough magic energy', 1.2);
    let locked = null;
    if (spell.name === 'Bolt') {
      const a = aim();
      locked = a.target;
      if (!locked || a.distance > 18) return say('No target for lightning', 1.2);
    }
    energy -= spell.cost;
    sound('charge-' + spell.name);
    if (energy < 25) setTimeout(() => sound('lowmana'), 1800);
    spell.wait = spell.cooldown;
    casting = { spell, target: locked, t: 0, time: spell.name === 'Bolt' ? 1.1 : 0.8, done: false };
  }

  function arc(a, b, width, jitter, life) {
    let from = a.clone();
    for (let i = 1; i <= 7; i++) {
      const next = a.clone().lerp(b, i / 7);
      if (i < 7) next.add(new THREE.Vector3().randomDirection().multiplyScalar(jitter));
      const seg = new THREE.Mesh(box(width, width, from.distanceTo(next)),
        new THREE.MeshBasicMaterial({ color: 0xe2ccff, transparent: true }));
      seg.position.copy(from).lerp(next, 0.5);
      seg.lookAt(next);
      effect(seg, life, 0);
      from = next;
    }
  }

  // Step 2: release the spell
  function release(spell, locked) {
    sound('launch-' + spell.name);
    if (spell.name === 'Bolt') {
      if (!locked.alive) return;
      const end = locked.center(), sky = end.clone().setY(end.y + 9);
      arc(sky, end, 0.12, 0.6, 0.45);
      for (let i = 0; i < 4; i++) {
        const start = sky.clone().lerp(end, 0.2 + i * 0.2);
        arc(start, start.clone().add(new THREE.Vector3(Math.random() * 4 - 2, -1.5, Math.random() * 4 - 2)), 0.04, 0.25, 0.3);
      }
      burst(end, spell.color);
      impact(end, 'Bolt', spell.color);
      arc(sky, end, 0.04, 1.1, 0.25);
      fx.spawn(end, 0xe2ccff, 35, 5, 0.6, 0.07, 9);
      flashing = 0.6;
      locked.damage(spell.damage);
      return;
    }
    const hand = spell.name === 'Fire' ? 0 : 1;
    const from = fx.handPoint(hand);
    const { dir, target } = aim();
    const goal = target ? target.center() : camera.position.clone().addScaledVector(dir, 20);
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), glow(spell.name === 'Fire' ? 0xffe066 : 0xe8fbff));
    const shell = part(mesh, new THREE.IcosahedronGeometry(0.25, 1),
      new THREE.MeshBasicMaterial({ color: spell.color, transparent: true, opacity: 0.5, depthWrite: false }), 0, 0, 0);
    if (spell.name === 'Ice') {
      mesh.scale.set(0.8, 0.8, 1.8);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        part(shell, new THREE.OctahedronGeometry(0.08), iceMat, Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0);
      }
    }
    mesh.add(sprite(spell.color, spell.name === 'Fire' ? 1.3 : 1));
    mesh.position.copy(from);
    mesh.lookAt(goal);
    scene.add(mesh);
    shots.push({ mesh, shell, spell, velocity: goal.sub(from).normalize().multiplyScalar(22), life: 1.4 });
  }

  // Hand signs and gathering energy
  function animateCast(dt) {
    const c = casting, { name, color } = c.spell;
    c.t += dt;
    const p = c.t / c.time;
    if (name === 'Fire') fx.pose(p < 0.65 ? 'fireCharge' : 'fireThrow');
    else if (name === 'Ice') fx.pose('rest', p < 0.65 ? 'iceSign' : 'iceThrow');
    else {
      const sign = p < 0.3 ? 'boltClose' : p < 0.65 ? 'boltWide' : 'boltPush';
      fx.pose(sign, sign);
    }
    if (p < 0.65) {
      const point = fx.handPoint(name === 'Ice' ? 1 : 0);
      if (name === 'Bolt') {
        const other = fx.handPoint(1);
        arc(point, other, 0.006, 0.04, 0.07);
        point.lerp(other, 0.5);
      }
      fx.spawn(point, color, 2, 0.2, 0.25, 0.008 + p * 0.015);
    }
    if (!c.done && p >= 0.65) { c.done = true; release(c.spell, c.target); }
    if (p >= 1) { casting = null; fx.pose('rest'); }
  }

  // Book collection sequence (about 5 seconds)
  function animateRitual(dt) {
    ritual += dt;
    fx.ritualBook(ritual);
    const sign = ['cross', 'clasp', 'seal', 'cross', 'open'][Math.min(4, Math.floor(ritual / 0.9))];
    fx.pose(sign, sign);
    camera.updateMatrixWorld();
    // Particles flow from the book towards the player
    for (let i = 0; i < 2 && ritual > 1; i++) {
      const k = (ritual * 1.3 + i / 2) % 1;
      const p = new THREE.Vector3(Math.sin(k * 9 + i * 3) * 0.07, 0.05 - k * 0.35, -0.8 + k * 0.5);
      fx.spawn(camera.localToWorld(p), 0xb56bff, 1, 0.05, 0.3, 0.012);
    }
    const around = new THREE.Vector3(Math.cos(ritual * 5), -1.2, Math.sin(ritual * 5)).add(camera.position);
    fx.spawn(around, 0x9a4dff, 1, 0.15, 1.2, 0.06, -1.5);
    if (ritual > 4.8) awaken();
  }

  SPELLS.forEach((spell, i) => {
    spell.wait = 0;
    spell.button = add(`<button class="spell" hidden style="bottom:calc(${spell.bottom}px + env(safe-area-inset-bottom))"></button>`);
    spell.button.style.background = '#' + spell.color.toString(16).padStart(6, '0') + 'aa';
    if (fine) spell.button.style.left = `calc(50% + ${(i - 1) * 80 - 34}px)`;
    spell.button.addEventListener('pointerdown', () => cast(spell));
  });
  addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'KeyE') collect();
    const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (i >= 0) cast(SPELLS[i]);
  });

  function update(dt) {
    book.position.y = 1.85 + Math.sin(performance.now() / 500) * 0.12;
    book.rotation.y += dt;
    if (ritual !== null) animateRitual(dt);
    else if (casting) { if (combat.dead) { casting = null; fx.pose('rest'); } else animateCast(dt); }
    fx.update(dt);
    if (unlocked && (humTime -= dt) <= 0) { humTime = 7; sound('hum'); }
    light.intensity = Math.max(0, light.intensity - dt * 90);
    lowered += ((casting || ritual !== null ? 1 : 0) - lowered) * Math.min(1, dt * 12);
    dagger.position.y -= lowered * 0.5;   // put the dagger away while casting
    veil.style.opacity = ritual !== null ? 0.45 + Math.sin(ritual * 8) * 0.2 : 0;
    flashing = Math.max(0, flashing - dt * 1.6);
    flash.style.opacity = flashing;
    for (const enemy of enemies) {
      enemy.frost = enemy.alive ? Math.max(0, enemy.frost - dt) : 0;
      enemy.ice.visible = enemy.frost > 0;
      if (enemy.frost > 0 && Math.random() < dt * 20) fx.spawn(enemy.center(), 0xdff6ff, 1, 0.8, 0.8, 0.05, 2);
    }
    take.hidden = unlocked || ritual !== null || combat.dead || !near();
    take.textContent = 'Take the magic book' + (fine ? ' (E)' : '');
    if (note > 0 && (note -= dt) <= 0) message.textContent = '';
    if (unlocked) energy = Math.min(100, energy + 8 * dt);
    bar.lastElementChild.style.transform = `scaleX(${energy / 100})`;
    for (const [i, s] of SPELLS.entries()) {
      s.wait = Math.max(0, s.wait - dt);
      s.button.textContent = s.wait > 0 ? Math.ceil(s.wait) + 's' : (fine ? `${i + 1} ` : '') + s.name;
      s.button.style.opacity = s.wait > 0 || energy < s.cost ? 0.4 : 1;
    }

    shots = shots.filter(shot => {
      const p = shot.mesh.position;
      p.addScaledVector(shot.velocity, dt);
      shot.life -= dt;
      shot.shell.rotation.z += dt * 9;
      shine(p, shot.spell.color, 15);
      const fire = shot.spell.name === 'Fire';
      fx.spawn(p, fire ? (Math.random() < 0.5 ? 0xff6a1a : 0xffc12e) : 0xcdf3ff, 2, 0.5, 0.35, fire ? 0.1 : 0.06, fire ? -2 : 1);
      const hit = enemies.find(e => e.alive && p.distanceTo(e.center()) < e.radius + 0.1);
      const blocked = p.y < heightAt(p.x, p.z) ||
        (p.y < heightAt(p.x, p.z) + 3 && solids.hit(p.x, p.z));
      if (!hit && !blocked && shot.life > 0) return true;
      if (hit) {
        hit.damage(shot.spell.damage);
        if (shot.spell.name === 'Ice') { hit.slow(4); hit.frost = 4; }
      }
      burst(p, shot.spell.color);
      impact(p, shot.spell.name, shot.spell.color);
      burst(p, fire ? 0xffd23a : 0xe8fbff);
      fx.spawn(p, fire ? 0xff8a1f : 0xaee6ff, 30, 4, 0.7, 0.08, 7);
      shot.shell.children.forEach(c => c.geometry.dispose());
      shot.shell.geometry.dispose();
      shot.shell.material.dispose();
      scene.remove(shot.mesh);
      shot.mesh.geometry.dispose();
      shot.mesh.material.dispose();
      return false;
    });

    effects = effects.filter(e => {
      e.life -= dt;
      e.mesh.material.opacity = Math.max(0, e.life / e.max);
      if (e.grow) e.mesh.scale.addScalar(e.grow * dt);
      if (e.life > 0) return true;
      scene.remove(e.mesh);
      e.mesh.geometry.dispose();
      e.mesh.material.dispose();
      return false;
    });
  }

  function reset() {
    energy = 100;
    casting = null;
    enemies.forEach(e => { e.frost = 0; });
    fx.pose('rest');
    SPELLS.forEach(s => { s.wait = 0; });
    shots.forEach(s => scene.remove(s.mesh));
    shots = [];
  }

  // Used by the Ancient Shield and the temple awakening
  function spend(cost) {
    if (!unlocked || energy < cost) return false;
    energy -= cost;
    return true;
  }
  const showBook = t => fx.ritualBook(t);   // a negative number hides the book

  return { update, reset, unlock, spend, showBook, get unlocked() { return unlocked; }, get busy() { return ritual !== null; } };
}
