// Ember Skies — renderer. A hand-rolled perspective projector draws the
// valley as a heightfield mesh, then runway, rings, pads, beacons, buildings,
// trees and clouds, far to near. The aircraft is drawn in chase view over a
// lit instrument panel, so plane and gauges share the frame like a real
// cockpit photo. Dawn light: warm sun in the east, long shadows implied by
// slope shading, lantern-orange accents against teal-green terrain.

import { terrainHeight, riverCentreX, onRunway, RUNWAY, RINGS, PADS, BEACONS,
         BUILDINGS, CLOUDS, scatterTrees, fbm } from './world.js';

export const W = 1280, H = 720;
const FOCAL = 780;               // pixels; ~79 degree horizontal field
const SUN = { x: 0.72, y: 0.42, z: 0.35 }; // normalised-ish dawn sun direction

export function makeCamera(plane) {
  const back = 30, up = 10.5;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  return {
    x: plane.x - fx * back, y: plane.y + up, z: plane.z - fz * back,
    heading: plane.heading, pitch: plane.pitch * 0.55 - 0.045,
    roll: plane.roll * 0.42,
  };
}

// World point -> screen. Returns null behind the camera.
export function project(cam, x, y, z) {
  let dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  // Heading 0 = north (+z), positive toward east (+x): rotate the world
  // vector into camera space so forward is +rz and right is +rx.
  const sh = Math.sin(cam.heading), ch = Math.cos(cam.heading);
  let rx = dx * ch - dz * sh;
  let rz = dx * sh + dz * ch;
  const sp = Math.sin(-cam.pitch), cp = Math.cos(-cam.pitch);
  let ry = dy * cp - rz * sp;
  rz = dy * sp + rz * cp;
  if (rz < 6) return null;
  let sx = (rx / rz) * FOCAL, sy = -(ry / rz) * FOCAL;
  const sr = Math.sin(-cam.roll), cr = Math.cos(-cam.roll);
  const ox = sx * cr - sy * sr, oy = sx * sr + sy * cr;
  return { x: W / 2 + ox, y: H * 0.46 + oy, z: rz, s: FOCAL / rz };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f);
  const g = Math.min(255, ((n >> 8) & 255) * f);
  const b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function groundColour(x, z, h, slope) {
  if (h < 0.5) return '#2e7fa8';                       // river water
  if (h < 5) return '#c9b083';                         // sandy banks
  if (onRunway(x, z)) return '#3c4148';                // asphalt under mesh
  const field = Math.floor(x / 260) + Math.floor(z / 260) * 7;
  const patch = fbm(x * 0.004 + 40, z * 0.004);
  let base;
  if (h > 470) base = '#e8eef4';                       // snow caps
  else if (h > 330) base = '#8d8578';                  // bare rock
  else if (h > 190) base = '#4a6b4a';                  // pine slopes
  else if (patch > 0.62) base = '#7fa653';             // meadow
  else if (patch > 0.45) base = (field % 2 === 0) ? '#69984c' : '#5d8a45';
  else base = (field % 3 === 0) ? '#b59a58' : '#75924e'; // wheat / pasture
  if (Math.abs(x - riverCentreX(z)) < 90 && h < 14) base = '#86a860';
  const light = 0.78 + Math.max(0, Math.min(0.5, slope)) ;
  return shade(base, light);
}

export function drawSky(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, '#274b7a');
  g.addColorStop(0.42, '#5d8fc0');
  g.addColorStop(0.72, '#c8d9e8');
  g.addColorStop(0.92, '#f6c98b');
  g.addColorStop(1, '#f9b978');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Dawn sun glow, fixed to the east: slides across as you turn.
  return g;
}

