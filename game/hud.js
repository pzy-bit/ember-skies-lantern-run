// Ember Skies — instruments and screens. The bottom panel is a lit cockpit:
// artificial horizon, airspeed, altimeter, compass card, fuel and throttle
// gauges with amber backlight. The top HUD carries the three numbers a pilot
// scans — altitude, speed, heading — plus mission objective and warnings.

import { W, H } from './render.js';
import { MISSIONS } from './world.js';

const AMBER = '#ffb454', CREAM = '#fff2d8', INK = 'rgba(10,16,28,0.72)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,84,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function gaugeFace(ctx, cx, cy, r, label) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#2a3648'); g.addColorStop(1, '#141c2a');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(255,200,130,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = `700 ${Math.max(8.5, r * 0.21)}px system-ui`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,220,170,0.9)';
  ctx.fillText(label, cx, cy - r * 0.52);
}

function needle(ctx, cx, cy, r, frac, col = AMBER) {
  const a = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.18, cy - Math.sin(a) * r * 0.18);
  ctx.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#e8ecf2'; ctx.fill();
}

function ticks(ctx, cx, cy, r, n, labels) {
  ctx.font = `600 ${Math.max(8, r * 0.26)}px system-ui`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * 0.75 + (i / n) * Math.PI * 1.5;
    const x0 = cx + Math.cos(a) * r * 0.86, y0 = cy + Math.sin(a) * r * 0.86;
    const x1 = cx + Math.cos(a) * r * 0.97, y1 = cy + Math.sin(a) * r * 0.97;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = 'rgba(240,246,255,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    if (labels && labels[i] !== undefined) {
      ctx.fillStyle = 'rgba(240,246,255,0.92)';
      ctx.fillText(labels[i], cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66);
    }
  }
  ctx.textBaseline = 'alphabetic';
}

