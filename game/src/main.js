// main.js — Aurora Grand Tour game loop: sortie flow, keyboard + mouse
// flight controls, objective tracking, scoring, and screenshot poses.

import { createAudio } from './audio.js';
import {
  createFlightState, gradeSortie, stepFlight,
} from './flight-model.js';
import {
  FREE_FLIGHT, SORTIES, maxPoints, objectiveBonus, objectiveMet, timeTrialBonus,
} from './missions.js';
import { createRenderer } from './render.js';
import { STORM_CELLS, THERMALS, terrainHeight } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();
const ALL_SORTIES = [...SORTIES, FREE_FLIGHT];

const state = {
  screen: 'menu',           // menu | flying | grade
  selected: 0,
  sortie: SORTIES[4],
  flight: createFlightState(SORTIES[4].spawn),
  objectiveIndex: 0,
  score: 0,
  elapsed: 0,
  time: 0,
  camera: 'chase',
  paused: false,
  message: '',
  messageUntil: 0,
  grade: null,
  completed: false,
  bestGrades: {},
  shot: null,
  sorties: ALL_SORTIES,
};
try {
  state.bestGrades = JSON.parse(localStorage.getItem('aurora-grand-tour-grades') ?? '{}');
} catch { state.bestGrades = {}; }

const keys = new Set();
let mouseSteer = null;
let pendingAction = null;
let stallAlarmAt = 0;
let thunderAt = 0;

function objective() {
  return state.sortie.objectives[state.objectiveIndex] ?? null;
}
function say(message, seconds = 2.6) {
  state.message = message;
  state.messageUntil = state.time + seconds;
  status.textContent = message;
}

function startSortie(index) {
  state.selected = index;
  state.sortie = ALL_SORTIES[index];
  state.flight = createFlightState(state.sortie.spawn);
  state.objectiveIndex = 0;
  state.score = 0;
  state.elapsed = 0;
  state.screen = 'flying';
  state.paused = false;
  state.grade = null;
  state.completed = false;
  audio.unlock();
  say(`${state.sortie.name} — ${objective()?.label ?? 'free flight'}`, 3.4);
}

function finishSortie(completed) {
  state.completed = completed;
  if (state.sortie.timeTrial && completed) {
    const bonus = timeTrialBonus(state.elapsed, state.sortie.parSeconds);
    if (bonus > 0) { state.score += bonus; }
  }
  state.grade = gradeSortie({
    points: state.score,
    maxPoints: Math.max(1, maxPoints(state.sortie)),
    seconds: state.elapsed,
    parSeconds: state.sortie.parSeconds,
    hull: state.flight.hull,
    fuel: state.flight.fuel,
  });
  const prev = state.bestGrades[state.sortie.id];
  const rank = { S: 5, A: 4, B: 3, C: 2, D: 1 };
  if (!prev || rank[state.grade.letter] > rank[prev]) {
    state.bestGrades[state.sortie.id] = state.grade.letter;
    try { localStorage.setItem('aurora-grand-tour-grades', JSON.stringify(state.bestGrades)); } catch { /* private mode */ }
  }
  state.screen = 'grade';
  if (completed) audio.bonus(); else audio.thud();
}

function advanceObjective() {
  const current = objective();
  if (!current) return;
  const bonus = objectiveBonus(current, state.flight);
  state.score += current.points + bonus;
  audio.objective();
  say(bonus > 0 ? `✔ ${current.label}  +${current.points}  (bonus +${bonus})` : `✔ ${current.label}  +${current.points}`);
  state.objectiveIndex += 1;
  if (state.objectiveIndex >= state.sortie.objectives.length) {
    finishSortie(true);
  }
}