export function drawSun(ctx, cam) {
  const az = Math.atan2(SUN.x, SUN.z);
  let rel = az - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) > 1.25) return;
  const sx = W / 2 + Math.tan(rel) * FOCAL;
  const sy = H * 0.46 - Math.tan(0.30 + cam.pitch) * FOCAL;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 300);
  glow.addColorStop(0, 'rgba(255,236,190,0.95)');
  glow.addColorStop(0.12, 'rgba(255,205,130,0.55)');
  glow.addColorStop(1, 'rgba(255,180,100,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 300, sy - 300, 600, 600);
  ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3d0'; ctx.fill();
}

function drawTerrain(ctx, cam, plane) {
  const step = 130, range = 2900;
  const gx0 = Math.floor((plane.x - range) / step), gx1 = Math.ceil((plane.x + range) / step);
  const gz0 = Math.floor((plane.z - range) / step), gz1 = Math.ceil((plane.z + range) / step);
  const rows = [];
  for (let gz = gz0; gz < gz1; gz++) {
    for (let gx = gx0; gx < gx1; gx++) {
      const x0 = gx * step, z0 = gz * step, x1 = x0 + step, z1 = z0 + step;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const dist = Math.hypot(cx - cam.x, cz - cam.z);
      if (dist > range + step) continue;
      rows.push({ x0, z0, x1, z1, cx, cz, dist });
    }
  }
  rows.sort((a, b) => b.dist - a.dist);
  for (const q of rows) {
    const h00 = terrainHeight(q.x0, q.z0), h10 = terrainHeight(q.x1, q.z0);
    const h11 = terrainHeight(q.x1, q.z1), h01 = terrainHeight(q.x0, q.z1);
    const pts = [project(cam, q.x0, h00, q.z0), project(cam, q.x1, h10, q.z0),
                 project(cam, q.x1, h11, q.z1), project(cam, q.x0, h01, q.z1)];
    if (pts.some(p => !p)) continue;
    if (pts.every(p => p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80)) continue;
    const hc = (h00 + h10 + h11 + h01) / 4;
    // Slope facing the dawn sun brightens; west faces fall into shade.
    const slope = ((h00 + h01) - (h10 + h11)) / step * 0.55
                + ((h00 + h10) - (h01 + h11)) / step * 0.2;
    let col = groundColour(q.cx, q.cz, hc, slope);
    // Distance haze toward the horizon colour.
    const haze = Math.min(0.62, Math.max(0, (q.dist - 900) / 2600));
    poly(ctx, pts, col);
    if (haze > 0.03) poly(ctx, pts, `rgba(214,226,238,${haze.toFixed(3)})`);
  }
}

