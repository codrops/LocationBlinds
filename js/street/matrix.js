import { cross, normalize } from './Mesh.js';

// 4 × 4 matrices, column by column, the way WebGL takes them

function multiply(a, b) {
  const to = new Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[column * 4 + k];
      to[column * 4 + row] = sum;
    }
  }
  return to;
}

export function invert(m) {
  const rows = Array.from({ length: 4 }, (_, row) => Array.from({ length: 8 }, (_, k) => (k < 4 ? m[k * 4 + row] : Number(k - 4 === row))));
  for (let i = 0; i < 4; i++) {
    const best = rows.slice(i).reduce((found, row, k) => (Math.abs(row[i]) > Math.abs(rows[found][i]) ? k + i : found), i);
    [rows[i], rows[best]] = [rows[best], rows[i]];
    const by = rows[i][i];
    rows[i] = rows[i].map((value) => value / by);
    rows.forEach((row, k) => {
      if (k !== i) rows[k] = row.map((value, n) => value - row[i] * rows[i][n]);
    });
  }
  return Array.from({ length: 16 }, (_, i) => rows[i % 4][4 + Math.floor(i / 4)]);
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function looking(eye, side, up, back) {
  return [side[0], up[0], back[0], 0, side[1], up[1], back[1], 0, side[2], up[2], back[2], 0, -dot(side, eye), -dot(up, eye), -dot(back, eye), 1];
}

// The eye looks along -z. half: the picture's height at a distance of 1, halved. shift: where the point straight ahead lies
export function camera({ eye, half, aspect, shift, near, far }) {
  const lens = [1 / (half * aspect), 0, 0, 0, 0, 1 / half, 0, 0, -shift[0], -shift[1], (near + far) / (near - far), -1, 0, 0, (2 * near * far) / (near - far), 0];
  return multiply(lens, looking(eye, [1, 0, 0], [0, 1, 0], [0, 0, 1]));
}

// From a lamp, 65° to every side
export function fromLamp(eye, out) {
  const [near, far] = [0.1, 60];
  const back = out.map((value) => -value);
  const side = normalize(cross(Math.abs(out[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], back));
  const lens = 1 / Math.tan((65 * Math.PI) / 180);
  return multiply([lens, 0, 0, 0, 0, lens, 0, 0, 0, 0, (near + far) / (near - far), -1, 0, 0, (2 * near * far) / (near - far), 0], looking(eye, side, cross(back, side), back));
}

// Parallel light from a direction, fitted around a box. The length of the street runs along the height of the map
export function parallel(from, [low, high]) {
  const along = Math.abs(from[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
  const side = normalize(cross(along, from));
  const up = cross(from, side);
  const corners = Array.from({ length: 8 }, (_, i) => [i & 1 ? high[0] : low[0], i & 2 ? high[1] : low[1], i & 4 ? high[2] : low[2]]);
  const to = new Array(16).fill(0);
  [side, up, from.map((value) => -value)].forEach((axis, row) => {
    const reach = corners.map((corner) => dot(axis, corner));
    const [a, b] = [Math.min(...reach), Math.max(...reach)];
    axis.forEach((value, k) => (to[k * 4 + row] = (value * 2) / (b - a)));
    to[12 + row] = -(a + b) / (b - a);
  });
  to[15] = 1;
  return to;
}
