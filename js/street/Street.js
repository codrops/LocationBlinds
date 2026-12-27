import { direction } from '../daylight.js';
import { figure } from './figure.js';
import { program, target, texture, vertices } from './gl.js';
import { camera, fromLamp, invert, parallel } from './matrix.js';
import { LAMP, cross, generator, normalize } from './Mesh.js';
import { FIELDS, People } from './People.js';
import { FLOAT, decorate, falling } from './season.js';
import * as shaders from './shaders.js';
import { HALF, NOREN, SHADOWS, town } from './town.js';

// The view: from a window one floor up, over a street that runs away from it
const VIEW = {
  eye: [-0.6, 5.3, 0],
  heading: 84, // compass degrees: towards the hills in the east
  half: 0.58, // half the picture's height at a distance of 1
  shift: [0.04, 0.2], // where the point straight ahead lies, from the middle, in halves
  near: 0.5,
  far: 260,
};

const SAMPLES = 320; // how many times the light is gathered
const MAX_WIDTH = 2000;
const TURNED = 0.3; // degrees the sun moves before its light is gathered again
const SUN_SAMPLES = 90; // how many times that is done
const SETTLE = 1.5; // how fast the weather changes to what has just come in
const BOX = [[-HALF - 9, -0.1, -132], [HALF + 9, 12, 9]]; // everything that throws a shadow
const GROUPS = [LAMP.shop, LAMP.lantern, LAMP.home, LAMP.cool];
const WORDS = ['茶', 'めし', '本', '酒', '珈琲', 'そば'];
const CLOTH = 14; // pieces across a curtain
const clamp = (value) => Math.min(Math.max(value, 0), 1);
const smooth = (from, to, value) => {
  const p = clamp((value - from) / (to - from));
  return p * p * (3 - 2 * p);
};

// The street itself doesn't move. How light reaches every point of it is gathered bit by bit into
// textures, one set of random directions after the other: from the sky, the sun, the ground and each kind
// of lamp. Every frame then only gives each of them its colour, and adds what does move
export class Street {
  constructor(canvas, { people = true } = {}) {
    this.canvas = canvas;
    this.time = 40;
    this.blown = [0, 0];
    this.quality = 1;
    this.slow = 1 / 60;
    this.detail = 1; // less on a slow computer
    this.samples = 0;
    this.sunLeft = 0;
    this.batch = 1; // how much light to gather at once
    this.rested = 0;
    this.late = 0;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL2 with float textures is needed');
    this.gl = gl;
    const make = (vertex, fragment) => program(gl, shaders[`${vertex}Vertex`], shaders[`${fragment}Fragment`]);
    this.programs = {
      shadow: make('shadow', 'shadow'),
      gather: make('gather', 'gather'),
      add: make('full', 'add'),
      place: make('full', 'place'),
      people: make('people', 'people'),
      flat: make('people', 'mask'),
      under: make('under', 'under'),
      cloth: make('cloth', 'cloth'),
      shape: make('shape', 'shape'),
      steam: make('steam', 'steam'),
      picture: make('full', 'picture'),
    };
    this.empty = gl.createVertexArray();
    this.noise = noiseTexture(gl);
    this.words = wordTexture(gl);
    this.build();
    this.people = people && new People();
    this.maps = {
      sky: target(gl, 1024, 4096, [], { depth: 'shadow' }),
      sun: target(gl, 1024, 4096, [], { depth: 'shadow' }),
      ground: target(gl, 1024, 4096, [], { depth: 'shadow' }),
      lamps: GROUPS.map(() => target(gl, 1024, 1024, [], { depth: 'shadow' })),
      still: target(gl, 1024, 4096, [], { depth: 'shadow' }),
    };
  }

