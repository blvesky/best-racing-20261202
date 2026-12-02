// Boot and the one loop: input every frame, the race advancing in fixed
// 1/60 s steps, the renderer painting what is there. Screens: title,
// countdown (start lights), race, paused, finished.
//
// ?shot=race|hairpin|start|finish (with &seed=N) stages that scene instead
// of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, LAPS, START_LIGHT_MS, STEP } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { createRace, EVENT_BOOST, EVENT_COLLISION, EVENT_FINISH, EVENT_HAIRPIN, EVENT_LAP } from './physics.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const HIT_STOP = 0.05;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const hud = document.getElementById('hud');
const status = document.getElementById('status');
const track = buildTrack(createRandom(seed));
const race = createRace(track, createRandom(seed + 101));
const renderer = createRenderer(canvas, hud, track, race);
const audio = createAudio();

function readBest() {
  try { return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0; } catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch { /* private window: best lasts this visit only */ }
}

function runShot(name) {
  const staged = stageShot(name, race, track);
  document.getElementById('title-panel').style.display = 'none';
  document.getElementById('pause-panel').style.display = 'none';
  let painted = 0;
  function paint() {
    renderer.draw(race.state, staged.screen, STEP, {
      lights: staged.lights ?? 0,
      green: staged.green ?? false,
      message: staged.message ?? '',
      collision: false,
      snap: painted === 0,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  // Show the right panels for the staged screen.
  if (staged.screen === 'finished') showResults();
  if (staged.screen === 'countdown') document.getElementById('title-panel').style.display = 'none';
  requestAnimationFrame(paint);
}

function showResults() {
  const player = race.cars[0];
  const panel = document.getElementById('results-panel');
  const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  set('res-pos', `P${player.position} / 8`);
  set('res-time', `TOTAL  ${player.totalTime.toFixed(2)}s`);
  set('res-best', `BEST LAP  ${player.bestLap ? player.bestLap.toFixed(2) : '--.--'}s`);
  set('res-laps', player.lapTimes.map((t, i) => `LAP ${i + 1}   ${t.toFixed(2)}s`).join('  ·  '));
  panel.style.display = 'block';
}

function runGame() {
  const input = createInput(canvas);
  let screen = 'title';
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lightStep = 0;
  let lightTimer = 0;
  let hitStop = 0;
  let flash = 0;
  let message = '';
  let messageUntil = 0;

  function announce(text) { status.textContent = text; }
  function setMessage(text, seconds = 2.2) {
    message = text;
    messageUntil = performance.now() + seconds * 1000;
  }
  function showPanel(id, show) {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? 'block' : 'none';
  }

  function startCountdown() {
    race.reset();
    race.state.running = false;
    lightStep = 0;
    lightTimer = 0;
    screen = 'countdown';
    showPanel('title-panel', false);
    showPanel('results-panel', false);
    showPanel('pause-panel', false);
    announce('Lights out soon. Hold throttle.');
  }

  function endRace() {
    screen = 'finished';
    const player = race.cars[0];
    if (!best || player.totalTime < best) {
      best = player.totalTime;
      saveBest(best);
    }
    showResults();
    audio.finishChime();
    announce(`Finished P${player.position}. Total ${player.totalTime.toFixed(1)} seconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      setMessage(muted ? 'SOUND OFF' : 'SOUND ON', 1.2);
    }
    if (actions & ACTION_RESTART && (screen === 'race' || screen === 'finished' || screen === 'paused')) {
      startCountdown();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === 'title' || screen === 'finished') startCountdown();
      else if (screen === 'paused') { screen = 'race'; showPanel('pause-panel', false); }
    }
    if (actions & ACTION_PAUSE) {
      if (screen === 'race') { screen = 'paused'; showPanel('pause-panel', true); announce('Paused.'); }
      else if (screen === 'paused') { screen = 'race'; showPanel('pause-panel', false); }
    }
  }

  function stepRace(dt) {
    const events = race.step(dt, input.drive());
    if (events & EVENT_COLLISION) {
      hitStop = HIT_STOP;
      flash = 0.55;
    }
    if (events & EVENT_LAP) setMessage(`LAP ${race.cars[0].lap} / ${LAPS}`);
    if (events & EVENT_BOOST) setMessage('BOOST!');
    if (events & EVENT_HAIRPIN) setMessage('CLEAN HAIRPIN — EXIT SPEED +');
    if (events & EVENT_FINISH) endRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (hitStop > 0) {
      hitStop -= realDt;
    } else if (screen === 'countdown') {
      lightTimer += realDt;
      const step = Math.floor(lightTimer / (START_LIGHT_MS / 1000));
      if (step !== lightStep) {
        lightStep = step;
        if (lightStep >= 1 && lightStep <= 3) audio.lightBeep(false);
        if (lightStep >= 4) {
          race.state.running = true;
          screen = 'race';
          audio.lightBeep(true);
          setMessage('GO!', 1.4);
          announce('Go!');
        }
      }
    } else if (screen === 'race') {
      accumulator += realDt;
      while (accumulator >= STEP && screen === 'race') {
        stepRace(STEP);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    if (flash > 0) flash = Math.max(0, flash - realDt * 2.2);
    const flashEl = document.getElementById('flash');
    if (flashEl) flashEl.style.opacity = String(flash);
    const player = race.cars[0];
    audio.update(player.speed, 61, player.drifting, screen === 'race');
    renderer.draw(race.state, screen, realDt, {
      lights: screen === 'countdown' ? Math.min(3, lightStep) : (screen === 'race' ? 0 : 0),
      green: screen === 'race' && race.state.time < 0.4,
      message: performance.now() < messageUntil ? message : (player.slipstream ? 'SLIPSTREAM' : ''),
      collision: hitStop > 0,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'race') {
      screen = 'paused';
      showPanel('pause-panel', true);
    }
  });
  announce('Ember Ridge. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
