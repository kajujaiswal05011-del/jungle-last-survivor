import * as THREE from 'three';
import { heightAt, LIMIT } from './world.js';

// Every enemy offers the same things, so the dagger and spells work on all of them:
// name, radius, root, hp, maxHp, alive, engaged, center(), damage(), slow(), push()
export function createThornback({ scene, pos, solids, hitPlayer, cry, onDeath }) {
  const lam = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const hide = lam(0x5c4630), moss = lam(0x4f7d2c), bone = lam(0xe6d9b0), dark = lam(0x2b2018);
  const eye = new THREE.MeshBasicMaterial({ color: 0xff3b1f });
  const root = new THREE.Group();
  function part(geometry, material, x, y, z, rx = 0, rz = 0) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    root.add(m);
    return m;
  }
  // The boar faces +z
  part(new THREE.DodecahedronGeometry(0.75).scale(1, 0.9, 1.45), hide, 0, 0.95, 0);
  part(new THREE.DodecahedronGeometry(0.48).scale(1, 0.95, 1.1), hide, 0, 0.82, 1.12);
  part(new THREE.CylinderGeometry(0.2, 0.26, 0.4, 8), dark, 0, 0.7, 1.6, Math.PI / 2);
  for (const x of [-1, 1]) {
    part(new THREE.ConeGeometry(0.08, 0.55, 6), bone, x * 0.3, 0.75, 1.6, 0.6, -x * 0.7);
    part(new THREE.ConeGeometry(0.15, 0.36, 4), dark, x * 0.34, 1.3, 0.95, -0.2, -x * 0.5);
    part(new THREE.BoxGeometry(0.1, 0.08, 0.08), eye, x * 0.24, 0.98, 1.53);
  }
  for (let i = 0; i < 6; i++) {
    part(new THREE.IcosahedronGeometry(0.28, 0).scale(1.3, 0.55, 1), moss, (i % 2 ? 0.22 : -0.22), 1.55 - Math.abs(i - 2) * 0.07, 0.6 - i * 0.28);
    part(new THREE.ConeGeometry(0.06, 0.4, 4), dark, 0, 1.75 - Math.abs(i - 2) * 0.09, 0.7 - i * 0.3, -0.6);
  }
  part(new THREE.ConeGeometry(0.09, 0.5, 5), dark, 0, 1.1, -1.15, -2.2);
  const legs = [[-0.42, 0.65], [0.42, 0.65], [-0.42, -0.65], [0.42, -0.65]].map(([x, z]) =>
    part(new THREE.BoxGeometry(0.26, 0.62, 0.3).translate(0, -0.3, 0), dark, x, 0.62, z));
  scene.add(root);

  const HOME = { x: 20, z: -18 };
  const heading = new THREE.Vector2(), goal = new THREE.Vector2();
  let hp, state, timer, cooldown, bite, slowed, flash, walk, stride, struck, active = true;
  const MAX = 300;

  function set(next, time = 0) { state = next; timer = time; }
  function reset(keepSlain) {
    if (keepSlain && hp <= 0) return;
    hp = MAX;
    set('idle', 2);
    cooldown = bite = slowed = flash = walk = stride = 0;
    root.position.set(HOME.x, heightAt(HOME.x, HOME.z), HOME.z);
    root.rotation.set(0, 0, 0, 'YXZ');
    root.visible = active;
  }
  const face = (x, z) => { root.rotation.y = Math.atan2(x - root.position.x, z - root.position.z); };

  // Moves along a direction and reports if something solid was in the way
  function move(dx, dz, speed, dt) {
    const p = root.position, step = speed * (slowed > 0 ? 0.4 : 1) * dt;
    let blocked = false;
    p.x += dx * step;
    p.z += dz * step;
    for (const s of solids) {
      const ox = p.x - s.x, oz = p.z - s.z, o = Math.hypot(ox, oz), min = s.r + 0.7;
      if (o < min && o > 0) { p.x = s.x + ox / o * min; p.z = s.z + oz / o * min; blocked = true; }
    }
    if (Math.abs(p.x) > LIMIT || Math.abs(p.z) > LIMIT) blocked = true;
    p.x = THREE.MathUtils.clamp(p.x, -LIMIT, LIMIT);
    p.z = THREE.MathUtils.clamp(p.z, -LIMIT, LIMIT);
    walk += step * 3;
    return blocked;
  }
  function towards(x, z, speed, dt) {
    const dx = x - root.position.x, dz = z - root.position.z, d = Math.hypot(dx, dz) || 1;
    face(x, z);
    move(dx / d, dz / d, speed, dt);
  }

  function update(dt, playerAlive) {
    if (!active) return;
    const p = root.position, d = Math.hypot(pos.x - p.x, pos.z - p.z);
    timer -= state === 'windup' && slowed > 0 ? dt * 0.5 : dt;
    cooldown -= dt;
    slowed = Math.max(0, slowed - dt);
    flash = Math.max(0, flash - dt);

    if (state === 'dead') {
      root.rotation.z = Math.min(1.5, root.rotation.z + dt * 4);
      if (timer <= 0) root.visible = false;
    } else if (!playerAlive) {
      if (state !== 'idle') set('idle', 2);
    } else if (state === 'idle' || state === 'walk') {
      if (d < 15) { set('chase'); cry('snort', p); }
      else if (state === 'idle' && timer <= 0) {
        goal.set(HOME.x + Math.random() * 10 - 5, HOME.z + Math.random() * 10 - 5);
        set('walk', 5);
      } else if (state === 'walk') {
        towards(goal.x, goal.y, 1.1, dt);
        if (timer <= 0 || Math.hypot(goal.x - p.x, goal.y - p.z) < 0.8) set('idle', 2.5);
      }
    } else if (state === 'chase') {
      if (d > 24) set('idle', 2);
      else if (cooldown <= 0 && d > 4 && d < 12) { set('windup', 1); cry('snort', p); }
      else if (d > 2) { towards(pos.x, pos.z, 3, dt); bite = 0.6; }
      else {
        face(pos.x, pos.z);
        if ((bite -= slowed > 0 ? dt * 0.5 : dt) <= 0) { bite = 1.4; hitPlayer(12); }
      }
    } else if (state === 'windup') {
      face(pos.x, pos.z);
      if (timer <= 0) {
        heading.set(pos.x - p.x, pos.z - p.z).normalize();   // direction is now fixed: sidestep!
        struck = false;
        set('charge', 1.3);
        cry('charge', p);
      }
    } else if (state === 'charge') {
      const blocked = move(heading.x, heading.y, 10, dt);
      if (!struck && d < 1.7 && pos.y < 1) { struck = true; hitPlayer(25); }
      if (blocked) { set('recover', 2.2); cry('squeal', p); }   // crashed: a good time to attack
      else if (timer <= 0) set('recover', 1.3);
    } else if (timer <= 0) {
      cooldown = 4;
      set('chase');
    }

    const moving = state === 'walk' || state === 'charge' || (state === 'chase' && d > 2);
    legs.forEach((leg, i) => {
      leg.rotation.x = moving ? Math.sin(walk + (i === 1 || i === 2 ? Math.PI : 0)) * 0.7 : 0;
    });
    if (state === 'windup') legs[0].rotation.x = Math.sin(timer * 18) * 0.8;   // pawing the ground
    if (state !== 'dead') root.rotation.x = state === 'windup' ? 0.22 : state === 'recover' ? 0.12 : 0;
    if (moving && Math.floor(walk / 3) !== stride) { stride = Math.floor(walk / 3); cry('step', p); }
    p.y = heightAt(p.x, p.z);
    const tint = flash > 0 ? 0xffffff : state === 'windup' ? 0x991100 : slowed > 0 ? 0x1166aa : 0;
    hide.emissive.setHex(tint);
    if (state !== 'dead') root.visible = d < 75;
  }

  const enemy = {
    name: 'Thornback', radius: 1.1, root, maxHp: MAX,
    get hp() { return hp; },
    get alive() { return active && hp > 0; },
    get engaged() { return state !== 'idle' && state !== 'walk'; },
    center: () => root.position.clone().setY(root.position.y + 0.95),
    damage(amount) {
      if (!enemy.alive) return;
      hp = Math.max(0, hp - amount);
      flash = 0.15;
      if (hp === 0) {
        set('dead', 3);
        hide.emissive.setHex(0);
        cry('boarDeath', root.position);
        onDeath('Thornback defeated!');
        return;
      }
      if (state === 'idle' || state === 'walk') set('chase');
      cry('squeal', root.position);
    },
    slow: seconds => { slowed = seconds; },
    push(x, z) { root.position.x += x * 0.3; root.position.z += z * 0.3; },
    setActive(on) { active = on; root.visible = on; },
    kill() { hp = 0; set('dead', 0); root.visible = false; },
    reset, update
  };
  reset();
  return enemy;
}
