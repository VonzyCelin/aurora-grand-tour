// flight-model.js — pure flight physics for Aurora Grand Tour.
// No DOM, no rendering: the game loop and the node tests both drive this.

export const PLANE = {
  stallSpeed: 26,        // m/s, clean wing
  flapStallSpeed: 19,    // m/s, full flaps
  maxSpeed: 92,
  cruiseSpeed: 58,
  maxThrottleRate: 0.55, // throttle travel per second
  pitchRate: 0.85,       // rad/s at full elevator
  rollRate: 1.9,         // rad/s at full aileron
  maxBank: 1.15,         // rad
  maxPitch: 0.62,
  fuelCapacity: 100,
  fuelBurnCruise: 0.55,  // units per second at full throttle
  hullMax: 100,
};

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingDeg(yaw) {
  const d = (yaw * 180 / Math.PI) % 360;
  return (d + 360) % 360;
}
export function compassLabel(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

export function createFlightState(spawn = {}) {
  return {
    x: spawn.x ?? 0, y: spawn.y ?? 220, z: spawn.z ?? -900,
    yaw: spawn.yaw ?? 0, pitch: spawn.pitch ?? 0.02, roll: spawn.roll ?? 0,
    speed: spawn.speed ?? 54, vy: spawn.vy ?? 0,
    throttle: spawn.throttle ?? 0.72,
    gearDown: spawn.gearDown ?? false,
    flaps: spawn.flaps ?? 0,           // 0, 1, 2
    fuel: spawn.fuel ?? PLANE.fuelCapacity,
    hull: spawn.hull ?? PLANE.hullMax,
    stalled: false, onGround: false, crashed: false,
    windX: 0, windZ: 0, gust: 0, thermalLift: 0,
    distanceFlown: 0,
  };
}

// A thermal column: {x, z, radius, strength, top}. Lift is strongest in the
// core and fades to zero at the rim and above the column top.
export function thermalLiftAt(thermals, x, y, z) {
  let lift = 0;
  for (const t of thermals) {
    const dx = x - t.x, dz = z - t.z;
    const d = Math.hypot(dx, dz);
    if (d >= t.radius || y > t.top) continue;
    const radial = 1 - (d / t.radius) ** 2;
    const vertical = clamp(1 - Math.max(0, y - t.top * 0.72) / (t.top * 0.28), 0, 1);
    lift += t.strength * radial * vertical;
  }
  return lift;
}

// Storm gust field: a steady crosswind plus a sinusoidal gust front that
// strengthens inside storm cells. Returns {windX, windZ, gust} in m/s.
export function stormWindAt(cells, x, z, time, base = { x: 6, z: -2 }) {
  let boost = 0;
  for (const c of cells) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.radius * 1.6) boost = Math.max(boost, c.intensity * (1 - d / (c.radius * 1.6)));
  }
  const gustWave = Math.sin(time * 0.9 + x * 0.004) * 0.5 + Math.sin(time * 2.3 + z * 0.006) * 0.5;
  const gust = gustWave * (3 + boost * 14);
  return {
    windX: base.x + gust + boost * 9,
    windZ: base.z + gust * 0.45 - boost * 5,
    gust,
    intensity: boost,
  };
}