  build() {
    const { gl } = this;
    const mesh = town();
    this.town = { ...this.upload(mesh), lamps: mesh.lamps };

    const body = figure();
    this.figure = vertices(gl, [[body.position, 3], [body.normal, 3], [body.part, 2]], body.index);
    this.figure.count = body.count;
    this.crowd = gl.createBuffer();
    this.under = { array: gl.createVertexArray() };
    for (const { array } of [this.figure, this.under]) {
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crowd);
      let from = 0;
      [4, 4, 3, 3, 4, 2].forEach((size, i) => {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, size, gl.FLOAT, false, FIELDS * 4, from * 4);
        gl.vertexAttribDivisor(3 + i, 1);
        from += size;
      });
    }
    gl.bindVertexArray(null);
    this.cloth = curtains(gl);
    this.shapes = shapes(gl);
    const doors = NOREN.filter(({ word, from }) => word === 1 && from[2] > -60).sort((a, b) => b.from[2] - a.from[2]);
    this.steam = Array.from({ length: 4 }, (_, i) => {
      const { from, to } = doors[i % 2] ?? doors[0];
      return [from[0] - Math.sign(from[0]) * 0.1, 2.0, (i < 2 ? from[2] : to[2]) + 0.1];
    }).flat();
  }

  // A mesh on the graphics card: everything, and only what throws shadows
  upload(mesh) {
    const { gl } = this;
    const position = new Float32Array(mesh.position);
    const all = vertices(gl, [
      [position, 3],
      [new Int8Array(mesh.normal), 3, { type: gl.BYTE, normalized: true, stride: 4 }],
      [new Float32Array(mesh.uv), 2],
      [new Uint8Array(mesh.color), 3, { type: gl.UNSIGNED_BYTE, normalized: true, stride: 4 }],
      [new Uint8Array(mesh.info), 4, { type: gl.UNSIGNED_BYTE, normalized: true }],
    ], new Uint32Array(mesh.index));
    const solid = vertices(gl, [[position, 3]], new Uint32Array(mesh.shadow));
    return { all, solid, count: mesh.index.length, shadows: mesh.shadow.length, ground: mesh.ground ?? 0 };
  }

  // What the calendar puts into the street. Its light has to be gathered again after that
  setSeason(season) {
    if (season.name === this.season?.name) return;
    const { gl } = this;
    this.season = season;
    this.falling = falling(season);
    for (const { array, buffers, index } of this.extra ? [this.extra.all, this.extra.solid] : []) {
      gl.deleteVertexArray(array);
      [...buffers, index].forEach((buffer) => gl.deleteBuffer(buffer));
    }
    const mesh = decorate(season);
    this.extra = this.upload(mesh);
    const lamps = [...this.town.lamps, ...mesh.lamps];
    this.lamps = GROUPS.map((group) => chances(lamps.filter(({ lamp }) => lamp === group)));
    // The lamps that matter most to whoever walks by
    this.near = lamps
      .map((lamp) => ({ ...lamp, amount: (lamp.power * lamp.width * lamp.height) / (lamp.around ? 4 : Math.PI) }))
      .map((lamp) => ({ ...lamp, weight: lamp.amount / (4 + Math.abs(lamp.center[2] + 7)) }))
      .filter(({ center }) => center[1] < 5.6)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 20);
    if (this.people) this.people.all = [];
    if (!this.size) return;
    this.lay();
    this.start();
  }

  // How far away everything is, which doesn't change with the light
  lay() {
    const { gl } = this;
    this.depths.forEach((set, i) => {
      set.bind();
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.gather(i ? -1 : 1, [0, 0], true);
    });
  }

  resize(width, height, ratio) {
    this.window = [width, height, ratio];
    const scale = Math.min(ratio, 1.5, MAX_WIDTH / width) * this.detail;
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (w === this.size?.[0] && h === this.size[1]) return;
    const { gl } = this;
    this.size = [w, h];
    this.camera = camera({ ...VIEW, aspect: w / h });
    this.back = invert(this.camera);
    [this.sets, this.part, this.depths].flat().forEach((set) => set?.discard());
    const half = [Math.ceil(w / 2), Math.ceil(h / 2)];
    const four = [gl.RGBA16F, gl.RGBA16F, gl.RGBA16F, gl.RGBA16F];
    this.sets = [[w, h], half].map((size) => target(gl, ...size, four));
    this.part = [[w, h], half].map((size) => target(gl, ...size, four, { depth: 'buffer', filter: gl.NEAREST }));
    this.depths = [[w, h], half].map((size) => target(gl, ...size, [], { depth: 'texture' }));
    this.lay();
    this.fit();
    this.start();
  }

  fit() {
    const { gl } = this;
    const [w, h] = this.size.map((value) => Math.round(value * this.quality));
    Object.values(this.frames ?? {}).forEach((set) => set.discard());
    const half = [Math.ceil(w / 2), Math.ceil(h / 2)];
    this.frames = {
      many: target(gl, w, h, [gl.RGBA16F], { depth: 'buffer', samples: 4 }),
      one: target(gl, w, h, [gl.RGBA16F]),
      blur: target(gl, ...half, [gl.RGBA16F], { levels: 7 }),
      mirror: target(gl, ...half, [gl.RGBA16F], { levels: 6, depth: 'buffer' }),
      mask: target(gl, ...half, [gl.RGBA8]),
    };
  }

  // Draws fewer pixels when the frames take too long
  pace(delta) {
    this.slow = this.finished ? this.slow * 0.96 + delta * 0.04 : 1 / 60;
    if (this.slow < 1 / 42 || this.quality < 0.5) return;
    this.quality *= 0.82;
    this.slow = 1 / 60;
    this.fit();
  }

  // The light at this moment, from daylight(), and the hour on the clocks there
  setLight(light, hour) {
    const [sun, moon, from] = [light.sun, light.moon, direction(light.from)].map(ahead);
    // After sunset little of the glow finds its way into a street, and the moon hardly shows next to the lamps
    const key = light.sun[1] < 0 ? light.key.map((value) => value * 0.25) : light.key;
    const night = smooth(-0.07, -0.21, light.sun[1]);
    const grey = light.shade[0] * 0.3 + light.shade[1] * 0.59 + light.shade[2] * 0.11;
    const shade = mixed(light.shade, [grey, grey, grey], 0.15 + 0.25 * night);
    const dim = (color) => color.map((value) => value * (1 - 0.45 * night));
    this.light = { ...light, key, shade, cloud: dim(light.cloud), dull: dim(light.dull), sun, moon, from };
    this.hour = hour;
    const moved = this.from ? Math.acos(Math.min(from.reduce((sum, value, i) => sum + value * this.from[i], 0), 1)) : 9;
    if (moved > (TURNED * Math.PI) / 180 && this.size && this.samples >= SAMPLES) this.turn();
  }

  setWeather(weather) {
    this.weather = weather;
    this.now ??= { ...weather };
  }

  // Starts gathering the light
  start() {
    this.samples = 0;
    this.sunLeft = 0;
    this.aim();
  }

  // The sun has moved: only its own part is gathered again, over what is there
  turn() {
    this.sunLeft = SUN_SAMPLES;
    this.aim();
  }

  aim() {
    const { gl } = this;
    this.from = this.light.from;
    this.sunLight = parallel(this.from, BOX);
    this.throwShadow(this.maps.still, this.sunLight);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  get ready() {
    return this.samples > 11;
  }

  get finished() {
    return this.samples >= SAMPLES && !this.sunLeft;
  }

  // Gathers some more light, as much as the computer manages next to everything else
  work() {
    if (!this.size || this.finished || !this.caughtUp()) return;
    const { gl } = this;
    for (let i = 0; i < this.batch && !this.finished; i++) {
      if (this.samples < SAMPLES) this.sample(this.samples++);
      else this.sampleSun(this.sunLeft--);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.asked = performance.now();
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  // Whether the last batch is done. A slow computer gets smaller ones and a rest in between
  caughtUp() {
    const { gl, fence } = this;
    const now = performance.now();
    if (!fence) return now > this.rested;
    if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(fence);
    this.fence = undefined;
    const took = now - this.asked;
    this.late = took / this.batch > 90 ? this.late + 1 : 0;
    if (took < 21) this.batch = Math.min(this.batch + 1, 3);
    else if (took > 34) {
      this.batch = 1;
      this.rested = now + Math.min(took, 400);
      // Three times in a row: it isn't just busy with something else
      if (this.late > 2 && this.detail > 0.4) {
        this.late = 0;
        this.detail *= 0.65;
        this.resize(...this.window);
        return false;
      }
    }
    return now >= this.rested;
  }

  throwShadow(map, light, { ground = true } = {}) {
    const { gl } = this;
    const { shadow } = this.programs;
    map.bind();
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    shadow.use();
    shadow.set({ uLight: light });
    for (const part of [this.town, this.extra]) {
      const from = ground ? 0 : part.ground;
      gl.bindVertexArray(part.solid.array);
      gl.drawElements(gl.TRIANGLES, part.shadows - from, gl.UNSIGNED_INT, from * 4);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  sample(k) {
    const { gl, maps } = this;
    const at = (i) => (0.5 + (k + 1) * STEPS[i]) % 1;

    // Any direction above the horizon, all as likely
    const height = at(0) * 0.985 + 0.015;
    const turn = at(1) * Math.PI * 2;
    const flat = Math.sqrt(1 - height * height);
    const sky = [Math.cos(turn) * flat, height, Math.sin(turn) * flat];
    const low = at(2) * 0.985 + 0.015;
    const round = at(3) * Math.PI * 2;
    const ground = [Math.cos(round) * Math.sqrt(1 - low * low), -low, Math.sin(round) * Math.sqrt(1 - low * low)];
    const sun = this.shineSun(at);

    const light = { sky: parallel(sky, BOX), ground: parallel(ground, BOX) };
    this.throwShadow(maps.sky, light.sky);
    this.throwShadow(maps.ground, light.ground, { ground: false });
    const lamps = this.lamps.map((group, i) => {
      const found = group.pick(at(7 + i));
      const { center, out, side, width, height: tall, around, amount } = found;
      const [a, b] = [at(11) - 0.5, at(12) - 0.5];
      const up = cross(out, side);
      let point;
      let way = out;
      if (around) {
        const y = 1 - 2 * at(13);
        const angle = at(14) * Math.PI * 2;
        way = [Math.cos(angle) * Math.sqrt(1 - y * y), y, Math.sin(angle) * Math.sqrt(1 - y * y)];
        point = center.map((value, n) => value + way[n] * width * 0.5);
      } else point = center.map((value, n) => value + side[n] * a * width + up[n] * b * tall);
      const matrix = fromLamp(point, way);
      this.throwShadow(maps.lamps[i], matrix);
      return { point, way, matrix, amount };
    });

    this.last = { sky, ground, light, lamps };
    this.addUp(at, sun, 1 / (k + 1));
  }

  // First quickly away from where the sun was, then slowly, to get rid of the grain
  sampleSun(left) {
    const at = (i) => (0.5 + (SUN_SAMPLES - left + 1) * STEPS[i]) % 1;
    const { gl, sets } = this;
    const only = (buffers) => {
      for (const { framebuffer } of sets) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.drawBuffers(buffers);
      }
    };
    const sun = this.shineSun(at);
    only([gl.NONE, gl.COLOR_ATTACHMENT1, gl.NONE, gl.NONE]);
    this.addUp(at, sun, 1 / Math.max(9, SUN_SAMPLES - 30 - left), true);
    only([0, 1, 2, 3].map((i) => gl.COLOR_ATTACHMENT0 + i));
  }

  // The shadows from one point of the sun
  shineSun(at) {
    const from = normalize(this.from.map((value, i) => value + (at(4 + i) - 0.5) * 0.012));
    const light = parallel(from, BOX);
    this.throwShadow(this.maps.sun, light);
    return { from, light };
  }

  // Draws the street with the shadows of this round, and adds it to the average
  addUp(at, sun, share, onlySun = false) {
    const { gl, maps } = this;
    const { sky, ground, light, lamps } = this.last;
    const { gather, add } = this.programs;
    this.part.forEach((part, i) => {
      part.bind();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const jitter = [(at(15) - 0.5) * (2 / part.width), (at(16) - 0.5) * (2 / part.height)];
      gather.use();
      gather.textures({ uNoise: this.noise, uWords: this.words, uSkyMap: maps.sky.depth, uSunMap: maps.sun.depth, uGroundMap: maps.ground.depth, uLampMap: maps.lamps.map(({ depth }) => depth) });
      gather.set({ uSkyLight: light.sky, uSunLight: sun.light, uGroundLight: light.ground, uSkyFrom: sky, uSunFrom: sun.from, uGroundFrom: ground });
      gl.uniformMatrix4fv(gather.uniform('uLampLight'), false, lamps.flatMap(({ matrix }) => matrix));
      gl.uniform3fv(gather.uniform('uLampAt'), lamps.flatMap(({ point }) => point));
      gl.uniform4fv(gather.uniform('uLampOut'), lamps.flatMap(({ way, amount }) => [...way, amount]));
      this.gather(i ? -1 : 1, jitter);

      this.sets[i].bind();
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, share);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      if (onlySun) gl.colorMask(false, true, false, false);
      add.use();
      add.textures({ uPart: part.textures });
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    });
  }

  gather(flip, jitter, onlyDepth) {
    const { gl } = this;
    const { gather } = this.programs;
    gather.use();
    if (onlyDepth) {
      const { maps } = this;
      gather.textures({ uNoise: this.noise, uWords: this.words, uSkyMap: maps.sky.depth, uSunMap: maps.sun.depth, uGroundMap: maps.ground.depth, uLampMap: maps.lamps.map(({ depth }) => depth) });
    }
    const [x, y, z] = VIEW.eye;
    gather.set({ uCamera: this.camera, uJitter: jitter, uFlip: flip, uEye: [x, y * flip, z] });
    for (const { all, count } of [this.town, this.extra]) {
      gl.bindVertexArray(all.array);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    }
  }

  // settle: seconds for the weather and the people to catch up, also when nothing else moves
  render(delta, exposure = 1, settle = delta) {
    const { gl, frames, canvas } = this;
    this.time += delta;
    this.pass(delta, settle);
    const values = this.values();
    const { width: wide, height: tall } = frames.many;
    // Not before there is a new picture to put there: it empties the canvas
    if (canvas.width !== wide || canvas.height !== tall) [canvas.width, canvas.height] = [wide, tall];
    const { sets } = this;

    if (this.people) {
      const { light, now, hour, season } = this;
      const { feast } = season;
      const scene = { hour, feast, float: feast === 'festival' ? FLOAT : undefined, rain: now.rain, snow: now.snow, sunny: (1 - now.closed) * smooth(18, 32, (Math.asin(light.sun[1]) * 180) / Math.PI), winter: light.winter };
      if (!this.people.all.length) this.people.fill(scene);
      this.people.step(delta, scene, settle);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crowd);
      gl.bufferData(gl.ARRAY_BUFFER, this.people.data, gl.DYNAMIC_DRAW);
    }
    this.drawMask(values);

    // The street upside down, as the wet ground shows it
    frames.mirror.bind();
    this.drawPlace(sets[1], this.depths[1], -1, values, frames.mirror);
    this.drawMoving(-1, values);
    gl.bindTexture(gl.TEXTURE_2D, frames.mirror.textures[0]);
    gl.generateMipmap(gl.TEXTURE_2D);

    frames.many.bind();
    this.drawPlace(sets[0], this.depths[0], 1, values, frames.many);
    this.drawMoving(1, values);

    const { width, height } = frames.many;
    const copy = (from, to, filter) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.framebuffer);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, to.width, to.height, gl.COLOR_BUFFER_BIT, filter);
    };
    copy(frames.many, frames.one, gl.NEAREST);
    copy(frames.one, frames.blur, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, frames.blur.textures[0]);
    gl.generateMipmap(gl.TEXTURE_2D);

    const { picture } = this.programs;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    picture.use();
    picture.textures({ uNoise: this.noise, uScene: frames.one.textures[0], uBlur: frames.blur.textures[0] });
    picture.set({ ...values, uResolution: [canvas.width, canvas.height], uExposure: this.exposure() * exposure });
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // The weather goes over to the latest, and the wind carries the clouds along
  pass(delta, settle) {
    const { now, weather, blown } = this;
    for (const name in now) {
      now[name] += (weather[name] - now[name]) * (1 - Math.exp(-settle * SETTLE));
      if (Math.abs(weather[name] - now[name]) < 0.01) now[name] = weather[name];
    }
    const [x, , z] = ahead(direction({ heading: now.from + 180, height: 0 }));
    const speed = 0.004 + now.wind * 0.0012;
    blown[0] += x * speed * delta;
    blown[1] += z * speed * delta;
  }

  // What the eyes, or a camera, would make of this much light
  exposure() {
    const { light } = this;
    const [r, g, b] = light.shade;
    const around = r * 0.3 + g * 0.59 + b * 0.11 + light.key[1] * 0.14;
    return 1.3 / (around * 1.15 + 0.3);
  }

  values() {
    const { light, now, hour, falling: fall, season } = this;
    const between = (a, b, c, d) => smooth(a, b, hour) * (1 - smooth(c, d, hour));
    const dusk = 1 - smooth(-3, 7, (Math.asin(light.sun[1]) * 180) / Math.PI);
    const gloom = Math.max(dusk, now.closed * 0.6);
    const shops = Math.max(between(9.6, 10.4, 20.6, 22.8), 0.05);
    const homes = Math.max(smooth(16.5, 18.5, hour) * (1 - smooth(22.4, 24, hour)), hour > 6 && hour < 8 ? 0.6 : 0.09);
    // Nobody goes to bed early at New Year
    const late = season.feast === 'newyear' ? 0.25 : 1;
    const flat = ({ away, near }) => [...away, ...near];
    return {
      uKey: light.key,
      uAround: light.shade,
      uSunFrom: this.from,
      uBounce: light.shade.map((value, i) => (value * 0.4 + light.key[i] * 0.14) * 0.5),
      uLevels: [shops * (0.8 + 0.3 * dusk), (hour > 12 ? 1 - 0.6 * late * smooth(23, 24, hour) : 1 - 0.6 * late) * gloom * 2.3, homes * Math.max(gloom, 0.15) * 0.45, 0.8],
      uFog: now.fog,
      uAir: mixed(light.low.away, light.low.near, 0.35).map((value) => value * 0.72 + 0.012),
      uHigh: flat(light.high),
      uMiddle: flat(light.middle),
      uLow: flat(light.low),
      uCloud: light.cloud,
      uDull: light.dull,
      uSun: light.sun,
      uMoon: light.moon,
      uGlow: light.glow,
      uMoonlight: light.moonlight,
      uStars: light.stars,
      uClouds: now.clouds,
      uClosed: now.closed,
      uBlown: this.blown,
      uNight: smooth(-4, -12, (Math.asin(light.sun[1]) * 180) / Math.PI),
      uTime: this.time,
      uWet: now.wet,
      uRain: now.rain,
      uSnow: now.snow,
      uSnowed: now.snowed,
      uWind: now.wind,
      uSlant: Math.sin(((now.from + 180 - VIEW.heading) * Math.PI) / 180) * now.wind,
      uSunLight: this.sunLight,
      uFall: [...fall.color, fall.amount * (1 - 0.6 * now.snow)],
      uFallen: fall.trees.flat(),
      uLeaf: fall.size,
    };
  }

  // Where people keep the sun and the sky off the ground
  drawMask(values) {
    const { gl, frames, people } = this;
    const { flat, under } = this.programs;
    frames.mask.bind();
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!people?.count) return;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    under.use();
    under.set({ uCamera: this.camera });
    gl.bindVertexArray(this.under.array);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, people.count);
    if (this.from[1] > 0.07 && values.uKey[1] > 0.02) {
      flat.use();
      flat.set({ uCamera: this.camera, uFlip: 1, uTime: this.time, uFlat: this.from });
      gl.bindVertexArray(this.figure.array);
      gl.drawElementsInstanced(gl.TRIANGLES, this.figure.count, gl.UNSIGNED_SHORT, 0, people.count);
    }
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
  }

  drawPlace(set, depth, flip, values, { width, height }) {
    const { gl, frames } = this;
    const { place } = this.programs;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.ALWAYS);
    place.use();
    const [uColor, uSkyPart, uLampPart, uShine] = set.textures;
    // A picture can't be read while it is being drawn, and the mirror has no ground to reflect in
    place.textures({ uNoise: this.noise, uColor, uSkyPart, uLampPart, uShine, uDepth: depth.depth, uMask: frames.mask.textures[0], uMirror: flip > 0 ? frames.mirror.textures[0] : this.noise });
    place.set({ ...values, uResolution: [width, height], uBack: this.back, uEye: VIEW.eye, uFlip: flip });
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LEQUAL);
  }

  drawMoving(flip, values) {
    const { gl, people, near } = this;
    const { cloth, shape, steam, people: crowd } = this.programs;
    const [x, y, z] = VIEW.eye;
    const shared = { ...values, uCamera: this.camera, uFlip: flip, uEye: [x, y * flip, z], uFlat: [0, 0, 0] };
    const lit = (made) => {
      made.use();
      made.textures({ uSunMap: this.maps.still.depth, uNoise: this.noise, uWords: this.words });
      made.set(shared);
      gl.uniform4fv(made.uniform('uNear'), near.flatMap(({ center, amount }) => [...center, amount]));
      gl.uniform4fv(made.uniform('uNearOut'), near.flatMap(({ out, around, lamp }) => [...(around ? [0, 0, 0] : out), lamp]));
    };

    // Shapes behind the paper only take light away
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-3, -3);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    shape.use();
    shape.set(shared);
    if (people) {
      gl.bindVertexArray(this.shapes.array);
      gl.drawArrays(gl.TRIANGLES, 0, this.shapes.count);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.polygonOffset(-1, -1);
    lit(cloth);
    gl.bindVertexArray(this.cloth.array);
    gl.drawElements(gl.TRIANGLES, this.cloth.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    if (people?.count) {
      lit(crowd);
      crowd.set({ uClear: 0 });
      gl.bindVertexArray(this.figure.array);
      const draw = () => gl.drawElementsInstanced(gl.TRIANGLES, this.figure.count, gl.UNSIGNED_SHORT, 0, people.count);
      if (flip > 0) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      draw();
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      crowd.set({ uClear: 1 });
      draw();
    }
    if (flip > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      lit(steam);
      gl.uniform3fv(steam.uniform('uFrom'), this.steam);
      gl.bindVertexArray(this.empty);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 48);
      gl.depthMask(true);
    }
    gl.disable(gl.BLEND);
  }
}

