import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlightState } from '../game/src/flight-model.js';
import {
  FREE_FLIGHT, SORTIES, maxPoints, objectiveBonus, objectiveMet, timeTrialBonus,
} from '../game/src/missions.js';
import { ARCHES, SKIES, terrainHeight } from '../game/src/world.js';

test('six sorties plus free flight, each with a sky and a spawn', () => {
  assert.equal(SORTIES.length, 6);
  const names = SORTIES.map((s) => s.name);
  for (const expected of ['Arch Race', 'Mail Run', 'Dusk Landing', 'Storm Season', 'Grand Tour', 'Dawn Dash']) {
    assert.ok(names.some((n) => n.includes(expected)), expected);
  }
  for (const sortie of [...SORTIES, FREE_FLIGHT]) {
    assert.ok(SKIES[sortie.sky], sortie.sky);
    assert.ok(sortie.spawn.y > terrainHeight(sortie.spawn.x, sortie.spawn.z), sortie.id);
    assert.ok(sortie.brief.length > 30);
  }
  assert.equal(SORTIES.filter((s) => s.storm).length, 1);
  assert.equal(SORTIES.filter((s) => s.timeTrial).length, 1);
});

test('every sortie is worth real points and ends with a landing', () => {
  for (const sortie of SORTIES) {
    assert.ok(maxPoints(sortie) >= 500, sortie.id);
    assert.equal(sortie.objectives.at(-1).kind, 'land', sortie.id);
  }
  const kinds = new Set(SORTIES.flatMap((s) => s.objectives.map((o) => o.kind)));
  for (const kind of ['ring', 'drop', 'photo', 'land', 'gate', 'climb']) {
    assert.ok(kinds.has(kind), kind);
  }
});

test('ring objective needs the hoop, not just the neighbourhood', () => {
  const arch = ARCHES[0];
  const objective = SORTIES[0].objectives[0];
  const through = createFlightState({ x: arch.x, y: arch.y, z: arch.z });
  assert.equal(objectiveMet(objective, through, null), true);
  const beside = createFlightState({ x: arch.x + arch.r + 60, y: arch.y, z: arch.z });
  assert.equal(objectiveMet(objective, beside, null), false);
  const above = createFlightState({ x: arch.x, y: arch.y + arch.r + 80, z: arch.z });
  assert.equal(objectiveMet(objective, above, null), false);
});

test('centre threading earns a bonus', () => {
  const objective = SORTIES[0].objectives[0];
  const dead = createFlightState({ x: objective.x, y: objective.y, z: objective.z });
  assert.equal(objectiveBonus(objective, dead), 50);
  const edge = createFlightState({ x: objective.x + objective.r * 0.9, y: objective.y, z: objective.z });
  assert.equal(objectiveBonus(objective, edge), 0);
});

test('mail drop and photo need the action inside range', () => {
  const dropObjective = SORTIES[1].objectives[0];
  const over = createFlightState({ x: dropObjective.x, y: 300, z: dropObjective.z });
  assert.equal(objectiveMet(dropObjective, over, null), false);
  assert.equal(objectiveMet(dropObjective, over, 'drop'), true);
  const tooHigh = createFlightState({ x: dropObjective.x, y: 900, z: dropObjective.z });
  assert.equal(objectiveMet(dropObjective, tooHigh, 'drop'), false);

  const photoObjective = SORTIES[4].objectives[1];
  const near = createFlightState({ x: photoObjective.x + 200, y: photoObjective.y + 60, z: photoObjective.z });
  assert.equal(objectiveMet(photoObjective, near, 'photo'), true);
  const far = createFlightState({ x: photoObjective.x + 2400, y: photoObjective.y, z: photoObjective.z });
  assert.equal(objectiveMet(photoObjective, far, 'photo'), false);
});

test('thermal climb objective needs altitude inside the column', () => {
  const climbObjective = SORTIES[4].objectives[0];
  const high = createFlightState({ x: climbObjective.x, y: climbObjective.y + 30, z: climbObjective.z });
  assert.equal(objectiveMet(climbObjective, high, null), true);
  const low = createFlightState({ x: climbObjective.x, y: climbObjective.y - 200, z: climbObjective.z });
  assert.equal(objectiveMet(climbObjective, low, null), false);
});

test('landing objective needs a slow stop near the strip', () => {
  const landObjective = SORTIES[2].objectives.at(-1);
  const stopped = createFlightState({ x: 0, y: 44, z: -200, speed: 4 });
  stopped.onGround = true;
  assert.equal(objectiveMet(landObjective, stopped, null), true);
  const rolling = createFlightState({ x: 0, y: 44, z: -200, speed: 30 });
  rolling.onGround = true;
  assert.equal(objectiveMet(landObjective, rolling, null), false);
});

test('time trial bonus pays for beating par, never negative', () => {
  assert.equal(timeTrialBonus(160, 210), 100);
  assert.equal(timeTrialBonus(210, 210), 0);
  assert.equal(timeTrialBonus(400, 210), 0);
  assert.equal(timeTrialBonus(100, 0), 0);
});