function drawRunway(ctx, cam, t) {
  const hw = RUNWAY.halfWidth, y = 2.6;
  const corners = [[-hw, RUNWAY.z0], [hw, RUNWAY.z0], [hw, RUNWAY.z1], [-hw, RUNWAY.z1]]
    .map(([x, z]) => project(cam, x, y, z));
  if (corners.some(p => !p)) return;
  poly(ctx, corners, '#33373e');
  // Edge lines, centreline dashes, threshold piano keys.
  ctx.lineCap = 'round';
  const line = (x0, z0, x1, z1, w, col) => {
    const a = project(cam, x0, y + 0.2, z0), b = project(cam, x1, y + 0.2, z1);
    if (!a || !b) return;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, w * a.s); ctx.stroke();
  };
  line(-hw + 1.5, RUNWAY.z0, -hw + 1.5, RUNWAY.z1, 0.7, '#e8ecf2');
  line(hw - 1.5, RUNWAY.z0, hw - 1.5, RUNWAY.z1, 0.7, '#e8ecf2');
  for (let z = RUNWAY.z0 + 40; z < RUNWAY.z1 - 30; z += 62)
    line(0, z, 0, z + 34, 1.1, '#f2f5f9');
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    line(i * 6.4, RUNWAY.z0 + 14, i * 6.4, RUNWAY.z0 + 58, 2.6, '#f2f5f9');
    line(i * 6.4, RUNWAY.z1 - 58, i * 6.4, RUNWAY.z1 - 14, 2.6, '#f2f5f9');
  }
  // Runway edge lanterns, warm and lit.
  for (let z = RUNWAY.z0; z <= RUNWAY.z1; z += 90) {
    for (const sx of [-hw - 4, hw + 4]) {
      const p = project(cam, sx, y + 1.2, z);
      if (!p) continue;
      const r = Math.max(1.4, 1.5 * p.s);
      const pulse = 0.75 + 0.25 * Math.sin(t * 3 + z * 0.05);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,176,84,${0.22 * pulse})`; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd9a0'; ctx.fill();
    }
  }
  // PAPI-style glide lights beside the threshold.
  for (let i = 0; i < 4; i++) {
    const p = project(cam, -hw - 12 - i * 7, y + 1.4, RUNWAY.z0 + 150);
    if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 1.7 * p.s), 0, Math.PI * 2);
    ctx.fillStyle = i < 2 ? '#ff5a4e' : '#ffffff'; ctx.fill();
  }
}

function drawRing(ctx, cam, ring, state, t) {
  const c = project(cam, ring.x, ring.y, ring.z);
  if (!c) return;
  const r = ring.r * c.s;
  if (r < 2) return;
  const cols = { next: '#ffb454', done: 'rgba(120,220,150,0.5)', wait: 'rgba(200,220,245,0.55)' };
  // Outer glow, main hoop, inner guide hoop, lantern bulbs around the rim.
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = state === 'next' ? 'rgba(255,160,60,0.30)' : 'rgba(180,205,235,0.16)';
  ctx.lineWidth = Math.max(3, r * 0.16); ctx.stroke();
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = cols[state];
  ctx.lineWidth = Math.max(2, r * 0.055); ctx.stroke();
  ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.82, 0, Math.PI * 2);
  ctx.strokeStyle = state === 'next' ? 'rgba(255,214,150,0.85)' : 'rgba(210,228,248,0.4)';
  ctx.lineWidth = Math.max(1, r * 0.02); ctx.stroke();
  if (r > 26) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * (state === 'next' ? 0.7 : 0.15);
      const bx = c.x + Math.cos(a) * r, by = c.y + Math.sin(a) * r;
      const br = Math.max(1.6, r * 0.045) * (1 + 0.25 * Math.sin(t * 4 + i));
      ctx.beginPath(); ctx.arc(bx, by, br * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = state === 'next' ? 'rgba(255,170,80,0.35)' : 'rgba(190,215,245,0.2)';
      ctx.fill();
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = state === 'next' ? '#ffe3b0' : '#dbe9f8'; ctx.fill();
    }
  }
  if (state === 'next') {
    ctx.font = `700 ${Math.max(13, Math.min(26, r * 0.3))}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff2d8';
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 6;
    ctx.fillText('NEXT RING', c.x, c.y - r - 14);
    ctx.shadowBlur = 0;
  }
}

function drawPad(ctx, cam, pad, state, t) {
  const base = terrainHeight(pad.x, pad.z);
  const ring = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const x = pad.x + Math.cos(a) * pad.r, z = pad.z + Math.sin(a) * pad.r;
    const p = project(cam, x, terrainHeight(x, z) + 2, z);
    if (!p) return;
    ring.push(p);
  }
  ctx.beginPath();
  ring.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = state === 'done' ? 'rgba(110,220,150,0.20)' : 'rgba(255,170,80,0.20)';
  ctx.fill();
  ctx.strokeStyle = state === 'done' ? '#7fe0a0' : '#ffb454';
  ctx.lineWidth = 3; ctx.stroke();
  // Light column so the pad reads from altitude.
  const top = project(cam, pad.x, base + 260, pad.z);
  const bot = project(cam, pad.x, base + 2, pad.z);
  if (top && bot && state !== 'done') {
    const g = ctx.createLinearGradient(bot.x, bot.y, top.x, top.y);
    g.addColorStop(0, 'rgba(255,180,90,0.34)');
    g.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = Math.max(3, pad.r * 0.5 * bot.s);
    ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  }
  const c = project(cam, pad.x, base + 30, pad.z);
  if (c && c.z < 1750) {
    ctx.font = '700 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = '#fff2d8';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 5;
    ctx.fillText(pad.name.toUpperCase(), c.x, c.y);
    ctx.shadowBlur = 0;
  }
}

