// Car bodies, told apart by silhouette first: a long-nose wedge, a tall
// hatch, a pickup bed, a box van, a roofless roadster, a bubble, a GT and a
// coupe. No two cars share a profile; colour is only the second cue.
// three.js arrives as a classic script and sets window.THREE.
const THREE = window.THREE;
import { PALETTE } from './config.js';

// The paint is a procedural canvas texture (brushed streaks + speckle) so
// no body is a bare flat-shaded slab.
let paintTexture = null;
function paint() {
  if (paintTexture) return paintTexture;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(235,235,235)';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i += 1) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(180,180,180,0.16)' : 'rgba(255,255,255,0.16)';
    g.fillRect(x, y, 1 + Math.random() * 2, 6 + Math.random() * 22);
  }
  paintTexture = new THREE.CanvasTexture(c);
  paintTexture.wrapS = THREE.RepeatWrapping;
  paintTexture.wrapT = THREE.RepeatWrapping;
  return paintTexture;
}

function bodyMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.35, map: paint() });
}

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    bodyMaterial(color),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function wheel(x, z) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14),
    new THREE.MeshStandardMaterial({ color: PALETTE.dusk, roughness: 0.9, metalness: 0.1 }),
  );
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, 0.42, z);
  mesh.castShadow = true;
  return mesh;
}

function lights(group, brakeMat) {
  // Headlights: two pale slits. Brake lights: one ember bar that flares.
  const head = new THREE.MeshStandardMaterial({ color: PALETTE.bone, emissive: PALETTE.bone, emissiveIntensity: 0.9 });
  for (const x of [-0.62, 0.62]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), head);
    lamp.position.set(x, 0.62, -2.02);
    group.add(lamp);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.06), brakeMat);
  bar.position.set(0, 0.72, 2.02);
  group.add(bar);
}

// Lengths run along -z (forward). Returns { group, brakeMat, wheels }.
export function buildCarMesh(def) {
  const g = new THREE.Group();
  const c = def.color;
  const glass = new THREE.MeshStandardMaterial({ color: PALETTE.dusk, roughness: 0.25, metalness: 0.6 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: PALETTE.ember, emissive: PALETTE.ember, emissiveIntensity: 0.4 });
  const wheels = [wheel(-0.95, -1.25), wheel(0.95, -1.25), wheel(-0.95, 1.25), wheel(0.95, 1.25)];

  const cabin = (w, h, d, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glass);
    m.position.set(0, 0.95, z);
    m.castShadow = true;
    return m;
  };

  switch (def.body) {
    case 'wedge': // player: long nose, low tail, big wing — the Comet GT.
      g.add(box(1.9, 0.5, 4.3, c, 0, 0.62, 0));
      g.add(box(1.5, 0.34, 1.1, c, 0, 0.95, 0.55));
      g.add(cabin(1.2, 0.42, 1.0, 0.35));
      g.add(box(1.9, 0.09, 0.5, PALETTE.dusk, 0, 1.08, 1.95)); // wing
      g.add(box(0.12, 0.3, 0.4, PALETTE.dusk, -0.8, 0.9, 1.95));
      g.add(box(0.12, 0.3, 0.4, PALETTE.dusk, 0.8, 0.9, 1.95));
      break;
    case 'gt':
      g.add(box(1.85, 0.55, 4.5, c, 0, 0.6, 0));
      g.add(box(1.4, 0.4, 1.6, c, 0, 0.98, 0.2));
      g.add(cabin(1.15, 0.45, 1.4, 0.2));
      g.add(box(1.8, 0.08, 0.4, PALETTE.dusk, 0, 1.0, 2.1));
      break;
    case 'pickup':
      g.add(box(1.9, 0.6, 4.4, c, 0, 0.62, 0));
      g.add(cabin(1.5, 0.62, 1.1, -0.9));
      g.add(box(1.7, 0.28, 1.5, PALETTE.dusk, 0, 0.98, 1.1)); // open bed
      g.add(box(1.9, 0.5, 0.3, c, 0, 1.05, 1.95));
      break;
    case 'hatch':
      g.add(box(1.85, 0.72, 3.9, c, 0, 0.68, 0));
      g.add(cabin(1.45, 0.6, 1.9, 0.1));
      g.add(box(1.7, 0.08, 0.5, PALETTE.dusk, 0, 1.28, 1.85));
      break;
    case 'bubble':
      g.add(box(1.8, 0.62, 3.6, c, 0, 0.62, 0));
      g.add(cabin(1.4, 0.72, 1.7, 0.05)); // tall round cabin
      g.add(box(1.2, 0.3, 0.6, c, 0, 1.05, -1.2));
      break;
    case 'coupe':
      g.add(box(1.85, 0.52, 4.2, c, 0, 0.6, 0));
      g.add(box(1.45, 0.38, 1.3, c, 0, 0.92, 0.45));
      g.add(cabin(1.2, 0.4, 1.1, 0.45));
      break;
    case 'van':
      g.add(box(1.95, 0.75, 4.4, c, 0, 0.66, 0));
      g.add(box(1.9, 0.85, 2.6, c, 0, 1.05, 0.6)); // tall box body
      g.add(cabin(1.6, 0.6, 0.9, -1.4));
      break;
    case 'roadster':
      g.add(box(1.8, 0.48, 4.1, c, 0, 0.58, 0));
      g.add(box(1.3, 0.22, 0.9, PALETTE.dusk, 0, 0.82, 0.3)); // open cockpit
      g.add(box(1.7, 0.08, 0.4, PALETTE.dusk, 0, 0.95, 2.0));
      break;
    default:
      g.add(box(1.85, 0.55, 4.2, c, 0, 0.62, 0));
      g.add(cabin(1.2, 0.45, 1.2, 0.2));
  }
  for (const w of wheels) g.add(w);
  lights(g, brakeMat);
  return { group: g, brakeMat, wheels };
}