function readInput(dt) {
  const held = (...codes) => codes.some((c) => keys.has(c));
  let pitch = (held('KeyW', 'ArrowUp') ? 1 : 0) - (held('KeyS', 'ArrowDown') ? 1 : 0);
  let roll = (held('KeyD', 'ArrowRight') ? 1 : 0) - (held('KeyA', 'ArrowLeft') ? 1 : 0);
  if (mouseSteer && Math.abs(pitch) < 0.1 && Math.abs(roll) < 0.1) {
    pitch = mouseSteer.pitch;
    roll = mouseSteer.roll;
  }
  let throttleDelta = 0;
  if (held('ShiftLeft', 'ShiftRight', 'Equal')) throttleDelta += 0.85;
  if (held('ControlLeft', 'ControlRight', 'Minus')) throttleDelta -= 0.85;
  void dt;
  return {
    pitch, roll,
    rudder: (held('KeyE') ? 1 : 0) - (held('KeyQ') ? 1 : 0),
    throttleDelta,
    brake: held('Space'),
  };
}

function update(dt) {
  state.time += dt;
  if (state.screen !== 'flying' || state.paused) {
    audio.update(state.flight, false);
    return;
  }
  state.elapsed += dt;
  const flight = state.flight;
  const wasOnGround = flight.onGround;
  stepFlight(flight, readInput(dt), dt, {
    groundHeight: terrainHeight(flight.x, flight.z),
    thermals: THERMALS,
    stormCells: state.sortie.storm ? STORM_CELLS : [],
    time: state.time,
    windBase: state.sortie.wind,
    runway: { x: 0, z: -200, yaw: 0, length: 640, width: 46 },
  });
  audio.update(flight, true);

  if (!wasOnGround && flight.onGround && flight.lastTouchdown) {
    const t = flight.lastTouchdown;
    say(`Touchdown: ${t.quality} — ${t.notes.join(', ')}`, 3.2);
    audio.thud();
  }
  if (flight.stalled && state.time - stallAlarmAt > 0.9) {
    stallAlarmAt = state.time;
    audio.alarm();
  }
  if (state.sortie.storm && state.time - thunderAt > 4.3) {
    thunderAt = state.time;
    audio.thunder();
  }

  const current = objective();
  if (current && objectiveMet(current, flight, pendingAction)) {
    advanceObjective();
  } else if (pendingAction === 'drop' && current?.kind === 'drop') {
    say('Mail missed the circle — circle back and drop again (B)');
    audio.drop();
  } else if (pendingAction === 'photo' && current?.kind === 'photo') {
    say('Too far for a clean photo — get closer, then F');
  }
  pendingAction = null;

  if (flight.crashed) {
    say('The Aurora-1 is bent beyond flying. Sortie over.', 3);
    finishSortie(false);
  } else if (flight.hull <= 0) {
    finishSortie(false);
  }
}

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  audio.unlock();
  const flight = state.flight;

  if (state.screen === 'menu') {
    if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      state.selected = (state.selected + 1) % ALL_SORTIES.length;
    } else if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      state.selected = (state.selected + ALL_SORTIES.length - 1) % ALL_SORTIES.length;
    } else if (event.code === 'Enter') {
      startSortie(state.selected);
    } else if (/^Digit[1-7]$/.test(event.code)) {
      startSortie(Number(event.code.slice(5)) - 1);
    }
    return;
  }
  if (state.screen === 'grade') {
    if (event.code === 'Enter') startSortie((state.selected + 1) % ALL_SORTIES.length);
    else if (event.code === 'KeyR') startSortie(state.selected);
    else if (event.code === 'Escape') state.screen = 'menu';
    return;
  }
  // Flying.
  switch (event.code) {
    case 'KeyC':
      state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
      say(state.camera === 'cockpit' ? 'Cockpit camera' : 'Chase camera', 1.4);
      break;
    case 'KeyG':
      flight.gearDown = !flight.gearDown;
      say(flight.gearDown ? 'Gear down — three green' : 'Gear up', 1.6);
      break;
    case 'BracketRight':
      flight.flaps = Math.min(2, flight.flaps + 1);
      say(`Flaps ${flight.flaps}`, 1.2);
      break;
    case 'BracketLeft':
      flight.flaps = Math.max(0, flight.flaps - 1);
      say(`Flaps ${flight.flaps}`, 1.2);
      break;
    case 'KeyB':
      pendingAction = 'drop';
      break;
    case 'KeyF':
      pendingAction = 'photo';
      audio.photo();
      break;
    case 'KeyP':
      state.paused = !state.paused;
      break;
    case 'KeyR':
      startSortie(state.selected);
      break;
    case 'Escape':
      state.screen = 'menu';
      break;
    default:
      break;
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointermove', (event) => {
  if (!event.buttons) { mouseSteer = null; return; }
  const nx = (event.clientX / window.innerWidth - 0.5) * 2;
  const ny = (event.clientY / window.innerHeight - 0.5) * 2;
  mouseSteer = {
    roll: Math.max(-1, Math.min(1, nx * 1.4)),
    pitch: Math.max(-1, Math.min(1, -ny * 1.2)),
  };
});
canvas.addEventListener('pointerdown', () => audio.unlock());
canvas.addEventListener('wheel', (event) => {
  if (state.screen !== 'flying') return;
  state.flight.throttle = Math.max(0, Math.min(1,
    state.flight.throttle - Math.sign(event.deltaY) * 0.06));
}, { passive: true });

