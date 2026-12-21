// world.js — the Aurora Isles: deterministic terrain, towns, arches,
// balloons, thermals and storm cells. Same seed, same archipelago, always.

function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Island peaks: [x, z, height, radius]
export const ISLANDS = [
  [0, 0, 150, 1500],          // home island with the strip
  [-2100, 900, 330, 1200],    // aurora peak
  [2300, 1400, 260, 1100],
  [-900, 2900, 210, 1000],
  [1500, 3600, 390, 1300],    // storm crown
  [-2900, -1500, 240, 1050],
  [3000, -1300, 190, 950],
  [200, -2800, 280, 1150],
  [-1700, -3400, 170, 900],
  [3400, 3200, 220, 900],
  [-3600, 2600, 300, 1000],
  [800, 5600, 240, 1100],
];

export function terrainHeight(x, z) {
  let h = -26;
  for (const [ix, iz, peak, radius] of ISLANDS) {
    const d = Math.hypot(x - ix, z - iz) / radius;
    if (d < 1.6) h += peak * Math.exp(-d * d * 2.1);
  }
  // Rolling detail so slopes are not billiard-smooth.
  h += Math.sin(x * 0.004 + z * 0.0021) * 14 + Math.sin(z * 0.0053 - x * 0.0017) * 11;
  h += (hash2(Math.floor(x / 220), Math.floor(z / 220)) - 0.5) * 16;
  // Flatten the home airfield plateau.
  const flat = Math.hypot(x, z + 200);
  if (flat < 700) {
    const t = Math.max(0, (flat - 380) / 320);
    h = 42 * (1 - t) + h * t;
  }
  // Carve a clear approach corridor south of the strip so finals are flown
  // over a valley, not into a hillside.
  if (Math.abs(x) < 340 && z > -1700 && z < 420) {
    const across = Math.max(0, (Math.abs(x) - 150) / 190);
    const along = z < -1250 ? Math.max(0, (-1250 - z) / 450) : 0;
    const t = Math.min(1, Math.max(across, along));
    h = 40 * (1 - t) + h * t;
  }
  return h;
}
export function isWater(x, z) { return terrainHeight(x, z) < 2; }

export const RUNWAY = { x: 0, z: -200, yaw: 0, length: 640, width: 46, elevation: 42 };
export const HOME = { x: 0, z: -200, name: 'Aurora Field' };

export const TOWNS = [
  { x: 320, z: 260, name: 'Lantern Bay', houses: 46, seed: 11 },
  { x: -2050, z: 620, name: 'Peak Village', houses: 30, seed: 23 },
  { x: 2250, z: 1150, name: 'Harbour Town', houses: 38, seed: 37 },
  { x: -860, z: 2650, name: 'Mail Post', houses: 22, seed: 41 },
  { x: 280, z: -2550, name: 'Southlight', houses: 28, seed: 53 },
  { x: 2950, z: -1150, name: 'Cove Hamlet', houses: 20, seed: 67 },
];

// Pre-built house boxes per town: {x,z,w,d,h,roof hue, lit windows}
export function buildHouses() {
  const houses = [];
  for (const town of TOWNS) {
    const rnd = seededRandom(town.seed * 7919);
    for (let i = 0; i < town.houses; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 40 + rnd() * 300;
      const x = town.x + Math.cos(a) * r;
      const z = town.z + Math.sin(a) * r * 0.8;
      const ground = terrainHeight(x, z);
      if (ground < 4) continue;
      if (Math.abs(x) < 210 && z > -1200 && z < 420) continue; // keep the approach clear
      houses.push({
        x, z, ground,
        w: 22 + rnd() * 30, d: 22 + rnd() * 30, h: 16 + rnd() * 42,
        yaw: rnd() * Math.PI,
        hue: [18, 32, 200, 350, 150, 265][Math.floor(rnd() * 6)],
        lit: 0.35 + rnd() * 0.6,
        seed: rnd() * 1000,
      });
    }
  }
  return houses;
}

export function buildTrees() {
  const trees = [];
  const rnd = seededRandom(4242);
  for (let i = 0; i < 900; i++) {
    const x = (rnd() - 0.5) * 9000;
    const z = (rnd() - 0.5) * 10000 + 800;
    const g = terrainHeight(x, z);
    if (g < 6 || g > 210) continue;
    if (Math.hypot(x - RUNWAY.x, z - RUNWAY.z) < 420) continue;
    trees.push({ x, z, ground: g, h: 18 + rnd() * 26, tone: rnd() });
  }
  return trees;
}

// Stone sea-arches and race rings share one shape: a circle standing in a
// vertical plane, flown through along its yaw.
export const ARCHES = [
  { x: 0, z: 700, y: 210, r: 78, yaw: 0, name: 'Home Arch' },
  { x: -700, z: 1500, y: 300, r: 72, yaw: -0.5, name: 'Aurora Arch' },
  { x: -1900, z: 1100, y: 430, r: 68, yaw: -1.1, name: 'Peak Arch' },
  { x: 900, z: 2100, y: 330, r: 74, yaw: 0.7, name: 'Gull Arch' },
  { x: 2300, z: 1900, y: 360, r: 70, yaw: 0.3, name: 'Harbour Arch' },
  { x: 1500, z: 3300, y: 520, r: 76, yaw: -0.4, name: 'Storm Crown Arch' },
  { x: -900, z: 3300, y: 360, r: 70, yaw: 0.9, name: 'Mail Arch' },
  { x: 400, z: -1700, y: 300, r: 72, yaw: 3.0, name: 'South Arch' },
  { x: 2900, z: -700, y: 280, r: 66, yaw: 2.4, name: 'Cove Arch' },
  { x: -2700, z: -1100, y: 340, r: 70, yaw: 1.8, name: 'West Arch' },
];

