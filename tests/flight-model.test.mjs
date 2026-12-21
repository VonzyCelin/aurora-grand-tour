import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLANE, compassLabel, createFlightState, gradeSortie, headingDeg,
  judgeTouchdown, stepFlight, stormWindAt, thermalLiftAt,
} from '../game/src/flight-model.js';

const calm = { groundHeight: 0, thermals: [], stormCells: [], time: 0, windBase: { x: 0, z: 0 } };
function fly(state, input, seconds, env = calm) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) stepFlight(state, input, dt, { ...env, time: t });
  return state;
}

test('full throttle accelerates and burns fuel', () => {
  const s = createFlightState({ y: 400, speed: 40, throttle: 1 });
  fly(s, {}, 6);
  assert.ok(s.speed > 58, `speed ${s.speed}`);
  assert.ok(s.fuel < PLANE.fuelCapacity - 2, `fuel ${s.fuel}`);
});

test('climbing spends speed, diving buys it back', () => {
  const up = createFlightState({ y: 500, speed: 56, pitch: 0.42, throttle: 0.55 });
  fly(up, { pitch: 0.4 }, 4);
  const down = createFlightState({ y: 500, speed: 56, pitch: -0.35, throttle: 0.55 });
  fly(down, { pitch: -0.3 }, 4);
  assert.ok(up.speed < 52, `climb speed ${up.speed}`);
  assert.ok(down.speed > 66, `dive speed ${down.speed}`);
});

test('slow flight stalls and the nose drops', () => {
  const s = createFlightState({ y: 500, speed: 20, pitch: 0.3, throttle: 0.15 });
  fly(s, { pitch: 0.6 }, 1.2);
  assert.equal(s.stalled, true);
  assert.ok(s.vy < -2, `sink ${s.vy}`);
});

test('flaps lower the stall speed', () => {
  const clean = createFlightState({ y: 400, speed: 23, throttle: 0.4 });
  stepFlight(clean, {}, 1 / 60, calm);
  const flapped = createFlightState({ y: 400, speed: 23, throttle: 0.4, flaps: 2 });
  stepFlight(flapped, {}, 1 / 60, calm);
  assert.equal(clean.stalled, true);
  assert.equal(flapped.stalled, false);
});

test('banked flight turns the heading', () => {
  const s = createFlightState({ y: 400, speed: 56, throttle: 0.7 });
  fly(s, { roll: 1 }, 4);
  assert.ok(Math.abs(s.yaw) > 0.35, `yaw ${s.yaw}`);
  assert.ok(s.roll > 0.5, `roll ${s.roll}`);
});

test('gear and flaps add drag', () => {
  const clean = fly(createFlightState({ y: 400, speed: 60, throttle: 0.8 }), {}, 5);
  const dirty = fly(createFlightState({ y: 400, speed: 60, throttle: 0.8, gearDown: true, flaps: 2 }), {}, 5);
  assert.ok(dirty.speed < clean.speed - 4, `${dirty.speed} vs ${clean.speed}`);
});

test('empty tanks mean no thrust, but the glide continues', () => {
  const s = createFlightState({ y: 600, speed: 55, throttle: 1, fuel: 0 });
  fly(s, {}, 5);
  assert.ok(s.speed < 55);
  assert.ok(s.y < 600);
  assert.equal(s.fuel, 0);
});

test('thermal core lifts, rim and above-top do not', () => {
  const thermals = [{ x: 0, z: 0, radius: 260, strength: 10, top: 800 }];
  assert.ok(thermalLiftAt(thermals, 0, 300, 0) > 8);
  assert.ok(thermalLiftAt(thermals, 200, 300, 0) < thermalLiftAt(thermals, 0, 300, 0));
  assert.equal(thermalLiftAt(thermals, 400, 300, 0), 0);
  assert.equal(thermalLiftAt(thermals, 0, 900, 0), 0);
});