// One physics step. input: {pitch:-1..1, roll:-1..1, throttleDelta, rudder}
// env: {groundHeight, thermals, stormCells, time, windBase}
export function stepFlight(s, input, dt, env = {}) {
  if (s.crashed) return s;
  const ground = env.groundHeight ?? 0;
  const thermals = env.thermals ?? [];
  const cells = env.stormCells ?? [];
  const time = env.time ?? 0;

  // Throttle lever.
  if (input.throttleSet !== undefined) s.throttle = clamp(input.throttleSet, 0, 1);
  else s.throttle = clamp(s.throttle + (input.throttleDelta ?? 0) * dt, 0, 1);
  const engineOn = s.fuel > 0;
  const thrust = engineOn ? s.throttle : 0;

  // Control authority grows with airspeed; a stalled wing barely answers.
  const stallAt = s.flaps > 0 ? PLANE.flapStallSpeed + (2 - s.flaps) * 2.5 : PLANE.stallSpeed;
  s.stalled = s.speed < stallAt && !s.onGround;
  const authority = clamp(s.speed / 46, 0.18, 1) * (s.stalled ? 0.35 : 1);

  // Attitude.
  const targetRoll = clamp((input.roll ?? 0), -1, 1) * PLANE.maxBank;
  s.roll += clamp(targetRoll - s.roll, -PLANE.rollRate * authority * dt, PLANE.rollRate * authority * dt);
  if (Math.abs(input.roll ?? 0) < 0.05) s.roll = lerp(s.roll, 0, clamp(dt * 1.6, 0, 1)); // dihedral
  s.pitch = clamp(s.pitch + (input.pitch ?? 0) * PLANE.pitchRate * authority * dt, -PLANE.maxPitch, PLANE.maxPitch);
  if (s.stalled) s.pitch = lerp(s.pitch, -0.34, clamp(dt * 2.2, 0, 1)); // nose drops

  // Coordinated turn from bank, plus a little rudder yaw.
  const turnRate = Math.tan(clamp(s.roll, -1.2, 1.2)) * 9.81 / Math.max(24, s.speed);
  s.yaw = wrapAngle(s.yaw + (turnRate + (input.rudder ?? 0) * 0.22 * authority) * dt);

  // Energy: thrust vs drag (gear, flaps, induced drag in a turn) and gravity
  // along the flight path. Diving buys speed; climbing spends it.
  const drag = 0.0016 * s.speed * s.speed
    + (s.gearDown ? 1.15 : 0)
    + s.flaps * 0.85
    + Math.abs(Math.sin(s.roll)) * 1.4;
  const accel = thrust * 7.6 - drag - Math.sin(s.pitch) * 9.81 * 0.92;
  s.speed = clamp(s.speed + accel * dt, 0, PLANE.maxSpeed + 26);

  // Vertical speed: flight-path angle, lift shortfall when slow, thermals.
  s.thermalLift = thermalLiftAt(thermals, s.x, s.y, s.z);
  const liftFactor = clamp(s.speed / stallAt, 0, 1.25);
  const sink = s.stalled ? 7.5 : 1.05 + (1 - Math.min(1, liftFactor)) * 6; // glide sink, always
  const targetVy = Math.sin(s.pitch) * s.speed * Math.min(1, liftFactor + 0.25)
    - sink + s.thermalLift;
  s.vy = lerp(s.vy, targetVy, clamp(dt * 2.4, 0, 1));

  // Wind and gusts shove the airframe sideways; storms also buffet it.
  const wind = stormWindAt(cells, s.x, s.z, time, env.windBase);
  s.windX = wind.windX; s.windZ = wind.windZ; s.gust = wind.gust;
  if (wind.intensity > 0.05 && !s.onGround) {
    s.roll += Math.sin(time * 7.3) * wind.intensity * 0.35 * dt;
    s.vy += Math.sin(time * 5.1 + 1.7) * wind.intensity * 6 * dt;
  }

  // Integrate position.
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const vx = fx * s.speed * Math.cos(s.pitch) + s.windX;
  const vz = fz * s.speed * Math.cos(s.pitch) + s.windZ;
  s.x += vx * dt;
  s.z += vz * dt;
  s.y += s.vy * dt;
  s.distanceFlown += s.speed * dt;

  // Fuel burn follows the throttle; gliding home on fumes is a real choice.
  if (engineOn) s.fuel = Math.max(0, s.fuel - thrust * PLANE.fuelBurnCruise * dt);

  // Ground contact.
  const agl = s.y - ground;
  if (agl <= 1.6) {
    s.y = ground + 1.6;
    if (!s.onGround) {
      const verdict = judgeTouchdown(s, env.runway ?? null);
      s.lastTouchdown = verdict;
      if (verdict.crashed) { s.crashed = true; s.hull = 0; }
      else s.hull = Math.max(0, s.hull - verdict.damage);
    }
    s.onGround = true;
    s.vy = 0;
    s.pitch = lerp(s.pitch, 0.015, clamp(dt * 5, 0, 1));
    s.roll = lerp(s.roll, 0, clamp(dt * 5, 0, 1));
    const rolling = thrust * 13 - s.speed * 0.16 - (input.brake ? 9 : 0);
    s.speed = clamp(s.speed + rolling * dt, 0, PLANE.maxSpeed);
    if (s.speed > stallAt + 4 && s.pitch > 0.09) { s.onGround = false; s.y += 2; }
  } else if (agl > 4) {
    s.onGround = false;
  }
  return s;
}

// Landing judge: sink rate, speed, bank, gear and runway alignment decide
// whether a touchdown is butter, bent metal, or a write-off.
export function judgeTouchdown(s, runway) {
  const sink = -Math.min(0, s.vy);
  let damage = 0;
  const notes = [];
  if (!s.gearDown) { damage += 34; notes.push('gear-up landing'); }
  if (sink > 6.5) { damage += 70; notes.push('dropped it in'); }
  else if (sink > 4) { damage += 30; notes.push('hard arrival'); }
  else if (sink > 2.2) { damage += 10; notes.push('firm touchdown'); }
  else notes.push('greased it');
  if (s.speed > 62) { damage += 22; notes.push('way too fast'); }
  else if (s.speed > 48) { damage += 8; notes.push('hot approach'); }
  if (Math.abs(s.roll) > 0.42) { damage += 26; notes.push('wing strike'); }
  let onRunway = false, aligned = false;
  if (runway) {
    const dx = s.x - runway.x, dz = s.z - runway.z;
    const along = dx * Math.sin(runway.yaw) + dz * Math.cos(runway.yaw);
    const across = dx * Math.cos(runway.yaw) - dz * Math.sin(runway.yaw);
    onRunway = Math.abs(along) < runway.length / 2 && Math.abs(across) < runway.width / 2;
    aligned = Math.abs(wrapAngle(s.yaw - runway.yaw)) < 0.35
      || Math.abs(wrapAngle(s.yaw - runway.yaw - Math.PI)) < 0.35;
    if (!onRunway) { damage += 14; notes.push('off the strip'); }
    if (!aligned) { damage += 10; notes.push('crosswise'); }
  }
  const crashed = damage >= 85 || sink > 11;
  const quality = crashed ? 'CRASH'
    : damage === 0 ? 'BUTTER'
    : damage <= 12 ? 'SMOOTH'
    : damage <= 34 ? 'ROUGH' : 'BENT METAL';
  return { damage, crashed, quality, notes, onRunway, aligned, sink };
}

// Sortie grade from objective points, time, hull and fuel remaining.
export function gradeSortie({ points, maxPoints, seconds, parSeconds, hull, fuel }) {
  const completion = maxPoints > 0 ? clamp(points / maxPoints, 0, 1) : 0;
  const timeScore = parSeconds > 0 ? clamp(parSeconds / Math.max(1, seconds), 0, 1.15) : 0.7;
  const care = clamp((hull / 100) * 0.7 + (fuel / 100) * 0.3, 0, 1);
  const total = completion * 0.62 + Math.min(1, timeScore) * 0.2 + care * 0.18;
  const letter = total >= 0.92 ? 'S' : total >= 0.8 ? 'A' : total >= 0.66 ? 'B'
    : total >= 0.5 ? 'C' : 'D';
  return { letter, total, completion, timeScore, care };
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}
