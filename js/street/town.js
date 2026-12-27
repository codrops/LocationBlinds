import { LAMP, MAT, Mesh, generator } from './Mesh.js';

// A narrow street in the middle of Kyoto, made up: old wooden townhouses, a few brick and stone
// buildings from the years around 1910 and 1930, and what has come since

export const HALF = 3.7; // from the middle of the street to the house fronts
const END = -118;

const WOOD = [0x3a2a1e, 0x2f241c, 0x47331f, 0x33291f];
const CLAY = [0xb59a72, 0xa98d68, 0xc7b694, 0xd8d2c2];

export const NOREN = []; // the shop curtains, which move
export const SHADOWS = []; // paper windows with somebody behind them
export const DOORS = []; // where people stop

export function town() {
  const mesh = new Mesh();
  const random = generator(11);
  for (const list of [NOREN, SHADOWS, DOORS]) list.length = 0;
  const pick = (list) => list[Math.floor(random() * list.length)];

  ground(mesh);
  mesh.ground = mesh.shadow.length;

  const left = [
    [6.2, machiya, { shop: 'tea', wood: 0, clay: 0 }],
    [6.8, machiya, { shop: 'lattice', wood: 1, clay: 3, reed: true }],
    [9.4, brick, {}],
    [5.6, machiya, { shop: 'food', wood: 2, clay: 1, reed: true }],
    [6.4, machiya, { shop: 'books', wood: 1, clay: 2 }],
    [7.2, plain, { tone: 0x9c978d, floors: 3 }],
    [5.8, machiya, { shop: 'food', wood: 0, clay: 0, reed: true }],
    [8.6, stone, {}],
  ];
  const right = [
    [7.4, machiya, { shop: 'lattice', wood: 1, clay: 2, reed: true }],
    [5.9, machiya, { shop: 'food', wood: 0, clay: 1, reed: true }],
    [6.1, machiya, { shop: 'sake', wood: 2, clay: 3 }],
    [6.6, plain, { tone: 0xb8b2a6, floors: 3 }],
    [6.9, machiya, { shop: 'coffee', wood: 1, clay: 0 }],
    [9.8, stone, {}],
    [5.7, machiya, { shop: 'food', wood: 0, clay: 2, reed: true }],
    [6.6, machiya, { shop: 'lattice', wood: 3, clay: 1 }],
  ];

  for (const [side, lots] of [[-1, left], [1, right]]) {
    let z = side < 0 ? 1.5 : 3;
    let i = 0;
    while (z > END) {
      const [width, build, options] = lots[i] ?? [
        5.4 + random() * 2.4,
        random() < 0.78 ? machiya : plain,
        { shop: pick(['food', 'lattice', 'books', 'tea', 'food']), wood: Math.floor(random() * 4), clay: Math.floor(random() * 4), reed: random() < 0.5, tone: pick([0x9c978d, 0xb8b2a6, 0x7f7a73]), floors: 2 + Math.floor(random() * 2.4) },
      ];
      const start = z;
      mesh.place = (u, y, v) => [side * (HALF - v), y, start - u];
      const near = start > -13 ? 'close' : start > -46;
      build(mesh, width, { ...options, near, random });
      z -= width + (random() < 0.3 ? 0.5 : 0.08);
      i++;
    }
  }

  // The house at the end, across the next street
  for (let i = 0; i < 4; i++) {
    const offset = i * 7.2;
    mesh.place = (u, y, v) => [u - 14 + offset, y, END - 9 + v];
    machiya(mesh, 7, { shop: i % 2 ? 'food' : 'lattice', wood: i % 4, clay: (i + 1) % 4, near: false, random });
  }

  street(mesh, random);
  return mesh;
}

function ground(mesh) {
  mesh.place = (x, y, z) => [x, y, z];
  const from = 9;
  for (let z = from; z > END - 14; z -= 8) {
    mesh.quad([[-HALF - 0.2, 0, z], [HALF + 0.2, 0, z], [HALF + 0.2, 0, z - 8], [-HALF - 0.2, 0, z - 8]], [[-HALF - 0.2, z], [HALF + 0.2, z], [HALF + 0.2, z - 8], [-HALF - 0.2, z - 8]], { mat: MAT.paving, color: 0x8f8b84 });
  }
  // The crossing at the end
  mesh.quad([[-40, 0.001, END + 0.5], [40, 0.001, END + 0.5], [40, 0.001, END - 9], [-40, 0.001, END - 9]], [[-40, 0], [40, 0], [40, 9], [-40, 9]], { mat: MAT.paving, color: 0x77746f });
}