// Deterministic screenshot poses: ?shot=cover|cockpit|storm|landing
// Each freezes a composed scene mid-sortie — plane, world and HUD in frame.
function applyShotPose(name) {
  state.shot = name;
  state.screen = 'flying';
  state.time = 14.35;
  const poses = {
    cover: {
      sortie: 4, camera: 'chase', objectiveIndex: 1, score: 370, elapsed: 148,
      flight: { x: -430, y: 350, z: -40, yaw: 0.78, pitch: 0.07, roll: -0.32, speed: 57, throttle: 0.78 },
      message: '▲ Thermal +8.6 m/s — Lantern Bay ahead',
    },
    cockpit: {
      sortie: 2, camera: 'cockpit', objectiveIndex: 2, score: 250, elapsed: 96,
      flight: { x: 10, y: 150, z: -1020, yaw: 0.01, pitch: -0.07, roll: 0.04, speed: 39, throttle: 0.34, gearDown: true, flaps: 2 },
      message: 'Final approach — Aurora Field, gear down',
    },
    storm: {
      sortie: 3, camera: 'chase', objectiveIndex: 2, score: 390, elapsed: 201,
      flight: { x: 240, y: 460, z: 2320, yaw: 0.38, pitch: 0.03, roll: 0.34, speed: 63, throttle: 0.88 },
      message: '≋ Gusting crosswind — thread the Storm Crown cell',
    },
    landing: {
      sortie: 2, camera: 'chase', objectiveIndex: 2, score: 250, elapsed: 118,
      flight: { x: 30, y: 94, z: -780, yaw: -0.04, pitch: 0.09, roll: -0.05, speed: 37, throttle: 0.3, gearDown: true, flaps: 2 },
      message: 'Short final — PAPI two red, two white',
    },
  };
  const pose = poses[name] ?? poses.cover;
  state.selected = pose.sortie;
  state.sortie = ALL_SORTIES[pose.sortie];
  state.flight = createFlightState(pose.flight);
  state.flight.thermalLift = name === 'cover' ? 8.6 : 0;
  state.flight.gust = name === 'storm' ? 9.4 : 1.2;
  state.flight.vy = name === 'cover' ? 6.4 : name === 'landing' || name === 'cockpit' ? -2.1 : 0.8;
  state.objectiveIndex = pose.objectiveIndex;
  state.score = pose.score;
  state.elapsed = pose.elapsed;
  state.camera = pose.camera;
  state.message = pose.message;
  state.messageUntil = state.time + 999;
}

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) applyShotPose(shotParam);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.shot) update(dt);
  renderer.draw({
    ...state,
    objective: objective(),
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
