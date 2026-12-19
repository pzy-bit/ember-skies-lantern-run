// Ember Skies — the valley of Aurel: terrain height, the runway, ring course,
// delivery pads, patrol beacons, town and trees. Everything is a pure function
// of position (plus a fixed seed), so the world is identical on every load and
// the game needs no assets at all.

export const RUNWAY = { x: 0, z0: -260, z1: 640, halfWidth: 26, heading: 0 };
export const WORLD_R = 5200; // soft edge: turn-back warning beyond this

function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function smooth(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  const u = smooth(xf), v = smooth(zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) {
  return valueNoise(x, z) * 0.55 + valueNoise(x * 2.13, z * 2.13) * 0.3
       + valueNoise(x * 4.7, z * 4.7) * 0.15;
}

// The river Sile bends through the valley floor; its centre line is a sine in z.
export function riverCentreX(z) { return 620 + Math.sin(z * 0.00055) * 420; }

export function terrainHeight(x, z) {
  const ax = Math.abs(x);
  // Valley walls rise to the east and west; a ridge closes the far north.
  // The floor sits ~24 m up so only the river channel itself holds water.
  let h = 24 + Math.pow(Math.max(0, ax - 1180) / 1250, 1.7) * 640;
  h += Math.pow(Math.max(0, z - 4400) / 1100, 1.6) * 520;
  h += Math.pow(Math.max(0, -z - 2800) / 1100, 1.6) * 460;
  // Rolling farmland on the floor, rougher as the walls climb.
  const rough = 14 + Math.min(150, h * 0.55);
  h += (fbm(x * 0.0016 + 7, z * 0.0016 + 3) - 0.5) * 2 * rough;
  h += (fbm(x * 0.008, z * 0.008) - 0.5) * 7;
  // River channel carved into the floor.
  const rd = Math.abs(x - riverCentreX(z));
  if (rd < 95) h = Math.min(h, -3 + (rd / 95) * 20);
  // Airfield plateau: flat around the runway and apron.
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - 150);
  const dz = Math.max(0, Math.max(RUNWAY.z0 - 180 - z, z - (RUNWAY.z1 + 220)));
  const flat = Math.hypot(dx, dz);
  if (flat < 420) {
    const t = smooth(Math.min(1, flat / 420));
    h = h * t + 2 * (1 - t);
  }
  // Town terrace east of the river bend.
  const td = Math.hypot(x - 1150, z - 1500);
  if (td < 760) {
    const t = smooth(Math.min(1, td / 760));
    h = h * t + 30 * (1 - t);
  }
  return h;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z >= RUNWAY.z0 && z <= RUNWAY.z1;
}

// Eight lantern rings: a climbing left circuit out over the river and home.
export const RINGS = [
  { x: 0,    y: 150, z: 1150, r: 46 },
  { x: -420, y: 210, z: 1850, r: 44 },
  { x: -880, y: 300, z: 2450, r: 44 },
  { x: -620, y: 390, z: 3250, r: 42 },
  { x: 180,  y: 430, z: 3750, r: 42 },
  { x: 900,  y: 360, z: 3150, r: 42 },
  { x: 1050, y: 260, z: 2250, r: 44 },
  { x: 520,  y: 170, z: 1350, r: 46 },
];

// Three lit delivery pads: farm, town square, hilltop beacon hut.
export const PADS = [
  { x: -560, z: 1500, r: 95, name: 'Ember Farm' },
  { x: 1150, z: 1500, r: 105, name: 'Aurel Square' },
  { x: -1350, z: 3050, r: 95, name: 'Beacon Hut' },
];

// Dawn patrol beacons: tall light columns to overfly.
export const BEACONS = [
  { x: -1500, z: 900, y: 520, name: 'West Watch' },
  { x: 300, z: 3950, y: 620, name: 'North Gate' },
  { x: 1650, z: 1900, y: 560, name: 'East Watch' },
];