function drawBeacon(ctx, cam, b, state, t) {
  const base = terrainHeight(b.x, b.z);
  const bot = project(cam, b.x, base, b.z);
  const top = project(cam, b.x, b.y, b.z);
  if (!bot || !top) return;
  const g = ctx.createLinearGradient(bot.x, bot.y, top.x, top.y);
  const col = state === 'done' ? '127,224,160' : '140,200,255';
  g.addColorStop(0, `rgba(${col},0.42)`);
  g.addColorStop(1, `rgba(${col},0.02)`);
  ctx.strokeStyle = g;
  ctx.lineWidth = Math.max(4, 26 * bot.s);
  ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const pulse = 1 + 0.3 * Math.sin(t * 3.2);
  ctx.beginPath(); ctx.arc(top.x, top.y, Math.max(3, 7 * top.s) * pulse, 0, Math.PI * 2);
  ctx.fillStyle = state === 'done' ? '#b8ffd2' : '#d8efff'; ctx.fill();
  ctx.font = '700 14px system-ui'; ctx.textAlign = 'center';
  ctx.fillStyle = '#eaf4ff';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 5;
  ctx.fillText(b.name.toUpperCase(), top.x, top.y - 16);
  ctx.shadowBlur = 0;
}

function drawBuilding(ctx, cam, b) {
  const hw = b.w / 2, hd = b.d / 2, y0 = b.base, y1 = b.base + b.h;
  const c = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const bot = c.map(([dx, dz]) => project(cam, b.x + dx, y0, b.z + dz));
  const top = c.map(([dx, dz]) => project(cam, b.x + dx, y1, b.z + dz));
  if (bot.some(p => !p) || top.some(p => !p)) return;
  const wall = b.kind === 'hangar' ? '#7d8a99' : b.kind === 'barn' ? '#9a4a3a'
    : b.kind === 'silo' ? '#b9c2cc' : `hsl(${28 + b.hue * 40},38%,${62 + b.hue * 14}%)`;
  const roof = b.kind === 'hangar' ? '#54616f' : b.kind === 'tower' ? '#33414f'
    : `hsl(${14 + b.hue * 22},52%,${34 + b.hue * 10}%)`;
  // Two visible walls (south + east/west by camera side) then the roof.
  const faces = [[0, 1, 0.82], [1, 2, 0.62], [2, 3, 1.0], [3, 0, 0.72]];
  const sorted = faces.map(([a, bb, f]) => ({ a, bb, f,
    d: Math.hypot(b.x + (c[a][0] + c[bb][0]) / 2 - cam.x, b.z + (c[a][1] + c[bb][1]) / 2 - cam.z) }))
    .sort((p, q) => q.d - p.d);
  for (const { a, bb, f } of sorted.slice(0, 2)) {
    poly(ctx, [bot[a], bot[bb], top[bb], top[a]],
      wall.startsWith('#') ? shade(wall, f) : wall);
    // Lit windows on houses and the tower cab.
    if ((b.kind === 'house' || b.kind === 'tower') && bot[a].s > 0.06) {
      ctx.fillStyle = 'rgba(255,205,120,0.95)';
      const cols = Math.max(2, Math.floor(b.w / 16));
      const rowsW = Math.max(1, Math.floor(b.h / 18));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rowsW; j++) {
        const u = (i + 0.5) / cols, v = (j + 0.55) / (rowsW + 0.4);
        const wx = bot[a].x + (bot[bb].x - bot[a].x) * u;
        const wy = bot[a].y + (top[a].y - bot[a].y) * v;
        const s = Math.max(1.4, 3.2 * bot[a].s);
        ctx.fillRect(wx - s / 2, wy - s / 2, s, s * 1.25);
      }
    }
  }
  poly(ctx, top, roof.startsWith('#') ? roof : roof);
  if (b.kind === 'tower') {
    const beacon = project(cam, b.x, y1 + 6, b.z);
    if (beacon) {
      ctx.beginPath(); ctx.arc(beacon.x, beacon.y, Math.max(2, 2.4 * beacon.s), 0, Math.PI * 2);
      ctx.fillStyle = '#8fe3ff'; ctx.fill();
    }
  }
}

