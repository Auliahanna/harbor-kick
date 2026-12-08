/* Harbor Kick — top-down street soccer, vanilla canvas, no libraries.
   Blue (Harbor Blues, you) attacks right; red (Crimson Rovers, AI) attacks left.
   90-second match, 5 v 5, stamina sprinting, passing, shooting, goal
   celebrations and a full-time screen. Scenes via ?scene=title|play|goal|end. */

'use strict';

var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d');

var PITCH = { x0: 40, y0: 30, x1: 920, y1: 530, cx: 480, cy: 280 };
var GOAL_HALF = 58;          // half height of the goal mouth
var MATCH_SECONDS = 90;
var BALL_R = 8;

var BLUE = '#2f7fe0';
var BLUE_DARK = '#1d5cb0';
var RED = '#d83a2c';
var RED_DARK = '#a02418';

/* ---------- small helpers ---------- */

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function dist(ax, ay, bx, by) {
  var dx = ax - bx, dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- game state ---------- */

var phase = 'title';           // title | playing | goal | fulltime
var frozenScene = false;       // true when a ?scene= shot is staged: no updates
var scoreBlue = 0;
var scoreRed = 0;
var timeLeft = MATCH_SECONDS;
var goalTimer = 0;
var goalScorer = 'blue';
var crowdEnergy = 0;
var elapsed = 0;

var ball = { x: 480, y: 280, vx: 0, vy: 0, z: 0, vz: 0, trail: [] };
var players = [];
var controlled = 3;            // index into players[] (a blue forward)
var particles = [];
var crowd = [];
var keys = {};

function makePlayer(team, role, num, hx, hy) {
  return {
    team: team, role: role, num: num,
    x: hx, y: hy, hx: hx, hy: hy,
    vx: 0, vy: 0,
    stamina: 100,
    speed: role === 'GK' ? 2.5 : 2.7,
    kickCd: 0
  };
}

function buildSquads() {
  players = [
    makePlayer('blue', 'GK', 1, 72, 280),
    makePlayer('blue', 'DF', 2, 250, 165),
    makePlayer('blue', 'DF', 3, 250, 395),
    makePlayer('blue', 'FW', 9, 430, 215),
    makePlayer('blue', 'FW', 10, 430, 345),
    makePlayer('red', 'GK', 1, 888, 280),
    makePlayer('red', 'DF', 4, 710, 165),
    makePlayer('red', 'DF', 5, 710, 395),
    makePlayer('red', 'FW', 7, 530, 215),
    makePlayer('red', 'FW', 11, 530, 345)
  ];
}

function buildCrowd() {
  var rng = mulberry32(20261207);
  var palette = ['#ffd23e', '#ff8d7d', '#7db8ff', '#ffffff', '#ff9ecf', '#9be27a'];
  crowd = [];
  var i, x, y, zone;
  for (i = 0; i < 260; i++) {
    zone = Math.floor(rng() * 4);
    if (zone === 0) { x = 8 + rng() * 944; y = 4 + rng() * 20; }
    else if (zone === 1) { x = 8 + rng() * 944; y = 536 + rng() * 20; }
    else if (zone === 2) { x = 4 + rng() * 26; y = 30 + rng() * 500; }
    else { x = 930 + rng() * 26; y = 30 + rng() * 500; }
    crowd.push({ x: x, y: y, c: palette[Math.floor(rng() * palette.length)], p: rng() * 6.28 });
  }
}

function resetPositions() {
  var i, p;
  for (i = 0; i < players.length; i++) {
    p = players[i];
    p.x = p.hx; p.y = p.hy; p.vx = 0; p.vy = 0;
    p.stamina = 100; p.kickCd = 0;
  }
  ball.x = PITCH.cx; ball.y = PITCH.cy;
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0; ball.trail = [];
  particles = [];
}

function kickoff() {
  resetPositions();
  controlled = 3;
  phase = 'playing';
  hideOverlays();
}

function startMatch() {
  scoreBlue = 0; scoreRed = 0;
  timeLeft = MATCH_SECONDS;
  crowdEnergy = 0;
  kickoff();
  whistle(660, 0.35);
}

function restartMatch() { startMatch(); }

/* ---------- overlays / scoreboard ---------- */

function $(id) { return document.getElementById(id); }

function hideOverlays() {
  $('title-screen').classList.add('hidden');
  $('goal-banner').classList.add('hidden');
  $('fulltime-screen').classList.add('hidden');
}

function showTitle() {
  hideOverlays();
  $('title-screen').classList.remove('hidden');
}

function showGoalBanner(team) {
  var sub = $('goal-sub');
  if (team === 'blue') {
    $('goal-text').textContent = 'GOAL!';
    sub.textContent = 'Harbor Blues score — the crowd goes wild';
  } else {
    $('goal-text').textContent = 'GOAL!';
    sub.textContent = 'Crimson Rovers score';
  }
  $('goal-banner').classList.remove('hidden');
}

function showFullTime() {
  $('final-score').textContent =
    'Harbor Blues ' + scoreBlue + ' — ' + scoreRed + ' Crimson Rovers';
  var line = $('result-line');
  if (scoreBlue > scoreRed) line.textContent = 'Harbor Blues win the harbor derby!';
  else if (scoreRed > scoreBlue) line.textContent = 'Crimson Rovers take the derby. Rematch?';
  else line.textContent = 'It ends level — honours shared under the lights.';
  $('fulltime-screen').classList.remove('hidden');
}

function syncScoreboard() {
  $('score-blue').textContent = String(scoreBlue);
  $('score-red').textContent = String(scoreRed);
  var t = Math.max(0, Math.ceil(timeLeft));
  var mm = Math.floor(t / 60);
  var ss = t % 60;
  $('clock').textContent = (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
}

/* ---------- sound (synthesised, no files) ---------- */

var audioCtx = null;
function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { audioCtx = null; }
}
function whistle(freq, dur) {
  if (!audioCtx) return;
  try {
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.06, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* sound is decoration; never break the game */ }
}

/* ---------- input ---------- */

var KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right'
};