test('riding a thermal climbs with the throttle cut', () => {
  const thermals = [{ x: 0, z: 0, radius: 420, strength: 11, top: 900 }];
  const s = createFlightState({ x: 0, y: 350, z: -140, speed: 42, throttle: 0 });
  fly(s, {}, 4, { ...calm, thermals });
  assert.ok(s.thermalLift > 3, `lift ${s.thermalLift}`);
  assert.ok(s.y > 352, `altitude ${s.y}`);
});

test('storm cells strengthen gusts and crosswind', () => {
  const cells = [{ x: 0, z: 0, radius: 800, intensity: 1 }];
  const inside = stormWindAt(cells, 0, 0, 1.3, { x: 6, z: -2 });
  const far = stormWindAt(cells, 6000, 6000, 1.3, { x: 6, z: -2 });
  assert.ok(inside.intensity > 0.9);
  assert.equal(far.intensity, 0);
  assert.ok(Math.abs(inside.windX) > Math.abs(far.windX) + 4);
  let maxGust = 0;
  for (let t = 0; t < 8; t += 0.1) {
    maxGust = Math.max(maxGust, Math.abs(stormWindAt(cells, 0, 0, t, { x: 6, z: -2 }).gust));
  }
  assert.ok(maxGust > 10, `gust ${maxGust}`);
});

test('landing judge: butter, gear-up, and a crash', () => {
  const runway = { x: 0, z: 0, yaw: 0, length: 640, width: 46 };
  const gentle = judgeTouchdown(
    { vy: -1.2, speed: 34, roll: 0.02, gearDown: true, x: 0, z: -60, yaw: 0 }, runway);
  assert.equal(gentle.quality, 'BUTTER');
  assert.equal(gentle.damage, 0);
  assert.equal(gentle.onRunway, true);
  const gearUp = judgeTouchdown(
    { vy: -1.5, speed: 36, roll: 0, gearDown: false, x: 0, z: 0, yaw: 0 }, runway);
  assert.ok(gearUp.damage >= 34);
  assert.equal(gearUp.crashed, false);
  const crash = judgeTouchdown(
    { vy: -12, speed: 70, roll: 0.6, gearDown: false, x: 400, z: 0, yaw: 1.4 }, runway);
  assert.equal(crash.crashed, true);
});

test('touchdown through the physics damages the hull', () => {
  const s = createFlightState({ x: 0, y: 44, z: -200, speed: 36, throttle: 0.2, gearDown: false, vy: -2 });
  fly(s, {}, 2.5, { ...calm, groundHeight: 42, runway: { x: 0, z: -200, yaw: 0, length: 640, width: 46 } });
  assert.equal(s.onGround, true);
  assert.ok(s.hull < 100, `hull ${s.hull}`);
  assert.ok(s.lastTouchdown.notes.includes('gear-up landing'));
});

test('grades reward completion, pace and care', () => {
  const ace = gradeSortie({ points: 950, maxPoints: 950, seconds: 180, parSeconds: 300, hull: 100, fuel: 70 });
  assert.equal(ace.letter, 'S');
  const poor = gradeSortie({ points: 150, maxPoints: 950, seconds: 700, parSeconds: 300, hull: 35, fuel: 5 });
  assert.equal(poor.letter, 'D');
  const mid = gradeSortie({ points: 700, maxPoints: 950, seconds: 320, parSeconds: 300, hull: 85, fuel: 40 });
  assert.ok(['A', 'B'].includes(mid.letter), mid.letter);
});

test('heading and compass helpers', () => {
  assert.equal(Math.round(headingDeg(0)), 0);
  assert.equal(Math.round(headingDeg(Math.PI / 2)), 90);
  assert.equal(Math.round(headingDeg(-Math.PI / 2)), 270);
  assert.equal(compassLabel(0), 'N');
  assert.equal(compassLabel(90), 'E');
  assert.equal(compassLabel(225), 'SW');
});