// A wooden townhouse of two low floors
function machiya(mesh, w, { shop, wood, clay, reed, near, random }) {
  const dark = WOOD[wood];
  const wall = CLAY[clay];
  const timber = { mat: MAT.wood, color: dark };
  const thin = { ...timber, fine: near !== 'close' };
  const eave = 5.35 + random() * 0.5;
  const top = eave + 1.9;
  const low = 2.75;

  // Walls: clay above, wood below
  mesh.box(0, w, 0, eave + 0.3, -0.4, -0.02, { mat: MAT.plaster, color: wall });
  mesh.box(0, w, 0, 0.35, -0.02, 0.03, { mat: MAT.stone, color: 0x7d7a74 });
  const posts = Math.max(Math.round(w / 1.9), 2);
  const bay = w / posts;
  for (let i = 0; i <= posts; i++) {
    const u = Math.min(Math.max(i * bay, 0.07), w - 0.07);
    mesh.box(u - 0.07, u + 0.07, 0, eave + 0.2, -0.02, 0.07, timber);
  }
  for (const y of [low - 0.25, low + 0.62, eave - 0.05]) mesh.box(0, w, y, y + 0.14, -0.02, 0.09, timber);

  // The ground floor, one bay after the other. One of them is the way in
  const door = Math.floor(random() * posts);
  for (let i = 0; i < posts; i++) {
    const [a, b] = [i * bay + 0.07, (i + 1) * bay - 0.07];
    const open = shop !== 'lattice';
    if (i === door) entrance(mesh, a, b, { timber, shop, near, open, random });
    else if (shop === 'food' || shop === 'lattice') lattice(mesh, a, b, { timber: thin, near, bright: shop === 'food' ? 0.75 : 0.4, lamp: shop === 'food' ? LAMP.shop : LAMP.home, random, fence: i % 2 === 0 || shop === 'lattice' });
    else display(mesh, a, b, { timber, random, shop });
  }

  // The little roof over the ground floor
  mesh.roof(-0.05, w + 0.05, [low, 1.02], [low + 0.52, 0], { near });
  for (let u = 0.2; near && u < w; u += 0.42) mesh.box(u, u + 0.05, low - 0.1, low - 0.03, 0, 0.95, { ...timber, fine: true });

  // Upstairs: slots in the clay, or a lattice with a reed blind hung in front of it
  const [y0, y1] = [low + 0.98, eave - 0.18];
  const windows = Math.max(Math.round(w / 2.6), 1);
  for (let i = 0; i < windows; i++) {
    const middle = ((i + 0.5) / windows) * w;
    const half = Math.min(w / windows / 2 - 0.35, 1.05);
    const lit = random() < 0.62 ? 0.35 + random() * 0.5 : 0.03;
    const [a, b] = [middle - half, middle + half];
    mesh.box(a - 0.06, b + 0.06, y0 - 0.06, y1 + 0.06, -0.02, 0.03, timber);
    mesh.box(a, b, y0, y1, 0, 0.04, { mat: MAT.paper, color: 0xe9ddc6, lamp: LAMP.home, bright: lit });
    if (lit > 0.1) {
      mesh.light(LAMP.home, middle, (y0 + y1) / 2, 0.06, b - a, y1 - y0, lit * (reed ? 0.4 : 0.7));
      if (near && !reed) SHADOWS.push(windowOf(mesh, a, b, y0, y1, 0.045));
    }
    const step = near === 'close' ? 0.085 : near ? 0.12 : 0.2;
    if (!reed) for (let u = a + step; u < b; u += step) mesh.box(u - 0.016, u + 0.016, y0, y1, 0.04, 0.08, thin);
    else {
      mesh.box(a - 0.1, b + 0.1, y0 - 0.12 + random() * 0.25, y1 + 0.02, 0.2, 0.215, { mat: MAT.reed, color: 0x8f7d58, lamp: LAMP.home, bright: lit * 0.22 });
      mesh.box(a - 0.12, b + 0.12, y1 + 0.02, y1 + 0.06, 0.18, 0.235, timber);
    }
  }

  // The big roof
  mesh.roof(-0.08, w + 0.08, [eave, 0.92], [top, -2.9], { near });
  for (let u = 0.1; near && u < w; u += 0.3) mesh.box(u, u + 0.06, eave - 0.1, eave - 0.03, 0, 0.86, { ...timber, fine: true });
  if (near) mesh.tube([[0, eave - 0.05, 0.97], [w, eave - 0.05, 0.97]], 0.05, { mat: MAT.metal, color: 0x5a4a3c });
  // Its side walls, seen where the neighbour is lower
  for (const u of [0.01, w - 0.01]) mesh.quad([[u, eave, 0], [u, eave, -2.9], [u, top - 0.05, -2.9], [u, eave + 0.45, 0]], [[0, 0], [2.9, 0], [2.9, 1.8], [0, 0.4]], { mat: MAT.boards, color: dark });
  mesh.box(0, w, 0, eave, -7, -0.4, { mat: MAT.plaster, color: wall });

  if (shop !== 'lattice') sign(mesh, w, low, shop, near, random);
}

