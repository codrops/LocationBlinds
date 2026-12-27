// Collects boxes, roofs and tubes into one mesh. Metres: x to the right, y up, the street runs along -z

export const MAT = { plain: 0, wood: 1, boards: 2, plaster: 3, tile: 4, brick: 5, stone: 6, paving: 7, paper: 8, inside: 9, metal: 10, leaf: 11, sign: 12, reed: 13, petal: 14 };

// Lights that go on and off together
export const LAMP = { none: 0, shop: 1, lantern: 2, home: 3, cool: 4 };

const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

export class Mesh {
  constructor() {
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.color = [];
    this.info = []; // material, lamp, brightness, a random number
    this.index = [];
    this.shadow = []; // the triangles that throw shadows: everything but the finest parts
    this.place = (u, y, v) => [u, y, v];
    this.lamps = [];
    this.random = generator(5);
  }

  // Corners a, b, c, d go around; uvs are in metres. normals: one for each corner, for what is round
  quad(corners, uvs, { mat = MAT.plain, color = 0x888888, lamp = 0, bright = 0, seed = 0, fine = false, normals } = {}) {
    const at = this.position.length / 3;
    const points = corners.map((corner) => this.place(...corner));
    const flat = normals ? undefined : normalOf(points[0], points[1], points[3], points[2]);
    const zero = normals && this.place(0, 0, 0);
    const tint = rgb(color);
    points.forEach((point, i) => {
      const normal = flat ?? normalize(this.place(...normals[i]).map((value, k) => value - zero[k]));
      this.position.push(...point);
      this.normal.push(...normal.map((value) => Math.round(value * 127)), 0);
      this.uv.push(...uvs[i]);
      this.color.push(...tint, 255);
      this.info.push(mat, lamp, Math.round(bright * 100), seed);
    });
    const triangles = [at, at + 1, at + 2, at, at + 2, at + 3];
    this.index.push(...triangles);
    if (!fine) this.shadow.push(...triangles);
  }

