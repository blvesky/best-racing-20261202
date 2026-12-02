// Race rules, no drawing and no browser in it: the cars in track space
// (arc length s, lateral offset lat), lap and position logic, boost strips,
// slipstream, hairpin discipline, collisions and the autopilot that drives
// every AI car — and the player's car in the screenshot scenes.
import { CAR_DEFS, LAPS, STEP, TRACK_HALF_WIDTH } from './config.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_COLLISION = 4;
export const EVENT_BOOST = 8;
export const EVENT_HAIRPIN = 16;

const KMH = 3.6;

function wrapDelta(ds, length) {
  let d = ds % length;
  if (d > length / 2) d -= length;
  if (d < -length / 2) d += length;
  return d;
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

export function createRace(track, random) {
  const length = track.length;
  const cars = CAR_DEFS.map((def, i) => ({
    def, index: i, s: 0, lat: 0, speed: 0, heading: 0,
    lap: 1, lapStart: 0, lapTimes: [], bestLap: 0, totalTime: 0,
    finished: false, finishOrder: 0, position: i + 1,
    offTrack: false, drifting: false, braking: false, boosting: false,
    boostTimer: 0, slipstream: false, shake: 0,
    reaction: 0.15 + random() * 0.45, phase: random() * Math.PI * 2,
    hairpin: null, hairpinMax: 0, prevS: 0,
  }));
  const state = { cars, time: 0, running: false, finishCount: 0, events: 0, lastPlayerHit: -10 };

  function reset() {
    state.time = 0;
    state.running = false;
    state.finishCount = 0;
    state.events = 0;
    state.lastPlayerHit = -10;
    cars.forEach((car, i) => {
      // Grid: the player (car 0) starts last, P8, and has to fight forward.
      const slot = 7 - i;
      car.s = -8 - Math.floor(slot / 2) * 8;
      car.lat = slot % 2 === 0 ? -3 : 3;
      car.speed = 0; car.heading = 0; car.lap = 1; car.lapStart = 0;
      car.lapTimes = []; car.bestLap = 0; car.totalTime = 0;
      car.finished = false; car.finishOrder = 0; car.position = i + 1;
      car.offTrack = false; car.drifting = false; car.braking = false;
      car.boosting = false; car.boostTimer = 0; car.slipstream = false;
      car.hairpin = null; car.hairpinMax = 0; car.prevS = car.s;
    });
    rankCars();
  }

  function progressOf(car) {
    return car.finished ? 1e9 + (100 - car.finishOrder) : (car.lap - 1) * length + car.s;
  }

  function rankCars() {
    // Equal progress (the grid rows) ranks the later car ahead, so the
    // player, sharing the back row, starts P8, not P7 on a tie.
    const order = [...cars].sort((a, b) => progressOf(b) - progressOf(a) || b.index - a.index);
    order.forEach((car, i) => { car.position = i + 1; });
    return order;
  }

  function hairpinAt(s) {
    for (const z of track.hairpinZones) {
      if (s >= z.s0 - 6 && s <= z.s1 + 6) return z;
    }
    return null;
  }

  // One AI driver: brake early for the corner, hold the racing line,
  // drift the hairpin when it arrives too hot, draft the car ahead.
  function aiInput(car, dt) {
    const look = car.speed * 0.55 + 12;
    const targetSpeed = Math.min(
      car.def.topSpeed * car.def.skill,
      track.cornerSpeed(car.s + look) * (car.def.skill + 0.02),
    );
    const line = track.racingLineLat(car.s + 10) + Math.sin(state.time * 0.3 + car.phase) * 1.4;
    const desiredHeading = Math.atan2(clamp(line - car.lat, -6, 6), 14);
    const steer = clamp((desiredHeading - car.heading) * 2.4, -1, 1);
    const zone = hairpinAt(car.s);
    const drift = !!zone && car.speed > track.cornerSpeed(car.s) * 1.15;
    return {
      steer,
      throttle: car.speed < targetSpeed,
      brake: car.speed > targetSpeed * 1.06,
      drift,
    };
  }

  // The same driver, at the wheel of the player's car, for screenshots.
  function autopilot(car) {
    const look = car.speed * 0.55 + 12;
    const targetSpeed = Math.min(
      car.def.topSpeed,
      track.cornerSpeed(car.s + look) * 1.06,
    );
    let line = track.racingLineLat(car.s + 10);
    // Overtake: a slower car dead ahead? Move to the open side and go round.
    for (const other of cars) {
      if (other === car || other.finished) continue;
      const ds = wrapDelta(other.s - car.s, length);
      if (ds > 3 && ds < 30 && Math.abs(other.lat - car.lat) < 3 && other.speed < car.speed + 2) {
        line = clamp(other.lat + (other.lat >= 0 ? -4.5 : 4.5), -5, 5);
        break;
      }
    }
    const desiredHeading = Math.atan2(clamp(line - car.lat, -6, 6), 14);
    const zone = hairpinAt(car.s);
    return {
      steer: clamp((desiredHeading - car.heading) * 2.4, -1, 1),
      throttle: car.speed < targetSpeed,
      brake: car.speed > targetSpeed * 1.06,
      drift: !!zone && car.speed > track.cornerSpeed(car.s) * 1.2,
    };
  }

  function driveCar(car, input, dt) {
    if (car.finished) { car.speed = Math.max(0, car.speed - 20 * dt); }
    const playerCar = car.index === 0;
    // Rubber band: the field stays close for the whole race. A player
    // fighting from the back gets a small tow to keep the pack in reach.
    let topEff = car.def.topSpeed * (playerCar ? 1 : car.def.skill);
    if (playerCar && car.position >= 5) topEff *= 1.03;
    const player = cars[0];
    if (!playerCar && !car.finished) {
      const gap = progressOf(car) - progressOf(player);
      if (gap > 70) topEff *= 0.96;
      else if (gap < -70) topEff *= 1.04;
    }
    // Slipstream: tucked behind a car, the air lets you go faster.
    car.slipstream = false;
    if (!car.finished) {
      for (const other of cars) {
        if (other === car) continue;
        const ds = wrapDelta(other.s - car.s, length);
        if (ds > 2 && ds < 18 && Math.abs(other.lat - car.lat) < 3.5) {
          car.slipstream = true;
          topEff *= 1.07;
          break;
        }
      }
    }
    car.offTrack = Math.abs(car.lat) > TRACK_HALF_WIDTH - 0.6;
    if (car.boostTimer > 0) car.boostTimer -= dt;
    car.boosting = car.boostTimer > 0;
    if (car.boosting) topEff += 6;

    const v = car.speed;
    let accel = 0;
    if (input.throttle && state.time > car.reaction) accel += car.def.accel * (1 - v / topEff);
    if (input.brake) accel -= 46;
    if (!input.throttle) accel -= 1.2; // rolling drag
    if (car.offTrack) accel -= 16;
    car.speed = Math.max(0, v + accel * dt);
    car.braking = input.brake;

    // Steering: the heading is an angle off the road's tangent; grip pulls
    // it back. Drifting loosens the grip, so the tail hangs out.
    car.drifting = input.drift && v > 20 && !car.offTrack;
    const steerRate = 1.9 * (1 - 0.5 * (v / topEff));
    car.heading += input.steer * steerRate * dt;
    car.heading = clamp(car.heading, -0.6, 0.6);
    const grip = car.drifting ? 1.1 : 4.2;
    car.heading *= Math.exp(-grip * dt);
    car.lat += Math.sin(car.heading) * v * dt;
    if (Math.abs(car.lat) > 10.5) {
      car.lat = Math.sign(car.lat) * 10.5;
      car.heading *= 0.4;
      car.speed *= 0.985;
    }

    // Boost strips: cross one on the road and it shoves you forward.
    car.prevS = car.s;
    car.s += Math.cos(car.heading) * v * dt;
    for (const pad of track.boosts) {
      const crossed = car.prevS < pad && car.s >= pad;
      if (crossed && Math.abs(car.lat) < 4.5) {
        car.speed = Math.min(topEff + 14, car.speed + 11);
        car.boostTimer = 1.2;
        if (car.index === 0) state.events |= EVENT_BOOST;
      }
    }

    // Hairpin discipline: arrive under 34 m/s and the exit is clean.
    const zone = hairpinAt(car.s);
    if (zone && !car.hairpin) {
      car.hairpin = zone;
      car.hairpinMax = car.speed;
    } else if (zone && car.hairpin) {
      car.hairpinMax = Math.max(car.hairpinMax, car.speed);
    } else if (!zone && car.hairpin) {
      if (car.hairpinMax < 34) {
        car.speed = Math.min(topEff + 4, car.speed + 2.5);
        if (car.index === 0) state.events |= EVENT_HAIRPIN;
      }
      car.hairpin = null;
    }

    // Lap line.
    if (car.s >= length) {
      car.s -= length;
      const lapTime = state.time - car.lapStart;
      car.lapTimes.push(lapTime);
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = state.time;
      if (car.lap >= LAPS) {
        car.finished = true;
        car.totalTime = state.time;
        car.finishOrder = ++state.finishCount;
        state.events |= car.index === 0 ? EVENT_FINISH : 0;
      } else {
        car.lap += 1;
        if (car.index === 0) state.events |= EVENT_LAP;
      }
    }
  }

  function collide(dt) {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        if (a.finished && b.finished) continue;
        const ds = wrapDelta(b.s - a.s, length);
        const dl = b.lat - a.lat;
        if (Math.abs(ds) < 4.4 && Math.abs(dl) < 2.4) {
          const push = (2.4 - Math.abs(dl)) * 0.5 + 0.4;
          const dir = dl >= 0 ? 1 : -1;
          a.lat -= dir * push * 0.5;
          b.lat += dir * push * 0.5;
          const avg = (a.speed + b.speed) / 2;
          a.speed = avg * 0.96;
          b.speed = avg * 0.96;
          a.shake = 0.5;
          b.shake = 0.5;
          // A fresh shunt, not pack rubbing: at most one hit-stop per 0.8 s.
          if ((a.index === 0 || b.index === 0) && state.time - state.lastPlayerHit > 0.8) {
            state.lastPlayerHit = state.time;
            state.events |= EVENT_COLLISION;
          }
        }
      }
    }
  }

  function step(dt, playerInput) {
    state.events = 0;
    if (!state.running) return 0;
    state.time += dt;
    for (const car of cars) {
      if (car.finished && car.speed <= 0.5) continue;
      const input = car.index === 0 ? playerInput : aiInput(car, dt);
      driveCar(car, input, dt);
    }
    collide(dt);
    rankCars();
    return state.events;
  }

  reset();
  return { state, cars, reset, step, rankCars, autopilot, length };
}
