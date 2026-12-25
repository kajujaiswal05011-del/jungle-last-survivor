// Solid objects sorted into a grid, so only nearby ones are checked.
// Circle: { x, z, r }   Box (walls of future buildings): { x, z, hw, hd } = half width, half depth
const CELL = 8, REACH = 1.6;   // REACH: the widest thing that moves

export function createSolids() {
  const cells = new Map();
  const near = (x, z) => cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) ?? [];

  return {
    near,
    push(...items) {
      for (const s of items) {
        const w = (s.hw ?? s.r) + REACH, d = (s.hd ?? s.r) + REACH;
        for (let i = Math.floor((s.x - w) / CELL); i <= Math.floor((s.x + w) / CELL); i++)
          for (let j = Math.floor((s.z - d) / CELL); j <= Math.floor((s.z + d) / CELL); j++) {
            const key = i + ',' + j;
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push(s);
          }
      }
    },
    // Pushes a mover at point p (with the given radius) out of anything solid
    resolve(p, radius) {
      let hit = false;
      for (const s of near(p.x, p.z)) {
        if (s.r !== undefined) {
          const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), min = s.r + radius;
          if (d < min && d > 0) { p.x = s.x + dx / d * min; p.z = s.z + dz / d * min; hit = true; }
        } else {
          const dx = p.x - s.x, dz = p.z - s.z, w = s.hw + radius, h = s.hd + radius;
          if (Math.abs(dx) >= w || Math.abs(dz) >= h) continue;
          if (w - Math.abs(dx) < h - Math.abs(dz)) p.x = s.x + (dx < 0 ? -w : w);
          else p.z = s.z + (dz < 0 ? -h : h);
          hit = true;
        }
      }
      return hit;
    },
    // Is this point inside something solid? Used by spell projectiles
    hit(x, z) {
      return near(x, z).some(s => s.r !== undefined
        ? Math.hypot(x - s.x, z - s.z) < s.r
        : Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd);
    }
  };
}
