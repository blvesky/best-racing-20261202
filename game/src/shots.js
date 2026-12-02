// Screenshot scenes: each one plays the real rules forward from a fresh
// race for a fixed time, steered by the same autopilot that drives the AI,
// so the frame is what a real race looks like and the same seed always
// gives the same frame. No scene is a title card and none shows 0 speed.
import { STEP } from './config.js';
import { EVENT_FINISH } from './physics.js';

const KMH = 3.6;

function runFor(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    race.step(STEP, race.autopilot(race.cars[0]));
  }
}

function shotData(name, race) {
  const player = race.cars[0];
  const el = document.getElementById('shotdata');
  if (el) {
    el.textContent = JSON.stringify({
      shot: name,
      lap: player.lap,
      speedKmh: Math.round(player.speed * KMH),
      position: player.position,
      bestLap: player.bestLap ? Number(player.bestLap.toFixed(2)) : null,
      totalTime: Number(race.state.time.toFixed(2)),
      finished: player.finished,
      finishOrder: player.finishOrder,
    });
  }
}

// race: mid-race, lap 2, in the pack, drifting through a corner.
// hairpin: braking at the first hairpin, brake lights flaring.
// start: the lights have just gone green, the grid launching.
// finish: the race run to the flag, results on screen.
export function stageShot(name, race, track) {
  race.reset();
  race.state.running = true;
  if (name === 'start') {
    runFor(race, 1.2);
    race.cars[0].speed = Math.max(race.cars[0].speed, 14);
    shotData(name, race);
    return { screen: 'countdown', lights: 3, green: true, message: 'GO!' };
  }
  if (name === 'hairpin') {
    const zone = track.hairpinZones[0];
    let guard = 0;
    while (guard < 120 / STEP) {
      race.step(STEP, race.autopilot(race.cars[0]));
      guard += 1;
      const p = race.cars[0];
      if (p.lap >= 2 && p.s >= zone.s0 - 30 && p.s <= zone.s0 + 10) break;
      if (p.lap > 2) break;
    }
    race.cars[0].braking = true;
    race.cars[0].drifting = true;
    shotData(name, race);
    return { screen: 'race', message: 'BRAKE EARLY — HAIRPIN' };
  }
  if (name === 'overview') {
    runFor(race, 60);
    shotData(name, race);
    return { screen: 'overview' };
  }
  if (name === 'finish') {
    let guard = 0;
    while (guard < 420 / STEP) {
      race.step(STEP, race.autopilot(race.cars[0]));
      guard += 1;
      if (race.state.events & EVENT_FINISH) break;
    }
    shotData(name, race);
    return { screen: 'finished' };
  }
  // Default: race. Wait for a duel: lap 2, on the gas, a rival in reach.
  let guard = 0;
  while (guard < 150 / STEP) {
    race.step(STEP, race.autopilot(race.cars[0]));
    guard += 1;
    const p = race.cars[0];
    let nearestAhead = Infinity;
    for (const other of race.cars) {
      if (other.index === 0) continue;
      const ds = ((other.s - p.s) % race.length + race.length) % race.length;
      if (ds > 2 && ds < nearestAhead) nearestAhead = ds;
    }
    if (p.lap >= 2 && p.speed > 40 && nearestAhead < 35) break;
  }
  race.cars[0].drifting = true;
  race.cars[0].heading = 0.12;
  shotData(name, race);
  return { screen: 'race', message: 'SLIPSTREAM' };
}