const windowOf = (mesh, a, b, y0, y1, v) => ({ corners: [mesh.place(a, y0, v), mesh.place(b, y0, v), mesh.place(b, y1, v), mesh.place(a, y1, v)], width: b - a, height: y1 - y0 });

const WORDS = { tea: 0, food: 1, books: 2, sake: 3, coffee: 4, noodles: 5 };
const DYE = { tea: 0x47603f, food: 0x24344f, books: 0x5c3a2b, sake: 0x2d2a29, coffee: 0x7b3b26 };

function entrance(mesh, a, b, { timber, shop, near, open, random }) {
  const middle = (a + b) / 2;
  const lamp = open ? LAMP.shop : LAMP.home;
  const bright = open ? 1 : 0.35;
  // Sliding doors with paper or glass, set back
  mesh.box(a, b, 0.06, 2.42, -0.02, 0.0, { mat: open ? MAT.inside : MAT.paper, color: open ? 0xd9b98a : 0xe6dac4, lamp, bright, seed: Math.floor(random() * 255) });
  mesh.light(lamp, middle, 1.4, 0.05, b - a, 1.9, bright);
  const doors = 2;
  for (let i = 0; i <= doors; i++) {
    const u = a + ((b - a) * i) / doors;
    mesh.box(u - 0.035, u + 0.035, 0.05, 2.42, 0, 0.05, timber);
  }
  for (const y of [0.05, 0.75, 2.36]) mesh.box(a, b, y, y + 0.07, 0, 0.045, timber);
  if (!open) for (let u = a + 0.09; u < b; u += near === 'close' ? 0.09 : 0.14) mesh.box(u - 0.014, u + 0.014, 0.1, 2.4, 0.045, 0.07, { ...timber, fine: true });
  mesh.box(a - 0.1, b + 0.1, 0, 0.1, 0, 0.5, { mat: MAT.stone, color: 0x8d8a83 });
  if (!open) return;

  NOREN.push({ from: mesh.place(a + 0.02, 2.34, 0.16), to: mesh.place(b - 0.02, 2.34, 0.16), drop: shop === 'food' ? 0.62 : 0.95, color: DYE[shop], word: WORDS[shop] });
  DOORS.push({ at: mesh.place(middle, 0, 1.0), out: mesh.place(middle, 0, 2.2) });
  if (shop === 'food' || shop === 'sake') {
    lantern(mesh, a - 0.12, 1.95, 0.42, 0.2, 0.52, shop === 'food' ? 0xe0533a : 0xf0e2c8);
    if (shop === 'food') lantern(mesh, b + 0.12, 1.95, 0.42, 0.2, 0.52, 0xe0533a);
  }
  // Pots by the door
  if (near) {
    const u = b + 0.3;
    mesh.tube([[u, 0, 0.32], [u, 0.34, 0.32]], [0.13, 0.18], { mat: MAT.plaster, color: 0x5d5a58 }, 9);
    mesh.leaves([u, 0.72, 0.32], [0.3, 0.42, 0.28], 240, 0x3f5a30, 0.06);
  }
}