window.addEventListener('keydown', function (e) {
  ensureAudio();
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'Space') { keys.shoot = true; e.preventDefault(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.sprint = true;
  if (e.code === 'KeyR') restartMatch();
  if (e.code === 'Enter' && phase === 'title') startMatch();
});
window.addEventListener('keyup', function (e) {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
  if (e.code === 'Space') keys.shoot = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.sprint = false;
});

canvas.addEventListener('mousedown', function (e) {
  ensureAudio();
  if (phase !== 'playing') return;
  var rect = canvas.getBoundingClientRect();
  var mx = (e.clientX - rect.left) * (canvas.width / rect.width);
  var my = (e.clientY - rect.top) * (canvas.height / rect.height);
  passToward(mx, my);
});

$('start-btn').addEventListener('click', function () { ensureAudio(); startMatch(); });
$('again-btn').addEventListener('click', function () { ensureAudio(); restartMatch(); });

/* ---------- actions: shoot, pass, switch ---------- */

function nearestBlueTo(x, y) {
  var best = 0, bestD = Infinity, i, d;
  for (i = 0; i < 5; i++) {
    d = dist(players[i].x, players[i].y, x, y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function nearestBlueDist(x, y) {
  var best = Infinity, i, d;
  for (i = 0; i < 5; i++) {
    d = dist(players[i].x, players[i].y, x, y);
    if (d < best) best = d;
  }
  return best;
}

function shootBall(p) {
  if (p.kickCd > 0) return;
  var d = dist(p.x, p.y, ball.x, ball.y);
  if (d > 34) return;
  var gx = 920, gy = PITCH.cy + clamp(p.y - PITCH.cy, -42, 42) * 0.5;
  var dx = gx - ball.x, dy = gy - ball.y;
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var power = 15;
  ball.vx = (dx / len) * power;
  ball.vy = (dy / len) * power;
  ball.vz = 150;               // the shot rises off the turf
  p.kickCd = 0.45;
  p.stamina = Math.max(0, p.stamina - 6);
}

function passToward(mx, my) {
  var p = players[controlled];
  var d = dist(p.x, p.y, ball.x, ball.y);
  controlled = nearestBlueTo(mx, my);
  if (d > 36) return;          // only pass when the controlled player has it
  var dx = mx - ball.x, dy = my - ball.y;
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var power = clamp(len / 28, 4, 11);
  ball.vx = (dx / len) * power;
  ball.vy = (dy / len) * power;
  ball.vz = 70;
  p.kickCd = 0.3;
}

/* ---------- AI ---------- */

function moveToward(p, tx, ty, dt, sprint) {
  var dx = tx - p.x, dy = ty - p.y;
  var d = Math.sqrt(dx * dx + dy * dy);
  if (d < 4) { p.vx *= 0.7; p.vy *= 0.7; return; }
  var wantSprint = !!sprint && p.stamina > 0;
  var speed = p.speed * 60 * dt;
  if (wantSprint) {
    speed *= 1.5;
    p.stamina = Math.max(0, p.stamina - 26 * dt);
  } else {
    p.stamina = Math.min(100, p.stamina + 14 * dt);
  }
  if (p.stamina < 15) speed *= 0.8;
  var step = Math.min(d, speed);
  p.vx = (dx / d) * step / Math.max(dt, 0.001);
  p.vy = (dy / d) * step / Math.max(dt, 0.001);
  p.x += (dx / d) * step;
  p.y += (dy / d) * step;
  p.x = clamp(p.x, 24, 936);
  p.y = clamp(p.y, 18, 542);
}

function ballOwner() {
  var i, best = -1, bestD = 30;
  for (i = 0; i < players.length; i++) {
    var d = dist(players[i].x, players[i].y, ball.x, ball.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function aiMove(p, dt) {
  var owner = ballOwner();
  var redHas = owner >= 5;
  var blueHas = owner >= 0 && owner < 5;
  var shiftX = (ball.x - PITCH.cx) * 0.25;
  var shiftY = (ball.y - PITCH.cy) * 0.2;

  if (p.team === 'red') {
    if (p.role === 'GK') {
      var gy = clamp(ball.y, 205, 355);
      var gx = 888;
      if (ball.x > 780) gx = 860;
      moveToward(p, gx, gy, dt, false);
      return;
    }
    // nearest red chases; the chaser with the ball drives at the blue goal
    var chase = true, i;
    for (i = 5; i < 10; i++) {
      if (i !== players.indexOf(p) && dist(players[i].x, players[i].y, ball.x, ball.y) <
          dist(p.x, p.y, ball.x, ball.y)) { chase = false; break; }
    }
    if (owner === players.indexOf(p)) {
      // red has the ball: under pressure, lay it off to the forward in space
      var presser = -1, pressD = 46, k;
      for (k = 0; k < 5; k++) {
        var pd = dist(players[k].x, players[k].y, ball.x, ball.y);
        if (pd < pressD) { pressD = pd; presser = k; }
      }
      var dg = dist(ball.x, ball.y, 40, PITCH.cy);
      if (presser >= 0 && dg > 300) {
        var target = players[8], alt = players[9];
        var spaceT = nearestBlueDist(target.x, target.y);
        var spaceA = nearestBlueDist(alt.x, alt.y);
        var mate = spaceT > spaceA ? target : alt;
        var mdx = mate.x - ball.x, mdy = mate.y - ball.y;
        var ml = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
        ball.vx = (mdx / ml) * 9; ball.vy = (mdy / ml) * 9; ball.vz = 70;
        p.kickCd = 0.4;
      } else if (dg < 280) {
        // in range: shoot at the blue goal
        var gdx = 40 - ball.x, gdy = PITCH.cy - ball.y;
        var gl = Math.sqrt(gdx * gdx + gdy * gdy) || 1;
        ball.vx = (gdx / gl) * 13; ball.vy = (gdy / gl) * 13; ball.vz = 130;
        p.kickCd = 0.5;
      } else {
        moveToward(p, 120, PITCH.cy + (ball.y - PITCH.cy) * 0.4, dt, true);
      }
      return;
    }
    if (chase) {
      moveToward(p, ball.x, ball.y, dt, true);
    } else {
      moveToward(p, p.hx + shiftX, p.hy + shiftY, dt, false);
    }
    return;
  }

  // blue teammates (not the controlled player)
  if (players.indexOf(p) === controlled) return;
  if (p.role === 'GK') {
    // hold the line, but rush a loose ball rolling at the goal
    if (ball.x < 170 && Math.abs(ball.vx) < 4) {
      moveToward(p, ball.x + 26, ball.y, dt, true);
      return;
    }
    var bgy = clamp(ball.y, 205, 355);
    var bgx = 72;
    if (ball.x < 180) bgx = 100;
    moveToward(p, bgx, bgy, dt, false);
    return;
  }
  if (redHas) {
    // nearest blue presses the ball carrier
    var press = true, j;
    for (j = 0; j < 5; j++) {
      if (players[j].role !== 'GK' && j !== players.indexOf(p) &&
          dist(players[j].x, players[j].y, ball.x, ball.y) <
          dist(p.x, p.y, ball.x, ball.y)) { press = false; break; }
    }
    if (press) moveToward(p, ball.x, ball.y, dt, true);
    else moveToward(p, p.hx + shiftX, p.hy + shiftY, dt, false);
  } else if (blueHas) {
    // support run: push upfield into space
    moveToward(p, p.hx + 90 + shiftX, p.hy + shiftY, dt, false);
  } else {
    moveToward(p, p.hx + shiftX, p.hy + shiftY, dt, false);
  }
}

/* ---------- ball physics ---------- */

function updateBall(dt) {
  ball.x += ball.vx * 60 * dt;
  ball.y += ball.vy * 60 * dt;
  ball.vx *= Math.pow(0.4, dt);   // turf friction
  ball.vy *= Math.pow(0.4, dt);
  if (Math.abs(ball.vx) < 0.05) ball.vx = 0;
  if (Math.abs(ball.vy) < 0.05) ball.vy = 0;

  // the ball's hop: rises, then falls back to the turf
  ball.vz -= 520 * dt;
  ball.z += ball.vz * dt;
  if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }

  // trail for fast balls
  ball.trail.unshift({ x: ball.x, y: ball.y });
  if (ball.trail.length > 8) ball.trail.pop();

  // top and bottom touchlines bounce
  if (ball.y < PITCH.y0 + BALL_R) { ball.y = PITCH.y0 + BALL_R; ball.vy = Math.abs(ball.vy) * 0.6; }
  if (ball.y > PITCH.y1 - BALL_R) { ball.y = PITCH.y1 - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.6; }

  // goal mouths: crossing the line inside the mouth is a goal
  var inMouth = Math.abs(ball.y - PITCH.cy) < GOAL_HALF;
  if (ball.x < PITCH.x0 - 14 && inMouth) { onGoal('red'); return; }
  if (ball.x > PITCH.x1 + 14 && inMouth) { onGoal('blue'); return; }

  // elsewhere the end lines bounce
  if (ball.x < PITCH.x0 + BALL_R) { ball.x = PITCH.x0 + BALL_R; ball.vx = Math.abs(ball.vx) * 0.6; }
  if (ball.x > PITCH.x1 - BALL_R) { ball.x = PITCH.x1 - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.6; }
}

function dribbleAndCollide() {
  var i, p, d, nx, ny;
  for (i = 0; i < players.length; i++) {
    p = players[i];
    d = dist(p.x, p.y, ball.x, ball.y);
    if (d < 24 && d > 0.01) {
      nx = (ball.x - p.x) / d; ny = (ball.y - p.y) / d;
      // the ball rides with the player carrying it
      ball.x = p.x + nx * 24;
      ball.y = p.y + ny * 24;
      ball.vx = p.vx * 0.9 + nx * 1.5;
      ball.vy = p.vy * 0.9 + ny * 1.5;
    }
  }
}

/* ---------- goals, clock, particles ---------- */

function onGoal(team) {
  if (phase !== 'playing') return;
  goalScorer = team;
  if (team === 'blue') scoreBlue++; else scoreRed++;
  phase = 'goal';
  goalTimer = 2.6;
  crowdEnergy = 1;
  burstConfetti(team === 'blue' ? 920 : 40, PITCH.cy);
  showGoalBanner(team);
  syncScoreboard();
  whistle(880, 0.25);
  setTimeout(function () { whistle(880, 0.25); }, 300);
}

function burstConfetti(x, y) {
  var rng = mulberry32(1234 + scoreBlue * 17 + scoreRed * 31);
  var palette = ['#ffd23e', '#ff8d7d', '#7db8ff', '#ffffff', '#ff9ecf', '#9be27a'];
  var i;
  for (i = 0; i < 130; i++) {
    particles.push({
      x: x, y: y,
      vx: (rng() - 0.5) * 420, vy: -rng() * 380 - 40,
      life: 1.4 + rng() * 0.8,
      c: palette[Math.floor(rng() * palette.length)],
      s: 3 + rng() * 4
    });
  }
}

function updateParticles(dt) {
  var i, pt;
  for (i = particles.length - 1; i >= 0; i--) {
    pt = particles[i];
    pt.vy += 500 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0 || pt.y > 560) particles.splice(i, 1);
  }
  crowdEnergy = Math.max(0, crowdEnergy - dt * 0.35);
}

/* ---------- main update ---------- */

function update(dt) {
  elapsed += dt;
  var i, p;

  for (i = 0; i < players.length; i++) {
    if (players[i].kickCd > 0) players[i].kickCd -= dt;
  }

  if (phase === 'playing') {
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      phase = 'fulltime';
      showFullTime();
      whistle(520, 0.6);
      syncScoreboard();
      return;
    }

    // controlled blue player
    p = players[controlled];
    var mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    var my = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (mx !== 0 || my !== 0) {
      var len = Math.sqrt(mx * mx + my * my);
      var sprint = !!keys.sprint && p.stamina > 0;
      var sp = p.speed * 60 * dt * (sprint ? 1.5 : 1);
      if (sprint) p.stamina = Math.max(0, p.stamina - 26 * dt);
      else p.stamina = Math.min(100, p.stamina + 14 * dt);
      if (p.stamina < 15) sp *= 0.8;
      p.vx = (mx / len) * sp / Math.max(dt, 0.001);
      p.vy = (my / len) * sp / Math.max(dt, 0.001);
      p.x = clamp(p.x + (mx / len) * sp, 24, 936);
      p.y = clamp(p.y + (my / len) * sp, 18, 542);
    } else {
      p.vx *= 0.7; p.vy *= 0.7;
      p.stamina = Math.min(100, p.stamina + 14 * dt);
    }
    if (keys.shoot) shootBall(p);

    // auto-switch control to the blue player nearest the ball when it changes feet
    var owner = ballOwner();
    if (owner >= 0 && owner < 5 && owner !== controlled) {
      var od = dist(players[owner].x, players[owner].y, ball.x, ball.y);
      var cd = dist(p.x, p.y, ball.x, ball.y);
      if (od < cd - 30) controlled = owner;
    }

    for (i = 0; i < players.length; i++) {
      if (i !== controlled) aiMove(players[i], dt);
    }

    dribbleAndCollide();
    updateBall(dt);
    if (phase !== 'playing') { syncScoreboard(); return; }
  } else if (phase === 'goal') {
    goalTimer -= dt;
    updateBall(dt);
    if (goalTimer <= 0) {
      hideOverlays();
      if (timeLeft <= 0) {
        phase = 'fulltime';
        showFullTime();
        whistle(520, 0.6);
      } else {
        kickoff();
        whistle(660, 0.3);
      }
    }
  }

  updateParticles(dt);
  syncScoreboard();
}

/* ---------- drawing ---------- */

function drawPitch() {
  // stands
  ctx.fillStyle = '#101c2e';
  ctx.fillRect(0, 0, 960, 560);
  // crowd dots around the edge
  var i, c, jump;
  for (i = 0; i < crowd.length; i++) {
    c = crowd[i];
    jump = crowdEnergy > 0 ? Math.abs(Math.sin(elapsed * 18 + c.p)) * crowdEnergy * 7 : 0;
    ctx.fillStyle = c.c;
    ctx.fillRect(c.x - 2, c.y - 2 - jump, 4, 4);
  }
  // turf with mowing stripes
  var stripe;
  for (i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f8a45' : '#1a7a3c';
    stripe = PITCH.x0 + (i * (PITCH.x1 - PITCH.x0)) / 8;
    ctx.fillRect(stripe, PITCH.y0, (PITCH.x1 - PITCH.x0) / 8 + 1, PITCH.y1 - PITCH.y0);
  }
  // boundary and markings
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x0, PITCH.y0, PITCH.x1 - PITCH.x0, PITCH.y1 - PITCH.y0);
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.y0);
  ctx.lineTo(PITCH.cx, PITCH.y1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 70, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 4, 0, Math.PI * 2);
  ctx.fill();
  // penalty boxes
  ctx.strokeRect(PITCH.x0, PITCH.cy - 110, 110, 220);
  ctx.strokeRect(PITCH.x1 - 110, PITCH.cy - 110, 110, 220);
  ctx.strokeRect(PITCH.x0, PITCH.cy - 55, 42, 110);
  ctx.strokeRect(PITCH.x1 - 42, PITCH.cy - 55, 42, 110);
  // corner arcs
  ctx.beginPath(); ctx.arc(PITCH.x0, PITCH.y0, 14, 0, Math.PI / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(PITCH.x1, PITCH.y0, 14, Math.PI / 2, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(PITCH.x0, PITCH.y1, 14, Math.PI * 1.5, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(PITCH.x1, PITCH.y1, 14, Math.PI, Math.PI * 1.5); ctx.stroke();
  // goals (nets behind the lines)
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(PITCH.x0 - 18, PITCH.cy - GOAL_HALF, 18, GOAL_HALF * 2);
  ctx.fillRect(PITCH.x1, PITCH.cy - GOAL_HALF, 18, GOAL_HALF * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(PITCH.x0 - 18, PITCH.cy - GOAL_HALF, 18, GOAL_HALF * 2);
  ctx.strokeRect(PITCH.x1, PITCH.cy - GOAL_HALF, 18, GOAL_HALF * 2);
  // netting
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  var gy;
  for (gy = PITCH.cy - GOAL_HALF + 12; gy < PITCH.cy + GOAL_HALF; gy += 12) {
    ctx.beginPath(); ctx.moveTo(PITCH.x0 - 18, gy); ctx.lineTo(PITCH.x0, gy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(PITCH.x1, gy); ctx.lineTo(PITCH.x1 + 18, gy); ctx.stroke();
  }
}

function drawPlayer(p, index) {
  var base = p.team === 'blue' ? BLUE : RED;
  var dark = p.team === 'blue' ? BLUE_DARK : RED_DARK;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + 9, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  // kit circle
  ctx.fillStyle = base;
  ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = dark;
  ctx.stroke();
  // number
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
  // controlled marker: white ring + stamina bar
  if (index === controlled && p.team === 'blue') {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(p.x - 16, p.y - 30, 32, 5);
    ctx.fillStyle = p.stamina > 30 ? '#ffd23e' : '#ff5a3c';
    ctx.fillRect(p.x - 15, p.y - 29, 30 * (p.stamina / 100), 3);
  }
}

function drawBall() {
  var i, t, a;
  // motion trail
  for (i = ball.trail.length - 1; i >= 0; i--) {
    t = ball.trail[i];
    a = 0.20 * (1 - i / ball.trail.length);
    ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(t.x, t.y, BALL_R - 2, 0, Math.PI * 2); ctx.fill();
  }
  // shadow on the turf, ball drawn above it by its hop height
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(ball.x, ball.y + 3, 8, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  var by = ball.y - ball.z;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ball.x, by, BALL_R, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#222222';
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath(); ctx.arc(ball.x - 2.5, by - 1.5, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x + 3, by + 2.5, 1.8, 0, Math.PI * 2); ctx.fill();
}

function drawParticles() {
  var i, pt;
  for (i = 0; i < particles.length; i++) {
    pt = particles[i];
    ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.fillStyle = pt.c;
    ctx.fillRect(pt.x, pt.y, pt.s, pt.s);
  }
  ctx.globalAlpha = 1;
}

function draw() {
  ctx.clearRect(0, 0, 960, 560);
  drawPitch();
  var i;
  for (i = 0; i < players.length; i++) drawPlayer(players[i], i);
  drawBall();
  drawParticles();
}

/* ---------- deterministic scenes for screenshots ---------- */

function stageScene(name) {
  frozenScene = true;
  buildSquads();
  buildCrowd();
  resetPositions();
  if (name === 'title') {
    phase = 'title';
    timeLeft = MATCH_SECONDS;
    scoreBlue = 0; scoreRed = 0;
    showTitle();
  } else if (name === 'play') {
    phase = 'playing';
    timeLeft = 47;
    scoreBlue = 0; scoreRed = 0;
    // Blues building an attack on the Rovers' box
    players[3].x = 610; players[3].y = 300;   // blue forward on the ball
    players[4].x = 640; players[4].y = 380;
    players[1].x = 420; players[1].y = 200;
    players[2].x = 380; players[2].y = 420;
    players[6].x = 690; players[6].y = 315;   // red defender closing in
    players[7].x = 700; players[7].y = 410;
    players[8].x = 560; players[8].y = 240;
    players[9].x = 600; players[9].y = 350;
    players[5].x = 888; players[5].y = 305;   // red keeper set
    ball.x = 636; ball.y = 302; ball.vx = 2.5; ball.vy = 0.5;
    controlled = 3;
    hideOverlays();
  } else if (name === 'goal') {
    phase = 'goal';
    timeLeft = 58;
    scoreBlue = 1; scoreRed = 0;
    // the ball is in the Rovers' net, Blues wheeling away
    ball.x = 912; ball.y = 286; ball.vx = 0; ball.vy = 0;
    players[3].x = 830; players[3].y = 250;
    players[4].x = 800; players[4].y = 330;
    players[5].x = 880; players[5].y = 330;
    crowdEnergy = 1;
    burstConfetti(920, PITCH.cy);
    showGoalBanner('blue');
  } else if (name === 'end') {
    phase = 'fulltime';
    timeLeft = 0;
    scoreBlue = 2; scoreRed = 1;
    showFullTime();
  }
  syncScoreboard();
}

/* ---------- boot ---------- */

function frame(now) {
  requestAnimationFrame(frame);
  var dt = Math.min(0.05, (now - (frame.last || now)) / 1000 || 0.016);
  frame.last = now;
  if (!frozenScene) update(dt);
  draw();
}

(function boot() {
  buildSquads();
  buildCrowd();
  resetPositions();
  var scene = null;
  try {
    scene = new URLSearchParams(window.location.search).get('scene');
  } catch (e) { scene = null; }
  if (scene === 'title' || scene === 'play' || scene === 'goal' || scene === 'end') {
    stageScene(scene);
  } else {
    phase = 'title';
    showTitle();
  }
  syncScoreboard();
  requestAnimationFrame(frame);
})();