// Steps that spread the samples evenly, one for each thing that is chosen at random
const STEPS = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59].map((prime) => Math.sqrt(prime) % 1);

const mixed = (a, b, p) => a.map((value, i) => value + (b[i] - value) * p);

// Compass directions as seen from the window: ahead is -z
function ahead([x, y, z]) {
  const turn = (VIEW.heading * Math.PI) / 180;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [x * c + z * s, y, z * c - x * s];
}

// Picks a lamp: the brighter and the closer to the window, the more often. What comes out is right on average
function chances(lamps) {
  const weights = lamps.map(({ power, width, height, center }) => (power * width * height) / (6 + Math.hypot(...center.map((value, i) => value - VIEW.eye[i]))));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return {
    pick(p) {
      let rest = p * total;
      let i = 0;
      while (i < lamps.length - 1 && rest > weights[i]) rest -= weights[i++];
      const lamp = lamps[i];
      const area = lamp.power * lamp.width * lamp.height;
      const often = weights[i] / total;
      // A lantern only shines into the cone the shadows are drawn for: a part of all directions
      const amount = lamp.around ? -(area / 4 / 0.2887) : area / Math.PI;
      return { ...lamp, amount: amount / often };
    },
  };
}

function noiseTexture(gl) {
  const random = generator(7);
  const made = texture(gl, gl.R16F, 256, 256, { wrap: gl.REPEAT });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RED, gl.FLOAT, Float32Array.from({ length: 65536 }, random));
  return made;
}