// Close-set bars in front of paper windows, the usual front of a townhouse
function lattice(mesh, a, b, { timber, near, bright, lamp, random, fence }) {
  mesh.box(a, b, 0.55, 2.4, -0.02, 0.01, { mat: MAT.paper, color: 0xeadfc9, lamp, bright });
  mesh.light(lamp, (a + b) / 2, 1.5, 0.12, b - a, 1.7, bright * 0.5);
  if (near) SHADOWS.push(windowOf(mesh, a, b, 0.55, 2.4, 0.014));
  mesh.box(a, b, 0.05, 0.6, -0.02, 0.06, { ...timber, mat: MAT.boards, fine: false });
  const step = near === 'close' ? 0.075 : near ? 0.11 : 0.19;
  for (let u = a + step / 2; u < b; u += step) mesh.box(u - 0.015, u + 0.015, 0.55, 2.42, 0.03, 0.09, timber);
  for (const y of [0.55, 1.2, 1.85, 2.38]) mesh.box(a, b, y, y + 0.04, 0.02, 0.07, timber);
  if (!fence || !near) return;
  // A bent bamboo fence that keeps the splashes and the dogs off the wall
  const arc = [[0.78, 0.1], [0.72, 0.2], [0.58, 0.31], [0.38, 0.4], [0.16, 0.46], [0, 0.48]];
  for (let i = 0; i < arc.length - 1; i++) {
    const [[y1, v1], [y0, v0]] = [arc[i], arc[i + 1]];
    mesh.quad([[a, y0, v0], [b, y0, v0], [b, y1, v1], [a, y1, v1]], [[a, i], [b, i], [b, i + 1], [a, i + 1]], { mat: MAT.reed, color: 0x76684a, seed: 1 });
  }
  for (let u = a + 0.1; u < b; u += 0.45) for (let i = 0; i < arc.length - 1; i++) mesh.tube([[u, arc[i][0], arc[i][1] + 0.01], [u, arc[i + 1][0], arc[i + 1][1] + 0.01]], 0.017, { mat: MAT.plain, color: 0x6e5c36, fine: true }, 4);
}

function display(mesh, a, b, { timber, random, shop }) {
  mesh.box(a, b, 0.62, 2.38, -0.02, 0.0, { mat: MAT.inside, color: shop === 'coffee' ? 0xc98f56 : 0xdcc196, lamp: LAMP.shop, bright: 0.95, seed: Math.floor(random() * 255) });
  mesh.light(LAMP.shop, (a + b) / 2, 1.5, 0.05, b - a, 1.7, 0.95);
  mesh.box(a, b, 0.05, 0.62, -0.02, 0.09, { ...timber, mat: MAT.boards });
  for (const y of [0.6, 1.92, 2.36]) mesh.box(a, b, y, y + 0.05, 0, 0.07, timber);
  for (let i = 1; i < 3; i++) {
    const u = a + ((b - a) * i) / 3;
    mesh.box(u - 0.02, u + 0.02, 0.62, 2.38, 0, 0.06, timber);
  }
}

// hung: from an arm on the wall behind it
export function lantern(mesh, u, y, v, radius, height, color, { hung = true, bright = 1, rings = 9, sides = 12 } = {}) {
  const shape = Array.from({ length: rings + 1 }, (_, i) => Math.sqrt(1 - ((i / rings) * 1.72 - 0.86) ** 2) * radius);
  const points = shape.map((_, i) => [u, y + (i / rings - 0.5) * height, v]);
  mesh.tube(points, shape, { mat: MAT.paper, color, lamp: LAMP.lantern, bright, seed: 1, fine: true }, sides);
  for (const end of [-0.5, 0.5]) mesh.tube([[u, y + end * height - 0.025, v], [u, y + end * height + 0.025, v]], radius * 0.55, { color: 0x15110e, fine: true }, 10);
  if (hung) mesh.tube([[u, y + height / 2, v], [u, y + height / 2 + 0.24, v], [u, y + height / 2 + 0.24, 0]], 0.012, { color: 0x15110e, fine: true }, 4);
  mesh.light(LAMP.lantern, u, y, v, radius * 2, height, bright, true);
}

function sign(mesh, w, low, shop, near, random) {
  const word = WORDS[shop === 'food' && random() < 0.5 ? 'noodles' : shop];
  if (random() < 0.55) {
    // A board that stands out from the wall
    const u = w * (0.15 + random() * 0.2);
    mesh.box(u - 0.04, u + 0.04, low + 0.85, low + 2.0, 0.25, 0.78, { mat: MAT.sign, color: 0x4a3220, seed: word, lamp: LAMP.lantern, bright: 0.12 });
    for (const y of [low + 0.98, low + 1.85]) mesh.box(u - 0.015, u + 0.015, y, y + 0.03, 0, 0.3, { color: 0x15110e });
  } else {
    // Or a white one, lit from inside
    const u = w * (0.6 + random() * 0.25);
    mesh.box(u - 0.07, u + 0.07, low + 0.75, low + 1.95, 0.3, 0.72, { mat: MAT.sign, color: 0xf0e8d6, seed: word, lamp: LAMP.lantern, bright: 0.7 });
    mesh.box(u - 0.085, u + 0.085, low + 1.95, low + 2.0, 0.28, 0.74, { color: 0x15110e });
    mesh.light(LAMP.lantern, u, low + 1.35, 0.74, 0.3, 1.2, 0.35, true);
  }
}