// Deterministic scatter: pine trees on the slopes, houses in Aurel town,
// farmsteads on the floor, and the airfield hangars beside the runway.
export function scatterTrees(cx, cz, radius) {
  const out = [];
  const step = 150;
  for (let gx = Math.floor((cx - radius) / step); gx <= (cx + radius) / step; gx++) {
    for (let gz = Math.floor((cz - radius) / step); gz <= (cz + radius) / step; gz++) {
      const r = hash2(gx * 3.1, gz * 7.7);
      if (r < 0.42) continue;
      const x = gx * step + (hash2(gx, gz) - 0.5) * 110;
      const z = gz * step + (hash2(gz, gx) - 0.5) * 110;
      const h = terrainHeight(x, z);
      if (h < 6 || h > 430) continue;
      if (Math.abs(x) < 190 && z > RUNWAY.z0 - 220 && z < RUNWAY.z1 + 260) continue;
      if (Math.hypot(x - 1150, z - 1500) < 430) continue;
      out.push({ x, z, h, s: 0.75 + r * 0.9 });
    }
  }
  return out;
}

export const BUILDINGS = (() => {
  const list = [];
  // Aurel town: a grid of gabled houses with lit windows around the square.
  for (let i = 0; i < 64; i++) {
    const gx = (i % 8) - 3.5, gz = Math.floor(i / 8) - 3.5;
    if (Math.abs(gx) < 1 && Math.abs(gz) < 1) continue; // the square itself
    const jx = (hash2(i, 11) - 0.5) * 34, jz = (hash2(i, 23) - 0.5) * 34;
    const x = 1150 + gx * 92 + jx, z = 1500 + gz * 92 + jz;
    list.push({ x, z, w: 34 + hash2(i, 5) * 22, d: 30 + hash2(i, 6) * 20,
                h: 20 + hash2(i, 7) * 30, hue: hash2(i, 8), kind: 'house' });
  }
  // Airfield hangars and tower west of the runway.
  list.push({ x: -150, z: 60, w: 90, d: 64, h: 26, hue: 0.62, kind: 'hangar' });
  list.push({ x: -150, z: 210, w: 90, d: 64, h: 26, hue: 0.58, kind: 'hangar' });
  list.push({ x: -120, z: 360, w: 26, d: 26, h: 58, hue: 0.1, kind: 'tower' });
  list.push({ x: 150, z: -60, w: 70, d: 50, h: 20, hue: 0.35, kind: 'hangar' });
  // Farmsteads scattered on the valley floor.
  const farms = [[-560, 1500], [-820, 420], [430, 2650], [-380, 3350], [760, 620], [-1050, 2150]];
  farms.forEach(([x, z], i) => {
    list.push({ x, z, w: 44, d: 34, h: 18, hue: 0.05 + i * 0.03, kind: 'barn' });
    list.push({ x: x + 60, z: z + 24, w: 26, d: 24, h: 34, hue: 0.5, kind: 'silo' });
  });
  for (const b of list) b.base = terrainHeight(b.x, b.z);
  return list;
})();

// Clouds: fixed billboards drifting slowly east, wrapped around the valley.
export const CLOUDS = (() => {
  const list = [];
  for (let i = 0; i < 46; i++) {
    list.push({
      x: (hash2(i, 31) - 0.5) * 7600,
      z: (hash2(i, 37) - 0.5) * 7600 + 900,
      y: 820 + hash2(i, 41) * 380,
      s: 190 + hash2(i, 43) * 300,
      puff: 0.6 + hash2(i, 47) * 0.7,
    });
  }
  return list;
})();

export const MISSIONS = [
  { id: 'rings', name: 'Lantern Ring Run', short: 'RING RUN',
    brief: 'Thread all 8 lantern rings over the valley, then land on runway 36.',
    fuel: 100, par: 210 },
  { id: 'delivery', name: 'Lantern Delivery', short: 'DELIVERY',
    brief: 'Drop a lantern crate (SPACE) onto each lit pad, then land home.',
    fuel: 100, par: 300 },
  { id: 'patrol', name: 'Dawn Patrol', short: 'PATROL',
    brief: 'Overfly the 3 watch beacons before your fuel runs dry, then land.',
    fuel: 62, par: 270 },
];
