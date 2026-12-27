import { bicycleParts } from './town.js';
import { cross, normalize } from './Mesh.js';

// One figure for everybody in the street, about 1.72 m tall. The shader bends the joints, dresses it,
// and gives it an umbrella, a bag or a bicycle. Metres; it looks along +z

const JOINT = { body: 0, thigh: [1, 3], shin: [2, 4], arm: [5, 7], hand: [6, 8], head: 9 };
const LOOK = { skin: 0, top: 1, bottom: 2, hair: 3, black: 4, bag: 5, cover: 6, stick: 7, bicycle: 8, long: 9 };

export function figure() {
  const position = [];
  const normal = [];
  const part = [];
  const index = [];

  // Rings one above the other: [x, y, z, half width, half depth]
  const loft = (rings, joint, look, sides = 10) => {
    const at = position.length / 3;
    rings.forEach(([x, y, z, rx, rz], i) => {
      const [before, after] = [rings[Math.max(i - 1, 0)], rings[Math.min(i + 1, rings.length - 1)]];
      const slope = ((after[3] + after[4] - before[3] - before[4]) / 2) / (after[1] - before[1] || 1);
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        position.push(x + c * rx, y, z + s * rz);
        normal.push(...normalize([c / (rx || 1), -slope / ((rx + rz) / 2 || 1), s / (rz || 1)]));
        part.push(joint, look);
      }
    });
    for (let i = 0; i < rings.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = at + i * (sides + 1) + k;
        index.push(a, a + 1, a + sides + 2, a, a + sides + 2, a + sides + 1);
      }
    }
  };
  const ball = ([x, y, z], [rx, ry, rz], joint, look, { sides = 12, from = -1, rings = 7 } = {}) =>
    loft(Array.from({ length: rings + 1 }, (_, i) => {
      const up = from + ((1 - from) * i) / rings;
      const wide = Math.sqrt(Math.max(1 - up * up, 0.0004));
      return [x, y + up * ry, z, rx * wide, rz * wide];
    }), joint, look, sides);
  const tube = (points, radius, joint, look, sides = 5) => {
    points.slice(1).forEach((b, i) => {
      const a = points[i];
      const along = normalize(b.map((value, k) => value - a[k]));
      const side = normalize(cross(along, Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(side, along);
      const at = position.length / 3;
      for (const point of [a, b]) {
        for (let k = 0; k <= sides; k++) {
          const angle = (k / sides) * Math.PI * 2;
          const out = side.map((value, n) => value * Math.cos(angle) + up[n] * Math.sin(angle));
          position.push(...point.map((value, n) => value + out[n] * radius));
          normal.push(...out);
          part.push(joint, look);
        }
      }
      for (let k = 0; k < sides; k++) index.push(at + k, at + k + 1, at + k + sides + 2, at + k, at + k + sides + 2, at + k + sides + 1);
    });
  };

  // The coat, from the hem to the collar
  loft([
    [0, 0.62, 0, 0.205, 0.155],
    [0, 0.78, 0, 0.2, 0.15],
    [0, 0.95, 0, 0.185, 0.14],
    [0, 1.08, 0.005, 0.172, 0.13],
    [0, 1.22, 0.01, 0.19, 0.135],
    [0, 1.34, 0.004, 0.19, 0.12],
    [0, 1.41, -0.005, 0.155, 0.096],
    [0, 1.455, -0.008, 0.1, 0.078],
    [0, 1.5, -0.002, 0.066, 0.066],
  ], JOINT.body, LOOK.top, 14);
  for (const [i, side] of [1, -1].entries()) {
    loft([
      [side * 0.088, 0.44, 0, 0.066, 0.07],
      [side * 0.09, 0.6, 0, 0.076, 0.082],
      [side * 0.092, 0.8, 0, 0.09, 0.1],
      [side * 0.085, 0.94, 0, 0.09, 0.11],
    ], JOINT.thigh[i], LOOK.bottom, 9);
    loft([
      [side * 0.088, 0.07, -0.005, 0.052, 0.056],
      [side * 0.088, 0.26, -0.008, 0.058, 0.064],
      [side * 0.088, 0.5, 0, 0.066, 0.07],
    ], JOINT.shin[i], LOOK.bottom, 9);
    // Shoes
    loft([
      [side * 0.09, 0.005, 0.055, 0.046, 0.13],
      [side * 0.09, 0.04, 0.05, 0.045, 0.125],
      [side * 0.09, 0.075, 0.015, 0.038, 0.075],
      [side * 0.09, 0.11, -0.005, 0.036, 0.042],
    ], JOINT.shin[i], LOOK.black, 9);
    loft([
      [side * 0.214, 1.06, 0, 0.044, 0.048],
      [side * 0.208, 1.2, 0, 0.044, 0.052],
      [side * 0.19, 1.33, 0, 0.05, 0.058],
      [side * 0.16, 1.4, 0, 0.04, 0.05],
    ], JOINT.arm[i], LOOK.top, 8);
    loft([
      [side * 0.218, 0.86, 0, 0.036, 0.04],
      [side * 0.216, 0.98, 0, 0.042, 0.046],
      [side * 0.214, 1.1, 0, 0.044, 0.048],
    ], JOINT.hand[i], LOOK.top, 8);
    ball([side * 0.218, 0.815, 0.005], [0.027, 0.06, 0.036], JOINT.hand[i], LOOK.skin, { sides: 6, rings: 4 });
  }
  loft([[0, 1.45, 0, 0.05, 0.052], [0, 1.54, 0.008, 0.048, 0.05]], JOINT.head, LOOK.skin, 8);
  ball([0, 1.605, 0.018], [0.074, 0.112, 0.09], JOINT.head, LOOK.skin);
  // Hair: over the top, and lower at the back
  ball([0, 1.622, -0.006], [0.087, 0.112, 0.1], JOINT.head, LOOK.hair, { from: 0.12, rings: 5 });
  ball([0, 1.585, -0.032], [0.08, 0.11, 0.075], JOINT.head, LOOK.hair);

  loft([
    [0, 1.33, -0.105, 0.085, 0.022],
    [0, 1.44, -0.085, 0.088, 0.04],
    [0, 1.56, -0.04, 0.09, 0.075],
    [0, 1.66, -0.02, 0.08, 0.085],
  ], JOINT.head, LOOK.long);

  loft([
    [0.29, 0.66, -0.01, 0.035, 0.15],
    [0.29, 0.8, -0.01, 0.05, 0.16],
    [0.285, 0.95, -0.01, 0.03, 0.15],
  ], JOINT.body, LOOK.bag, 8);
  tube([[0.285, 0.94, -0.09], [0.2, 1.42, -0.02], [0.285, 0.94, 0.08]], 0.009, JOINT.body, LOOK.bag, 4);

  // The umbrella, open, in the left hand
  tube([[-0.2, 1.08, 0], [-0.2, 2.13, 0]], 0.008, JOINT.body, LOOK.stick, 4);
  const at = position.length / 3;
  const RIBS = 8;
  const RINGS = 5;
  for (let ring = 0; ring <= RINGS; ring++) {
    for (let k = 0; k <= RIBS * 2; k++) {
      const p = ring / RINGS;
      const angle = (k / RIBS) * Math.PI;
      const between = k % 2;
      const radius = 0.53 * Math.sin(p * 1.2) / Math.sin(1.2) * (between ? 0.955 : 1);
      const y = 2.1 - 0.27 * p * p - (between ? 0.012 * p : 0);
      position.push(-0.2 + Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      normal.push(...normalize([Math.cos(angle) * p * 0.9, 1, Math.sin(angle) * p * 0.9]));
      part.push(JOINT.body, LOOK.cover);
    }
  }
  for (let ring = 0; ring < RINGS; ring++) {
    for (let k = 0; k < RIBS * 2; k++) {
      const a = at + ring * (RIBS * 2 + 1) + k;
      index.push(a, a + 1, a + RIBS * 2 + 2, a, a + RIBS * 2 + 2, a + RIBS * 2 + 1);
    }
  }

  bicycleParts((points, radius) => tube(points.map(([along, y, side]) => [side, y, along]), radius, JOINT.body, LOOK.bicycle, 4), 0);

  return { position: new Float32Array(position), normal: new Float32Array(normal), part: new Float32Array(part), index: new Uint16Array(index), count: index.length };
}
