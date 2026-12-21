// missions.js — six sorties over the Aurora Isles, each with its own goal:
// race the arches, drop the mail, land at dusk, thread the storm, ride the
// thermals on a photo survey, then beat the dawn clock.

import { ARCHES, LANDMARKS, RUNWAY, STORM_CELLS, THERMALS, TOWNS } from './world.js';

const ring = (arch, points = 100) => ({
  kind: 'ring', x: arch.x, y: arch.y, z: arch.z, r: arch.r, yaw: arch.yaw,
  label: `Through ${arch.name}`, points,
});
const drop = (town, points = 120) => ({
  kind: 'drop', x: town.x, y: 0, z: town.z, r: 230,
  label: `Drop mail over ${town.name} (B)`, points,
});
const photo = (mark, points = 110) => ({
  kind: 'photo', x: mark.x, y: mark.y, z: mark.z, r: 620,
  label: `Photograph ${mark.name} (F)`, points,
});
const land = (label = 'Land at Aurora Field', points = 200) => ({
  kind: 'land', x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z, r: 340,
  label, points,
});
const gate = (cell, points = 130) => ({
  kind: 'gate', x: cell.x, y: 430, z: cell.z, r: cell.radius * 0.62,
  label: `Thread ${cell.name}`, points,
});
const climb = (thermal, points = 120) => ({
  kind: 'climb', x: thermal.x, y: thermal.top - 140, z: thermal.z, r: thermal.radius,
  label: `Ride ${thermal.name} to ${thermal.top - 140} m`, points,
});

export const SORTIES = [
  {
    id: 'arch-race', name: 'Archipelago Arch Race', sky: 'golden',
    brief: 'Six sea-arches, one ribbon of gold. Thread every ring, then put her down at Aurora Field.',
    parSeconds: 300, wind: { x: 3, z: -1 }, storm: false,
    spawn: { x: 0, y: 240, z: -650, yaw: 0, speed: 56 },
    objectives: [ring(ARCHES[0]), ring(ARCHES[1]), ring(ARCHES[2]), ring(ARCHES[3]), ring(ARCHES[4]), ring(ARCHES[6]), land()],
  },
  {
    id: 'mail-run', name: 'Lantern Mail Run', sky: 'noon',
    brief: 'Four towns wait for letters. Line up, press B to drop the mail sack into the glowing circle.',
    parSeconds: 360, wind: { x: 4, z: 1 }, storm: false,
    spawn: { x: 0, y: 300, z: -700, yaw: 0, speed: 54 },
    objectives: [drop(TOWNS[0]), drop(TOWNS[2]), drop(TOWNS[3]), drop(TOWNS[4]), land('Land home at Aurora Field')],
  },
  {
    id: 'dusk-landing', name: 'Dusk Landing Check', sky: 'dusk',
    brief: 'The strip lights are lit and the aurora is waking. Fly the circuit: two arches, then a judged landing.',
    parSeconds: 240, wind: { x: 5, z: -2 }, storm: false,
    spawn: { x: -900, y: 320, z: -1500, yaw: 0.55, speed: 52 },
    objectives: [ring(ARCHES[7], 150), ring(ARCHES[0], 150), land('Land on the lit strip — gear down, gentle sink', 300)],
  },
  {
    id: 'storm-season', name: 'Storm Season Run', sky: 'storm',
    brief: 'Storm season over the crown. Gusting crosswind, rain shafts, lightning in the cells. Thread three cells and live.',
    parSeconds: 420, wind: { x: 11, z: -4 }, storm: true,
    spawn: { x: 300, y: 420, z: 1500, yaw: 0.25, speed: 60 },
    objectives: [ring(ARCHES[3]), gate(STORM_CELLS[2]), gate(STORM_CELLS[0]), ring(ARCHES[5]), gate(STORM_CELLS[1]), land('Bring her home through the squall')],
  },
  {
    id: 'grand-tour', name: 'Thermal Grand Tour', sky: 'dawn',
    brief: 'Cut the throttle and climb on warm air. Ride two thermals, photograph three landmarks, glide home.',
    parSeconds: 480, wind: { x: 2, z: 0 }, storm: false,
    spawn: { x: 0, y: 330, z: -500, yaw: 0.2, speed: 52 },
    objectives: [climb(THERMALS[0]), photo(LANDMARKS[1]), climb(THERMALS[1]), photo(LANDMARKS[0]), photo(LANDMARKS[2]), land('Glide home to Aurora Field')],
  },
  {
    id: 'dawn-dash', name: 'Dawn Dash Time Trial', sky: 'dawn',
    brief: 'Beat the sun. A sprint through four arches against the par clock — every second is points.',
    parSeconds: 210, wind: { x: 3, z: -1 }, storm: false, timeTrial: true,
    spawn: { x: 0, y: 230, z: -750, yaw: 0, speed: 62 },
    objectives: [ring(ARCHES[0], 150), ring(ARCHES[3], 150), ring(ARCHES[4], 150), ring(ARCHES[8], 150), land('Stop the clock on the strip', 250)],
  },
];

export const FREE_FLIGHT = {
  id: 'free', name: 'Free Wander — Aurora Night', sky: 'night',
  brief: 'No clock, no cargo. Chase the aurora, buzz the balloons, land when the stars fade.',
  parSeconds: 0, wind: { x: 2, z: 0 }, storm: false,
  spawn: { x: 0, y: 340, z: -800, yaw: 0.15, speed: 54 },
  objectives: [],
};

export function maxPoints(sortie) {
  return sortie.objectives.reduce((sum, o) => sum + o.points, 0);
}

// Is the current objective satisfied by this flight state / action?
export function objectiveMet(objective, s, action) {
  const dx = s.x - objective.x, dz = s.z - objective.z;
  const flat = Math.hypot(dx, dz);
  switch (objective.kind) {
    case 'ring': {
      // Inside the hoop: near its centre, crossing its plane.
      const along = dx * Math.sin(objective.yaw) + dz * Math.cos(objective.yaw);
      const across = dx * Math.cos(objective.yaw) - dz * Math.sin(objective.yaw);
      const vertical = s.y - objective.y;
      return Math.abs(along) < 55 && Math.hypot(across, vertical) < objective.r;
    }
    case 'gate':
      return flat < objective.r && Math.abs(s.y - objective.y) < 260;
    case 'climb':
      return flat < objective.r && s.y >= objective.y;
    case 'drop':
      return action === 'drop' && flat < objective.r && s.y < 520;
    case 'photo':
      return action === 'photo' && flat < objective.r && Math.abs(s.y - objective.y) < 420;
    case 'land':
      return s.onGround && flat < objective.r && s.speed < 9;
    default:
      return false;
  }
}

// Bonus for threading a ring dead-centre, and for a greased landing.
export function objectiveBonus(objective, s) {
  if (objective.kind === 'ring') {
    const off = Math.hypot(s.x - objective.x, s.y - objective.y, s.z - objective.z);
    if (off < objective.r * 0.32) return 50;
    if (off < objective.r * 0.6) return 25;
  }
  if (objective.kind === 'land' && s.lastTouchdown?.quality === 'BUTTER') return 80;
  if (objective.kind === 'land' && s.lastTouchdown?.quality === 'SMOOTH') return 40;
  return 0;
}

export function timeTrialBonus(seconds, parSeconds) {
  if (!parSeconds) return 0;
  return Math.max(0, Math.round((parSeconds - seconds) * 2));
}
