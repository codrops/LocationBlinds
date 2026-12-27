import { generator } from './Mesh.js';
import { DOORS, HALF } from './town.js';

const MAX = 90;
const NEAR = 6; // where people come into the street and leave it
const FAR = -112;
export const FIELDS = 20; // numbers for each person

const linear = (hex) => [16, 8, 0].map((shift) => (((hex >> shift) & 255) / 255) ** 2.2);
const COATS = [0x1b1d22, 0x23272f, 0x2c2a28, 0x3b3a38, 0x4a4238, 0x6b5a44, 0xa08b6c, 0x33405a, 0x55604e, 0x7c7a74, 0xc9c2b3, 0x6a3030, 0x8c8f94, 0x3d4a45].map(linear);
const SUMMER = [0xc4c2bb, 0xb3b8bd, 0x8fa3b0, 0x6d8596, 0xb09b78, 0x2b2f38, 0x5c6f64, 0x8a5a4c, 0x8b8a82, 0x34435e, 0x7a3f3a, 0x77705a, 0x25272b].map(linear);
const TROUSERS = [0x14161a, 0x1c2230, 0x24222a, 0x2b2b2b, 0x4b4a46, 0x6e675a, 0x2a3950].map(linear);
// Cotton for summer nights, silk for New Year
const YUKATA = [0x23325a, 0xe4e0d4, 0x2e4a6e, 0xb8474a, 0x1f2333, 0xc9d3da, 0x7a4a72, 0xe8d9b0, 0x3a6b6a].map(linear);
const KIMONO = [0x5a2430, 0x2a3a30, 0x3a2f4a, 0x8a6a3a, 0x23283a, 0xa8505a].map(linear);
const HAIR = [0x0c0a09, 0x120e0c, 0x1c130e, 0x2a1a11, 0x55514d].map(linear);

const clamp = (value) => Math.min(Math.max(value, 0), 1);

// How busy the street is by the hour, from 0 to 1
const BUSY = [0.1, 0.05, 0.03, 0.03, 0.05, 0.1, 0.2, 0.38, 0.5, 0.5, 0.65, 0.85, 1, 0.95, 0.85, 0.85, 0.9, 1, 1, 0.95, 0.8, 0.6, 0.4, 0.2];

export class People {
  constructor() {
    this.random = generator(23);
    this.data = new Float32Array(MAX * FIELDS);
    this.all = [];
    this.count = 0;
  }

  // The people who are there when you look out for the first time
  fill(scene) {
    this.scene = scene;
    this.all = Array.from({ length: this.wanted }, () => ({ ...this.person(this.anywhere()), here: 1, open: undefined }));
  }

  anywhere() {
    return FAR + this.random() * (NEAR - FAR);
  }

  get wanted() {
    const { hour, rain, snow, feast } = this.scene;
    const from = BUSY[Math.floor(hour) % 24];
    let busy = from + (BUSY[(Math.floor(hour) + 1) % 24] - from) * (hour % 1);
    // The night before the parade, and the way to the shrine in the first hours of the year
    if (feast === 'festival' && hour > 16) busy = Math.max(busy, 1.35 - Math.max(hour - 22, 0) * 0.5);
    if (feast === 'newyear') busy = Math.max(busy, hour < 4 ? 1.3 - hour * 0.3 : 0.3);
    return Math.round(busy * 62 * (1 - 0.4 * rain - 0.3 * snow)) + 1;
  }

  person(z) {
    const { random } = this;
    const pick = (list) => list[Math.floor(random() * list.length)];
    const { winter, feast } = this.scene;
    const away = random() < 0.5;
    const doors = DOORS.filter(({ at }) => at[2] < -8 && at[2] > -70);
    const kind = random();
    const rides = kind < (feast ? 0.02 : 0.07);
    const stands = !rides && kind < 0.19 && doors.length > 0;
    const long = random() < 0.4;
    const made = {
      z,
      // They keep to the left
      lane: (away ? -1 : 1) * (rides ? 0.35 + random() * 0.5 : 0.35 + random() * (HALF - 1.85)),
      way: away ? -1 : 1,
      size: 0.9 + random() * 0.13,
      pace: rides ? 3.1 + random() : 1.0 + random() * 0.4,
      phase: random() * 6.28,
      wander: random() * 9,
      rides,
      top: pick(random() < winter ? COATS : SUMMER),
      bottom: pick(TROUSERS),
      hair: pick(HAIR),
      bag: (!rides && random() < 0.5 ? 1 : 0) + (random() < 0.45 ? 2 : 0),
      coat: random() < winter && long ? 0.16 + random() * 0.24 : -0.04 - random() * 0.16,
      umbrella: [1, 1, 1, 1, 2, 2, 3, 4, 5, 6][Math.floor(random() * 10)],
      shade: random() < 0.14,
      cover: 0, // the umbrella in their hand, and how far it's open
      open: 0,
      brave: random(), // how much rain it takes
      dressed: winter,
      here: 0,
    };
    if (!rides && random() < { festival: 0.55, newyear: 0.22 }[feast]) {
      // One piece down to the ankles
      Object.assign(made, { top: pick(feast === 'festival' ? YUKATA : KIMONO), coat: 0.42, pace: 0.85 + random() * 0.25 });
      made.bottom = made.top;
    }
    made.x = made.lane;
    if (this.scene.float && Math.abs(z - this.scene.float) < 3.5) made.x = Math.sign(made.lane) * 2.15;
    made.heading = away ? Math.PI : 0;
    made.go = 1; // from standing, 0, to walking, 1
    if (stands) {
      const { at, out } = pick(doors);
      const side = Math.sign(at[0] - out[0]);
      made.x = at[0] - side * random() * 0.7;
      made.z = at[2] + random() * 1.4 - 0.7;
      made.heading = random() < 0.5 ? Math.atan2(side, random() - 0.5) : random() * 6.28;
      made.go = 0;
      made.stands = 15 + random() * 50; // seconds
    }
    return made;
  }