// A row of windows in a wall: the wall is what's left around them
function windowed(mesh, u0, u1, y0, y1, windows, look, frame) {
  let from = u0;
  for (const { a, b, bottom, top, arch = 0, inside } of windows) {
    mesh.box(from, a, y0, y1, -0.4, 0, look);
    mesh.box(a, b, y0, bottom, -0.4, 0, look);
    mesh.box(a, b, top + arch, y1, -0.4, 0, look);
    if (arch) {
      const steps = 8;
      const half = (b - a) / 2;
      for (let i = 0; i < steps; i++) {
        const angle = (k) => Math.PI - (k / steps) * Math.PI;
        const point = (k) => [(a + b) / 2 + Math.cos(angle(k)) * half, top + Math.sin(angle(k)) * arch];
        const [p, q] = [point(i), point(i + 1)];
        mesh.quad([[p[0], p[1], 0], [q[0], q[1], 0], [q[0], top + arch, 0], [p[0], top + arch, 0]], [[p[0], p[1]], [q[0], q[1]], [q[0], top + arch], [p[0], top + arch]], look);
        mesh.quad([[p[0], p[1], -0.25], [q[0], q[1], -0.25], [q[0], q[1], 0.05], [p[0], p[1], 0.05]], [[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]], frame);
      }
    }
    mesh.box(a, b, bottom, top + arch, -0.25, -0.22, inside);
    if (inside.bright > 0.1) mesh.light(inside.lamp, (a + b) / 2, (bottom + top) / 2, -0.2, b - a, top - bottom, inside.bright * 0.6);
    const sash = { mat: MAT.plain, color: 0xd8d2c4 };
    for (const u of [a + 0.03, (a + b) / 2, b - 0.03]) mesh.box(u - 0.03, u + 0.03, bottom, top + arch * (u === (a + b) / 2 ? 0.97 : 0.2), -0.22, -0.17, sash);
    for (const y of [bottom, (bottom + top) / 2, top]) mesh.box(a, b, y, y + 0.05, -0.22, -0.17, sash);
    mesh.box(a - 0.1, b + 0.1, bottom - 0.12, bottom, -0.2, 0.1, frame);
    from = b;
  }
  mesh.box(from, u1, y0, y1, -0.4, 0, look);
}

const rowOf = (count, u0, u1, width, rest) => Array.from({ length: count }, (_, i) => {
  const middle = u0 + ((i + 0.5) / count) * (u1 - u0);
  return { a: middle - width / 2, b: middle + width / 2, ...rest(i) };
});

// Red brick with bands of white stone, like the banks and post offices of the 1900s
function brick(mesh, w, { random }) {
  const red = { mat: MAT.brick, color: 0x9a4a33 };
  const white = { mat: MAT.stone, color: 0xd6cfbf };
  const inside = (lamp, bright) => ({ mat: MAT.inside, color: 0xcfae7c, lamp, bright, seed: Math.floor(random() * 255) });
  mesh.box(0, w, 0, 0.7, -0.4, 0.08, { mat: MAT.stone, color: 0xa8a294 });
  windowed(mesh, 0, w, 0.7, 4.4, rowOf(4, 0.3, w - 0.3, 1.3, () => ({ bottom: 1.25, top: 2.9, arch: 0.65, inside: inside(LAMP.shop, 0.9) })), red, white);
  windowed(mesh, 0, w, 4.4, 7.7, rowOf(4, 0.3, w - 0.3, 1.1, () => ({ bottom: 5.1, top: 7, inside: inside(LAMP.home, random() < 0.6 ? 0.6 : 0.02) })), red, white);
  windowed(mesh, 0, w, 7.7, 10.6, rowOf(4, 0.3, w - 0.3, 1.0, () => ({ bottom: 8.3, top: 9.4, arch: 0.45, inside: inside(LAMP.home, random() < 0.4 ? 0.5 : 0.02) })), red, white);
  for (const [y, h, v] of [[2.0, 0.12, 0.03], [3.15, 0.12, 0.03], [4.3, 0.28, 0.16], [5.9, 0.12, 0.03], [7.6, 0.24, 0.12], [8.8, 0.12, 0.03]]) {
    let from = 0;
    const gaps = y < 4.2 && y > 1 ? rowOf(4, 0.3, w - 0.3, 1.36, () => ({})) : y > 5 && y < 7 ? rowOf(4, 0.3, w - 0.3, 1.16, () => ({})) : y > 8 ? rowOf(4, 0.3, w - 0.3, 1.06, () => ({})) : [];
    for (const { a, b } of [...gaps, { a: w, b: w }]) {
      mesh.box(from, a, y, y + h, 0, v, white);
      from = b;
    }
  }
  for (const u of [0.18, w - 0.18]) for (let y = 0.7; y < 10.4; y += 0.62) mesh.box(u - 0.18, u + 0.18, y, y + 0.32, 0, 0.05, white);
  mesh.box(-0.05, w + 0.05, 10.6, 10.85, -0.4, 0.2, white);
  mesh.box(-0.12, w + 0.12, 10.85, 11.1, -0.4, 0.42, white);
  mesh.box(0, w, 11.1, 11.7, -0.4, 0.05, red);
  for (let u = 0.25; u < w; u += 0.42) mesh.box(u - 0.07, u + 0.07, 10.6, 10.85, 0.2, 0.36, white);
  mesh.box(0, w, 0, 11.1, -9, -0.4, red);
}