  box(u0, u1, y0, y1, v0, v1, look = {}) {
    const p = (u, y, v) => [u, y, v];
    if (look.mat === MAT.sign) {
      // The word fills the two broad sides
      const whole = [[0, 0], [1, 0], [1, 1], [0, 1]];
      this.quad([p(u0, y0, v0), p(u0, y0, v1), p(u0, y1, v1), p(u0, y1, v0)], whole, look);
      this.quad([p(u1, y0, v1), p(u1, y0, v0), p(u1, y1, v0), p(u1, y1, v1)], whole, look);
      this.quad([p(u0, y0, v1), p(u1, y0, v1), p(u1, y1, v1), p(u0, y1, v1)], whole.map(() => [-1, -1]), look);
      return;
    }
    this.quad([p(u0, y0, v1), p(u1, y0, v1), p(u1, y1, v1), p(u0, y1, v1)], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], look);
    this.quad([p(u0, y0, v0), p(u0, y0, v1), p(u0, y1, v1), p(u0, y1, v0)], [[v0, y0], [v1, y0], [v1, y1], [v0, y1]], look);
    this.quad([p(u1, y0, v1), p(u1, y0, v0), p(u1, y1, v0), p(u1, y1, v1)], [[v1, y0], [v0, y0], [v0, y1], [v1, y1]], look);
    this.quad([p(u0, y1, v1), p(u1, y1, v1), p(u1, y1, v0), p(u0, y1, v0)], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], look);
    this.quad([p(u0, y0, v0), p(u1, y0, v0), p(u1, y0, v1), p(u0, y0, v1)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], look);
  }

  // A tube through points, given in place's coordinates
  tube(points, radius, look = {}, sides = 6) {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const along = normalize(b.map((value, k) => value - a[k]));
      const side = normalize(cross(along, Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(side, along);
      const radii = Array.isArray(radius) ? [radius[i], radius[i + 1]] : [radius, radius];
      const ring = (point, r, k) => {
        const angle = (k / sides) * Math.PI * 2;
        return point.map((value, n) => value + (side[n] * Math.cos(angle) + up[n] * Math.sin(angle)) * r);
      };
      for (let k = 0; k < sides; k++) {
        const [u0, u1] = [k / sides, (k + 1) / sides];
        this.quad([ring(a, radii[0], k), ring(a, radii[0], k + 1), ring(b, radii[1], k + 1), ring(b, radii[1], k)], [[u0, i], [u1, i], [u1, i + 1], [u0, i + 1]], look);
      }
    }
  }

  // A tiled roof from the ridge down to the eave. Every row of tiles lies a little over the next
  roof(u0, u1, eave, ridge, { near = true, color = 0x565a5f } = {}) {
    const [y0, v0] = eave;
    const [y1, v1] = ridge;
    const length = Math.hypot(y1 - y0, v1 - v0);
    const up = [(v0 - v1) / length, (y1 - y0) / length]; // out of the roof: y, v
    this.quad([[u0, y0, v0], [u1, y0, v0], [u1, y1, v1], [u0, y1, v1]], [[u0, 0], [u1, 0], [u1, length], [u0, length]], { mat: MAT.tile, color });
    this.quad([[u0, y0 - 0.09, v0 - 0.02], [u1, y0 - 0.09, v0 - 0.02], [u1, y0, v0], [u0, y0, v0]], [[u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1]], { mat: MAT.wood, color: 0x33281f });
    if (!near) return;
    const TILE = 0.27;
    const ROW = 0.24;
    const steps = near === 'close' ? 6 : 4;
    const across = Math.round((u1 - u0) / TILE);
    const rows = Math.round(length / ROW);
    const wave = Array.from({ length: steps + 1 }, (_, i) => 0.032 * Math.cos((i / steps) * Math.PI * 2) + 0.034);
    // Which way the wave faces
    const facing = Array.from({ length: steps + 1 }, (_, i) => normalize([((0.032 * Math.PI * 2 * across) / (u1 - u0)) * Math.sin((i / steps) * Math.PI * 2), up[0], up[1]]));
    const at = (tile, i, along, lift) => {
      const u = u0 + ((tile + i / steps) / across) * (u1 - u0);
      const s = along / length;
      return [u, y0 + (y1 - y0) * s + up[0] * lift, v0 + (v1 - v0) * s + up[1] * lift];
    };
    for (let row = 0; row < rows; row++) {
      const [a, b] = [(row / rows) * length, ((row + 1) / rows) * length];
      for (let tile = 0; tile < across; tile++) {
        const seed = Math.floor(this.random() * 255);
        for (let i = 0; i < steps; i++) {
          const uvs = [[i / steps, 0], [(i + 1) / steps, 0], [(i + 1) / steps, 1], [i / steps, 1]];
          const look = { mat: MAT.tile, color, seed, fine: true };
          this.quad([at(tile, i, a, wave[i] + 0.035), at(tile, i + 1, a, wave[i + 1] + 0.035), at(tile, i + 1, b, wave[i + 1]), at(tile, i, b, wave[i])], uvs, { ...look, normals: [facing[i], facing[i + 1], facing[i + 1], facing[i]] });
          this.quad([at(tile, i, a, row ? wave[i] : -0.05), at(tile, i + 1, a, row ? wave[i + 1] : -0.05), at(tile, i + 1, a, wave[i + 1] + 0.035), at(tile, i, a, wave[i] + 0.035)], uvs, look);
        }
      }
    }
    // The ridge
    this.box(u0 - 0.05, u1 + 0.05, y1 - 0.02, y1 + 0.26, v1 - 0.12, v1 + 0.12, { mat: MAT.tile, color });
  }

  // Many small leaves around a point
  leaves(center, size, count, color, leaf = 0.07, mat = MAT.leaf) {
    const { random } = this;
    for (let i = 0; i < count; i++) {
      const direction = normalize([random() - 0.5, random() - 0.5, random() - 0.5]);
      const far = Math.cbrt(0.25 + random() * 0.75);
      const point = center.map((value, k) => value + direction[k] * far * size[k]);
      const a = normalize([random() - 0.5, random() - 0.5, random() - 0.5]).map((value) => value * leaf);
      const b = normalize(cross(a, [random() - 0.5, random(), random() - 0.5])).map((value) => value * leaf * 0.5);
      const move = (x, y) => point.map((value, k) => value + a[k] * x + b[k] * y);
      this.quad([move(-1, 0), move(0, -1), move(1, 0), move(0, 1)], [[0, 0], [1, 0], [1, 1], [0, 1]], { mat, color, seed: Math.floor(random() * 255) });
    }
  }

  // A light: a surface that shines, facing out. Lanterns shine all around
  light(lamp, u, y, v, width, height, power = 1, around = false) {
    const center = this.place(u, y, v);
    const out = this.place(u, y, v + 1).map((value, i) => value - center[i]);
    const side = this.place(u + 1, y, v).map((value, i) => value - center[i]);
    this.lamps.push({ lamp, center, out, side, width, height, power, around });
  }
}

export function generator(seed) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const normalize = (a) => {
  const length = Math.hypot(...a) || 1;
  return a.map((value) => value / length);
};

function normalOf(a, b, d, c) {
  const minus = (p, q) => p.map((value, i) => value - q[i]);
  return normalize(cross(minus(c, a), minus(d, b)));
}
