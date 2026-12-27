// Where the sun and the moon stand over a place, and what light that makes.
// The formulas are the usual low-precision ones, good to a fraction of a degree

const { PI, sin, cos, tan, asin, acos, atan2, min, max } = Math;
const RAD = PI / 180;
const TILT = 23.4397 * RAD;

const clamp = (value) => min(max(value, 0), 1);
const smooth = (from, to, value) => {
  const p = clamp((value - from) / (to - from));
  return p * p * (3 - 2 * p);
};
const mix = (a, b, p) => (Array.isArray(a) ? a.map((value, i) => mix(value, b[i], p)) : a + (b - a) * p);
const add = (a, b, amount) => a.map((value, i) => value + b[i] * amount);
const grey = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11;

// x to the east, y up, z to the south
function point(longitude, latitude, days, place) {
  const right = atan2(sin(longitude) * cos(TILT) - tan(latitude) * sin(TILT), cos(longitude));
  const up = asin(sin(latitude) * cos(TILT) + cos(latitude) * sin(TILT) * sin(longitude));
  const turn = (280.16 + 360.9856235 * days + place.longitude) * RAD - right;
  const north = place.latitude * RAD;
  const height = asin(sin(north) * sin(up) + cos(north) * cos(up) * cos(turn));
  const heading = PI + atan2(sin(turn), cos(turn) * sin(north) - tan(up) * cos(north));
  return { height: height / RAD, heading: heading / RAD };
}

export function direction({ heading, height }) {
  const flat = cos(height * RAD);
  return [sin(heading * RAD) * flat, sin(height * RAD), -cos(heading * RAD) * flat];
}

function sunAndMoon(date, place) {
  const days = date / 86400000 - 10957.5;
  const m = (357.5291 + 0.98560028 * days) * RAD;
  const sunAt = m + (1.9148 * sin(m) + 0.02 * sin(2 * m) + 102.9372 + 180) * RAD;
  const sun = point(sunAt, 0, days, place);

  const n = (134.963 + 13.064993 * days) * RAD;
  const moonAt = (218.316 + 13.176396 * days + 6.289 * sin(n)) * RAD;
  const moonUp = 5.128 * sin((93.272 + 13.22935 * days) * RAD) * RAD;
  const moon = point(moonAt, moonUp, days, place);
  moon.height -= 0.95 * cos(moon.height * RAD); // it's close: seen from the ground, it stands lower
  moon.lit = (1 - cos(acos(cos(moonUp) * cos(moonAt - sunAt)))) / 2;
  return { sun, moon };
}

// The colours of the air and the light by the height of the sun, in degrees. `away` is the half
// of the sky opposite the sun, `near` the half it is in
const HOURS = [
  {
    height: -18,
    // Black, but for what the lamps of the city send up
    high: { away: [0.0008, 0.0012, 0.0028], near: [0.0008, 0.0012, 0.0028] },
    middle: { away: [0.0018, 0.0022, 0.004], near: [0.0018, 0.0022, 0.004] },
    low: { away: [0.0075, 0.0068, 0.0075], near: [0.0075, 0.0068, 0.0075] },
    key: [0, 0, 0],
    shade: [0.01, 0.013, 0.022],
    cloud: [0.004, 0.004, 0.005],
    dull: [0.002, 0.002, 0.003],
    glow: 0,
  },
  {
    height: -11,
    high: { away: [0.0035, 0.008, 0.026], near: [0.005, 0.012, 0.036] },
    middle: { away: [0.008, 0.016, 0.044], near: [0.02, 0.028, 0.068] },
    low: { away: [0.018, 0.027, 0.062], near: [0.1, 0.07, 0.085] },
    key: [0, 0, 0],
    shade: [0.021, 0.036, 0.082],
    cloud: [0.028, 0.032, 0.054],
    dull: [0.012, 0.017, 0.034],
    glow: 0,
  },
  {
    height: -4,
    high: { away: [0.016, 0.038, 0.122], near: [0.028, 0.055, 0.14] },
    middle: { away: [0.052, 0.082, 0.2], near: [0.21, 0.165, 0.235] },
    low: { away: [0.125, 0.115, 0.215], near: [0.92, 0.36, 0.16] },
    key: [0.42, 0.17, 0.13],
    shade: [0.07, 0.11, 0.25],
    cloud: [0.4, 0.18, 0.19],
    dull: [0.045, 0.054, 0.108],
    glow: 0.35,
  },
  {
    height: 1,
    high: { away: [0.032, 0.07, 0.205], near: [0.06, 0.095, 0.235] },
    middle: { away: [0.145, 0.175, 0.345], near: [0.42, 0.29, 0.31] },
    low: { away: [0.34, 0.24, 0.34], near: [1.32, 0.52, 0.19] },
    key: [2.9, 1.15, 0.4],
    shade: [0.12, 0.175, 0.37],
    cloud: [1.05, 0.46, 0.31],
    dull: [0.1, 0.112, 0.195],
    glow: 0.85,
  },
  {
    height: 9,
    high: { away: [0.045, 0.115, 0.3], near: [0.085, 0.165, 0.34] },
    middle: { away: [0.2, 0.29, 0.48], near: [0.5, 0.44, 0.45] },
    low: { away: [0.5, 0.36, 0.42], near: [1.35, 0.7, 0.32] },
    key: [6.4, 3.84, 1.86],
    shade: [0.19, 0.3, 0.55],
    cloud: [1.35, 0.8, 0.53],
    dull: [0.17, 0.19, 0.28],
    glow: 1,
  },
  {
    height: 24,
    high: { away: [0.045, 0.135, 0.38], near: [0.075, 0.18, 0.43] },
    middle: { away: [0.2, 0.35, 0.62], near: [0.33, 0.46, 0.68] },
    low: { away: [0.5, 0.62, 0.78], near: [0.82, 0.8, 0.79] },
    key: [5, 4.45, 3.65],
    shade: [0.24, 0.35, 0.54],
    cloud: [1.6, 1.5, 1.4],
    dull: [0.36, 0.41, 0.5],
    glow: 0.7,
  },
];