function drawTrees(ctx, cam, plane) {
  const trees = scatterTrees(plane.x, plane.z, 2100);
  trees.sort((a, b) => Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  for (const tr of trees) {
    const base = project(cam, tr.x, tr.h, tr.z);
    if (!base || base.z > 2400) continue;
    const hgt = 30 * tr.s * base.s;
    if (hgt < 3) continue;
    const wid = hgt * 0.36;
    ctx.fillStyle = 'rgba(38,66,44,0.92)';
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - hgt);
    ctx.lineTo(base.x - wid, base.y);
    ctx.lineTo(base.x + wid, base.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(64,104,66,0.9)';
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - hgt);
    ctx.lineTo(base.x - wid * 0.55, base.y - hgt * 0.35);
    ctx.lineTo(base.x + wid * 0.55, base.y - hgt * 0.35);
    ctx.closePath(); ctx.fill();
  }
}

function drawClouds(ctx, cam, t) {
  const drift = (t * 6) % 7600;
  const list = CLOUDS.map(c => ({ ...c, x: ((c.x + drift + 3800) % 7600) - 3800,
    d: Math.hypot(c.x - cam.x, c.z - cam.z) })).sort((a, b) => b.d - a.d);
  for (const c of list) {
    const p = project(cam, c.x, c.y, c.z);
    if (!p) continue;
    const r = c.s * p.s;
    if (r < 8 || p.x < -r * 2 || p.x > W + r * 2) continue;
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * r * 0.42, oy = Math.sin(i * 2.1) * r * 0.10;
      const rr = r * (0.34 + 0.1 * Math.cos(i * 1.7)) * c.puff;
      const g = ctx.createRadialGradient(p.x + ox, p.y + oy - rr * 0.3, rr * 0.1,
                                         p.x + ox, p.y + oy, rr);
      g.addColorStop(0, 'rgba(255,250,242,0.62)');
      g.addColorStop(0.7, 'rgba(244,238,232,0.34)');
      g.addColorStop(1, 'rgba(240,236,234,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, rr, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// The aircraft in chase view: a built-looking little lantern-plane — tapered
// fuselage, high wing with struts, tail feathers, spinning prop disc, canopy
// glint, nav lights and exhaust shimmer. Banks and pitches with the physics.
export function drawAircraft(ctx, plane, t) {
  const cx = W / 2, cy = H * 0.585 + Math.sin(t * 2.1) * 2.2 - plane.pitch * 46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  const u = 1.55; // unit scale
  // Propeller disc (nose is away from us; disc peeks either side of the cowl)
  ctx.beginPath(); ctx.ellipse(0, -34 * u, 46 * u, 13 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220,230,242,0.16)'; ctx.fill();
  ctx.strokeStyle = 'rgba(230,238,248,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // Main wing with dihedral, lantern-orange tips
  const wing = (dir) => {
    ctx.beginPath();
    ctx.moveTo(dir * 8 * u, -16 * u);
    ctx.lineTo(dir * 118 * u, -30 * u);
    ctx.lineTo(dir * 124 * u, -18 * u);
    ctx.lineTo(dir * 14 * u, 2 * u);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -32 * u, 0, 4 * u);
    g.addColorStop(0, '#f4f7fb'); g.addColorStop(1, '#b9c6d6');
    ctx.fillStyle = g; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(dir * 96 * u, -27.4 * u);
    ctx.lineTo(dir * 118 * u, -30 * u);
    ctx.lineTo(dir * 124 * u, -18 * u);
    ctx.lineTo(dir * 100 * u, -14.6 * u);
    ctx.closePath();
    ctx.fillStyle = '#e8762c'; ctx.fill();
    // Aileron hinge line + strut
    ctx.beginPath();
    ctx.moveTo(dir * 30 * u, -6 * u); ctx.lineTo(dir * 118 * u, -21 * u);
    ctx.strokeStyle = 'rgba(90,110,135,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(dir * 12 * u, 16 * u); ctx.lineTo(dir * 58 * u, -19 * u);
    ctx.strokeStyle = '#5a6c82'; ctx.lineWidth = 3.4; ctx.stroke();
  };
  wing(-1); wing(1);
  // Tailplane + fin
  ctx.beginPath();
  ctx.moveTo(-52 * u, 40 * u); ctx.lineTo(52 * u, 40 * u);
  ctx.lineTo(46 * u, 50 * u); ctx.lineTo(-46 * u, 50 * u);
  ctx.closePath(); ctx.fillStyle = '#d7e0ec'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-52 * u, 40 * u); ctx.lineTo(-38 * u, 40 * u);
  ctx.lineTo(-36 * u, 50 * u); ctx.lineTo(-46 * u, 50 * u);
  ctx.closePath(); ctx.fillStyle = '#e8762c'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(52 * u, 40 * u); ctx.lineTo(38 * u, 40 * u);
  ctx.lineTo(36 * u, 50 * u); ctx.lineTo(46 * u, 50 * u);
  ctx.closePath(); ctx.fillStyle = '#e8762c'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3 * u, 50 * u); ctx.lineTo(0, 8 * u); ctx.lineTo(9 * u, 34 * u);
  ctx.lineTo(6 * u, 52 * u); ctx.closePath();
  ctx.fillStyle = '#e8762c'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1.5 * u, 22 * u); ctx.lineTo(7 * u, 36 * u); ctx.lineTo(5 * u, 50 * u);
  ctx.lineTo(1 * u, 50 * u); ctx.closePath();
  ctx.fillStyle = '#c95f1e'; ctx.fill();
  // Fuselage: tapered body with cheatline stripe
  const body = ctx.createLinearGradient(-20 * u, 0, 20 * u, 0);
  body.addColorStop(0, '#aebfd2'); body.addColorStop(0.42, '#f7fafc');
  body.addColorStop(0.62, '#e8eff7'); body.addColorStop(1, '#93a8bf');
  ctx.beginPath();
  ctx.moveTo(0, -44 * u);
  ctx.bezierCurveTo(17 * u, -40 * u, 20 * u, -14 * u, 15 * u, 12 * u);
  ctx.bezierCurveTo(11 * u, 34 * u, 6 * u, 48 * u, 0, 54 * u);
  ctx.bezierCurveTo(-6 * u, 48 * u, -11 * u, 34 * u, -15 * u, 12 * u);
  ctx.bezierCurveTo(-20 * u, -14 * u, -17 * u, -40 * u, 0, -44 * u);
  ctx.closePath(); ctx.fillStyle = body; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-15.5 * u, 6 * u);
  ctx.bezierCurveTo(-6 * u, 12 * u, 6 * u, 12 * u, 15.5 * u, 6 * u);
  ctx.lineTo(14 * u, 14 * u);
  ctx.bezierCurveTo(6 * u, 19 * u, -6 * u, 19 * u, -14 * u, 14 * u);
  ctx.closePath(); ctx.fillStyle = '#e8762c'; ctx.fill();
  // Canopy with dawn glint
  ctx.beginPath();
  ctx.ellipse(0, -22 * u, 11.5 * u, 17 * u, 0, 0, Math.PI * 2);
  const canopy = ctx.createLinearGradient(-11 * u, -38 * u, 11 * u, -6 * u);
  canopy.addColorStop(0, '#bfe0f2'); canopy.addColorStop(0.45, '#4d7fa8');
  canopy.addColorStop(1, '#2c4d6e');
  ctx.fillStyle = canopy; ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-4 * u, -29 * u, 4.2 * u, 8 * u, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,240,210,0.75)'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,85,0.8)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(0, -22 * u, 11.5 * u, 17 * u, 0, 0, Math.PI * 2); ctx.stroke();
  // Wheel spats peeking below the wing roots
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(dir * 26 * u, 20 * u, 7 * u, 12 * u, dir * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = '#e8762c'; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(dir * 26 * u, 27 * u, 5 * u, 6 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#23282f'; ctx.fill();
  }
  // Nav lights: red port, green starboard, white tail strobe
  const strobe = (Math.sin(t * 5.2) > 0.86) ? 1 : 0.25;
  const light = (x, y, col, r) => {
    ctx.beginPath(); ctx.arc(x, y, r * 3, 0, Math.PI * 2);
    ctx.fillStyle = col.replace('A', '0.25'); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = col.replace('A', '1'); ctx.fill();
  };
  light(-122 * u, -24 * u, 'rgba(255,70,60,A)', 3.2);
  light(122 * u, -24 * u, 'rgba(70,255,140,A)', 3.2);
  light(0, 54 * u, `rgba(255,255,255,A)`, 2.6 * strobe + 1);
  // Exhaust shimmer scaled by throttle
  if (plane.throttle > 0.15) {
    ctx.fillStyle = `rgba(200,215,230,${0.10 + plane.throttle * 0.12})`;
    for (let i = 0; i < 3; i++) {
      const yy = 56 * u + i * 13 * u + Math.sin(t * 17 + i * 2) * 2;
      ctx.beginPath();
      ctx.ellipse((Math.sin(t * 9 + i) * 3) * u, yy, (5 + i * 3.4) * u, (7 + i * 3) * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawWorld(ctx, plane, game, t) {
  const cam = makeCamera(plane);
  drawSky(ctx, t);
  drawSun(ctx, cam);
  drawTerrain(ctx, cam, plane);
  drawRunway(ctx, cam, t);
  // Buildings far to near
  const bs = BUILDINGS
    .map(b => ({ b, d: Math.hypot(b.x - cam.x, b.z - cam.z) }))
    .filter(o => o.d < 3400).sort((a, b) => b.d - a.d);
  for (const { b } of bs) drawBuilding(ctx, cam, b);
  drawTrees(ctx, cam, plane);
  if (game.mission.id === 'rings')
    RINGS.forEach((r, i) => drawRing(ctx, cam, r,
      i < game.progress ? 'done' : i === game.progress ? 'next' : 'wait', t));
  if (game.mission.id === 'delivery')
    PADS.forEach((p, i) => drawPad(ctx, cam, p, game.done[i] ? 'done' : 'next', t));
  if (game.mission.id === 'patrol')
    BEACONS.forEach((b, i) => drawBeacon(ctx, cam, b, game.done[i] ? 'done' : 'next', t));
  // Falling cargo crates
  for (const c of game.crates) {
    const p = project(cam, c.x, c.y, c.z);
    if (!p) continue;
    const s = Math.max(3, 9 * p.s);
    ctx.fillStyle = '#c98a3d';
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    ctx.strokeStyle = '#8a5a22'; ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
    ctx.beginPath(); ctx.arc(p.x, p.y - s * 0.95, s * 0.85, Math.PI, 0);
    ctx.fillStyle = 'rgba(255,170,80,0.9)'; ctx.fill();
  }
  drawClouds(ctx, cam, t);
  return cam;
}