  // Everybody goes where they are facing. To get somewhere else they turn, and only so fast
  walk(one, all, delta, hurry) {
    if (one.stands > 0) {
      one.stands -= delta;
      return;
    }
    const { way, rides } = one;
    one.go = Math.min(one.go + delta / 1.2, 1);
    const speed = one.pace * (rides ? 1 : hurry);

    // Where they want to be across the street: in their lane, or beside whoever is in the way
    let aim = one.lane + 0.22 * Math.sin(one.z * 0.21 + one.wander);
    for (const other of all) {
      const ahead = (other.z - one.z) * way;
      const beside = one.x - other.x;
      if (other === one || ahead < 0 || ahead > 1 + speed * 1.4 || Math.abs(beside) > 0.75) continue;
      aim = other.x + (beside < 0 ? -0.85 : 0.85);
    }
    aim = Math.min(Math.max(aim, 2.0 - HALF), HALF - 2.0);
    // Past the float there is only room along the houses
    const { float } = this.scene;
    if (float && Math.abs(one.z - float) < 6) aim = (one.x < 0 ? -1 : 1) * Math.max(Math.abs(aim), 2.15 + 0.12 * Math.sin(one.wander));
    const across = Math.min(Math.max((aim - one.x) * 0.8, -0.5), 0.5);
    const wanted = Math.atan2(across, way);
    const turn = ((wanted - one.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    one.heading += Math.min(Math.max(turn * 3, -2.4), 2.4) * delta;

    // Nobody sets off before they have turned around
    const step = speed * one.go * Math.max(Math.cos(turn), 0) * delta;
    one.x += Math.sin(one.heading) * step;
    one.z += Math.cos(one.heading) * step;
    one.phase += (step / (rides ? 1.6 : 0.72 * one.size)) * Math.PI;
    one.stride = Math.max(Math.cos(turn), 0) * one.go;
  }

  // settle: seconds for whatever has to catch up with a new hour or another weather
  step(delta, scene, settle = delta) {
    this.scene = scene;
    const { rain, snow, sunny, winter } = scene;
    const { all, data } = this;
    for (const one of all) this.walk(one, all, delta, 1 + 0.18 * rain);
    this.change(settle);

    this.count = Math.min(this.all.length, MAX);
    // From far to near, for the umbrellas you can see through
    this.all.sort((a, b) => a.z - b.z);
    const wet = clamp((rain + snow * 0.7) * 6);
    const parasols = sunny > 0.5 && winter < 0.4;
    this.all.slice(0, MAX).forEach((one, i) => {
      const { rides } = one;
      const cover = rides ? 0 : wet > one.brave * 0.95 ? one.umbrella : parasols && one.shade ? 5 + (one.umbrella % 2) : 0;
      // One is shut before another is opened
      const opens = cover > 0 && (cover === one.cover || !one.open);
      if (opens) one.cover = cover;
      if (one.open === undefined) one.open = Number(opens);
      one.open = clamp(one.open + ((opens ? 1 : -1) * settle) / 0.7);
      const open = one.open * one.open * (3 - 2 * one.open);
      data.set([
        one.x, one.z, one.heading, one.size,
        one.phase, rides ? 9 : one.stands > 0 ? 0 : 0.4 * (one.pace / 1.2) * (one.stride ?? 1), one.cover, one.coat,
        ...one.top, ...one.bottom, ...one.hair, one.bag,
        one.here, open,
      ], i * FIELDS);
    });
  }

  // Who has left the street makes room for somebody new, as long as it's busy enough. When the hour or the
  // season jumps, people fade out and others in, wherever they are
  change(settle) {
    const { random, wanted } = this;
    const { winter } = this.scene;
    const some = (amount) => Math.floor(amount * (1 - Math.exp(-settle * 2.5)) + random());
    let there = this.all.filter(({ leaves }) => !leaves);
    for (const one of there) one.leaves = Math.abs(winter - one.dressed) > 0.4 && random() < settle * 3;
    there = there.filter(({ leaves }) => !leaves);
    const few = 4 + wanted * 0.15;
    if (there.length > wanted + few) for (let i = some(there.length - wanted); i > 0; i--) there[Math.floor(random() * there.length)].leaves = true;
    else if (there.length < wanted - few) for (let i = some(wanted - there.length); i > 0 && this.all.length < MAX; i--) this.all.push(this.person(this.anywhere()));
    else if (there.length < wanted && random() < settle * 1.6) {
      const one = this.person(0);
      this.all.push({ ...one, z: one.way < 0 ? NEAR : FAR, x: one.lane, heading: one.way < 0 ? Math.PI : 0, go: 1, stands: 0 });
    }
    for (const one of this.all) one.here = clamp(one.here + ((one.leaves ? -1 : 1) * settle) / 0.9);
    this.all = this.all.filter(({ z, way, stands, leaves, here }) => (here > 0 || !leaves) && (stands > 0 || (way < 0 ? z > FAR : z < NEAR)));
  }
}
