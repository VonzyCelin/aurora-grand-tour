// render.js — hand-written software 3D renderer on Canvas 2D.
// Painter-sorted terrain, towns, arches, balloons, storm cells and thermals,
// a built-looking aircraft in chase view, a lit cockpit, and the full HUD.

import {
  ARCHES, BALLOONS, LANDMARKS, LIGHTHOUSE, RUNWAY, SKIES, STORM_CELLS,
  THERMALS, TOWNS, TURBINES, buildHouses, buildTrees, seededRandom,
  terrainHeight,
} from './world.js';
import { clamp, compassLabel, formatClock, headingDeg, lerp } from './flight-model.js';

const HOUSES = buildHouses();
const TREES = buildTrees();
const STARS = (() => {
  const rnd = seededRandom(991);
  return Array.from({ length: 260 }, () => ({ a: rnd() * Math.PI * 2, e: rnd() * 1.25 + 0.05, s: rnd() * 1.8 + 0.4, tw: rnd() * 9 }));
})();

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixColor(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`;
}
function shade(hex, f) {
  const c = hexRgb(hex).map((v) => clamp(Math.round(v * f), 0, 255));
  return `rgb(${c.join(',')})`;
}
function fogged(hex, dist, sky) {
  const t = clamp((dist - 900) / 3400, 0, 0.82);
  if (t <= 0) return hex.startsWith('#') ? hex : hex;
  const c = hexRgb(hex);
  const fog = sky.fog.match(/[\d.]+/g).map(Number);
  return `rgb(${c.map((v, i) => Math.round(lerp(v, fog[i], t))).join(',')})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280, H = 720;

  function resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Camera basis from yaw/pitch/roll.
  function makeCamera(flight, mode) {
    const yaw = flight.yaw;
    const pitch = mode === 'cockpit' ? flight.pitch : flight.pitch * 0.72 + 0.045;
    const roll = mode === 'cockpit' ? flight.roll : flight.roll * 0.52;
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    let right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    let up = [
      f[1] * right[2] - f[2] * right[1],
      f[2] * right[0] - f[0] * right[2],
      f[0] * right[1] - f[1] * right[0],
    ];
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = right.map((v, i) => v * cr - up[i] * sr);
    const u2 = right.map((v, i) => v * sr + up[i] * cr);
    right = r2; up = u2;
    let pos;
    if (mode === 'cockpit') {
      pos = [flight.x + f[0] * 2, flight.y + 2.6, flight.z + f[2] * 2];
    } else {
      const back = 46, lift = 15;
      pos = [
        flight.x - Math.sin(yaw) * back,
        flight.y + lift - Math.sin(pitch) * back * 0.55,
        flight.z - Math.cos(yaw) * back,
      ];
      const ground = terrainHeight(pos[0], pos[2]) + 7;
      if (pos[1] < ground) pos[1] = ground;
    }
    const focal = H * 1.02;
    return {
      pos, f, right, up, yaw, pitch, roll,
      project(x, y, z) {
        const dx = x - pos[0], dy = y - pos[1], dz = z - pos[2];
        const cz = dx * f[0] + dy * f[1] + dz * f[2];
        if (cz < 6) return null;
        const cx = dx * right[0] + dy * right[1] + dz * right[2];
        const cy = dx * up[0] + dy * up[1] + dz * up[2];
        return {
          x: W / 2 + (cx / cz) * focal,
          y: H / 2 - (cy / cz) * focal,
          z: cz,
          scale: focal / cz,
        };
      },
      dist(x, y, z) { return Math.hypot(x - pos[0], y - pos[1], z - pos[2]); },
    };
  }

  function poly(points, fill, stroke) {
    if (points.some((p) => !p)) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function drawSky(sky, cam, time, stormy) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky.top);
    g.addColorStop(0.42, sky.mid);
    g.addColorStop(0.68, sky.low);
    g.addColorStop(0.82, sky.horizon);
    g.addColorStop(1, sky.low);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Stars, pinned to the sky sphere.
    if (sky.stars > 0) {
      for (const star of STARS) {
        const az = star.a - cam.yaw;
        const x = W / 2 + Math.tan(az) * H * 0.9;
        if (x < -10 || x > W + 10) continue;
        const y = H * 0.52 - Math.tan(star.e - cam.pitch) * H * 0.9;
        if (y < 0 || y > H * 0.62) continue;
        const tw = 0.55 + 0.45 * Math.sin(time * 2 + star.tw);
        ctx.globalAlpha = sky.stars * tw * clamp(1 - y / (H * 0.62), 0, 1);
        ctx.fillStyle = '#eaf4ff';
        ctx.fillRect(x, y, star.s, star.s);
      }
      ctx.globalAlpha = 1;
    }

    // Aurora ribbons: layered sine curtains with a soft glow.
    if (sky.aurora > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let band = 0; band < 3; band++) {
        const baseY = H * (0.055 + band * 0.07);
        const amp = H * (0.05 + band * 0.02);
        const grad = ctx.createLinearGradient(0, baseY - amp, 0, baseY + H * 0.24);
        const hue = band === 1 ? '120,90,255' : '60,255,190';
        grad.addColorStop(0, `rgba(${hue},${0.4 * sky.aurora})`);
        grad.addColorStop(0.55, `rgba(${hue},${0.13 * sky.aurora})`);
        grad.addColorStop(1, `rgba(${hue},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        for (let x = -40; x <= W + 40; x += 26) {
          const ph = x / W * 5.2 + band * 1.7 + time * 0.14 - cam.yaw * 1.4;
          const y = baseY + Math.sin(ph) * amp + Math.sin(ph * 2.7 + 1.3) * amp * 0.35;
          if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        for (let x = W + 40; x >= -40; x -= 26) {
          const ph = x / W * 5.2 + band * 1.7 + time * 0.14 - cam.yaw * 1.4;
          const y = baseY + Math.sin(ph) * amp + Math.sin(ph * 2.7 + 1.3) * amp * 0.35 + H * 0.13;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Sun / moon disc with halo.
    const sunAz = sky.sun.az - cam.yaw;
    if (Math.abs(sunAz) < 1.5) {
      const sx = W / 2 + Math.tan(sunAz) * H * 0.95;
      const sy = H * 0.52 - Math.tan(sky.sun.el - cam.pitch) * H * 0.95;
      const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.34);
      halo.addColorStop(0, sky.sun.color);
      halo.addColorStop(0.14, 'rgba(255,214,150,0.5)');
      halo.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(sx - H * 0.34, sy - H * 0.34, H * 0.68, H * 0.68);
      ctx.fillStyle = sky.sun.color;
      ctx.beginPath(); ctx.arc(sx, sy, stormy ? 17 : 25, 0, Math.PI * 2); ctx.fill();
    }

    // Drifting cloud puffs on the horizon band.
    const rnd = seededRandom(77);
    for (let i = 0; i < 26; i++) {
      const az = rnd() * Math.PI * 2 - cam.yaw;
      const el = 0.14 + rnd() * 0.4;
      const x = W / 2 + Math.tan(az) * H;
      if (x < -220 || x > W + 220) continue;
      const y = H * 0.52 - Math.tan(el - cam.pitch) * H;
      const w = 70 + rnd() * 150;
      ctx.globalAlpha = stormy ? 0.34 : 0.16;
      ctx.fillStyle = stormy ? '#46536a' : mixColor(sky.horizon, '#ffffff', 0.35);
      for (let p = 0; p < 4; p++) {
        ctx.beginPath();
        ctx.ellipse(x + (p - 1.5) * w * 0.24, y + Math.sin(p * 2.1 + i) * 5, w * 0.3, w * 0.055, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function terrainColor(h, slope, sky, x, z, time) {
    if (h < 2.5) {
      const sparkle = Math.sin(x * 0.05 + z * 0.037 + time * 1.6) > 0.94;
      return sparkle ? sky.waterHi : sky.water;
    }
    let base;
    if (h < 4.5) base = '#c9ae7e';            // sand
    else if (h < 70) base = '#4d8a52';      // meadow
    else if (h < 150) base = '#356b46';     // forest
    else if (h < 240) base = '#6d7a68';     // high pasture / rock mix
    else if (h < 330) base = '#7d7f8c';     // rock
    else base = '#eef3f8';                  // snowcap
    const checker = ((Math.floor(x / 180) + Math.floor(z / 180)) % 2 + 2) % 2;
    const f = sky.ambient * (0.82 + clamp(slope, -0.5, 0.7) * 0.42) * (checker ? 1.02 : 0.985);
    return shade(base, f);
  }

  function drawDistantIslands(cam, sky) {
    const peaks = [[-2100, 900, 330, 1200], [2300, 1400, 260, 1100], [-900, 2900, 210, 1000],
      [1500, 3600, 390, 1300], [-2900, -1500, 240, 1050], [3000, -1300, 190, 950],
      [200, -2800, 280, 1150], [-1700, -3400, 170, 900], [3400, 3200, 220, 900],
      [-3600, 2600, 300, 1000], [800, 5600, 240, 1100], [0, 0, 150, 1500]];
    for (const [ix, iz, peak, radius] of peaks) {
      if (cam.dist(ix, peak, iz) < 2100) continue;
      const top = cam.project(ix, peak, iz);
      const left = cam.project(ix - radius * 0.95, 0, iz);
      const right = cam.project(ix + radius * 0.95, 0, iz);
      if (!top || !left || !right) continue;
      ctx.fillStyle = fogged('#33506e', cam.dist(ix, peak, iz), sky);
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.quadraticCurveTo(top.x - (top.x - left.x) * 0.3, top.y + (left.y - top.y) * 0.25, top.x, top.y);
      ctx.quadraticCurveTo(top.x + (right.x - top.x) * 0.3, top.y + (right.y - top.y) * 0.25, right.x, right.y);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawTerrain(cam, sky, time) {
    const step = 200, range = 4200;
    const cx0 = Math.round(cam.pos[0] / step) * step;
    const cz0 = Math.round(cam.pos[2] / step) * step;
    const quads = [];
    for (let gx = -range; gx < range; gx += step) {
      for (let gz = -range; gz < range; gz += step) {
        const x = cx0 + gx, z = cz0 + gz;
        const h00 = terrainHeight(x, z), h10 = terrainHeight(x + step, z);
        const h11 = terrainHeight(x + step, z + step), h01 = terrainHeight(x, z + step);
        const avg = (h00 + h10 + h11 + h01) / 4;
        const dist = cam.dist(x + step / 2, Math.max(0, avg), z + step / 2);
        if (dist > 5600) continue;
        quads.push({ x, z, h00, h10, h11, h01, avg, dist });
      }
    }
    quads.sort((a, b) => b.dist - a.dist);
    for (const q of quads) {
      const water = q.avg < 2.5;
      const y = (h) => (water ? 0 : Math.max(0.4, h));
      const pts = [
        cam.project(q.x, y(q.h00), q.z),
        cam.project(q.x + step, y(q.h10), q.z),
        cam.project(q.x + step, y(q.h11), q.z + step),
        cam.project(q.x, y(q.h01), q.z + step),
      ];
      if (pts.some((p) => !p)) continue;
      if (pts.every((p) => p.x < -80) || pts.every((p) => p.x > W + 80)
        || pts.every((p) => p.y < -80) || pts.every((p) => p.y > H + 80)) continue;
      const slope = ((q.h10 + q.h11) - (q.h00 + q.h01)) / (2 * step)
        + ((q.h01 + q.h11) - (q.h00 + q.h10)) / (2 * step);
      let color = terrainColor(q.avg, slope, sky, q.x, q.z, time);
      if (color.startsWith('#')) color = fogged(color, q.dist, sky);
      poly(pts, color);
    }
  }

  function drawRunway(cam, sky, time) {
    const r = RUNWAY;
    const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
    const rx = Math.cos(r.yaw), rz = -Math.sin(r.yaw);
    const corner = (along, across, lift = 0.6) => cam.project(
      r.x + fx * along + rx * across, r.elevation + lift, r.z + fz * along + rz * across);
    poly([corner(-r.length / 2, -r.width / 2), corner(r.length / 2, -r.width / 2),
      corner(r.length / 2, r.width / 2), corner(-r.length / 2, r.width / 2)],
      shade('#333a44', sky.ambient + 0.25));
    // Threshold piano keys + centreline dashes.
    ctx.fillStyle = 'rgba(245,248,252,0.92)';
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        poly([corner(end * (r.length / 2 - 34), i * 8 - 2.4, 0.9),
          corner(end * (r.length / 2 - 6), i * 8 - 2.4, 0.9),
          corner(end * (r.length / 2 - 6), i * 8 + 2.4, 0.9),
          corner(end * (r.length / 2 - 34), i * 8 + 2.4, 0.9)], 'rgba(245,248,252,0.92)');
      }
    }
    for (let a = -r.length / 2 + 70; a < r.length / 2 - 60; a += 64) {
      poly([corner(a, -1.6, 0.9), corner(a + 34, -1.6, 0.9),
        corner(a + 34, 1.6, 0.9), corner(a, 1.6, 0.9)], 'rgba(255,225,150,0.95)');
    }
    // Edge lights, blinking in sequence toward the threshold.
    for (let a = -r.length / 2; a <= r.length / 2; a += 53) {
      for (const side of [-1, 1]) {
        const p = corner(a, side * (r.width / 2 + 3), 1.6);
        if (!p) continue;
        const blink = 0.55 + 0.45 * Math.sin(time * 4 - a * 0.02);
        ctx.globalAlpha = blink;
        ctx.fillStyle = '#ffd97a';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.5, 1, 4.5), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // PAPI lights beside the near threshold.
    for (let i = 0; i < 4; i++) {
      const p = corner(-r.length / 2 + 90, -r.width / 2 - 14 - i * 7, 2.4);
      if (!p) continue;
      ctx.fillStyle = i < 2 ? '#ff5a4e' : '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.8, 1.4, 5), 0, Math.PI * 2); ctx.fill();
    }
    // Hangar + windsock at the field.
    drawBox(cam, sky, 120, r.elevation, -420, 90, 70, 34, 0.2, '#8a4a3a', 0.2);
    drawBox(cam, sky, -130, r.elevation, -60, 60, 48, 26, -0.15, '#4a6a8a', 0.3);
    const sockBase = cam.project(70, r.elevation, 60);
    const sockTop = cam.project(70, r.elevation + 26, 60);
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const wave = Math.sin(time * 5) * 3;
      ctx.fillStyle = '#ff7a3c';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(sockTop.x + sockTop.scale * 17, sockTop.y + wave);
      ctx.lineTo(sockTop.x, sockTop.y + sockTop.scale * 4.5);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawBox(cam, sky, x, ground, z, w, d, h, yaw, color, litRatio, seed = 0) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const corner = (a, b, y) => cam.project(x + fx * a + rx * b, y, z + fz * a + rz * b);
    const top = ground + h;
    const faces = [
      { pts: [corner(-d / 2, -w / 2, ground), corner(d / 2, -w / 2, ground), corner(d / 2, -w / 2, top), corner(-d / 2, -w / 2, top)], f: 0.72 },
      { pts: [corner(d / 2, -w / 2, ground), corner(d / 2, w / 2, ground), corner(d / 2, w / 2, top), corner(d / 2, -w / 2, top)], f: 0.88 },
      { pts: [corner(d / 2, w / 2, ground), corner(-d / 2, w / 2, ground), corner(-d / 2, w / 2, top), corner(d / 2, w / 2, top)], f: 0.6 },
      { pts: [corner(-d / 2, w / 2, ground), corner(-d / 2, -w / 2, ground), corner(-d / 2, -w / 2, top), corner(-d / 2, w / 2, top)], f: 0.8 },
    ];
    for (const face of faces) {
      if (face.pts.some((p) => !p)) continue;
      poly(face.pts, shade(color, sky.ambient * face.f + 0.18));
      // Lit windows interpolated across the wall.
      const [a, b, , dTop] = [face.pts[0], face.pts[1], face.pts[2], face.pts[3]];
      const cols = Math.max(2, Math.round(w / 13));
      const rows = Math.max(1, Math.round(h / 15));
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const u = (i + 0.5) / cols, v = (j + 0.5) / rows;
          const lit = ((Math.sin(seed + i * 12.9 + j * 78.2) * 43758.5) % 1 + 1) % 1 < litRatio;
          const px = lerp(lerp(a.x, b.x, u), lerp(dTop.x, face.pts[2].x, u), v);
          const py = lerp(lerp(a.y, b.y, u), lerp(dTop.y, face.pts[2].y, u), v);
          const size = clamp(a.scale * 3.4, 0.8, 5);
          ctx.fillStyle = lit ? 'rgba(255,205,110,0.95)' : 'rgba(24,34,52,0.75)';
          ctx.fillRect(px - size / 2, py - size / 2, size, size * 1.25);
        }
      }
    }
    // Pitched roof.
    const ridge = top + h * 0.34;
    poly([corner(-d / 2 - 2, -w / 2 - 2, top), corner(d / 2 + 2, -w / 2 - 2, top),
      corner(d / 2 + 2, 0, ridge), corner(-d / 2 - 2, 0, ridge)], shade('#5d3a34', sky.ambient + 0.3));
    poly([corner(d / 2 + 2, w / 2 + 2, top), corner(-d / 2 - 2, w / 2 + 2, top),
      corner(-d / 2 - 2, 0, ridge), corner(d / 2 + 2, 0, ridge)], shade('#74463c', sky.ambient + 0.3));
  }

  function drawArch(cam, sky, arch, isObjective, time) {
    const rx = Math.cos(arch.yaw), rz = -Math.sin(arch.yaw);
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      pts.push(cam.project(
        arch.x + rx * Math.cos(a) * arch.r,
        arch.y + Math.sin(a) * arch.r,
        arch.z + rz * Math.cos(a) * arch.r));
    }
    if (pts.some((p) => !p)) return;
    const dist = cam.dist(arch.x, arch.y, arch.z);
    // Stone pillars down to the sea.
    for (const side of [-1, 1]) {
      const topP = cam.project(arch.x + rx * side * arch.r, arch.y - 6, arch.z + rz * side * arch.r);
      const botP = cam.project(arch.x + rx * side * (arch.r + 12), 0, arch.z + rz * side * (arch.r + 12));
      if (topP && botP) {
        ctx.strokeStyle = fogged('#6b6f7d', dist, sky);
        ctx.lineWidth = clamp(topP.scale * 13, 2, 17);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(topP.x, topP.y); ctx.lineTo(botP.x, botP.y); ctx.stroke();
      }
    }
    const width = clamp(pts[0].scale * 10, 2.5, 30);
    ctx.lineCap = 'round';
    ctx.strokeStyle = fogged('#7a7e8d', dist, sky);
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    // Glowing race ribbon on the inner rim.
    const pulse = isObjective ? 0.75 + 0.25 * Math.sin(time * 5) : 0.5;
    ctx.strokeStyle = isObjective ? `rgba(255,196,64,${pulse})` : 'rgba(94,234,212,0.55)';
    ctx.lineWidth = Math.max(1.6, width * 0.34);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    if (isObjective) {
      ctx.strokeStyle = 'rgba(255,220,130,0.35)';
      ctx.lineWidth = width * 1.5;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
  }

  function drawBalloon(cam, sky, balloon, time) {
    const bob = Math.sin(time * 0.5 + balloon.x * 0.01) * 9;
    const driftX = Math.sin(time * balloon.drift * 8) * 60;
    const c = cam.project(balloon.x + driftX, balloon.y + bob, balloon.z);
    if (!c) return;
    const r = clamp(c.scale * 34, 3, 150);
    if (r < 4) return;
    for (let i = -3; i <= 3; i++) {
      ctx.fillStyle = `hsl(${balloon.hue + i * 14},72%,${52 - Math.abs(i) * 5}%)`;
      ctx.beginPath();
      ctx.ellipse(c.x + i * r * 0.24, c.y, r * 0.3, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,30,20,0.8)';
    ctx.lineWidth = Math.max(1, r * 0.03);
    ctx.beginPath();
    ctx.moveTo(c.x - r * 0.45, c.y + r * 0.85); ctx.lineTo(c.x - r * 0.2, c.y + r * 1.42);
    ctx.moveTo(c.x + r * 0.45, c.y + r * 0.85); ctx.lineTo(c.x + r * 0.2, c.y + r * 1.42);
    ctx.stroke();
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(c.x - r * 0.24, c.y + r * 1.42, r * 0.48, r * 0.36);
    ctx.fillStyle = 'rgba(255,170,60,0.9)';
    ctx.beginPath(); ctx.arc(c.x, c.y + r * 1.28, r * 0.1, 0, Math.PI * 2); ctx.fill();
  }

  function drawThermal(cam, thermal, isObjective, time) {
    if (cam.dist(thermal.x, 400, thermal.z) > 2600) return;
    const base = terrainHeight(thermal.x, thermal.z);
    for (let i = 0; i < 7; i++) {
      const phase = ((time * 0.14 + i / 7) % 1);
      const y = Math.max(30, base) + phase * (thermal.top - Math.max(30, base));
      const radius = thermal.radius * (0.42 + phase * 0.5);
      const pts = [];
      for (let k = 0; k <= 22; k++) {
        const a = (k / 22) * Math.PI * 2 + time * 0.7 + phase * 2.4;
        pts.push(cam.project(thermal.x + Math.cos(a) * radius, y, thermal.z + Math.sin(a) * radius));
      }
      if (pts.some((p) => !p)) continue;
      ctx.strokeStyle = isObjective
        ? `rgba(255,214,110,${0.5 * (1 - phase) + 0.14})`
        : `rgba(125,240,225,${0.34 * (1 - phase) + 0.08})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
    // Rising motes in the column.
    const rnd = seededRandom(Math.round(thermal.x));
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2 + time * (0.6 + rnd() * 0.5);
      const rr = thermal.radius * 0.55 * rnd();
      const y = 60 + ((rnd() + time * 0.05) % 1) * (thermal.top - 80);
      const p = cam.project(thermal.x + Math.cos(a) * rr, y, thermal.z + Math.sin(a) * rr);
      if (!p) continue;
      ctx.fillStyle = 'rgba(190,255,240,0.75)';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 2, 0.8, 3.4), 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawStormCell(cam, sky, cell, time) {
    const topY = 700;
    const c = cam.project(cell.x, topY, cell.z);
    if (!c) return;
    const w = clamp(c.scale * cell.radius, 10, 600);
    // Rain shaft: translucent curtain from cloud base to the sea.
    const left = cam.project(cell.x - cell.radius * 0.72, topY - 90, cell.z);
    const right = cam.project(cell.x + cell.radius * 0.72, topY - 90, cell.z);
    const leftB = cam.project(cell.x - cell.radius * 0.55, 0, cell.z);
    const rightB = cam.project(cell.x + cell.radius * 0.55, 0, cell.z);
    if (left && right && leftB && rightB) {
      const g = ctx.createLinearGradient(0, left.y, 0, leftB.y);
      g.addColorStop(0, 'rgba(150,175,205,0.34)');
      g.addColorStop(1, 'rgba(150,175,205,0.1)');
      poly([left, right, rightB, leftB], g);
      // Rain streaks inside the shaft.
      ctx.strokeStyle = 'rgba(200,222,245,0.4)';
      ctx.lineWidth = 1.2;
      const rnd = seededRandom(Math.round(cell.x + cell.z));
      ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        const u = rnd(), v = (rnd() + time * 0.55) % 1;
        const x = lerp(lerp(left.x, right.x, u), lerp(leftB.x, rightB.x, u), v);
        const y = lerp(left.y, leftB.y, v);
        ctx.moveTo(x, y);
        ctx.lineTo(x - 7, y + 22);
      }
      ctx.stroke();
    }
    // Anvil cloud: stacked dark puffs with a lit rim.
    const rnd = seededRandom(Math.round(cell.z));
    for (let i = 0; i < 15; i++) {
      const u = (rnd() - 0.5) * 1.7;
      const v = (rnd() - 0.5) * 0.32;
      const r = w * (0.2 + rnd() * 0.24);
      const x = c.x + u * w, y = c.y + v * w * 0.5;
      const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, '#5d6d86');
      g.addColorStop(0.65, '#39465e');
      g.addColorStop(1, 'rgba(38,48,68,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.35, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Lightning: brief forked bolt on a deterministic cadence.
    const flashPhase = (time * 0.23 + cell.x * 0.001) % 1;
    if (flashPhase < 0.045) {
      const bx = c.x + (rnd() - 0.5) * w;
      ctx.strokeStyle = 'rgba(255,246,190,0.95)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffe98a'; ctx.shadowBlur = 18;
      ctx.beginPath();
      let x = bx, y = c.y + w * 0.08;
      ctx.moveTo(x, y);
      const ground = cam.project(cell.x, 0, cell.z);
      const targetY = ground ? ground.y : H;
      for (let i = 0; i < 7; i++) {
        x += (rnd() - 0.5) * 54;
        y += (targetY - c.y) / 7;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  function drawLighthouse(cam, sky, time) {
    const g = Math.max(4, terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z));
    const base = cam.project(LIGHTHOUSE.x, g, LIGHTHOUSE.z);
    const top = cam.project(LIGHTHOUSE.x, g + 120, LIGHTHOUSE.z);
    if (!base || !top) return;
    const w = clamp(base.scale * 15, 2, 42);
    for (let i = 0; i < 5; i++) {
      const y0 = lerp(base.y, top.y, i / 5), y1 = lerp(base.y, top.y, (i + 1) / 5);
      const w0 = lerp(w, w * 0.55, i / 5), w1 = lerp(w, w * 0.55, (i + 1) / 5);
      ctx.fillStyle = i % 2 ? '#e8e4da' : '#c8402e';
      ctx.beginPath();
      ctx.moveTo(base.x - w0, y0); ctx.lineTo(base.x + w0, y0);
      ctx.lineTo(base.x + w1, y1); ctx.lineTo(base.x - w1, y1);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(top.x, top.y - w * 0.2, Math.max(2, w * 0.34), 0, Math.PI * 2); ctx.fill();
    // Rotating beam.
    const beamA = time * 0.55;
    const beamEnd = cam.project(
      LIGHTHOUSE.x + Math.sin(beamA) * 950, g + 96, LIGHTHOUSE.z + Math.cos(beamA) * 950);
    if (beamEnd) {
      const grad = ctx.createLinearGradient(top.x, top.y, beamEnd.x, beamEnd.y);
      grad.addColorStop(0, 'rgba(255,233,168,0.4)');
      grad.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - w * 0.2);
      ctx.lineTo(beamEnd.x, beamEnd.y - 26);
      ctx.lineTo(beamEnd.x, beamEnd.y + 26);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawTurbine(cam, sky, turbine, time) {
    const g = Math.max(4, terrainHeight(turbine.x, turbine.z));
    const base = cam.project(turbine.x, g, turbine.z);
    const hub = cam.project(turbine.x, g + 105, turbine.z);
    if (!base || !hub) return;
    ctx.strokeStyle = shade('#dfe6ee', sky.ambient + 0.3);
    ctx.lineWidth = clamp(base.scale * 3.4, 1, 7);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
    const blade = clamp(hub.scale * 46, 4, 110);
    ctx.lineWidth = clamp(hub.scale * 2.6, 1, 5);
    for (let i = 0; i < 3; i++) {
      const a = time * 1.7 + i * (Math.PI * 2 / 3) + turbine.x * 0.01;
      ctx.beginPath();
      ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade);
      ctx.stroke();
    }
    ctx.fillStyle = '#ff5a4e';
    ctx.beginPath(); ctx.arc(hub.x, hub.y, clamp(hub.scale * 2.4, 1, 4), 0, Math.PI * 2); ctx.fill();
  }

  function drawWorldObjects(cam, sky, state) {
    const { time, objective } = state;
    const items = [];
    const add = (x, y, z, fn) => items.push({ d: cam.dist(x, y, z), fn });
    for (const arch of ARCHES) {
      const isObj = objective && objective.kind === 'ring'
        && Math.abs(objective.x - arch.x) < 1 && Math.abs(objective.z - arch.z) < 1;
      add(arch.x, arch.y, arch.z, () => drawArch(cam, sky, arch, isObj, time));
    }
    for (const b of BALLOONS) add(b.x, b.y, b.z, () => drawBalloon(cam, sky, b, time));
    for (const t of THERMALS) {
      const isObj = objective && objective.kind === 'climb'
        && Math.abs(objective.x - t.x) < 1 && Math.abs(objective.z - t.z) < 1;
      add(t.x, 400, t.z, () => drawThermal(cam, t, isObj, time));
    }
    if (state.sortie.storm || state.shot === 'storm') {
      for (const cell of STORM_CELLS) add(cell.x, 600, cell.z, () => drawStormCell(cam, sky, cell, time));
    }
    for (const house of HOUSES) {
      if (cam.dist(house.x, house.ground, house.z) > 3600) continue;
      add(house.x, house.ground, house.z, () => drawBox(
        cam, sky, house.x, house.ground, house.z, house.w, house.d, house.h,
        house.yaw, ['#b5654a','#c9a15a','#5a7fa6','#a6536b','#5f9271','#7d6ba8'][Math.floor(house.seed)%6], house.lit, house.seed));
    }
    for (const tree of TREES) {
      if (cam.dist(tree.x, tree.ground, tree.z) > 2400) continue;
      add(tree.x, tree.ground, tree.z, () => {
        const base = cam.project(tree.x, tree.ground, tree.z);
        const top = cam.project(tree.x, tree.ground + tree.h, tree.z);
        if (!base || !top) return;
        const w = clamp(base.scale * 9, 0.8, 22);
        ctx.fillStyle = shade(tree.tone > 0.5 ? '#2c5c3c' : '#1f4a34', sky.ambient + 0.28);
        ctx.beginPath();
        ctx.moveTo(base.x - w, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.lineTo(base.x + w, base.y);
        ctx.closePath(); ctx.fill();
      });
    }
    add(LIGHTHOUSE.x, 150, LIGHTHOUSE.z, () => drawLighthouse(cam, sky, time));
    for (const t of TURBINES) add(t.x, 120, t.z, () => drawTurbine(cam, sky, t, time));
    // Drop / photo target circles on the ground.
    if (objective && (objective.kind === 'drop' || objective.kind === 'photo')) {
      add(objective.x, 10, objective.z, () => {
        const ground = Math.max(2, terrainHeight(objective.x, objective.z));
        const pts = [];
        for (let i = 0; i <= 28; i++) {
          const a = (i / 28) * Math.PI * 2;
          pts.push(cam.project(objective.x + Math.cos(a) * objective.r * 0.7,
            ground + 4, objective.z + Math.sin(a) * objective.r * 0.7));
        }
        if (pts.some((p) => !p)) return;
        ctx.strokeStyle = `rgba(255,205,80,${0.65 + 0.3 * Math.sin(time * 5)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      });
    }
    items.sort((a, b) => b.d - a.d);
    for (const item of items) item.fn();
  }

  // The aircraft, drawn built: tapered fuselage, wing with dihedral, tail,
  // canopy glass, prop blur, nav lights, gear legs when down.
  function drawPlaneChase(flight, time, sky) {
    const cx = W / 2, cy = H * 0.585;
    const s = Math.min(W, H) / 620;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(flight.roll * 0.48);
    const bob = Math.sin(time * 2.2) * 2.2;
    ctx.translate(0, bob);
    ctx.scale(s, s);

    // Shadow-soft under-glow from the sky.
    ctx.fillStyle = 'rgba(10,16,30,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 66, 215, 26, 0, 0, Math.PI * 2); ctx.fill();

    const body = '#e8572a', bodyDark = '#b53d1c', cream = '#fdf3e3', navy = '#1d3557';

    // Tailplane + fin (behind fuselage).
    ctx.fillStyle = navy;
    ctx.beginPath();
    ctx.moveTo(-96, 26); ctx.lineTo(-30, 8); ctx.lineTo(30, 8); ctx.lineTo(96, 26);
    ctx.lineTo(88, 40); ctx.lineTo(-88, 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-13, 18); ctx.lineTo(0, -52); ctx.lineTo(15, 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.moveTo(-7, -18); ctx.lineTo(0, -52); ctx.lineTo(8, -18); ctx.closePath(); ctx.fill();

    // Main wing with dihedral and striped tips.
    const wing = (side) => {
      ctx.fillStyle = cream;
      ctx.beginPath();
      ctx.moveTo(side * 26, 6);
      ctx.lineTo(side * 248, -34);
      ctx.lineTo(side * 258, -18);
      ctx.lineTo(side * 40, 34);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(side * 196, -26);
      ctx.lineTo(side * 248, -34);
      ctx.lineTo(side * 258, -18);
      ctx.lineTo(side * 208, -6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = navy;
      ctx.beginPath();
      ctx.moveTo(side * 120, -10);
      ctx.lineTo(side * 150, -15);
      ctx.lineTo(side * 156, 2);
      ctx.lineTo(side * 128, 10);
      ctx.closePath(); ctx.fill();
      // Aileron hinge line.
      ctx.strokeStyle = 'rgba(30,40,60,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(side * 70, 16); ctx.lineTo(side * 232, -16); ctx.stroke();
    };
    wing(-1); wing(1);

    // Fuselage: rounded, tapered to the tail, cream cheatline.
    const fus = ctx.createLinearGradient(0, -46, 0, 52);
    fus.addColorStop(0, '#ff8a52');
    fus.addColorStop(0.45, body);
    fus.addColorStop(1, bodyDark);
    ctx.fillStyle = fus;
    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.bezierCurveTo(30, -54, 40, -26, 38, 6);
    ctx.bezierCurveTo(36, 34, 22, 50, 0, 54);
    ctx.bezierCurveTo(-22, 50, -36, 34, -38, 6);
    ctx.bezierCurveTo(-40, -26, -30, -54, 0, -58);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.ellipse(0, 30, 34, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = navy;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AURORA-1', 0, 36);

    // Canopy glass with sky reflection.
    const glass = ctx.createLinearGradient(-20, -58, 22, -6);
    glass.addColorStop(0, '#bfeaff');
    glass.addColorStop(0.5, '#3d7ea6');
    glass.addColorStop(1, '#173a56');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.bezierCurveTo(20, -52, 26, -34, 24, -14);
    ctx.bezierCurveTo(14, -4, -14, -4, -24, -14);
    ctx.bezierCurveTo(-26, -34, -20, -52, 0, -56);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-9, -38, 6, 15, 0.35, 0, Math.PI * 2); ctx.fill();
    // Pilot silhouette.
    ctx.fillStyle = 'rgba(16,26,44,0.85)';
    ctx.beginPath(); ctx.arc(0, -26, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-8, -19, 16, 13);

    // Exhaust stubs + cooling slots.
    ctx.fillStyle = '#3a3f47';
    ctx.fillRect(-40, 8, 9, 5); ctx.fillRect(31, 8, 9, 5);

    // Gear legs and wheels when down.
    if (flight.gearDown) {
      ctx.strokeStyle = '#2b313b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-34, 30); ctx.lineTo(-52, 74);
      ctx.moveTo(34, 30); ctx.lineTo(52, 74);
      ctx.moveTo(0, 44); ctx.lineTo(0, 66);
      ctx.stroke();
      ctx.fillStyle = '#14181f';
      for (const [x, y, r] of [[-54, 80, 13], [54, 80, 13], [0, 70, 9]]) {
        ctx.beginPath(); ctx.ellipse(x, y, r * 0.62, r, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#cfd8e3';
        ctx.beginPath(); ctx.arc(x, y, r * 0.32, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#14181f';
      }
    }
    // Flaps deflected.
    if (flight.flaps > 0) {
      ctx.fillStyle = navy;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 44, 30);
        ctx.lineTo(side * 118, 8);
        ctx.lineTo(side * 118, 8 + flight.flaps * 11);
        ctx.lineTo(side * 44, 30 + flight.flaps * 11);
        ctx.closePath(); ctx.fill();
      }
    }

    // Nav lights: red port, green starboard, white tail strobe.
    const strobe = (time % 1.1) < 0.07;
    const light = (x, y, color, r) => {
      ctx.fillStyle = color;
      ctx.shadowColor = color; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    };
    light(-256, -24, '#ff3b30', 6);
    light(256, -24, '#2ee66b', 6);
    if (strobe) light(0, 52, '#ffffff', 7);
    ctx.restore();
  }

  function gauge(x, y, r, label, value, min, max, unit, dangerFrom) {
    ctx.fillStyle = '#10151f';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3d4a5f'; ctx.lineWidth = 2.5; ctx.stroke();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    for (let i = 0; i <= 10; i++) {
      const a = a0 + (a1 - a0) * i / 10;
      const inner = i % 5 === 0 ? r * 0.74 : r * 0.82;
      ctx.strokeStyle = dangerFrom !== undefined && min + (max - min) * i / 10 >= dangerFrom ? '#ff5a4e' : '#cfe0f2';
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
      ctx.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
      ctx.stroke();
    }
    const t = clamp((value - min) / (max - min), 0, 1);
    const na = a0 + (a1 - a0) * t;
    ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(na) * r * 0.16, y - Math.sin(na) * r * 0.16);
    ctx.lineTo(x + Math.cos(na) * r * 0.8, y + Math.sin(na) * r * 0.8);
    ctx.stroke();
    ctx.fillStyle = '#e8f1fb';
    ctx.beginPath(); ctx.arc(x, y, r * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9fb6cf';
    ctx.font = `bold ${Math.max(9, r * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + r * 0.58);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(10, r * 0.36)}px system-ui, sans-serif`;
    ctx.fillText(`${Math.round(value)}${unit}`, x, y - r * 0.34);
  }

  function drawCockpit(flight, state) {
    const { time } = state;
    // Nose + prop blur ahead of the panel.
    ctx.fillStyle = '#c94a22';
    ctx.beginPath();
    ctx.moveTo(W * 0.4, H * 0.78);
    ctx.quadraticCurveTo(W * 0.5, H * 0.6, W * 0.6, H * 0.78);
    ctx.lineTo(W * 0.6, H);
    ctx.lineTo(W * 0.4, H);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(20,26,38,0.16)';
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.655, W * 0.085, H * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,38,52,0.5)'; ctx.lineWidth = 5;
    const propA = time * 46;
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(propA) * W * 0.08, H * 0.655 + Math.sin(propA) * H * 0.15);
    ctx.lineTo(W / 2 - Math.cos(propA) * W * 0.08, H * 0.655 - Math.sin(propA) * H * 0.15);
    ctx.stroke();

    // Windshield frame + pillars.
    ctx.strokeStyle = '#1a2231';
    ctx.lineWidth = Math.max(14, W * 0.018);
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H); ctx.lineTo(W * 0.17, H * 0.3);
    ctx.moveTo(W * 0.94, H); ctx.lineTo(W * 0.83, H * 0.3);
    ctx.stroke();
    ctx.lineWidth = Math.max(8, W * 0.008);
    ctx.beginPath();
    ctx.moveTo(W * 0.17, H * 0.3); ctx.quadraticCurveTo(W / 2, H * 0.2, W * 0.83, H * 0.3);
    ctx.stroke();

    // Instrument panel.
    const panelY = H * 0.74;
    const grad = ctx.createLinearGradient(0, panelY, 0, H);
    grad.addColorStop(0, '#232e42');
    grad.addColorStop(0.12, '#161e2e');
    grad.addColorStop(1, '#0c111c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, panelY + 30);
    ctx.quadraticCurveTo(W / 2, panelY - 26, W, panelY + 30);
    ctx.lineTo(W, H);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,180,225,0.35)'; ctx.lineWidth = 2; ctx.stroke();

    const r = Math.min(W, H) * 0.082;
    const gy = panelY + r * 1.25;
    const knots = flight.speed * 1.944;
    gauge(W * 0.2, gy, r, 'AIRSPEED', knots, 0, 200, 'kt', 165);
    // Attitude indicator.
    const ax = W * 0.36, ay = gy;
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(ax, ay);
    ctx.rotate(flight.roll);
    ctx.fillStyle = '#3d7ea6'; ctx.fillRect(-r * 1.4, -r * 1.4 + flight.pitch * r * 1.6, r * 2.8, r * 1.4);
    ctx.fillStyle = '#7a5230'; ctx.fillRect(-r * 1.4, flight.pitch * r * 1.6, r * 2.8, r * 1.4);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 1.4, flight.pitch * r * 1.6 - 1.5, r * 2.8, 3);
    ctx.restore();
    ctx.strokeStyle = '#3d4a5f'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax - r * 0.62, ay); ctx.lineTo(ax - r * 0.2, ay);
    ctx.moveTo(ax + r * 0.2, ay); ctx.lineTo(ax + r * 0.62, ay);
    ctx.stroke();
    ctx.fillStyle = '#9fb6cf';
    ctx.font = `bold ${Math.max(9, r * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', ax, ay + r * 0.62);
    gauge(W * 0.52, gy, r, 'ALTITUDE', flight.y * 3.281, 0, 4000, 'ft');
    gauge(W * 0.68, gy, r, 'CLIMB', flight.vy * 197, -2000, 2000, '');
    gauge(W * 0.84, gy, r, 'FUEL', flight.fuel, 0, 100, '%');

    // Yoke.
    const yokeX = W * 0.36, yokeY = H * 0.965;
    ctx.save();
    ctx.translate(yokeX, yokeY);
    ctx.rotate(flight.roll * 0.8);
    ctx.strokeStyle = '#0a0e16'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.95, -r * 0.3);
    ctx.quadraticCurveTo(0, r * 0.34, r * 0.95, -r * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#1d2739';
    ctx.beginPath(); ctx.ellipse(0, r * 0.1, r * 0.34, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Throttle quadrant.
    const tx = W * 0.6, ty = H * 0.93;
    ctx.fillStyle = '#10151f';
    ctx.fillRect(tx - 16, ty - r * 0.95, 32, r * 1.1);
    ctx.strokeStyle = '#3d4a5f'; ctx.strokeRect(tx - 16, ty - r * 0.95, 32, r * 1.1);
    const leverY = ty + r * 0.05 - flight.throttle * r * 0.85;
    ctx.strokeStyle = '#cfe0f2'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(tx, ty + r * 0.12); ctx.lineTo(tx, leverY); ctx.stroke();
    ctx.fillStyle = '#e8572a';
    ctx.beginPath(); ctx.arc(tx, leverY, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9fb6cf';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText('THR', tx, ty + r * 0.42);
    // Gear / flap lamps.
    const lamp = (x, label, on, color) => {
      ctx.fillStyle = on ? color : '#26314a';
      ctx.shadowColor = color; ctx.shadowBlur = on ? 12 : 0;
      ctx.beginPath(); ctx.arc(x, panelY + 22, 8, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#cfe0f2';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(label, x, panelY + 48);
    };
    lamp(W * 0.44, 'GEAR', flight.gearDown, '#2ee66b');
    lamp(W * 0.5, `FLAP ${flight.flaps}`, flight.flaps > 0, '#ffb03a');
    lamp(W * 0.56, 'STALL', flight.stalled, '#ff3b30');
  }

  function panel(x, y, w, h, radius = 12) {
    ctx.fillStyle = 'rgba(10,18,34,0.62)';
    ctx.strokeStyle = 'rgba(150,200,240,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill(); ctx.stroke();
  }

  function drawHUD(flight, state, cam) {
    const { sortie, objective, objectiveIndex, score, elapsed, message, messageUntil, time } = state;
    const knots = Math.round(flight.speed * 1.944);
    const feet = Math.round(flight.y * 3.281);
    const heading = Math.round(headingDeg(flight.yaw));

    // Top mission bar.
    panel(W / 2 - 330, 14, 660, 58);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText(sortie.name.toUpperCase(), W / 2, 40);
    ctx.fillStyle = '#e8f1fb';
    ctx.font = '600 15.5px system-ui, sans-serif';
    const objText = objective
      ? `▸ ${objective.label}   (${objectiveIndex + 1}/${sortie.objectives.length})`
      : '▸ Free flight — press Esc for the sortie board';
    ctx.fillText(objText, W / 2, 63);

    // Compass ribbon.
    const cw = 340, cx0 = W / 2 - cw / 2, cy0 = 82;
    panel(cx0, cy0, cw, 34, 9);
    ctx.font = 'bold 14px system-ui, sans-serif';
    for (let d = -60; d <= 60; d += 15) {
      const deg = ((Math.round((heading + d) / 15) * 15) % 360 + 360) % 360;
      const x = W / 2 + d * (cw / 130);
      const label = deg % 45 === 0 ? compassLabel(deg) : deg % 30 === 0 ? `${deg / 10}` : '';
      ctx.fillStyle = deg % 90 === 0 ? '#ffd97a' : 'rgba(220,236,252,0.75)';
      ctx.fillText(label, x, cy0 + 22);
      ctx.fillRect(x - 0.75, cy0 + 26, 1.5, 5);
    }
    ctx.fillStyle = '#ff8a52';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 7, cy0 + 2); ctx.lineTo(W / 2 + 7, cy0 + 2); ctx.lineTo(W / 2, cy0 + 11);
    ctx.closePath(); ctx.fill();

    // Speed tape (left) and altitude tape (right).
    const tape = (x, value, unit, label, step, danger) => {
      const th = 250, ty = H / 2 - th / 2;
      panel(x, ty, 86, th);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#9fb6cf';
      ctx.fillText(label, x + 43, ty + 20);
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x + 3, ty + 26, 80, th - 52, 8); ctx.clip();
      const base = Math.round(value / step) * step;
      for (let v = base - step * 5; v <= base + step * 5; v += step) {
        if (v < 0) continue;
        const y = H / 2 - (v - value) * (th / (step * 9));
        ctx.fillStyle = danger && v >= danger ? '#ff7a6e' : 'rgba(226,240,252,0.85)';
        ctx.font = '600 14px system-ui, sans-serif';
        ctx.fillText(`${v}`, x + 43, y + 5);
        ctx.fillRect(x + 8, y - 1, 12, 2);
        ctx.fillRect(x + 66, y - 1, 12, 2);
      }
      ctx.restore();
      ctx.fillStyle = '#ffb03a';
      ctx.beginPath();
      ctx.moveTo(x + 2, H / 2 - 13); ctx.lineTo(x + 84, H / 2 - 13);
      ctx.lineTo(x + 84, H / 2 + 13); ctx.lineTo(x + 2, H / 2 + 13);
      ctx.closePath(); ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.fillText(`${Math.round(value)}`, x + 43, H / 2 + 7);
      ctx.fillStyle = '#9fb6cf';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(unit, x + 43, ty + th - 10);
    };
    if (state.camera !== 'cockpit') {
      tape(18, knots, 'KNOTS', 'SPEED', 20, 170);
      tape(W - 104, feet, 'FEET', 'ALTITUDE', 250, 0);
    }

    // Bottom-left systems cluster (chase view; cockpit gauges carry it).
    const bx = 18, by = H - 148;
    if (state.camera !== 'cockpit') {
    panel(bx, by, 238, 132);
    ctx.textAlign = 'left';
    const bar = (label, value, color, y, text) => {
      ctx.fillStyle = '#9fb6cf';
      ctx.font = 'bold 12.5px system-ui, sans-serif';
      ctx.fillText(label, bx + 14, y);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(bx + 78, y - 10, 96, 11);
      ctx.fillStyle = color;
      ctx.fillRect(bx + 78, y - 10, 96 * clamp(value, 0, 1), 11);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12.5px system-ui, sans-serif';
      ctx.fillText(text, bx + 182, y);
    };
    bar('THROTTLE', flight.throttle, '#ffb03a', by + 28, `${Math.round(flight.throttle * 100)}%`);
    bar('FUEL', flight.fuel / 100, flight.fuel < 22 ? '#ff5a4e' : '#2ee6c8', by + 54, `${Math.round(flight.fuel)}`);
    bar('HULL', flight.hull / 100, flight.hull < 40 ? '#ff5a4e' : '#7dd87d', by + 80, `${Math.round(flight.hull)}`);
    ctx.fillStyle = flight.gearDown ? '#2ee66b' : 'rgba(200,218,238,0.55)';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText(`GEAR ${flight.gearDown ? 'DOWN ●' : 'UP ○'}`, bx + 14, by + 110);
    ctx.fillStyle = flight.flaps ? '#ffb03a' : 'rgba(200,218,238,0.55)';
    ctx.fillText(`FLAPS ${flight.flaps}/2`, bx + 128, by + 110);
    if (flight.thermalLift > 1.2) {
      ctx.fillStyle = '#7df0e1';
      ctx.fillText(`▲ THERMAL +${flight.thermalLift.toFixed(1)} m/s`, bx + 14, by - 12);
    }
    if (Math.abs(flight.gust) > 5) {
      ctx.fillStyle = '#ffd97a';
      ctx.fillText(`≋ GUST ${flight.gust > 0 ? '→' : '←'} ${Math.abs(Math.round(flight.gust * 1.94))} kt`, bx + 14, by - 34);
    }

    }
    // Score + clock, top-left.
    ctx.textAlign = 'left';
    panel(18, 14, 196, 72);
    ctx.fillStyle = '#9fb6cf';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('SCORE', 32, 36);
    ctx.fillText(sortie.timeTrial ? 'TIME TRIAL' : 'SORTIE TIME', 32, 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`${score}`, 104, 40);
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = sortie.parSeconds && elapsed > sortie.parSeconds ? '#ff7a6e' : '#ffd97a';
    ctx.fillText(formatClock(elapsed), 128, 70);

    // Minimap, bottom-right: islands, towns, objective, own ship.
    if (state.camera !== 'cockpit') {
    const mapSize = 176, mx = W - mapSize - 18, my = H - mapSize - 18;
    panel(mx - 6, my - 6, mapSize + 12, mapSize + 12, 14);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(mx, my, mapSize, mapSize, 10); ctx.clip();
    ctx.fillStyle = '#173a5e';
    ctx.fillRect(mx, my, mapSize, mapSize);
    const scale = mapSize / 9800;
    const toMap = (x, z) => [mx + mapSize / 2 + x * scale, my + mapSize / 2 - (z - 700) * scale];
    for (const [ix, iz, , radius] of [[0, 0, 0, 1500], [-2100, 900, 0, 1200], [2300, 1400, 0, 1100],
      [-900, 2900, 0, 1000], [1500, 3600, 0, 1300], [-2900, -1500, 0, 1050], [3000, -1300, 0, 950],
      [200, -2800, 0, 1150], [-1700, -3400, 0, 900], [3400, 3200, 0, 900], [-3600, 2600, 0, 1000], [800, 5600, 0, 1100]]) {
      const [px, py] = toMap(ix, iz);
      ctx.fillStyle = '#3f7d54';
      ctx.beginPath(); ctx.ellipse(px, py, radius * scale * 0.92, radius * scale * 0.8, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5da06e';
      ctx.beginPath(); ctx.ellipse(px, py, radius * scale * 0.55, radius * scale * 0.46, 0.4, 0, Math.PI * 2); ctx.fill();
    }
    for (const town of TOWNS) {
      const [px, py] = toMap(town.x, town.z);
      ctx.fillStyle = '#ffd97a';
      ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    if (objective) {
      const [px, py] = toMap(objective.x, objective.z);
      const pulse = 5 + Math.sin(time * 5) * 1.6;
      ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffb03a';
      ctx.beginPath(); ctx.arc(px, py, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    const [sx, sy] = toMap(flight.x, flight.z);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(flight.yaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.fillStyle = '#9fb6cf';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('AURORA ISLES', mx + 4, my + 15);
    ctx.fillText('N ↑', mx + mapSize - 30, my + 15);

    }
    // Objective marker in the world.
    if (objective) {
      const p = cam.project(objective.x, objective.y || 160, objective.z);
      const dist = Math.round(Math.hypot(flight.x - objective.x, flight.z - objective.z));
      let mxp, myp, offscreen = false;
      if (p && p.x > 70 && p.x < W - 70 && p.y > 130 && p.y < H - 70) {
        mxp = p.x; myp = p.y;
      } else {
        offscreen = true;
        const bearing = Math.atan2(objective.x - flight.x, objective.z - flight.z);
        let rel = bearing - flight.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        mxp = clamp(W / 2 + Math.sin(rel) * W * 0.42, 90, W - 90);
        myp = clamp(H * 0.42 - Math.cos(rel) * H * 0.2, 150, H - 170);
      }
      ctx.save();
      ctx.translate(mxp, myp);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3;
      const r = 13 + Math.sin(time * 5) * 2;
      ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
      ctx.restore();
      ctx.fillStyle = '#ffd97a';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${dist} m`, mxp, myp + 34);
      if (offscreen) ctx.fillText('➤', mxp, myp - 24);
    }

    // Centre reticle + flight-path marker.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.46, 15, 0, Math.PI * 2);
    ctx.moveTo(W / 2 - 34, H * 0.46); ctx.lineTo(W / 2 - 20, H * 0.46);
    ctx.moveTo(W / 2 + 20, H * 0.46); ctx.lineTo(W / 2 + 34, H * 0.46);
    ctx.stroke();

    if (flight.stalled && Math.sin(time * 9) > -0.2) {
      ctx.fillStyle = 'rgba(180,20,16,0.85)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 118, H * 0.3, 236, 46, 10); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 27px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ STALL', W / 2, H * 0.3 + 33);
    }
    if (message && time < messageUntil) {
      ctx.font = 'bold 25px system-ui, sans-serif';
      const w = ctx.measureText(message).width + 52;
      panel(W / 2 - w / 2, H * 0.2, w, 52, 14);
      ctx.fillStyle = '#ffe9b0';
      ctx.textAlign = 'center';
      ctx.fillText(message, W / 2, H * 0.2 + 35);
    }
    // Camera + help hint.
    ctx.fillStyle = 'rgba(220,236,252,0.62)';
    ctx.font = '600 12.5px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(state.camera === 'cockpit' ? 'CAMERA: COCKPIT (C)' : 'CAMERA: CHASE (C)', W - 18, 34);
    ctx.fillText('W/S pitch · A/D bank · Shift/Ctrl throttle · G gear · F photo · B drop', W - 18, 54);
  }

  function drawRainOverlay(flight, time, intensity) {
    if (intensity <= 0) return;
    ctx.strokeStyle = `rgba(205,228,250,${0.34 * intensity})`;
    ctx.lineWidth = 1.4;
    const rnd = seededRandom(31337);
    ctx.beginPath();
    const count = Math.round(150 * intensity);
    for (let i = 0; i < count; i++) {
      const x = rnd() * W;
      const y = ((rnd() + time * (0.9 + rnd() * 0.5)) % 1) * H;
      const len = 16 + rnd() * 26 + flight.speed * 0.22;
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.24, y + len);
    }
    ctx.stroke();
    // Vignette closes in during the storm.
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.36, W / 2, H / 2, H * 0.86);
    v.addColorStop(0, 'rgba(8,12,22,0)');
    v.addColorStop(1, `rgba(8,12,22,${0.42 * intensity})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  function drawMenu(state) {
    const { sorties, selected, time, bestGrades } = state;
    ctx.fillStyle = 'rgba(6,12,26,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = `900 ${Math.min(64, W * 0.052)}px system-ui, sans-serif`;
    ctx.fillText('AURORA GRAND TOUR', W / 2, H * 0.13);
    ctx.fillStyle = '#bfeaff';
    ctx.font = `700 ${Math.min(25, W * 0.021)}px system-ui, sans-serif`;
    ctx.fillText('— STORM SEASON · SIX SORTIES OVER THE AURORA ISLES —', W / 2, H * 0.13 + 38);
    const cardW = Math.min(880, W * 0.86);
    const x0 = W / 2 - cardW / 2;
    let y = H * 0.225;
    sorties.forEach((sortie, i) => {
      const h = 62;
      const active = i === selected;
      ctx.fillStyle = active ? 'rgba(255,176,58,0.92)' : 'rgba(13,24,44,0.82)';
      ctx.strokeStyle = active ? '#ffe9b0' : 'rgba(150,200,240,0.35)';
      ctx.lineWidth = active ? 2.4 : 1.2;
      ctx.beginPath(); ctx.roundRect(x0, y, cardW, h, 13); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = active ? '#231303' : '#ffd97a';
      ctx.font = '900 24px system-ui, sans-serif';
      ctx.fillText(`${i + 1}`, x0 + 22, y + 40);
      ctx.fillStyle = active ? '#231303' : '#ffffff';
      ctx.font = '800 21px system-ui, sans-serif';
      ctx.fillText(sortie.name, x0 + 58, y + 28);
      ctx.font = '600 13.5px system-ui, sans-serif';
      ctx.fillStyle = active ? 'rgba(35,19,3,0.78)' : 'rgba(210,230,250,0.78)';
      ctx.fillText(sortie.brief, x0 + 58, y + 50);
      const grade = bestGrades[sortie.id];
      if (grade) {
        ctx.textAlign = 'right';
        ctx.fillStyle = active ? '#231303' : '#7df0e1';
        ctx.font = '900 26px system-ui, sans-serif';
        ctx.fillText(grade, x0 + cardW - 24, y + 41);
      }
      y += h + 9;
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8f1fb';
    ctx.font = '700 16.5px system-ui, sans-serif';
    ctx.fillText('↑↓ choose · ENTER fly · 1–7 quick start · C camera · mouse steers too', W / 2, y + 26);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(210,230,250,0.8)';
    ctx.fillText('W/S pitch · A/D bank · Q/E rudder · Shift/Ctrl throttle · G gear · [ ] flaps · B mail drop · F photo · Space brake', W / 2, y + 50);
    void time;
  }

  function drawGrade(state) {
    const { grade, sortie, score, elapsed, flight, completed } = state;
    ctx.fillStyle = 'rgba(6,12,26,0.58)';
    ctx.fillRect(0, 0, W, H);
    const w = Math.min(560, W * 0.8), h = 380;
    const x = W / 2 - w / 2, y = H / 2 - h / 2;
    panel(x, y, w, h, 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText(completed ? 'SORTIE COMPLETE' : 'SORTIE OVER', W / 2, y + 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText(sortie.name, W / 2, y + 86);
    ctx.font = '900 118px system-ui, sans-serif';
    ctx.fillStyle = grade.letter === 'S' ? '#ffd94d' : grade.letter <= 'B' ? '#7df0e1' : '#ffb03a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 26;
    ctx.fillText(grade.letter, W / 2, y + 216);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e8f1fb';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(`Score ${score}   ·   Time ${formatClock(elapsed)}${sortie.parSeconds ? ` / par ${formatClock(sortie.parSeconds)}` : ''}`, W / 2, y + 258);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(210,230,250,0.88)';
    const touchdown = flight.lastTouchdown;
    ctx.fillText(touchdown ? `Landing: ${touchdown.quality} — ${touchdown.notes.join(', ')}` : 'No landing recorded', W / 2, y + 290);
    ctx.fillText(`Hull ${Math.round(flight.hull)}%   ·   Fuel ${Math.round(flight.fuel)}%   ·   Objectives ${Math.round(grade.completion * 100)}%`, W / 2, y + 318);
    ctx.fillStyle = '#ffd97a';
    ctx.font = '800 16.5px system-ui, sans-serif';
    ctx.fillText('ENTER next sortie · R refly · Esc sortie board', W / 2, y + 352);
  }

  function draw(state) {
    const sky = SKIES[state.sortie.sky] ?? SKIES.dawn;
    const cam = makeCamera(state.flight, state.camera);
    const stormy = state.sortie.storm || state.shot === 'storm';
    drawSky(sky, cam, state.time, stormy);
    ctx.fillStyle = sky.water;
    ctx.fillRect(0, H * 0.46, W, H * 0.54);
    drawDistantIslands(cam, sky);
    drawTerrain(cam, sky, state.time);
    drawRunway(cam, sky, state.time);
    drawWorldObjects(cam, sky, state);
    if (state.camera === 'cockpit') drawCockpit(state.flight, state);
    else drawPlaneChase(state.flight, state.time, sky);
    if (stormy) {
      let intensity = 0.55;
      for (const cell of STORM_CELLS) {
        const d = Math.hypot(state.flight.x - cell.x, state.flight.z - cell.z);
        intensity = Math.max(intensity, clamp(1.15 - d / (cell.radius * 1.7), 0.3, 1));
      }
      drawRainOverlay(state.flight, state.time, state.shot === 'storm' ? 1 : intensity);
    }
    if (state.screen === 'menu') drawMenu(state);
    else if (state.screen === 'grade') drawGrade(state);
    else drawHUD(state.flight, state, cam);
    if (state.paused && state.screen === 'flying') {
      ctx.fillStyle = 'rgba(6,12,26,0.45)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED — P to resume', W / 2, H / 2);
    }
  }

  return { draw, resize, size: () => ({ W, H }) };
}