export function drawCockpit(ctx, plane, game) {
  const py = H - 118;
  // Panel slab with a soft top edge, like a glareshield.
  const g = ctx.createLinearGradient(0, py - 14, 0, H);
  g.addColorStop(0, 'rgba(16,24,40,0.0)');
  g.addColorStop(0.18, 'rgba(16,24,40,0.88)');
  g.addColorStop(1, 'rgba(10,15,26,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(0, py - 14, W, 132);
  ctx.fillStyle = 'rgba(255,180,84,0.5)';
  ctx.fillRect(0, py + 2, W, 2);

  const cy = py + 58, r = 44;
  // Airspeed (knots)
  gaugeFace(ctx, 120, cy, r, 'KNOTS');
  ticks(ctx, 120, cy, r, 8, ['0', '', '40', '', '80', '', '120', '', '160']);
  needle(ctx, 120, cy, r, plane.speedKts / 160,
    plane.speedKts < 55 ? '#ff6a5e' : AMBER);
  // Artificial horizon
  gaugeFace(ctx, 268, cy, r, 'HORIZON');
  ctx.save();
  ctx.beginPath(); ctx.arc(268, cy, r - 3, 0, Math.PI * 2); ctx.clip();
  ctx.translate(268, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * 90;
  ctx.fillStyle = '#4d84b8'; ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#7a5c38'; ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.fillStyle = '#fff2d8'; ctx.fillRect(-r, pitchPx - 1.4, r * 2, 2.8);
  ctx.fillStyle = 'rgba(255,242,216,0.8)';
  for (const d of [-20, -10, 10, 20]) ctx.fillRect(-13, pitchPx + d * 1.5 - 1, 26, 2);
  ctx.restore();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(268 - 26, cy); ctx.lineTo(268 - 9, cy); ctx.lineTo(268 - 9, cy + 6);
  ctx.moveTo(268 + 26, cy); ctx.lineTo(268 + 9, cy); ctx.lineTo(268 + 9, cy + 6);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(268, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = AMBER; ctx.fill();
  // Altimeter (feet, hundreds needle + thousands readout)
  gaugeFace(ctx, 416, cy, r, 'ALT FT');
  ticks(ctx, 416, cy, r, 10, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '']);
  needle(ctx, 416, cy, r, (plane.altFt % 1000) / 1000);
  ctx.font = '700 15px system-ui'; ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.fillText(Math.round(plane.altFt).toLocaleString('en-US'), 416, cy + 22);
  // Compass card
  gaugeFace(ctx, W - 416, cy, r, 'HEADING');
  ctx.save();
  ctx.beginPath(); ctx.arc(W - 416, cy, r - 3, 0, Math.PI * 2); ctx.clip();
  ctx.translate(W - 416, cy);
  ctx.rotate(-plane.heading);
  ctx.font = '700 15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const pts = [['N', 0, '#ffb454'], ['E', 90, '#eef4ff'], ['S', 180, '#eef4ff'], ['W', 270, '#eef4ff']];
  for (const [s, deg, col] of pts) {
    const a = (deg - 90) * Math.PI / 180;
    ctx.fillStyle = col;
    ctx.fillText(s, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
  }
  ctx.strokeStyle = 'rgba(240,246,255,0.75)'; ctx.lineWidth = 1.6;
  for (let d = 0; d < 360; d += 30) {
    const a = (d - 90) * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
    ctx.lineTo(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96);
    ctx.stroke();
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.beginPath();
  ctx.moveTo(W - 416, cy - r + 2); ctx.lineTo(W - 423, cy - r + 14); ctx.lineTo(W - 409, cy - r + 14);
  ctx.closePath(); ctx.fillStyle = AMBER; ctx.fill();
  // Fuel
  gaugeFace(ctx, W - 268, cy, r, 'FUEL');
  ticks(ctx, W - 268, cy, r, 4, ['E', '', '½', '', 'F']);
  needle(ctx, W - 268, cy, r, game.fuel / 100, game.fuel < 18 ? '#ff6a5e' : AMBER);
  // Throttle quadrant
  gaugeFace(ctx, W - 120, cy, r, 'THROTTLE');
  ticks(ctx, W - 120, cy, r, 4, ['0', '', '', '', 'MAX']);
  needle(ctx, W - 120, cy, r, plane.throttle, '#7fe0a0');
  // Centre placard: registration + vertical speed
  panel(ctx, W / 2 - 118, py + 26, 236, 64, 10);
  ctx.textAlign = 'center';
  ctx.font = '800 19px system-ui'; ctx.fillStyle = CREAM;
  ctx.fillText('EMBER SKIES · AUREL-1', W / 2, py + 52);
  ctx.font = '600 14px system-ui';
  const vs = Math.round(plane.vSpeed * 196.85 / 10) * 10;
  ctx.fillStyle = vs < -700 ? '#ff8a7a' : 'rgba(220,235,255,0.9)';
  ctx.fillText(`VERTICAL ${vs >= 0 ? '+' : ''}${vs} FT/MIN`, W / 2, py + 76);
}

export function drawHud(ctx, plane, game, target) {
  // Top strip: ALT / SPD / HDG big readouts
  const items = [
    ['ALTITUDE', `${Math.round(plane.altFt).toLocaleString('en-US')} FT`],
    ['SPEED', `${Math.round(plane.speedKts)} KT`],
    ['HEADING', `${String(Math.round(((plane.headingDeg % 360) + 360) % 360)).padStart(3, '0')}°`],
  ];
  items.forEach(([label, value], i) => {
    const x = 26 + i * 196;
    panel(ctx, x, 20, 182, 66);
    ctx.textAlign = 'left';
    ctx.font = '700 13px system-ui'; ctx.fillStyle = AMBER;
    ctx.fillText(label, x + 16, 44);
    ctx.font = '800 30px system-ui'; ctx.fillStyle = '#ffffff';
    ctx.fillText(value, x + 16, 76);
  });
  // Mission card, top right
  panel(ctx, W - 356, 20, 330, 92);
  ctx.textAlign = 'left';
  ctx.font = '800 17px system-ui'; ctx.fillStyle = CREAM;
  ctx.fillText(game.mission.name.toUpperCase(), W - 336, 48);
  ctx.font = '600 14.5px system-ui'; ctx.fillStyle = 'rgba(225,238,255,0.94)';
  ctx.fillText(game.objective, W - 336, 72);
  ctx.font = '700 15px system-ui'; ctx.fillStyle = AMBER;
  const mm = String(Math.floor(game.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(game.time % 60)).padStart(2, '0');
  ctx.fillText(`TIME ${mm}:${ss}    SCORE ${game.score}`, W - 336, 97);
  // Fuel + hull bars under the readouts
  const bar = (x, y, frac, col, label) => {
    ctx.font = '700 12px system-ui'; ctx.fillStyle = 'rgba(255,242,216,0.92)';
    ctx.textAlign = 'left'; ctx.fillText(label, x, y - 5);
    ctx.beginPath(); ctx.roundRect(x, y, 170, 11, 5);
    ctx.fillStyle = 'rgba(10,16,28,0.66)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, 167 * Math.max(0, Math.min(1, frac)), 8, 4);
    ctx.fillStyle = col; ctx.fill();
  };
  bar(26, 116, game.fuel / 100, game.fuel < 18 ? '#ff6a5e' : '#ffb454', 'FUEL');
  bar(222, 116, game.hull / 100, game.hull < 35 ? '#ff6a5e' : '#7fe0a0', 'HULL');
  // Target direction arrow at screen edge / centre-top
  if (target) {
    const dx = target.x - plane.x, dz = target.z - plane.z;
    const dist = Math.hypot(dx, dz);
    let rel = Math.atan2(dx, dz) - plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const ax = W / 2 + Math.sin(rel) * 300, ay = 128;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(12, 12); ctx.lineTo(0, 5); ctx.lineTo(-12, 12);
    ctx.closePath();
    ctx.fillStyle = AMBER; ctx.fill();
    ctx.strokeStyle = 'rgba(60,35,5,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
    ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = CREAM;
    ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 5;
    ctx.fillText(`${target.label} · ${dist >= 1000 ? (dist / 1000).toFixed(1) + ' KM' : Math.round(dist) + ' M'}`,
      ax, ay + 38);
    ctx.shadowBlur = 0;
  }
  // Warnings, centre
  if (game.warning) {
    const blink = Math.sin(game.time * 7) > -0.25;
    if (blink) {
      ctx.font = '900 34px system-ui'; ctx.textAlign = 'center';
      ctx.fillStyle = game.warningCol || '#ff6a5e';
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 9;
      ctx.fillText(game.warning, W / 2, 196);
      ctx.shadowBlur = 0;
    }
  }
  if (game.message && game.messageT > 0) {
    ctx.font = '800 25px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = CREAM;
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
    ctx.fillText(game.message, W / 2, 244);
    ctx.shadowBlur = 0;
  }
  // Controls reminder, faint, above the panel
  ctx.font = '600 13.5px system-ui'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(238,246,255,0.78)';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4;
  ctx.fillText('W/S pitch · A/D bank · SHIFT/CTRL throttle · mouse steers · SPACE drop crate · B brakes · P pause · M mute',
    W / 2, H - 128);
  ctx.shadowBlur = 0;
}

export function drawTitle(ctx, game, t) {
  // Scenic flight behind (drawn by caller); title card over it.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,14,28,0.42)');
  grad.addColorStop(0.55, 'rgba(8,14,28,0.10)');
  grad.addColorStop(1, 'rgba(8,14,28,0.55)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 84px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#fff6e2';
  ctx.shadowColor = 'rgba(120,50,0,0.75)'; ctx.shadowBlur = 22;
  ctx.fillText('EMBER SKIES', W / 2, 128);
  ctx.shadowBlur = 0;
  ctx.font = '700 25px system-ui'; ctx.fillStyle = AMBER;
  ctx.fillText('—  L A N T E R N   R U N  —', W / 2, 168);
  ctx.font = '600 18px system-ui'; ctx.fillStyle = 'rgba(240,248,255,0.96)';
  ctx.fillText('Dawn over the valley of Aurel. One little plane, three sorties, home by breakfast.',
    W / 2, 204);
  MISSIONS.forEach((m, i) => {
    const x = 118 + i * 362, y = 452, w = 330, h = 128;
    const hot = game.hover === i;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16);
    ctx.fillStyle = hot ? 'rgba(64,40,14,0.88)' : 'rgba(10,18,34,0.80)';
    ctx.fill();
    ctx.strokeStyle = hot ? AMBER : 'rgba(255,180,84,0.45)';
    ctx.lineWidth = hot ? 3 : 1.6; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = '900 15px system-ui'; ctx.fillStyle = AMBER;
    ctx.fillText(`SORTIE ${i + 1} · PRESS ${i + 1}`, x + 22, y + 34);
    ctx.font = '800 24px system-ui'; ctx.fillStyle = '#ffffff';
    ctx.fillText(m.name, x + 22, y + 66);
    ctx.font = '600 14.5px system-ui'; ctx.fillStyle = 'rgba(228,240,255,0.94)';
    wrapText(ctx, m.brief, x + 22, y + 90, w - 44, 19);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 16px system-ui'; ctx.fillStyle = 'rgba(255,242,216,0.95)';
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 6;
  ctx.fillText('Click a sortie or press 1 · 2 · 3 — you start rolling on runway 36, throttle up with SHIFT',
    W / 2, 626);
  ctx.font = '600 14px system-ui'; ctx.fillStyle = 'rgba(235,245,255,0.88)';
  ctx.fillText('W/S pitch · A/D bank · SHIFT/CTRL throttle · mouse steers · SPACE drop crate · B wheel brakes',
    W / 2, 652);
  ctx.shadowBlur = 0;
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy); line = word; yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

export function drawDebrief(ctx, game) {
  ctx.fillStyle = 'rgba(8,14,28,0.58)';
  ctx.fillRect(0, 0, W, H);
  const won = game.state === 'won';
  panel(ctx, W / 2 - 330, 128, 660, 430, 20);
  ctx.textAlign = 'center';
  ctx.font = '900 52px Georgia, serif';
  ctx.fillStyle = won ? '#ffe9bd' : '#ffb0a4';
  ctx.fillText(won ? 'HOME FOR BREAKFAST' : game.endTitle, W / 2, 208);
  ctx.font = '600 19px system-ui'; ctx.fillStyle = 'rgba(235,245,255,0.96)';
  wrapText(ctx, game.endText, W / 2 - 280, 248, 560, 26);
  const rows = [
    ['Sortie', game.mission.name],
    ['Objectives', game.objectiveDone],
    ['Time', `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}  (par ${Math.floor(game.mission.par / 60)}:${String(game.mission.par % 60).padStart(2, '0')})`],
    ['Fuel remaining', `${Math.max(0, Math.round(game.fuel))}%`],
    ['Hull', `${Math.max(0, Math.round(game.hull))}%`],
    ['Landing', game.landingGrade || '—'],
    ['Score', String(game.score)],
  ];
  ctx.font = '600 18px system-ui';
  rows.forEach(([k, v], i) => {
    const y = 318 + i * 31;
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(200,220,245,0.85)';
    ctx.fillText(k, W / 2 - 250, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.font = '800 18px system-ui';
    ctx.fillText(v, W / 2 + 250, y);
    ctx.font = '600 18px system-ui';
  });
  if (won) {
    ctx.textAlign = 'center';
    ctx.font = '900 30px system-ui'; ctx.fillStyle = AMBER;
    ctx.fillText(`GRADE ${game.grade}`, W / 2, 318 + rows.length * 31 + 8);
  }
  ctx.textAlign = 'center';
  ctx.font = '700 17px system-ui'; ctx.fillStyle = CREAM;
  ctx.fillText('ENTER fly again · ESC back to the hangar (mission select)', W / 2, 592);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,14,28,0.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 54px Georgia, serif'; ctx.fillStyle = '#fff6e2';
  ctx.fillText('PAUSED', W / 2, H / 2 - 8);
  ctx.font = '700 18px system-ui'; ctx.fillStyle = AMBER;
  ctx.fillText('P to resume · ESC to abandon the sortie', W / 2, H / 2 + 34);
}
