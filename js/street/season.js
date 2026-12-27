import { LAMP, MAT, Mesh, generator, normalize } from './Mesh.js';
import { DOORS, HALF, lantern } from './town.js';

// What the calendar puts into the street: two cherry trees and two maples through the year, the lanterns
// and the float of the Gion festival in July, and bamboo and ropes at the doors for New Year

const CHERRIES = [[2.95, -18.4], [-2.95, -37]];
const MAPLES = [[-2.95, -23.6], [2.95, -30.5]];
export const FLOAT = -15.5; // where it stands

const between = (day, from, to) => (from <= to ? day >= from && day <= to : day >= from || day <= to);

// date: milliseconds since 1970, with the clocks of Kyoto taken for UTC
export function seasonOf(date) {
  const at = new Date(date);
  const day = (at.getUTCMonth() + 1) * 100 + at.getUTCDate();
  const cherry = between(day, 326, 409) ? 'blossom' : between(day, 410, 1031) ? 'green' : between(day, 1101, 1128) ? 'rust' : 'bare';
  const maple = between(day, 401, 1106) ? 'green' : between(day, 1107, 1208) ? 'red' : 'bare';
  const feast = between(day, 710, 724) ? 'festival' : between(day, 1228, 115) ? 'newyear' : '';
  return { cherry, maple, feast, name: [cherry, maple, feast].join() };
}

// What comes down from the trees, and which trees: colour, how much of it, how large
export function falling({ cherry, maple }) {
  if (cherry === 'blossom') return { color: [0.95, 0.68, 0.74], amount: 0.62, size: 0.8, trees: CHERRIES };
  if (maple === 'red') return { color: [0.62, 0.075, 0.03], amount: 0.45, size: 1.5, trees: MAPLES };
  return { color: [0, 0, 0], amount: 0, size: 1, trees: MAPLES };
}

export function decorate({ cherry, maple, feast }) {
  const mesh = new Mesh();
  CHERRIES.forEach(([x, z], i) => tree(mesh, [x, 0, z], { seed: 31 + i * 6, bark: 0x3a2e2a, leaves: CHERRY[cherry], flat: 0.75 }));
  MAPLES.forEach(([x, z], i) => tree(mesh, [x, 0, z], { seed: 52 + i * 9, bark: 0x544a40, leaves: MAPLE[maple], flat: 0.42 }));
  if (feast === 'festival') festival(mesh);
  if (feast === 'newyear') newYear(mesh);
  return mesh;
}

// For the end of every branch: how many, how large, and in which colours
const CHERRY = {
  blossom: { count: 98, leaf: 0.062, reach: 0.46, mat: MAT.petal, colors: [0xf5cfd8, 0xfbe4e8, 0xf0b9c8] },
  green: { count: 34, leaf: 0.075, reach: 0.44, colors: [0x46662f, 0x587a38] },
  rust: { count: 11, leaf: 0.07, reach: 0.4, colors: [0xa4501f, 0xc07a2a, 0x7c3a1e] },
};
const MAPLE = {
  green: { count: 40, leaf: 0.055, reach: 0.48, colors: [0x55793a, 0x6b8c40] },
  red: { count: 58, leaf: 0.06, reach: 0.48, colors: [0xb3261a, 0xcf4420, 0x9c1c1c, 0xd9702a] },
};