// Pale stone and plaster, straight lines, about 1928
function stone(mesh, w, { random }) {
  const pale = { mat: MAT.stone, color: 0xb7ab94 };
  const frame = { mat: MAT.stone, color: 0xcdc3ae };
  const inside = (lamp, bright) => ({ mat: MAT.inside, color: 0xd2b27f, lamp, bright, seed: Math.floor(random() * 255) });
  windowed(mesh, 0, w, 0, 4.2, rowOf(3, 0.4, w - 0.4, 1.9, (i) => ({ bottom: i === 1 ? 0.15 : 0.9, top: 2.9, arch: 0.5, inside: inside(LAMP.shop, 0.95) })), pale, frame);
  windowed(mesh, 0, w, 4.2, 7.6, rowOf(6, 0.4, w - 0.4, 0.78, () => ({ bottom: 4.9, top: 7, inside: inside(LAMP.home, random() < 0.6 ? 0.55 : 0.02) })), pale, frame);
  windowed(mesh, 0, w, 7.6, 10.4, rowOf(6, 0.4, w - 0.4, 0.78, () => ({ bottom: 8.1, top: 9.7, inside: inside(LAMP.home, random() < 0.4 ? 0.5 : 0.02) })), pale, frame);
  for (let i = 0; i <= 6; i++) mesh.box(0.4 + (i / 6) * (w - 0.8) - 0.13, 0.4 + (i / 6) * (w - 0.8) + 0.13, 4.3, 10.3, 0, 0.14, frame);
  mesh.box(0, w, 4.05, 4.3, -0.4, 0.22, frame);
  mesh.box(-0.05, w + 0.05, 10.4, 10.9, -0.4, 0.24, frame);
  mesh.box(0, w, 10.9, 11.7, -0.4, 0.02, pale);
  mesh.box(0, w, 0, 11.4, -9, -0.4, pale);
}

// Something newer in between
function plain(mesh, w, { tone, floors, random }) {
  const wall = { mat: MAT.plaster, color: tone };
  const steel = { mat: MAT.metal, color: 0x2a2b2c };
  const h = 3.2 + floors * 2.8 - 2.8;
  mesh.box(0, w, 2.9, 3.3, -0.4, 0.04, wall);
  mesh.box(0, w, 0.1, 2.9, -0.4, -0.36, { mat: MAT.inside, color: 0xe4e2dc, lamp: LAMP.cool, bright: 0.9, seed: Math.floor(random() * 255) });
  mesh.light(LAMP.cool, w / 2, 1.6, -0.3, w - 0.6, 2.6, 0.9);
  mesh.box(0, w, 0, 0.1, -0.4, 0.05, { mat: MAT.stone, color: 0x77746f });
  for (let i = 0; i <= 4; i++) mesh.box((i / 4) * (w - 0.08), (i / 4) * (w - 0.08) + 0.08, 0.1, 2.9, -0.36, -0.28, steel);
  for (let floor = 1; floor < floors; floor++) {
    const y = 3.3 + (floor - 1) * 2.8;
    windowed(mesh, 0, w, y, y + 2.8, rowOf(2, 0.2, w - 0.2, w / 2 - 0.9, () => ({ bottom: y + 0.7, top: y + 2.2, inside: { mat: MAT.inside, color: 0xd8c39d, lamp: LAMP.home, bright: random() < 0.55 ? 0.5 : 0.02, seed: Math.floor(random() * 255) } })), wall, steel);
  }
  mesh.box(0, w, h, h + 0.5, -0.4, 0, wall);
  mesh.box(0, w, 0, h, -8, -0.4, wall);
}