// The words on signs and curtains, one next to the other, written from top to bottom
function wordTexture(gl) {
  const [width, height] = [256, 512];
  const canvas = new OffscreenCanvas(width * WORDS.length, height);
  const context = canvas.getContext('2d');
  context.fillRect(0, 0, canvas.width, height);
  context.fillStyle = '#fff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  WORDS.forEach((word, i) => {
    const letters = [...word];
    const size = letters.length > 1 ? 210 : 236;
    context.font = `700 ${size}px "Zen Old Mincho", "Hiragino Mincho ProN", serif`;
    letters.forEach((letter, k) => context.fillText(letter, (i + 0.5) * width, height * (0.5 + (k - (letters.length - 1) / 2) * 0.45)));
  });
  const made = texture(gl, gl.R8, canvas.width, height, { levels: 6 });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  return made;
}

function curtains(gl) {
  const lists = { position: [], out: [], cloth: [], color: [], size: [] };
  const index = [];
  NOREN.forEach(({ from, to, drop, color, word }, n) => {
    const across = to.map((value, i) => value - from[i]);
    const width = Math.hypot(...across);
    const out = [-Math.sign(from[0]) || 0, 0, from[0] && Math.abs(across[2]) > 0.1 ? 0 : 1];
    const tint = [16, 8, 0].map((shift) => (((color >> shift) & 255) / 255) ** 2.2);
    const panels = Math.max(Math.round(width / 0.42), 2);
    const gap = 0.012 / width;
    for (let panel = 0; panel < panels; panel++) {
      const start = lists.position.length / 3;
      const pieces = Math.ceil(CLOTH / panels);
      for (let row = 0; row <= 8; row++) {
        for (let i = 0; i <= pieces; i++) {
          const u = (panel + i / pieces) / panels + (i === 0 ? gap : i === pieces ? -gap : 0) * (row > 1 ? 1 : 0);
          lists.position.push(...from.map((value, k) => value + across[k] * u - (k === 1 ? (row / 8) * drop : 0)));
          lists.out.push(...out);
          lists.cloth.push(u, row / 8, (n * 0.37 + panel * 0.013) % 1, word);
          lists.color.push(...tint);
          lists.size.push(width, drop);
        }
      }
      for (let row = 0; row < 8; row++) {
        for (let i = 0; i < pieces; i++) {
          const a = start + row * (pieces + 1) + i;
          index.push(a, a + 1, a + pieces + 2, a, a + pieces + 2, a + pieces + 1);
        }
      }
    }
  });
  const sizes = { position: 3, out: 3, cloth: 4, color: 3, size: 2 };
  const made = vertices(gl, Object.entries(lists).map(([name, list]) => [new Float32Array(list), sizes[name]]), new Uint32Array(index));
  return { ...made, count: index.length };
}

function shapes(gl) {
  const position = [];
  const at = [];
  SHADOWS.forEach(({ corners, width, height }, n) => {
    const places = [[0, 0], [width, 0], [width, height], [0, height]];
    // About every second window has somebody in it
    if (n % 2) return;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      position.push(...corners[i]);
      at.push(...places[i], width, (n * 0.618) % 1);
    }
  });
  const made = vertices(gl, [[new Float32Array(position), 3], [new Float32Array(at), 4]]);
  return { ...made, count: position.length / 3 };
}
