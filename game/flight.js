// Ember Skies — Lantern Run. Flight model, input, mission logic and the
// main loop. The model is arcade-honest: throttle makes speed, speed makes
// lift, bank makes turn, pitch trades speed for altitude, and below stall
// speed the nose drops whether you like it or not. Fuel and hull turn each
// sortie into decisions; landings are graded on sink rate and alignment.

import { terrainHeight, onRunway, RUNWAY, RINGS, PADS, BEACONS, MISSIONS, WORLD_R } from './world.js';
import { drawWorld, drawAircraft, W, H } from './render.js';
import { drawCockpit, drawHud, drawTitle, drawDebrief, drawPaused } from './hud.js';
import { SkyAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const audio = new SkyAudio();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const plane = {
  x: 0, y: 4, z: RUNWAY.z0 + 60, heading: 0, pitch: 0, roll: 0,
  speed: 0, throttle: 0, vSpeed: 0, airborne: false, grounded: true,
  get speedKts() { return this.speed * 1.94384; },
  get altFt() { return Math.max(0, this.y) * 3.28084; },
  get headingDeg() { return this.heading * 180 / Math.PI; },
};

const game = {
  state: 'title', mission: MISSIONS[0], hover: -1,
  time: 0, score: 0, fuel: 100, hull: 100,
  progress: 0, done: [false, false, false], crates: [], cratesLeft: 6,
  objective: '', objectiveDone: '', warning: '', warningCol: '#ff6a5e',
  message: '', messageT: 0, endTitle: '', endText: '',
  landingGrade: '', grade: '', landed: false, stallT: 0, refuelT: 0,
};

const keys = new Set();
const mouse = { x: W / 2, y: H / 2, active: false, down: false };
let lastT = performance.now();
let titleT = 0;

function say(text) { game.message = text; game.messageT = 3.2; }

function resetPlane(onRunwayStart = true) {
  plane.x = 0; plane.z = RUNWAY.z0 + 60; plane.y = 4;
  plane.heading = 0; plane.pitch = 0; plane.roll = 0;
  plane.speed = 0; plane.throttle = 0; plane.vSpeed = 0;
  plane.airborne = false; plane.grounded = true;
  if (!onRunwayStart) { plane.y = 240; plane.z = -500; plane.speed = 52; plane.throttle = 0.72; plane.airborne = true; plane.grounded = false; }
}

function startMission(index) {
  game.mission = MISSIONS[index];
  game.state = 'flying';
  game.time = 0; game.score = 0;
  game.fuel = game.mission.fuel; game.hull = 100;
  game.progress = 0; game.done = [false, false, false];
  game.crates = []; game.cratesLeft = 6;
  game.landed = false; game.landingGrade = ''; game.grade = '';
  game.warning = ''; game.messageT = 0;
  resetPlane(true);
  updateObjective();
  say(`${game.mission.name} — throttle up with SHIFT, rotate at 55 knots`);
  audio.ensure(); audio.click();
}

function objectivesTotal() {
  return game.mission.id === 'rings' ? RINGS.length : 3;
}
function objectivesDone() {
  return game.mission.id === 'rings' ? game.progress
    : game.done.filter(Boolean).length;
}
function allObjectivesDone() { return objectivesDone() >= objectivesTotal(); }

function updateObjective() {
  const done = objectivesDone(), total = objectivesTotal();
  game.objectiveDone = `${done} / ${total}`;
  if (allObjectivesDone()) {
    game.objective = 'Objectives done — land on runway 36';
  } else if (game.mission.id === 'rings') {
    game.objective = `Thread ring ${done + 1} of ${total}, then land home`;
  } else if (game.mission.id === 'delivery') {
    const next = PADS[game.done.findIndex(d => !d)];
    game.objective = `Drop crate: ${next.name} (${done}/${total}) · ${game.cratesLeft} aboard`;
  } else {
    const next = BEACONS[game.done.findIndex(d => !d)];
    game.objective = `Overfly ${next.name} (${done}/${total}) — mind the fuel`;
  }
}

function currentTarget() {
  if (allObjectivesDone()) return { x: 0, z: 240, label: 'RUNWAY 36' };
  if (game.mission.id === 'rings') {
    const r = RINGS[game.progress];
    return { x: r.x, z: r.z, label: `RING ${game.progress + 1}` };
  }
  if (game.mission.id === 'delivery') {
    const i = game.done.findIndex(d => !d);
    return { x: PADS[i].x, z: PADS[i].z, label: PADS[i].name.toUpperCase() };
  }
  const i = game.done.findIndex(d => !d);
  return { x: BEACONS[i].x, z: BEACONS[i].z, label: BEACONS[i].name.toUpperCase() };
}

function endSortie(won, title, text) {
  game.state = won ? 'won' : 'lost';
  game.endTitle = title;
  game.endText = text;
  if (won) {
    const timeBonus = Math.max(0, Math.round((game.mission.par - game.time) * 4));
    game.score += 500 + timeBonus + Math.round(game.fuel * 3) + Math.round(game.hull * 2);
    game.grade = game.score >= 2400 ? 'S — Dawn Ace'
      : game.score >= 1950 ? 'A — Lantern Keeper'
      : game.score >= 1500 ? 'B — Valley Regular'
      : game.score >= 1100 ? 'C — Fair Weather' : 'D — Home in One Piece';
    audio.fanfare();
  }
  updateObjective();
}

// ---- physics -------------------------------------------------------------
function stepPhysics(dt) {
  const k = (code) => keys.has(code);
  // Throttle: SHIFT / R up, CTRL / F down, 0-9 direct, mouse wheel trims.
  if (k('ShiftLeft') || k('ShiftRight') || k('KeyR')) plane.throttle += dt * 0.55;
  if (k('ControlLeft') || k('ControlRight') || k('KeyF')) plane.throttle -= dt * 0.55;
  plane.throttle = Math.max(0, Math.min(1, plane.throttle));
  if (game.fuel <= 0) plane.throttle = 0;

  // Pitch and roll targets from keys, or mouse position when it is moving.
  let pitchIn = 0, rollIn = 0;
  if (k('KeyW') || k('ArrowUp')) pitchIn -= 1;      // W = nose down (stick forward)
  if (k('KeyS') || k('ArrowDown')) pitchIn += 1;    // S = pull back, climb
  if (k('KeyA') || k('ArrowLeft')) rollIn -= 1;
  if (k('KeyD') || k('ArrowRight')) rollIn += 1;
  if (mouse.active && !keys.size) {
    rollIn = Math.max(-1, Math.min(1, (mouse.x - W / 2) / 300));
    pitchIn = Math.max(-1, Math.min(1, (H * 0.46 - mouse.y) / 240));
  }
  const maxPitch = 0.52, maxRoll = 1.05;
  const authority = Math.min(1, 0.35 + plane.speed / 42);
  plane.pitch += (pitchIn * maxPitch - plane.pitch) * Math.min(1, dt * 2.6 * authority);
  plane.roll += (rollIn * maxRoll - plane.roll) * Math.min(1, dt * 3.1 * authority);

  // Speed: thrust vs drag vs gravity along the flight path.
  const thrust = plane.throttle * 17.5;
  const drag = 0.0038 * plane.speed * plane.speed + (plane.grounded ? 1.6 : 0.55);
  const gravityAlong = Math.sin(plane.pitch) * 9.81 * (plane.airborne ? 1 : 0);
  plane.speed += (thrust - drag - gravityAlong) * dt;
  if (k('KeyB') && plane.grounded) plane.speed -= 14 * dt;
  plane.speed = Math.max(0, Math.min(96, plane.speed));

  // Lift and stall.
  const stallSpeed = 26;
  const flying = plane.speed > stallSpeed;
  if (plane.grounded && flying && plane.pitch > 0.045) {
    plane.grounded = false; plane.airborne = true;
    say('Airborne — climb away, gear is fixed and proud of it');
  }
  let climb = 0;
  if (plane.airborne) {
    climb = Math.sin(plane.pitch) * plane.speed;
    if (!flying) { // stalled: mush downward, nose drops
      climb -= (stallSpeed - plane.speed) * 0.85;
      plane.pitch += (-0.22 - plane.pitch) * dt * 1.6;
    }
    // Banked turn: heading rate grows with bank, eases with speed.
    plane.heading += Math.sin(plane.roll) * 9.81 / Math.max(24, plane.speed) * dt * 2.35;
  } else {
    // Ground steering with rudder at taxi speed.
    plane.heading += rollIn * dt * Math.min(0.5, plane.speed * 0.012);
    plane.roll *= Math.max(0, 1 - dt * 5);
  }
  plane.vSpeed = climb;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.y += climb * dt;

  // Fuel burn: idle sip, full-throttle gulp.
  if (game.state === 'flying')
    game.fuel = Math.max(0, game.fuel - dt * (0.16 + plane.throttle * 0.62));

  // Ground contact.
  const ground = Math.max(terrainHeight(plane.x, plane.z), 0) + 3.2;
  if (plane.y <= ground) {
    const sink = -plane.vSpeed;
    const wasAirborne = plane.airborne;
    plane.y = ground;
    if (wasAirborne) {
      const aligned = Math.abs(Math.sin(plane.heading)) < 0.24;
      const onStrip = onRunway(plane.x, plane.z);
      if (sink > 9 || Math.abs(plane.roll) > 0.65) {
        game.hull = 0;
        audio.crash();
        endSortie(false, 'A HARD ARRIVAL',
          'The little plane dug a wing in and slewed to a stop in a shower of dawn-lit dust. The lanterns survive; your pride is in the workshop.');
        return;
      }
      if (sink > 5.2) {
        game.hull -= 26;
        say('Heavy touchdown — the gear groans but holds');
      } else if (sink > 3.2) {
        game.hull -= 9;
        say('Firm arrival. The tower pretends not to notice.');
      } else {
        say(onStrip ? 'Greased it. Butter-smooth.' : 'Soft field landing.');
      }
      audio.touchdown(sink <= 3.2);
      game.landingGrade = !onStrip ? 'Off-strip'
        : sink <= 1.6 && aligned ? 'Silk' : sink <= 3.2 ? 'Smooth'
        : sink <= 5.2 ? 'Firm' : 'Heavy';
      if (onStrip && allObjectivesDone() && plane.speed < 34) {
        game.landed = true;
        endSortie(true, 'HOME FOR BREAKFAST',
          'Wheels kiss runway 36 as the sun clears the east ridge. The tower logs another lantern sortie complete, and the kettle is already on.');
        return;
      }
      if (onStrip && !allObjectivesDone()) {
        // Touch-and-go refuel: stop on the strip to top up.
        say('On the strip — stop to refuel, or throttle up and go again');
      }
    }
    plane.airborne = false; plane.grounded = true;
    plane.vSpeed = 0;
    if (plane.pitch < 0) plane.pitch = 0;
    // Rolling over rough ground shakes the airframe.
    if (!onRunway(plane.x, plane.z) && plane.speed > 17) {
      game.hull -= dt * 7;
      if (game.hull <= 0) {
        audio.crash();
        endSortie(false, 'BOGGED DOWN',
          'A wheel found a rut at speed and the nose went in. The farm tractor will tow her home by noon.');
        return;
      }
    }
    // Refuel while stopped on the runway.
    if (onRunway(plane.x, plane.z) && plane.speed < 2 && game.fuel < 100) {
      game.fuel = Math.min(100, game.fuel + dt * 14);
      if (Math.random() < dt * 0.8) say(`Refuelling… ${Math.round(game.fuel)}%`);
    }
    if (plane.speed < 1.2 && !onRunway(plane.x, plane.z) && !allObjectivesDone()) {
      say('Stopped off-strip. Throttle up and roll, or ESC to abandon.');
    }
    if (plane.speed < 1.2 && onRunway(plane.x, plane.z) && allObjectivesDone() && game.time > 20) {
      game.landed = true;
      endSortie(true, 'HOME FOR BREAKFAST',
        'You roll to a stop by the hangars as the sun clears the east ridge. Sortie complete, kettle on.');
      return;
    }
  }
  if (plane.y > 1500) { plane.y = 1500; plane.pitch = Math.min(plane.pitch, 0); }

  // Crates fall with a parachute drift.
  for (const c of game.crates) {
    c.vy = Math.max(-11, c.vy - 22 * dt);
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
    c.vx *= (1 - dt * 0.55); c.vz *= (1 - dt * 0.55);
    const g = terrainHeight(c.x, c.z) + 2;
    if (c.y <= g && !c.landed) {
      c.y = g; c.landed = true;
      let delivered = false;
      PADS.forEach((pad, i) => {
        if (!game.done[i] && Math.hypot(c.x - pad.x, c.z - pad.z) <= pad.r) {
          game.done[i] = true; delivered = true;
          game.score += 350;
          say(`Lantern crate delivered to ${pad.name} (+350)`);
          audio.delivered();
        }
      });
      if (!delivered) { say('Crate down in the fields — the farmer will fetch it'); audio.missed(); }
      updateObjective();
    }
  }
  game.crates = game.crates.filter(c => !c.landed || game.time - c.t < 6);

  checkObjectives(dt);
  updateWarnings(dt);
}

function checkObjectives(dt) {
  if (game.mission.id === 'rings' && game.progress < RINGS.length) {
    const r = RINGS[game.progress];
    const d = Math.hypot(plane.x - r.x, plane.y - r.y, plane.z - r.z);
    if (d < r.r * 0.92) {
      game.progress++;
      game.score += 250;
      say(game.progress >= RINGS.length
        ? 'Final ring threaded — bring her home to runway 36'
        : `Ring ${game.progress} threaded (+250) — next lantern ahead`);
      audio.ring();
      updateObjective();
    }
  }
  if (game.mission.id === 'patrol') {
    BEACONS.forEach((b, i) => {
      if (!game.done[i] && Math.hypot(plane.x - b.x, plane.z - b.z) < 190
          && Math.abs(plane.y - b.y) < 260) {
        game.done[i] = true;
        game.score += 300;
        say(`${b.name} overflown (+300)${allObjectivesDone() ? ' — head home before the tanks sigh' : ''}`);
        audio.beacon();
        updateObjective();
      }
    });
  }
}

function updateWarnings(dt) {
  const ground = terrainHeight(plane.x, plane.z);
  const agl = plane.y - ground;
  game.warning = ''; game.warningCol = '#ff6a5e';
  if (plane.airborne && plane.speed < 29) {
    game.warning = '⚠ STALL — NOSE DOWN, THROTTLE UP';
    game.stallT -= dt;
    if (game.stallT <= 0) { audio.stallHorn(); game.stallT = 0.85; }
  } else if (plane.airborne && agl < 55 && plane.vSpeed < -6) {
    game.warning = '⚠ SINK RATE — PULL UP';
  } else if (plane.airborne && agl < 38 && !onRunway(plane.x, plane.z)) {
    game.warning = '⚠ TERRAIN';
  } else if (game.fuel <= 0 && plane.airborne) {
    game.warning = '⚠ FUEL EXHAUSTED — GLIDE HOME';
  } else if (game.fuel < 16) {
    game.warning = '⚠ LOW FUEL';
    game.warningCol = '#ffb454';
  } else if (Math.hypot(plane.x, plane.z - 900) > WORLD_R) {
    game.warning = '⚠ TURN BACK — EDGE OF THE VALLEY';
    game.warningCol = '#ffb454';
  }
}

function dropCrate() {
  if (game.mission.id !== 'delivery' || !plane.airborne) return;
  if (game.cratesLeft <= 0) { say('No crates left aboard'); return; }
  game.cratesLeft--;
  game.crates.push({
    x: plane.x, y: plane.y - 4, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: Math.cos(plane.heading) * plane.speed * 0.82,
    vy: plane.vSpeed, landed: false, t: game.time,
  });
  say(`Crate away — ${game.cratesLeft} left aboard`);
  audio.drop();
  updateObjective();
}

// ---- title scenic autopilot ----------------------------------------------
function titleFlight(t) {
  // A slow dawn circuit over the river bend for the title backdrop.
  const a = t * 0.045;
  plane.x = Math.sin(a) * 1050 + 250;
  plane.z = 1900 + Math.cos(a) * 1250;
  plane.y = 330 + Math.sin(t * 0.24) * 36;
  plane.heading = a + Math.PI / 2 + Math.PI;
  plane.roll = -0.34 + Math.sin(t * 0.4) * 0.05;
  plane.pitch = 0.03 + Math.sin(t * 0.31) * 0.02;
  plane.speed = 54; plane.throttle = 0.68; plane.vSpeed = 1.2;
  plane.airborne = true; plane.grounded = false;
}

// ---- screenshot staging ----------------------------------------------------
function stageShot(name) {
  if (name === 'cover') {
    game.state = 'title';
    titleFlight(38);
    plane.x = -330; plane.z = 150; plane.y = 295;
    plane.heading = 0.30; plane.roll = -0.26; plane.pitch = 0.04;
    plane.speed = 56; plane.throttle = 0.7;
  } else if (name === 'rings') {
    startMission(0);
    plane.x = -30; plane.z = 760; plane.y = 158; plane.heading = 0.02;
    plane.pitch = 0.05; plane.roll = -0.16; plane.speed = 58; plane.throttle = 0.74;
    plane.airborne = true; plane.grounded = false;
    game.time = 74; game.score = 0; game.fuel = 88;
    say('Thread the orange lantern ring dead ahead');
  } else if (name === 'approach') {
    startMission(0);
    game.progress = RINGS.length;
    plane.x = 26; plane.z = -620; plane.y = 96; plane.heading = -0.03;
    plane.pitch = -0.06; plane.roll = 0.1; plane.speed = 34; plane.throttle = 0.34;
    plane.airborne = true; plane.grounded = false;
    game.time = 196; game.score = 2000; game.fuel = 41;
    updateObjective();
    say('Final ring threaded — bring her home to runway 36');
  } else if (name === 'delivery') {
    startMission(1);
    game.done = [false, false, false];
    plane.x = -60; plane.z = 860; plane.y = 330; plane.heading = -0.66;
    plane.pitch = -0.03; plane.roll = -0.28; plane.speed = 52; plane.throttle = 0.66;
    plane.airborne = true; plane.grounded = false;
    game.time = 96; game.score = 0; game.fuel = 78; game.cratesLeft = 5;
    game.crates.push({ x: -330, y: 255, z: 1180, vx: -8, vz: 10, vy: -9, landed: false, t: 94 });
    updateObjective();
    say('Crate away — 5 left aboard');
  } else if (name === 'victory') {
    startMission(0);
    game.progress = RINGS.length;
    plane.x = 0; plane.z = 300; plane.y = 4; plane.heading = 0;
    plane.speed = 0; plane.throttle = 0; plane.pitch = 0; plane.roll = 0;
    plane.grounded = true; plane.airborne = false;
    game.time = 188; game.score = 2000; game.fuel = 38; game.hull = 100;
    game.landingGrade = 'Silk';
    endSortie(true, 'HOME FOR BREAKFAST',
      'Wheels kiss runway 36 as the sun clears the east ridge. The tower logs another lantern sortie complete, and the kettle is already on.');
  }
}

// ---- input -----------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code))
    e.preventDefault();
  audio.ensure();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyM') say(audio.toggleMute() ? 'Sound off' : 'Sound on');
  if (game.state === 'title') {
    if (e.code === 'Digit1') startMission(0);
    if (e.code === 'Digit2') startMission(1);
    if (e.code === 'Digit3') startMission(2);
  } else if (game.state === 'flying') {
    if (e.code === 'Space') dropCrate();
    if (e.code === 'KeyP') game.state = 'paused';
    if (e.code === 'Escape') { game.state = 'title'; }
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 0 && n <= 9) plane.throttle = n / 9;
    }
  } else if (game.state === 'paused') {
    if (e.code === 'KeyP' || e.code === 'Enter') game.state = 'flying';
    if (e.code === 'Escape') game.state = 'title';
  } else if (game.state === 'won' || game.state === 'lost') {
    if (e.code === 'Enter') startMission(MISSIONS.indexOf(game.mission));
    if (e.code === 'Escape') game.state = 'title';
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H,
  };
}
canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  mouse.x = p.x; mouse.y = p.y; mouse.active = true;
  if (game.state === 'title') {
    game.hover = -1;
    MISSIONS.forEach((m, i) => {
      const x = 118 + i * 362;
      if (p.x >= x && p.x <= x + 330 && p.y >= 452 && p.y <= 580) game.hover = i;
    });
  }
});
canvas.addEventListener('mousedown', (e) => {
  audio.ensure();
  mouse.down = true;
  if (game.state === 'title' && game.hover >= 0) startMission(game.hover);
});
window.addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  plane.throttle = Math.max(0, Math.min(1, plane.throttle - Math.sign(e.deltaY) * 0.06));
}, { passive: false });
canvas.addEventListener('touchstart', (e) => {
  audio.ensure();
  const p = canvasPos(e.touches[0]);
  mouse.x = p.x; mouse.y = p.y; mouse.active = true;
  if (game.state === 'title') {
    MISSIONS.forEach((m, i) => {
      const x = 118 + i * 362;
      if (p.x >= x && p.x <= x + 330 && p.y >= 452 && p.y <= 580) startMission(i);
    });
  }
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  const p = canvasPos(e.touches[0]);
  mouse.x = p.x; mouse.y = p.y; mouse.active = true;
}, { passive: true });

// ---- main loop ---------------------------------------------------------------
if (SHOT) stageShot(SHOT);

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const t = now / 1000;
  if (SHOT) dt = 0; // staged frames hold still for the camera

  if (game.state === 'title') {
    titleT += dt;
    if (!SHOT) titleFlight(titleT + 20);
    drawWorld(ctx, plane, game, t);
    drawAircraft(ctx, plane, t);
    drawTitle(ctx, game, t);
    audio.update(plane, true);
    return;
  }

  if (game.state === 'flying' && dt > 0) {
    game.time += dt;
    // Sub-step physics for stable ground contact at low frame rates.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < steps && game.state === 'flying'; i++)
      stepPhysics(dt / steps);
    if (game.messageT > 0) game.messageT -= dt;
  }

  drawWorld(ctx, plane, game, t);
  drawAircraft(ctx, plane, t);
  drawCockpit(ctx, plane, game);
  drawHud(ctx, plane, game, currentTarget());
  if (game.state === 'paused') drawPaused(ctx);
  if (game.state === 'won' || game.state === 'lost') drawDebrief(ctx, game);
  audio.update(plane, plane.airborne);
}
requestAnimationFrame(frame);