// What stands and hangs in the street
function street(mesh, random) {
  mesh.place = (x, y, z) => [x, y, z];
  const concrete = { mat: MAT.plaster, color: 0x8b8882 };
  const cable = { color: 0x17181a, fine: true };
  const poles = [[3.25, -15.5], [3.25, -43], [-3.25, -29], [3.25, -71], [-3.25, -57], [-3.25, -86]];
  for (const [x, z] of poles) {
    mesh.tube([[x, 0, z], [x, 10.4, z]], [0.16, 0.11], concrete, 10);
    mesh.box(x - 0.75, x + 0.75, 9.55, 9.63, z - 0.05, z + 0.05, { mat: MAT.metal, color: 0x6a6b6b });
    mesh.box(x - 0.6, x + 0.6, 8.7, 8.77, z - 0.05, z + 0.05, { mat: MAT.metal, color: 0x6a6b6b });
    if (x > 0) mesh.tube([[x - 0.35, 7.6, z], [x - 0.35, 8.4, z]], 0.24, { mat: MAT.metal, color: 0x9a9c9c }, 12);
    // A small street lamp
    const inward = -Math.sign(x);
    mesh.tube([[x, 5.0, z], [x + inward * 0.75, 5.25, z]], 0.025, { color: 0x222425, fine: true }, 5);
    mesh.box(x + inward * 0.75 - 0.2, x + inward * 0.75 + 0.2, 5.14, 5.2, z - 0.09, z + 0.09, { mat: MAT.paper, color: 0xf4f0e4, lamp: LAMP.lantern, bright: 1 });
    mesh.lamps.push({ lamp: LAMP.lantern, center: [x + inward * 0.75, 5.12, z], out: [0, -1, 0], side: [1, 0, 0], width: 0.4, height: 0.2, power: 4, around: false });
  }
  const hang = (a, b, sag, radius = 0.013) => {
    const points = Array.from({ length: 13 }, (_, i) => {
      const p = i / 12;
      return a.map((value, k) => value + (b[k] - value) * p - (k === 1 ? sag * 4 * p * (1 - p) : 0));
    });
    mesh.tube(points, radius, cable, 4);
  };
  const rightSide = [[3.25, 8], ...poles.filter(([x]) => x > 0), [3.25, -100]];
  for (let i = 0; i < rightSide.length - 1; i++) {
    const [[x, z], [x1, z1]] = [rightSide[i], rightSide[i + 1]];
    for (const [off, y, sag] of [[-0.7, 9.66, 0.5], [0, 9.68, 0.55], [0.7, 9.66, 0.48], [-0.5, 8.8, 0.65], [0.4, 8.8, 0.6], [-0.1, 7.2, 0.5]]) hang([x + off, y, z], [x1 + off, y, z1], sag, y < 8 ? 0.03 : 0.014);
  }
  for (const [x, z, x1, y1, z1] of [[3.25, -15.5, -3.4, 5.9, -19], [3.25, -15.5, -3.4, 6.1, -9], [3.25, -43, -3.25, 9, -57], [3.25, -43, -3.25, 9, -29], [-3.25, -29, 3.5, 6, -24]]) hang([x, 8.8, z], [x1, y1, z1], 0.35);

  for (const [x, z, turn] of [[-3.15, -12.4, 0.2], [-3.1, -13.1, 0.12], [3.05, -20.4, -0.15], [3.1, -21.2, -0.1], [3.1, -21.9, -0.2], [-3.1, -33, 0.1], [3.1, -37, -0.1]]) bicycle(mesh, x, z, turn, [0x2d3a4a, 0x7a2f28, 0xb9b7b0, 0x3d4a39][Math.floor(random() * 4)]);

  // A drinks machine
  mesh.box(2.72, 3.55, 0.05, 1.85, -26.3, -25.2, { color: 0xd8d9da });
  mesh.quad([[2.71, 0.95, -26.2], [2.71, 0.95, -25.3], [2.71, 1.75, -25.3], [2.71, 1.75, -26.2]], [[0, 0], [0.9, 0], [0.9, 0.8], [0, 0.8]], { mat: MAT.inside, color: 0xf2f6fa, lamp: LAMP.cool, bright: 1, seed: 200 });
  mesh.lamps.push({ lamp: LAMP.cool, center: [2.68, 1.35, -25.75], out: [-1, 0, 0], side: [0, 0, 1], width: 0.9, height: 0.8, power: 1.6, around: false });

  // Boards in front of the shops
  for (const [x, z, word] of [[-2.75, -5.4, 0], [2.7, -10.6, 5], [-2.7, -27.4, 4], [2.75, -33.5, 4]]) {
    for (const s of [-1, 1]) mesh.quad([[x - 0.24, 0, z + s * 0.2], [x + 0.24, 0, z + s * 0.2], [x + 0.24, 0.95, z + s * 0.02], [x - 0.24, 0.95, z + s * 0.02]], [[0, 0], [1, 0], [1, 1], [0, 1]], { mat: MAT.sign, color: 0x2a2f2c, seed: word });
  }

  // A pine that leans out over a wall
  mesh.tube([[-4.4, 0, -52], [-4.2, 3, -51.6], [-3.5, 5.2, -51.8], [-2.5, 6.6, -51.2]], [0.2, 0.17, 0.12, 0.05], { mat: MAT.wood, color: 0x4a382a }, 8);
  for (const [x, y, z, s] of [[-2.5, 6.7, -51.2, 1], [-3.4, 5.9, -52.3, 1.1], [-3.9, 7.2, -51.5, 1.2], [-3.1, 5.3, -50.6, 0.8]]) mesh.leaves([x, y, z], [1.2 * s, 0.35 * s, 1.1 * s], 1100, 0x2f4a2c, 0.1);
}