function tree(mesh, root, { seed, bark, leaves, flat }) {
  const random = generator(seed * 7919);
  const inward = -Math.sign(root[0]);
  const look = { mat: MAT.wood, color: bark };
  const ends = [];
  const grow = (from, way, length, radius, left) => {
    // Every branch bends a little half way
    const bend = normalize(way.map((value) => value + (random() - 0.5) * 0.3));
    const middle = from.map((value, i) => value + way[i] * length * 0.5);
    const to = middle.map((value, i) => value + bend[i] * length * 0.5);
    mesh.tube([from, middle, to], [radius, radius * 0.85, radius * 0.68], { ...look, fine: left < 2 }, left > 2 ? 8 : 4);
    if (left === 1) ends.push(middle);
    if (!left) return void ends.push(to);
    const turn = random() * 6.28;
    const count = left > 3 ? 3 : 2 + (random() < 0.45 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const angle = turn + (i / count) * 6.28 + (random() - 0.5) * 0.6;
      const wide = 0.62 + random() * 0.35;
      const next = normalize([bend[0] + Math.cos(angle) * wide, bend[1] * 0.85 + 0.12 + (random() - 0.5) * 0.2, bend[2] + Math.sin(angle) * wide]);
      // Not into the houses
      if (Math.sign(next[0]) !== inward) next[0] *= 0.35;
      grow(to, normalize(next), length * (0.7 + random() * 0.17), radius * 0.62, left - 1);
    }
  };
  grow(root, normalize([inward * 0.16, 1, 0.05]), 2.2, 0.16, 5);
  mesh.box(root[0] - 0.5, root[0] + 0.5, 0, 0.09, root[2] - 0.5, root[2] + 0.5, { mat: MAT.stone, color: 0x6f6b64 });
  if (!leaves) return;
  const { count, leaf, reach, colors, mat = MAT.leaf } = leaves;
  for (const end of ends) {
    const color = colors[Math.floor(random() * colors.length)];
    mesh.leaves(end, [reach, reach * flat, reach], Math.round(count * (0.6 + random() * 0.8)), color, leaf, mat);
  }
}

function festival(mesh) {
  // A row of lanterns along the eaves on both sides
  for (const side of [-1, 1]) {
    mesh.place = (u, y, v) => [side * (HALF - v), y, -u];
    for (let u = 3.4; u < 66; u += u < 30 ? 0.78 : 1.1) lantern(mesh, u, 3.32, 1.3, 0.15, 0.44, 0xf3d6a6, { bright: 0.42, hung: false, rings: u < 22 ? 7 : 5, sides: u < 22 ? 10 : 7 });
    mesh.tube([[2.6, 3.6, 1.3], [66, 3.6, 1.3]], 0.012, { color: 0x15110e, fine: true }, 4);
  }

  // The float: a house on wheels with a mast, and a wall of lanterns in front
  mesh.place = (x, y, z) => [x, y, FLOAT + z];
  const timber = { mat: MAT.wood, color: 0x3b2618 };
  const gold = { mat: MAT.metal, color: 0xc39a45 };
  const red = { color: 0x8c2219 };
  for (const x of [-1.2, 1.2]) {
    for (const z of [-1.1, 1.1]) {
      const rim = Array.from({ length: 17 }, (_, i) => [x, 0.95 + Math.sin((i / 16) * Math.PI * 2) * 0.86, z + Math.cos((i / 16) * Math.PI * 2) * 0.86]);
      mesh.tube(rim, 0.1, timber, 6);
      for (let i = 0; i < 8; i++) mesh.tube([[x, 0.95, z], rim[i * 2]], 0.05, timber, 4);
      mesh.tube([[x - 0.2, 0.95, z], [x + 0.2, 0.95, z]], 0.17, gold, 10);
    }
  }
  mesh.box(-1.35, 1.35, 1.15, 1.5, -1.9, 1.9, timber);
  // Carpets hung around it
  mesh.box(-1.4, 1.4, 1.5, 3.2, -1.8, 1.8, { mat: MAT.plaster, color: 0x7d2320 });
  mesh.box(-0.75, 0.75, 1.65, 3.05, 1.8, 1.84, { mat: MAT.plaster, color: 0x23406a });
  for (const y of [1.5, 3.12]) mesh.box(-1.46, 1.46, y, y + 0.1, -1.86, 1.86, gold);
  for (const x of [-1.4, 1.4]) for (const z of [-1.75, 1.75]) mesh.box(x - 0.07, x + 0.07, 3.2, 5.1, z - 0.07, z + 0.07, red);
  mesh.box(-1.2, 1.2, 3.3, 4.9, -1.2, -1.1, { mat: MAT.inside, color: 0xd8a860, lamp: LAMP.lantern, bright: 0.8, seed: 40 });
  mesh.box(-1.5, 1.5, 3.62, 3.7, 1.72, 1.8, red);
  for (const x of [-1, 1]) {
    mesh.quad([[x * 2.05, 5.0, 2.2], [x * 2.05, 5.0, -2.2], [0, 6.3, -2.2], [0, 6.3, 2.2]], [[0, 0], [4.4, 0], [4.4, 2.4], [0, 2.4]], { mat: MAT.boards, color: 0x2a2220 });
    mesh.quad([[x * 2.05, 4.9, 2.21], [0, 6.2, 2.21], [0, 6.42, 2.21], [x * 2.05, 5.1, 2.21]], [[0, 0], [1, 0], [1, 1], [0, 1]], gold);
  }
  mesh.quad([[-1.7, 5.05, 1.9], [1.7, 5.05, 1.9], [0, 6.15, 1.9], [0, 6.15, 1.9]], [[0, 0], [3.4, 0], [1.7, 1.1], [1.7, 1.1]], red);
  mesh.tube([[0, 6.2, 0], [0, 12.5, 0], [0, 21, 0]], [0.13, 0.09, 0.035], red, 8);
  mesh.leaves([0, 12.5, 0], [0.8, 0.6, 0.8], 420, 0x33502b, 0.11);
  mesh.tube(Array.from({ length: 11 }, (_, i) => [Math.cos(Math.PI + (i / 10) * Math.PI) * 0.34, 21.3 + Math.sin(Math.PI + (i / 10) * Math.PI) * 0.34, 0]), 0.06, gold, 6);
  [7, 7, 7, 7, 7, 5, 5, 3, 1].forEach((count, row) => {
    for (let i = 0; i < count; i++) lantern(mesh, (i - (count - 1) / 2) * 0.43, 1.95 + row * 0.52, 2.45, 0.17, 0.44, 0xf6dcae, { bright: 0.42, hung: false, rings: 5, sides: 8 });
  });
}

