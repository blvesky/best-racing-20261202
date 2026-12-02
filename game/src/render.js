// Everything you see: the three.js scene, the chase camera, the tactile
// effects (hit-stop is done in main; here: decaying shake, blob shadows,
// drift smoke, collision sparks, brake flare) and the DOM HUD + minimap.
// three.js arrives as a classic script and sets window.THREE.
const THREE = window.THREE;
import { PALETTE, TRACK_HALF_WIDTH } from './config.js';
import { buildCarMesh } from './cars.js';

const KMH = 3.6;

function hex(color) { return new THREE.Color(color); }

function textTexture(lines, fg, bg, width = 512, height = 128) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, width, height);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${Math.floor(height / lines.length * 0.62)}px system-ui, sans-serif`;
  lines.forEach((line, i) => g.fillText(line, width / 2, height * (i + 0.5) / lines.length));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ribbon(samples, latA, latB, y, material) {
  const positions = [];
  const index = [];
  samples.forEach((s, i) => {
    positions.push(s.a.x, s.a.y + y, s.a.z, s.b.x, s.b.y + y, s.b.z);
    if (i > 0) {
      const k = i * 2;
      index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

export function createRenderer(canvas, hud, track, race) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = hex(PALETTE.dusk);
  scene.fog = new THREE.Fog(hex(PALETTE.dusk), 120, 850);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2000);

  scene.add(new THREE.HemisphereLight(hex(PALETTE.steel), hex(PALETTE.dusk), 1.15));
  const sun = new THREE.DirectionalLight(hex(PALETTE.bone), 1.5);
  sun.position.set(220, 320, 140);
  scene.add(sun);
  const emberGlow = new THREE.DirectionalLight(hex(PALETTE.ember), 0.25);
  emberGlow.position.set(-180, 60, -220);
  scene.add(emberGlow);

  // Ground and far ridges.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1100, 48),
    new THREE.MeshStandardMaterial({ color: PALETTE.dusk, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.6;
  scene.add(ground);
  const ridgeMat = new THREE.MeshStandardMaterial({ color: PALETTE.asphalt, roughness: 1, flatShading: true });
  const ridgeSpots = [[-620, -420, 200, 260], [420, -640, 260, 300], [700, 260, 220, 240], [-480, 620, 180, 220], [60, 760, 240, 280], [-760, 120, 160, 200], [240, -780, 200, 260], [820, -160, 190, 230]];
  for (const [x, z, h, r] of ridgeSpots) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), ridgeMat);
    cone.position.set(x, h / 2 - 20, z);
    scene.add(cone);
  }
  // Low ember sun, always on the horizon.
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(55, 32),
    new THREE.MeshBasicMaterial({ color: PALETTE.ember, fog: false }),
  );
  sunDisc.position.set(-560, 280, -620);
  sunDisc.lookAt(0, 60, 0);
  scene.add(sunDisc);

  // Road: sample the spline into left/right edge pairs once.
  const N = 600;
  const edgePairs = [];
  for (let i = 0; i <= N; i += 1) {
    const s = (i / N) * track.length;
    const { pos, tangent } = track.sampleAt(s);
    const n = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    edgePairs.push({
      a: new THREE.Vector3(pos.x + n.x * TRACK_HALF_WIDTH, pos.y, pos.z + n.z * TRACK_HALF_WIDTH),
      b: new THREE.Vector3(pos.x - n.x * TRACK_HALF_WIDTH, pos.y, pos.z - n.z * TRACK_HALF_WIDTH),
      mid: pos, tangent,
    });
  }
  const asphaltMat = new THREE.MeshStandardMaterial({ color: PALETTE.asphalt, roughness: 0.95, side: THREE.DoubleSide });
  scene.add(ribbon(edgePairs, 0, 0, 0.05, asphaltMat));
  const lineMat = new THREE.MeshStandardMaterial({ color: PALETTE.bone, roughness: 0.8, side: THREE.DoubleSide });
  // Edge lines.
  const leftEdge = edgePairs.map((e) => ({ a: e.a, b: new THREE.Vector3().lerpVectors(e.a, e.mid, 0.06) }));
  const rightEdge = edgePairs.map((e) => ({ a: new THREE.Vector3().lerpVectors(e.b, e.mid, 0.06), b: e.b }));
  scene.add(ribbon(leftEdge, 0, 0, 0.07, lineMat));
  scene.add(ribbon(rightEdge, 0, 0, 0.07, lineMat));
  // Centre dashes.
  const dashGeo = new THREE.BoxGeometry(0.3, 0.04, 3.5);
  const dashes = new THREE.InstancedMesh(dashGeo, lineMat, 90);
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let k = 0;
    for (let i = 0; i < N && k < 90; i += 7) {
      const s = (i / N) * track.length;
      const { pos, tangent } = track.sampleAt(s);
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent.clone().setY(0).normalize());
      m.compose(new THREE.Vector3(pos.x, pos.y + 0.07, pos.z), q, new THREE.Vector3(1, 1, 1));
      dashes.setMatrixAt(k, m);
      k += 1;
    }
    dashes.count = k;
  }
  scene.add(dashes);
  // Chequered start line.
  const checkerMatA = new THREE.MeshStandardMaterial({ color: PALETTE.bone, roughness: 0.8 });
  const checkerMatB = new THREE.MeshStandardMaterial({ color: PALETTE.dusk, roughness: 0.8 });
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const { pos, tangent } = track.sampleAt(row * 1.4);
      const n = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const sq = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.04, 1.4), (row + col) % 2 === 0 ? checkerMatA : checkerMatB);
      const lat = -TRACK_HALF_WIDTH + 0.875 + col * 1.75;
      sq.position.set(pos.x + n.x * lat, pos.y + 0.08, pos.z + n.z * lat);
      sq.rotation.y = Math.atan2(tangent.x, tangent.z);
      scene.add(sq);
    }
  }
  // Ember boost strips.
  const boostMat = new THREE.MeshStandardMaterial({ color: PALETTE.ember, roughness: 0.4, emissive: PALETTE.ember, emissiveIntensity: 0.55, transparent: true, opacity: 0.9 });
  for (const pad of track.boosts) {
    const { pos, tangent } = track.sampleAt(pad);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(12, 0.05, 3), boostMat);
    strip.position.set(pos.x, pos.y + 0.08, pos.z);
    strip.rotation.y = Math.atan2(tangent.x, tangent.z);
    scene.add(strip);
  }
  // Start gantry with the race name.
  {
    const { pos, tangent } = track.sampleAt(0);
    const n = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const postMat = new THREE.MeshStandardMaterial({ color: PALETTE.sandstone, roughness: 0.8 });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), postMat);
      post.position.set(pos.x + n.x * side * 8.6, pos.y + 3.5, pos.z + n.z * side * 8.6);
      scene.add(post);
    }
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 1.9),
      new THREE.MeshBasicMaterial({ map: textTexture(['EMBER RIDGE'], PALETTE.bone, PALETTE.dusk, 512, 96), transparent: false }),
    );
    banner.position.set(pos.x, pos.y + 6.2, pos.z);
    banner.rotation.y = Math.atan2(tangent.x, tangent.z) + Math.PI;
    scene.add(banner);
  }
  // BRAKE boards before each hairpin, and guard posts through it.
  const postMat = new THREE.MeshStandardMaterial({ color: PALETTE.sandstone, roughness: 0.8 });
  const boardMat = new THREE.MeshBasicMaterial({ map: textTexture(['BRAKE'], PALETTE.ember, PALETTE.dusk, 256, 96) });
  for (const zone of track.hairpinZones) {
    const entry = track.sampleAt(Math.max(0, zone.s0 - 22));
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.8), boardMat);
    board.position.set(entry.pos.x, entry.pos.y + 2.2, entry.pos.z);
    board.rotation.y = Math.atan2(entry.tangent.x, entry.tangent.z) + Math.PI;
    scene.add(board);
    for (let s = zone.s0; s <= zone.s1; s += 9) {
      const { pos, tangent } = track.sampleAt(s);
      const n = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.1, 0.28), postMat);
        post.position.set(pos.x + n.x * side * (TRACK_HALF_WIDTH + 1.2), pos.y + 0.55, pos.z + n.z * side * (TRACK_HALF_WIDTH + 1.2));
        scene.add(post);
      }
    }
  }
  // Trackside rocks and scrub, instanced.
  {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: PALETTE.sandstone, roughness: 1, flatShading: true });
    const scrubGeo = new THREE.ConeGeometry(1, 2.2, 6);
    const scrubMat = new THREE.MeshStandardMaterial({ color: PALETTE.olive, roughness: 1, flatShading: true });
    const rocks = track.scatter.filter((s) => s.kind === 'rock');
    const scrubs = track.scatter.filter((s) => s.kind === 'scrub');
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    const scrubMesh = new THREE.InstancedMesh(scrubGeo, scrubMat, scrubs.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    rocks.forEach((r, i) => {
      e.set(0, r.rot, 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(r.x, r.y, r.z), q, new THREE.Vector3(r.scale, r.scale * 0.7, r.scale));
      rockMesh.setMatrixAt(i, m);
    });
    scrubs.forEach((r, i) => {
      e.set(0, r.rot, 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(r.x, r.y + 0.8, r.z), q, new THREE.Vector3(r.scale, r.scale, r.scale));
      scrubMesh.setMatrixAt(i, m);
    });
    scene.add(rockMesh);
    scene.add(scrubMesh);
  }

  // Cars.
  const carViews = race.cars.map((car) => {
    const view = buildCarMesh(car.def);
    scene.add(view.group);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 20),
      new THREE.MeshBasicMaterial({ color: PALETTE.dusk, transparent: true, opacity: 0.42 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.06;
    view.group.add(shadow);
    return view;
  });

  // Drift smoke: a pool of fading sprites. Sparks: one Points cloud.
  const smokeTexture = (() => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(150,160,180,0.35)');
    grad.addColorStop(1, 'rgba(150,160,180,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const smokes = [];
  for (let i = 0; i < 48; i += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTexture, transparent: true, opacity: 0, depthWrite: false }));
    sprite.scale.set(1, 1, 1);
    scene.add(sprite);
    smokes.push({ sprite, life: 0 });
  }
  let smokeCursor = 0;
  const SPARKS = 90;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = [];
  for (let i = 0; i < SPARKS; i += 1) sparkVel.push(new THREE.Vector3());
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: PALETTE.ember, size: 0.55, transparent: true, opacity: 0.95 }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  let sparkLife = 0;
  const sparkOrigin = new THREE.Vector3();

  function spawnSmoke(x, y, z) {
    const s = smokes[smokeCursor];
    smokeCursor = (smokeCursor + 1) % smokes.length;
    s.sprite.position.set(x, y, z);
    s.sprite.scale.set(4, 4, 1);
    s.sprite.material.opacity = 0.1;
    s.life = 0.7;
  }
  function spawnSparks(x, y, z) {
    sparkOrigin.set(x, y + 0.6, z);
    for (let i = 0; i < SPARKS; i += 1) {
      sparkPos[i * 3] = x; sparkPos[i * 3 + 1] = y + 0.6; sparkPos[i * 3 + 2] = z;
      sparkVel[i].set((Math.random() - 0.5) * 14, Math.random() * 9 + 2, (Math.random() - 0.5) * 14);
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkLife = 0.5;
  }

  // Camera + HUD state.
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  let shakeAmp = 0;
  let fov = 62;
  const hudCache = new Map();
  function setText(id, value) {
    if (hudCache.get(id) !== value) {
      hudCache.set(id, value);
      const el = hud.querySelector(`#${id}`);
      if (el) el.textContent = value;
    }
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  function drawMinimap() {
    const map = hud.querySelector('#minimap');
    if (!map) return;
    const g = map.getContext('2d');
    const W = map.width;
    const H = map.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(35,40,51,0.72)';
    g.fillRect(0, 0, W, H);
    const pts = track.minimap();
    let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
    for (const [x, z] of pts) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const scale = Math.min((W - 24) / (maxX - minX), (H - 24) / (maxZ - minZ));
    const ox = (W - (maxX - minX) * scale) / 2 - minX * scale;
    const oz = (H - (maxZ - minZ) * scale) / 2 - minZ * scale;
    const px = (x) => x * scale + ox;
    const pz = (z) => z * scale + oz;
    g.strokeStyle = PALETTE.bone;
    g.lineWidth = 2;
    g.beginPath();
    pts.forEach(([x, z], i) => { if (i === 0) g.moveTo(px(x), pz(z)); else g.lineTo(px(x), pz(z)); });
    g.closePath();
    g.stroke();
    for (const car of race.cars) {
      const p = track.placeAt(car.s, car.lat);
      g.fillStyle = car.def.color;
      g.beginPath();
      g.arc(px(p.x), pz(p.z), car.index === 0 ? 4.5 : 3, 0, Math.PI * 2);
      g.fill();
      if (car.index === 0) {
        g.strokeStyle = PALETTE.ember;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(px(p.x), pz(p.z), 6.5, 0, Math.PI * 2);
        g.stroke();
      }
    }
  }

  function draw(raceState, screen, dt, extra = {}) {
    const player = race.cars[0];
    const pPos = track.placeAt(player.s, player.lat);
    const pTan = track.sampleAt(player.s).tangent;
    // Car meshes follow track space.
    for (const car of race.cars) {
      const view = carViews[car.index];
      const pos = track.placeAt(car.s, car.lat);
      const tan = track.sampleAt(car.s).tangent;
      const yaw = Math.atan2(tan.x, tan.z) + car.heading;
      view.group.position.set(pos.x, pos.y + 0.05, pos.z);
      view.group.rotation.y = yaw;
      // Wheels spin with speed; body leans into steering and squats on boost.
      const spin = car.speed * dt * 2.4;
      for (const w of view.wheels) w.rotation.x += spin;
      view.group.rotation.z = -car.heading * 0.35;
      view.group.position.y = pos.y + 0.05 + (car.boosting ? 0.06 : 0);
      view.brakeMat.emissiveIntensity = car.braking ? 2.6 : 0.4;
      if (car.drifting) {
        // Two puffs, one per rear tyre, trailing well behind the car.
        for (const side of [-1.2, 1.2]) {
          const back = track.placeAt(car.s - 4.5, car.lat + side);
          spawnSmoke(back.x, back.y + 1.2, back.z);
        }
      }
      if (car.offTrack && car.speed > 8 && Math.random() < 0.5) {
        spawnSmoke(pos.x, pos.y + 0.3, pos.z);
      }
    }
    if (extra.collision) {
      const other = race.cars.find((c) => c.index !== 0 && Math.abs(c.s - player.s) < 8);
      if (other) {
        const mid = track.placeAt((player.s + other.s) / 2, (player.lat + other.lat) / 2);
        spawnSparks(mid.x, mid.y, mid.z);
      }
      shakeAmp = Math.max(shakeAmp, 0.55);
    }
    shakeAmp *= Math.exp(-6 * dt);
    // Smoke ages.
    for (const s of smokes) {
      if (s.life > 0) {
        s.life -= dt;
        s.sprite.material.opacity = Math.max(0, s.life * 0.7);
        const sc = s.sprite.scale.x + dt * 3;
        s.sprite.scale.set(sc, sc, 1);
        s.sprite.position.y += dt * 1.2;
      } else s.sprite.material.opacity = 0;
    }
    if (sparkLife > 0) {
      sparkLife -= dt;
      for (let i = 0; i < SPARKS; i += 1) {
        sparkPos[i * 3] += sparkVel[i].x * dt;
        sparkPos[i * 3 + 1] += sparkVel[i].y * dt;
        sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
        sparkVel[i].y -= 22 * dt;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparks.material.opacity = Math.max(0, sparkLife * 1.9);
    } else sparks.material.opacity = 0;

    // Camera: slow orbit on the title screen, chase once the race is on.
    const forward = new THREE.Vector3(pTan.x, 0, pTan.z).normalize();
    if (screen === 'title') {
      const t = performance.now() / 1000;
      const a = t * 0.12;
      camPos.set(pPos.x + Math.sin(a) * 26, pPos.y + 12, pPos.z + Math.cos(a) * 26);
      lookAt.set(pPos.x, pPos.y + 1, pPos.z);
    } else if (screen === 'overview') {
      // High view of the whole ribbon, for self-review.
      camPos.set(130, 300, 40);
      lookAt.set(130, 0, 40);
    } else if (screen === 'finished') {
      // Wide three-quarter view: the car sits left of the results panel.
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      camPos.set(
        pPos.x - forward.x * 13 + right.x * 10,
        pPos.y + 5,
        pPos.z - forward.z * 13 + right.z * 10,
      );
      lookAt.set(pPos.x + right.x * 9 + forward.x * 2, pPos.y + 1, pPos.z + right.z * 9 + forward.z * 2);
    } else {
      const back = 9.5 + player.speed * 0.02;
      camPos.set(
        pPos.x - forward.x * back + Math.sin(player.heading) * 2,
        pPos.y + 3.6 + player.speed * 0.008,
        pPos.z - forward.z * back,
      );
      lookAt.set(pPos.x + forward.x * 9, pPos.y + 1.1, pPos.z + forward.z * 9);
    }
    const k = 1 - Math.exp(-7 * dt);
    if (extra.snap) {
      camera.position.copy(camPos);
      camTarget.copy(lookAt);
    } else {
      camera.position.lerp(camPos, k);
      const lookK = 1 - Math.exp(-9 * dt);
      camTarget.lerp(lookAt, lookK);
    }
    const shake = shakeAmp * shakeAmp;
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake * 0.6;
    camera.lookAt(camTarget);
    const targetFov = 62 + Math.min(10, player.speed * 0.16) + (player.boosting ? 5 : 0);
    if (Math.abs(targetFov - fov) > 0.1) {
      fov += (targetFov - fov) * (1 - Math.exp(-5 * dt));
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);

    // HUD.
    const speedKmh = Math.round(player.speed * KMH);
    setText('hud-lap', `LAP ${Math.min(player.lap, 3)}/3`);
    setText('hud-speed', `${speedKmh}`);
    setText('hud-pos', `P${player.position}/8`);
    setText('hud-best', player.bestLap ? `BEST ${player.bestLap.toFixed(2)}` : 'BEST --.--');
    setText('hud-last', player.lapTimes.length ? `LAST ${player.lapTimes[player.lapTimes.length - 1].toFixed(2)}` : 'LAST --.--');
    setText('hud-time', `TIME ${raceState.time.toFixed(1)}`);
    setText('hud-slip', player.slipstream && !extra.message ? 'SLIPSTREAM' : '');
    setText('hud-boost', player.boosting && !extra.message ? 'BOOST' : '');
    const flagsEl = hud.querySelector('#hud-flags');
    if (flagsEl) flagsEl.style.display = (screen === 'race' || screen === 'countdown') ? 'block' : 'none';
    const lapsEl = hud.querySelector('#hud-laps');
    if (lapsEl) {
      const lines = player.lapTimes.map((t, i) => `LAP ${i + 1}  ${t.toFixed(2)}`).join('\n');
      if (hudCache.get('laps') !== lines) {
        hudCache.set('laps', lines);
        lapsEl.textContent = lines;
      }
    }
    const lightsEl = hud.querySelector('#hud-lights');
    if (lightsEl) {
      lightsEl.style.display = screen === 'countdown' ? 'flex' : 'none';
      const lit = extra.lights ?? 0;
      const dots = [...lightsEl.children];
      dots.forEach((dot, i) => {
        const on = i < lit;
        const green = extra.green;
        dot.style.background = green ? PALETTE.bone : (on ? PALETTE.ember : PALETTE.asphalt);
        dot.style.boxShadow = (on || green) ? '0 0 18px #FF5A2A' : 'none';
      });
    }
    const msgEl = hud.querySelector('#hud-msg');
    if (msgEl && hudCache.get('msg') !== (extra.message || '')) {
      hudCache.set('msg', extra.message || '');
      msgEl.textContent = extra.message || '';
    }
    drawMinimap();
  }

  return { draw, spawnSparks };
}