const blend = (a, b, p) =>
  Object.fromEntries(Object.keys(a).map((name) => [name, a[name].away ? blend(a[name], b[name], p) : mix(a[name], b[name], p)]));

function hour(height) {
  const next = HOURS.findIndex((entry) => entry.height > height);
  if (next === 0) return blend(HOURS[0], HOURS[0], 0);
  if (next === -1) return blend(HOURS.at(-1), HOURS.at(-1), 0);
  const [a, b] = [HOURS[next - 1], HOURS[next]];
  return blend(a, b, (height - a.height) / (b.height - a.height));
}

// Everything the shaders need to know about the light, for a moment, a place and its weather
export function daylight(date, place, weather) {
  const { sun, moon } = sunAndMoon(date, place);
  const light = hour(sun.height);
  const dark = smooth(-5, -12, sun.height);
  const moonlight = smooth(0, 9, moon.height) * moon.lit ** 1.5 * dark;

  // The light with a direction: the sun, or the glow where it is under the horizon, or the moon
  const byMoon = sun.height < -8 && moonlight > 0.02;
  const from = byMoon ? moon : { heading: sun.heading, height: max(sun.height, 1.6) };
  let key = byMoon ? [0.075, 0.095, 0.13].map((value) => value * moonlight) : light.key;
  light.shade = add(light.shade, [0.004, 0.006, 0.011], moonlight);
  light.cloud = add(light.cloud, [0.022, 0.026, 0.034], moonlight);
  light.dull = add(light.dull, [0.004, 0.005, 0.007], moonlight);
  for (const part of ['high', 'middle', 'low']) {
    for (const side of ['away', 'near']) light[part][side] = add(light[part][side], [0.0012, 0.002, 0.0045], moonlight);
  }

  // Under a closed sky there is no side to the light, and hardly a colour
  const closed = weather.closed;
  const above = grey(mix(light.middle.away, light.middle.near, 0.5)) * (1.05 - 0.4 * weather.rain);
  const cold = mix(0.13, 0.4, dark); // bluer at night
  const flat = [above * (1 - cold * 0.8), above, above * (1 + cold)];
  for (const [part, amount] of Object.entries({ high: 0.8, middle: 0.98, low: 1.16 })) {
    for (const side of ['away', 'near']) light[part][side] = mix(light[part][side], flat.map((value) => value * amount), closed * 0.93);
  }
  key = key.map((value) => value * (1 - 0.97 * closed));
  light.shade = mix(light.shade, flat.map((value) => value * 1.25), closed * 0.85);
  light.cloud = mix(light.cloud, flat.map((value) => value * 1.12), closed * 0.95);
  light.dull = mix(light.dull, flat.map((value) => value * 0.66), closed * 0.95);

  return {
    ...light,
    key,
    from,
    sun: direction(sun),
    moon: direction(moon),
    moonlight,
    glow: light.glow * (1 - closed),
    stars: smooth(-7, -14, sun.height) * (1 - 0.45 * moonlight) * (1 - closed),
    winter: winter(date),
  };
}

// The light by the horizon as a colour for the page: "255 214 176"
export function glare({ low }) {
  return low.away.map((value, i) => Math.round(255 * min(((value + low.near[i]) / 2) * 1.15, 1) ** 0.42)).join(' ');
}

// How much of a winter it is in the mountains, from 0 to 1
function winter(date) {
  const day = (date - Date.UTC(new Date(date).getUTCFullYear(), 0, 1)) / 86400000;
  return smooth(-0.4, 0.62, cos(((day - 45) / 365) * 2 * PI));
}