function bicycle(mesh, x, z, turn, color) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const before = mesh.place;
  mesh.place = (along, y, side) => [x + side * c + along * s, y, z - along * c + side * s];
  bicycleParts((points, radius, look) => mesh.tube(points, radius, look, 5), color);
  mesh.place = before;
}

// Shared with the one that somebody rides
export function bicycleParts(tube, color) {
  const black = { color: 0x1a1a1b };
  const paint = { mat: MAT.metal, color };
  for (const at of [-0.52, 0.52]) {
    const ring = Array.from({ length: 19 }, (_, i) => [at + Math.cos((i / 18) * Math.PI * 2) * 0.32, 0.33 + Math.sin((i / 18) * Math.PI * 2) * 0.32, 0]);
    tube(ring, 0.018, black);
    for (let i = 0; i < 5; i++) tube([[at + Math.cos(i * 0.63) * 0.3, 0.33 + Math.sin(i * 0.63) * 0.3, 0], [at - Math.cos(i * 0.63) * 0.3, 0.33 - Math.sin(i * 0.63) * 0.3, 0]], 0.004, { color: 0x8a8c8e, fine: true });
  }
  tube([[-0.52, 0.33, 0], [-0.08, 0.3, 0], [0.4, 0.72, 0]], 0.018, paint);
  tube([[-0.08, 0.3, 0], [-0.2, 0.82, 0]], 0.017, paint);
  tube([[-0.52, 0.33, 0], [-0.18, 0.66, 0]], 0.012, paint);
  tube([[0.52, 0.33, 0], [0.38, 0.98, 0]], 0.017, paint);
  tube([[0.3, 1.02, -0.27], [0.4, 0.99, -0.1], [0.4, 0.99, 0.1], [0.3, 1.02, 0.27]], 0.014, black);
  tube([[-0.33, 0.85, 0], [-0.08, 0.86, 0]], 0.05, black);
  // The basket
  for (const y of [0.72, 0.84, 0.96]) tube([[0.5, y, -0.15], [0.78, y, -0.17], [0.78, y, 0.17], [0.5, y, 0.15], [0.5, y, -0.15]], 0.008, { color: 0x55585a, fine: true });
  for (const [a, b] of [[0.5, -0.15], [0.78, -0.17], [0.78, 0.17], [0.5, 0.15], [0.78, 0], [0.64, 0.16], [0.64, -0.16]]) tube([[a, 0.7, b], [a, 0.97, b]], 0.007, { color: 0x55585a, fine: true });
}