function newYear(mesh) {
  for (const { at } of DOORS) {
    if (at[2] < -62 || !at[0]) continue;
    const side = Math.sign(at[0]);
    mesh.place = (u, y, v) => [side * (HALF - v), y, at[2] - u];
    const { random } = mesh;
    for (const u of [-0.98, 0.98]) {
      // Three stems of bamboo cut at a slant, among pine, in a wrap of straw
      mesh.tube([[u, 0, 0.8], [u, 0.42, 0.8]], [0.2, 0.17], { mat: MAT.reed, color: 0xc0a566, seed: 1 }, 10);
      for (const y of [0.1, 0.3]) mesh.tube([[u, y, 0.8], [u, y + 0.035, 0.8]], 0.205, { color: 0xb8322a }, 10);
      [[-0.07, 0.03, 1.12], [0.07, 0.03, 0.96], [0, -0.07, 1.34]].forEach(([a, b, high]) => {
        const look = { mat: MAT.plain, color: 0x6f9048 };
        mesh.tube([[u + a, 0.3, 0.8 + b], [u + a, high, 0.8 + b]], 0.06, look, 9);
        mesh.quad([[u + a - 0.058, high - 0.02, 0.8 + b + 0.06], [u + a + 0.058, high - 0.02, 0.8 + b + 0.06], [u + a + 0.058, high + 0.14, 0.8 + b - 0.06], [u + a - 0.058, high + 0.14, 0.8 + b - 0.06]], [[0, 0], [1, 0], [1, 1], [0, 1]], { color: 0xe6dcae });
      });
      mesh.leaves([u, 0.56, 0.8], [0.27, 0.22, 0.27], 190, 0x2f5230, 0.06);
      mesh.leaves([u + 0.1, 0.5, 0.95], [0.07, 0.07, 0.07], 26, 0xc23327, 0.03);
    }
    // A rope of straw over the door, with folded paper
    const rope = Array.from({ length: 9 }, (_, i) => [-0.95 + (i / 8) * 1.9, 2.74 - 0.09 * Math.sin((i / 8) * Math.PI), 1.12]);
    mesh.tube(rope, rope.map((_, i) => 0.022 + 0.034 * Math.sin((i / 8) * Math.PI)), { mat: MAT.reed, color: 0xd0b878, seed: 1 }, 7);
    for (const u of [-0.6, -0.2, 0.2, 0.6]) {
      for (let k = 0; k < 3; k++) {
        const [a, y] = [u + (k % 2 ? 0.035 : -0.035), 2.62 - k * 0.11 + random() * 0.01];
        mesh.quad([[a - 0.05, y - 0.12, 1.13], [a + 0.05, y - 0.1, 1.13], [a + 0.05, y, 1.13], [a - 0.05, y - 0.02, 1.13]], [[0, 0], [1, 0], [1, 1], [0, 1]], { color: 0xf4f3ee });
      }
    }
  }
}