export const BALLOONS = [
  { x: 650, z: 1100, y: 330, hue: 8, drift: 0.011 },
  { x: -1300, z: 2100, y: 430, hue: 200, drift: 0.008 },
  { x: 1900, z: 700, y: 300, hue: 280, drift: 0.013 },
  { x: -500, z: -1900, y: 360, hue: 140, drift: 0.009 },
  { x: 2600, z: 2700, y: 470, hue: 42, drift: 0.007 },
  { x: -2400, z: 300, y: 390, hue: 330, drift: 0.01 },
];

export const THERMALS = [
  { x: 500, z: 1500, radius: 260, strength: 9.5, top: 780, name: 'Lantern Thermal' },
  { x: -1600, z: 1700, radius: 300, strength: 11, top: 900, name: 'Peak Thermal' },
  { x: 1800, z: 2400, radius: 280, strength: 10, top: 860, name: 'Harbour Thermal' },
  { x: -400, z: 3800, radius: 320, strength: 12, top: 980, name: 'North Thermal' },
  { x: 900, z: -1400, radius: 250, strength: 8.5, top: 720, name: 'South Thermal' },
  { x: -2300, z: -600, radius: 270, strength: 9, top: 800, name: 'West Thermal' },
];

export const STORM_CELLS = [
  { x: 1400, z: 3500, radius: 850, intensity: 1.0, name: 'Storm Crown Cell' },
  { x: 2600, z: 4300, radius: 700, intensity: 0.8, name: 'East Squall' },
  { x: 500, z: 4400, radius: 620, intensity: 0.65, name: 'Rain Shaft Cell' },
  { x: -2600, z: 3400, radius: 660, intensity: 0.7, name: 'West Squall' },
];

export const LANDMARKS = [
  { x: -2100, z: 900, y: 470, name: 'Aurora Peak', kind: 'peak' },
  { x: 320, z: 260, y: 150, name: 'Lantern Bay', kind: 'town' },
  { x: 2450, z: 950, y: 190, name: 'Harbour Light', kind: 'lighthouse' },
  { x: 1500, z: 3600, y: 560, name: 'Storm Crown', kind: 'peak' },
  { x: -900, z: 2900, y: 300, name: 'Mail Post', kind: 'town' },
  { x: 280, z: -2550, y: 330, name: 'Southlight', kind: 'town' },
];

export const LIGHTHOUSE = { x: 2450, z: 950 };
export const TURBINES = [
  { x: -650, z: -500 }, { x: -820, z: -260 }, { x: 760, z: -620 },
  { x: 2100, z: 1750 }, { x: -1750, z: 350 },
];

// Sky moods per sortie: gradient stops, sun, fog, aurora strength, stars.
export const SKIES = {
  dawn: {
    top: '#1b2a5e', mid: '#5a4a8a', low: '#e8845a', horizon: '#ffd9a0',
    fog: 'rgba(232,150,110,', sun: { az: 0.5, el: 0.1, color: '#ffe3b0' },
    aurora: 0.85, stars: 0.55, ambient: 0.72, water: '#274b73', waterHi: '#f2a56b',
  },
  noon: {
    top: '#2e6fc4', mid: '#6db3e8', low: '#bfe3f5', horizon: '#eaf7ff',
    fog: 'rgba(190,220,245,', sun: { az: -0.4, el: 0.85, color: '#ffffff' },
    aurora: 0, stars: 0, ambient: 1, water: '#1d6f9e', waterHi: '#bfeaff',
  },
  golden: {
    top: '#3a3f7d', mid: '#b45a6e', low: '#f28c4b', horizon: '#ffd27a',
    fog: 'rgba(240,160,105,', sun: { az: 0.9, el: 0.16, color: '#ffd27a' },
    aurora: 0.25, stars: 0.15, ambient: 0.8, water: '#2c4a72', waterHi: '#ffb36b',
  },
  dusk: {
    top: '#141c44', mid: '#463a75', low: '#c65b63', horizon: '#ffab6e',
    fog: 'rgba(150,100,130,', sun: { az: 1.15, el: 0.03, color: '#ff9e5e' },
    aurora: 0.6, stars: 0.7, ambient: 0.58, water: '#1d3358', waterHi: '#e88a5e',
  },
  storm: {
    top: '#1a2233', mid: '#33415c', low: '#5a6b84', horizon: '#8fa3ba',
    fog: 'rgba(110,128,152,', sun: { az: 0.4, el: 0.35, color: '#cfd9e6' },
    aurora: 0, stars: 0, ambient: 0.52, water: '#22384f', waterHi: '#9db8cc',
  },
  night: {
    top: '#050a24', mid: '#10204d', low: '#1d3a6e', horizon: '#2c5a8a',
    fog: 'rgba(30,55,95,', sun: { az: -0.8, el: 0.4, color: '#e8f2ff' },
    aurora: 1, stars: 1, ambient: 0.42, water: '#10263f', waterHi: '#7fd8c8',
  },
};

export function distance2D(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ);
}
