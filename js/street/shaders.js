const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

const noise = `
uniform sampler2D uNoise;

float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15;
  n *= 2246822519u;
  n ^= n >> 13;
  return float(n) * (1.0 / 4294967295.0);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}

const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);

float fbm(vec2 p, int octaves) {
  float sum = 0.0;
  float size = 0.5;
  for (int i = 0; i < octaves; i++) {
    sum += noise(p) * size;
    p = TURN * p * 2.03 + 17.3;
    size *= 0.5;
  }
  return sum;
}
`;

export const fullVertex = `${head}
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

// ---------------------------------------------------------------- the light, gathered bit by bit

export const shadowVertex = `${head}
layout(location = 0) in vec3 aPosition;
uniform mat4 uLight;
void main() { gl_Position = uLight * vec4(aPosition, 1.0); }`;

export const shadowFragment = `${head}
void main() {}`;

export const gatherVertex = `${head}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aColor;
layout(location = 4) in vec4 aInfo;
uniform mat4 uCamera;
uniform vec2 uJitter;
uniform float uFlip;
out vec3 vPosition;
out vec3 vNormal;
out vec2 vUv;
flat out vec3 vColor;
flat out vec4 vInfo;
void main() {
  vPosition = aPosition;
  vNormal = aNormal;
  vUv = aUv;
  vColor = pow(aColor, vec3(2.2));
  vInfo = aInfo;
  gl_Position = uCamera * vec4(aPosition.x, aPosition.y * uFlip, aPosition.z, 1.0);
  gl_Position.xy += uJitter * gl_Position.w;
  // The ground is the mirror itself
  if (uFlip < 0.0 && int(aInfo.x * 255.0 + 0.5) == 7) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
}`;

// What a point of the street is made of, and how much of each kind of light reaches it this time round
export const gatherFragment = `${head}
${noise}
in vec3 vPosition;
in vec3 vNormal;
in vec2 vUv;
flat in vec3 vColor;
flat in vec4 vInfo;

uniform vec3 uEye;
uniform sampler2D uWords;
uniform sampler2DShadow uSkyMap;
uniform sampler2DShadow uSunMap;
uniform sampler2DShadow uGroundMap;
uniform sampler2DShadow uLampMap[4];
uniform mat4 uSkyLight;
uniform mat4 uSunLight;
uniform mat4 uGroundLight;
uniform mat4 uLampLight[4];
uniform vec3 uSkyFrom;
uniform vec3 uSunFrom;
uniform vec3 uGroundFrom;
uniform vec3 uLampAt[4];
uniform vec4 uLampOut[4]; // w: how strong, below 0 for lanterns, which shine all around

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outSky;
layout(location = 2) out vec4 outLamps;
layout(location = 3) out vec4 outShine;

vec3 material(int kind, vec2 uv, vec3 color, float seed, inout float shine) {
  float fine = fbm(uv * 9.0, 4);
  if (kind == 1 || kind == 2) {
    bool upright = abs(vNormal.y) < 0.5;
    vec2 p = upright ? uv : uv.yx;
    float grain = fbm(vec2(p.x * 46.0, p.y * 2.1), 4);
    float weather = fbm(vec2(p.x * 3.0, p.y * 0.8) + 7.0, 3);
    color *= mix(0.45, 1.65, grain) * mix(0.75, 1.3, weather);
    if (kind == 2) {
      float board = p.x / 0.17;
      color *= mix(0.35, 1.0, smoothstep(0.0, 0.07, fract(board)) * smoothstep(1.0, 0.95, fract(board))) * mix(0.75, 1.25, hash(vec2(floor(board), 3.0)));
    }
  } else if (kind == 3) {
    float stains = fbm(vec2(uv.x * 1.7, uv.y * 0.35), 4);
    color *= mix(0.78, 1.15, fbm(uv * 1.3, 5)) * mix(0.8, 1.05, smoothstep(0.25, 0.6, stains)) * mix(0.93, 1.06, fine);
  } else if (kind == 4) {
    color *= mix(0.62, 1.2, seed) * mix(0.7, 1.2, fine);
    color = mix(color, vec3(0.09, 0.1, 0.055), smoothstep(0.62, 0.8, fbm(vPosition.xz * 2.2 + seed, 4)) * 0.5);
  } else if (kind == 5) {
    float row = floor(uv.y / 0.075);
    vec2 cell = vec2(uv.x / 0.23 + mod(row, 2.0) * 0.5, uv.y / 0.075);
    vec2 f = fract(cell);
    float joint = min(smoothstep(0.0, 0.06, f.x) * smoothstep(1.0, 0.94, f.x), smoothstep(0.0, 0.16, f.y) * smoothstep(1.0, 0.86, f.y));
    float tone = hash(floor(cell));
    color *= mix(0.6, 1.35, tone) * mix(0.85, 1.12, fine);
    color = mix(vec3(0.34, 0.31, 0.27), color, joint) * mix(0.8, 1.08, fbm(uv * 0.7, 3));
  } else if (kind == 6) {
    float row = floor(uv.y / 0.42);
    vec2 cell = vec2(uv.x / 0.86 + mod(row, 2.0) * 0.5, uv.y / 0.42);
    vec2 f = fract(cell);
    float joint = min(smoothstep(0.0, 0.015, f.x), smoothstep(0.0, 0.03, f.y));
    color *= mix(0.88, 1.08, hash(floor(cell))) * mix(0.62, 1.0, joint) * mix(0.8, 1.12, fine) * mix(0.8, 1.05, fbm(vec2(uv.x * 2.0, uv.y * 0.4), 3));
  } else if (kind == 7) {
    // Granite slabs laid across, a darker gutter along both sides
    float side = abs(uv.x);
    float row = floor(uv.y / 0.31);
    vec2 cell = vec2(uv.x / 0.62 + mod(row, 2.0) * 0.5, uv.y / 0.31);
    vec2 f = fract(cell);
    float joint = min(smoothstep(0.0, 0.025, f.x) * smoothstep(1.0, 0.975, f.x), smoothstep(0.0, 0.05, f.y) * smoothstep(1.0, 0.95, f.y));
    color *= mix(0.72, 1.18, hash(floor(cell))) * mix(0.45, 1.0, joint) * mix(0.72, 1.2, fbm(uv * 14.0, 4));
    float gutter = smoothstep(3.08, 3.1, side) * smoothstep(3.42, 3.4, side);
    color = mix(color, vec3(0.17, 0.165, 0.16) * mix(0.5, 1.2, fine) * (0.35 + 0.65 * smoothstep(0.0, 0.08, abs(fract(uv.y / 0.6) - 0.5) - 0.02)), gutter);
    color *= mix(0.7, 1.05, fbm(uv * 0.45, 4));
  } else if (kind == 8) {
    shine *= mix(0.72, 1.12, fbm(uv * 0.9 + seed * 9.0, 3)) * (seed > 0.0 ? 1.0 : mix(0.75, 1.1, smoothstep(0.0, 2.2, vPosition.y)));
    // The ribs of a lantern
    if (seed > 0.0) shine *= mix(0.72, 1.0, smoothstep(0.0, 0.3, abs(fract(uv.y) - 0.5)));
  } else if (kind == 9) {
    // A room behind glass: shelves, things on them, a lamp here and there
    vec2 p = uv + seed * 40.0;
    float shelf = fract(p.y / 0.42);
    vec2 thing = vec2(floor(p.x / 0.13), floor(p.y / 0.42));
    float tall = 0.25 + 0.6 * hash(thing);
    float filled = step(shelf, tall) * step(0.25, hash(thing + 9.0));
    vec3 tint = mix(vec3(0.75, 0.42, 0.22), vec3(0.95, 0.85, 0.65), hash(thing + 21.0));
    tint = mix(tint, vec3(0.3, 0.42, 0.4), step(0.8, hash(thing + 33.0)));
    float back = mix(0.5, 1.15, fbm(p * vec2(0.8, 0.5), 3)) * mix(0.75, 1.2, smoothstep(0.4, 2.3, vPosition.y));
    float board = smoothstep(0.0, 0.05, shelf) * smoothstep(1.0, 0.95, shelf);
    color = mix(color, color * tint * 0.7, filled) * mix(0.35, 1.0, board);
    shine *= back;
  } else if (kind == 10) {
    color *= mix(0.75, 1.15, fine);
  } else if (kind == 11) {
    color *= mix(0.5, 1.6, seed) * vec3(mix(0.9, 1.25, hash(vec2(seed * 255.0, 2.0))), 1.0, 0.9);
  } else if (kind == 14) {
    color *= mix(0.82, 1.08, seed);
  } else if (kind == 12 && uv.x >= 0.0) {
    float u = dFdx(uv.x) < 0.0 ? 1.0 - uv.x : uv.x;
    float ink = texture(uWords, vec2((floor(seed * 255.0 + 0.5) + clamp(u, 0.01, 0.99)) / 6.0, 1.0 - uv.y)).r;
    float dark = step(dot(color, vec3(0.33)), 0.25);
    color = mix(color * (dark > 0.5 ? mix(0.7, 1.2, fbm(uv * vec2(40.0, 4.0), 3)) : 1.0), dark > 0.5 ? vec3(0.8, 0.74, 0.6) : vec3(0.02), ink);
  } else if (kind == 13) {
    float reed = seed > 0.0 ? uv.x / 0.03 : uv.y / 0.012;
    color *= mix(0.55, 1.2, sin(reed * 6.283) * 0.5 + 0.5) * mix(0.7, 1.2, hash(vec2(floor(reed), 5.0)));
    if (seed == 0.0) color *= mix(0.55, 1.0, smoothstep(0.0, 0.025, abs(fract(uv.x / 0.32) - 0.5) - 0.01));
  }
  return color;
}

float seen(sampler2DShadow map, mat4 light, vec3 p, float bias) {
  vec4 q = light * vec4(p, 1.0);
  if (q.w <= 0.0) return 0.0;
  vec3 at = q.xyz / q.w * 0.5 + 0.5;
  if (any(lessThan(at, vec3(0.0))) || any(greaterThan(at, vec3(1.0)))) return -1.0;
  return texture(map, vec3(at.xy, at.z - bias));
}

float lamp(sampler2DShadow map, int i, vec3 p, vec3 n) {
  vec3 to = uLampAt[i] - p;
  float d2 = dot(to, to);
  vec3 l = to / sqrt(d2);
  float facing = max(dot(n, l), 0.0);
  float ahead = -dot(uLampOut[i].xyz, l);
  float leaving = uLampOut[i].w < 0.0 ? step(0.4226, ahead) : max(ahead, 0.0);
  if (facing * leaving <= 0.0) return 0.0;
  return max(seen(map, uLampLight[i], p, 0.00012), 0.0) * facing * leaving * abs(uLampOut[i].w) / (d2 + 0.03);
}

void main() {
  vec3 n = normalize(vNormal);
  int kind = int(vInfo.x * 255.0 + 0.5);
  // Round tiles may lean away from the eye a little
  if (dot(n, normalize(uEye - vPosition)) < (kind == 4 ? -0.4 : 0.0)) n = -n;
  int group = int(vInfo.y * 255.0 + 0.5);
  float shine = vInfo.z * 2.55;
  vec3 color = material(kind, vUv, vColor, vInfo.w, shine);
  // Leaves and curtains let light through
  float thin = kind == 11 || kind == 14 ? 0.5 : 0.0;

  vec3 p = vPosition + n * 0.03;
  float sky = max(dot(n, uSkyFrom), 0.0);
  sky = mix(sky, 0.4, thin) * abs(seen(uSkyMap, uSkyLight, p, 0.0006)) * 2.0;
  float sun = mix(max(dot(n, uSunFrom), 0.0), 0.35, thin);
  if (sun > 0.0) sun *= abs(seen(uSunMap, uSunLight, p, 0.0005));

  // Light that comes up from the ground, wherever the ground is in sight
  float ground = max(dot(n, uGroundFrom), 0.0);
  if (ground > 0.0) ground *= abs(seen(uGroundMap, uGroundLight, p, 0.0006)) * 2.0;

  outColor = vec4(color, 1.0);
  outSky = vec4(sky, sun, ground, kind == 7 ? 1.0 : 0.0);
  outLamps = vec4(lamp(uLampMap[0], 0, p, n), lamp(uLampMap[1], 1, p, n), lamp(uLampMap[2], 2, p, n), lamp(uLampMap[3], 3, p, n));
  outShine = vec4(equal(ivec4(group), ivec4(1, 2, 3, 4))) * shine;
}`;

export const addFragment = `${head}
uniform sampler2D uPart[4];
layout(location = 0) out vec4 out0;
layout(location = 1) out vec4 out1;
layout(location = 2) out vec4 out2;
layout(location = 3) out vec4 out3;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  out0 = texelFetch(uPart[0], at, 0);
  out1 = min(texelFetch(uPart[1], at, 0), 12.0);
  out2 = min(texelFetch(uPart[2], at, 0), 24.0);
  out3 = texelFetch(uPart[3], at, 0);
}`;

// ---------------------------------------------------------------- every frame

const light = `
uniform vec3 uKey;
uniform vec3 uAround;
uniform vec3 uSunFrom;
uniform vec3 uBounce;
uniform vec4 uLevels; // shops, lanterns, homes, cool lamps
uniform float uFog;
uniform vec3 uAir;

const vec3 SHOP = vec3(1.0, 0.6, 0.29);
const vec3 LANTERN = vec3(1.0, 0.5, 0.21);
const vec3 HOME = vec3(1.0, 0.68, 0.38);
const vec3 COOL = vec3(0.82, 0.93, 1.0);

vec3 lamps(vec4 amount) {
  amount *= uLevels;
  return SHOP * amount.x + LANTERN * amount.y + HOME * amount.z + COOL * amount.w;
}

vec3 distance_(vec3 color, float t) {
  return mix(color, uAir, 1.0 - exp(-t * mix(0.0016, 0.03, uFog * uFog)));
}
`;

const sky = `
uniform vec3 uHigh[2];
uniform vec3 uMiddle[2];
uniform vec3 uLow[2];
uniform vec3 uCloud;
uniform vec3 uDull;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform float uGlow;
uniform float uMoonlight;
uniform float uStars;
uniform float uClouds;
uniform float uClosed;
uniform vec2 uBlown;
uniform float uNight;

vec3 heaven(vec3 rd) {
  float up = max(rd.y, 0.0);
  float side = clamp(dot(normalize(rd.xz), normalize(uSun.xz)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 color = mix(mix(uLow[0], uLow[1], pow(side, 1.5)), mix(uMiddle[0], uMiddle[1], side), smoothstep(0.0, 0.2, up));
  color = mix(color, mix(uHigh[0], uHigh[1], side), smoothstep(0.1, 0.7, up));
  float glow = max(dot(rd, uSun), 0.0);
  color += uLow[1] * vec3(0.76, 0.8, 0.85) * uGlow * (pow(glow, 7.0) * 0.4 + pow(glow, 90.0) * 0.9);
  // The town lights the air over it
  color += vec3(0.013, 0.0105, 0.0095) * uNight * exp(-up * 4.5);

  vec2 star = rd.xy / (abs(rd.z) + 0.2) * 70.0;
  vec2 cell = floor(star);
  float chance = hash(cell + 400.0);
  if (chance > 0.93) color += vec3(0.8, 0.88, 1.0) * uStars * 0.5 * pow((chance - 0.93) / 0.07, 3.0) * smoothstep(0.09, 0.02, length(fract(star) - 0.5)) * smoothstep(0.2, 0.6, rd.y);
  float r = acos(clamp(dot(rd, uMoon), -1.0, 1.0)) / 0.0062;
  color += vec3(1.0, 0.95, 0.85) * (smoothstep(1.05, 0.95, r) * 1.6 + exp(-r * 0.25) * 0.12) * uMoonlight * (1.0 - uClosed);

  vec2 p = rd.xz / (rd.y + 0.12) * 1.1 - uBlown;
  vec2 q = p * 1.5 + vec2(noise(p * 0.9), noise(p * 0.9 + 31.0)) * 1.2;
  float lumps = fbm(q * 4.1, 4);
  float least = 0.74 - 0.6 * uClouds;
  float here = mix(smoothstep(least, least + 0.22, fbm(q, 4) - (lumps - 0.47) * 0.36), 1.0, uClosed);
  float thick = fbm(q + normalize(uSun.xz) * 0.2, 4);
  vec3 cloud = mix(uCloud, uDull, smoothstep(0.3, 0.7, mix(thick * 1.1, fbm(p * 1.3 + lumps * 0.5, 4), uClosed)));
  color = mix(color, cloud + vec3(0.0085, 0.0065, 0.0055) * uNight, here * 0.92 * smoothstep(0.0, 0.12, rd.y));

  // The hills east of the town
  float ridge = 0.085 + 0.035 * sin(rd.x * 5.0 + 0.7) + 0.05 * (fbm(vec2(rd.x * 6.0 + 3.0, 0.5), 5) - 0.5);
  vec3 hill = mix(uAround * vec3(0.1, 0.15, 0.12) + uKey * vec3(0.012, 0.017, 0.01), uAir, 0.45 + 0.5 * uFog);
  return mix(hill, color, smoothstep(ridge - 0.0015, ridge + 0.0015, rd.y / -rd.z));
}
`;

// The street with the light of the hour. Used for the picture and for its reflection in the wet ground
export const placeFragment = `${head}
${noise}
${light}
${sky}
uniform sampler2D uColor;
uniform sampler2D uSkyPart;
uniform sampler2D uLampPart;
uniform sampler2D uShine;
uniform sampler2D uDepth;
uniform sampler2D uMask;
uniform sampler2D uMirror;
uniform vec2 uResolution;
uniform mat4 uBack; // from the screen to the street
uniform vec3 uEye;
uniform float uFlip;
uniform float uTime;
uniform float uWet;
uniform float uRain;
uniform float uSnowed;
uniform vec4 uFall; // what lies under the trees: colour, and how much
uniform vec4 uFallen; // the two trees it comes from
uniform float uLeaf;
out vec4 outColor;

vec3 rings(vec2 p) {
  // Drops that have just landed
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (3.1 + float(i) * 1.7) + float(i) * 13.7;
    vec2 cell = floor(q);
    float start = hash(cell + 5.0);
    float turn = uTime * 1.5 + start * 7.0;
    float age = fract(turn);
    vec2 at = 0.5 + (vec2(hash(cell + floor(turn) * 3.0), hash(cell + floor(turn) * 7.0 + 50.0)) - 0.5) * 0.5;
    vec2 to = q - cell - at;
    float r = length(to);
    float ring = smoothstep(0.05, 0.0, abs(r - age * 0.34)) * (1.0 - age) * step(hash(cell + floor(turn)), uRain * 0.9 + 0.1);
    sum += vec3(to / max(r, 0.01) * ring, ring);
  }
  return sum * step(0.01, uRain);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec4 color = texture(uColor, uv);
  vec4 part = texture(uSkyPart, uv);
  float depth = texelFetch(uDepth, ivec2(uv * vec2(textureSize(uDepth, 0))), 0).r;
  vec4 far = uBack * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rd = normalize(far.xyz / far.w - uEye);
  rd.y *= uFlip;
  gl_FragDepth = depth;

  vec3 sum = vec3(0.0);
  if (color.a < 0.999) sum = heaven(rd);
  if (color.a > 0.001) {
    vec4 world = uBack * vec4(uv * 2.0 - 1.0, min(depth, 0.99999) * 2.0 - 1.0, 1.0);
    vec3 p = world.xyz / world.w;
    float t = length(p - uEye);
    vec3 albedo = color.rgb / color.a;
    part /= color.a;
    part.y = min(part.y, 1.0);
    vec4 mask = uFlip > 0.0 ? texture(uMask, uv) : vec4(0.0);
    float ground = smoothstep(0.5, 1.0, part.w);

    float puddles = 0.0;
    if (ground > 0.0) {
      float hollow = fbm(p.xz * vec2(0.9, 0.55) + 4.0, 4);
      // Shops sprinkle the stones in front of their doors in the evening
      float sprinkled = uLevels.y * 0.5 * smoothstep(0.42, 0.62, fbm(p.xz * 0.35 + 9.0, 3)) * 0.55;
      float wet = max(uWet, sprinkled);
      puddles = wet * mix(0.45, 1.0, smoothstep(0.62 - 0.22 * uWet, 0.7 - 0.2 * uWet, hollow));
      albedo *= mix(1.0, 0.42, wet * ground);
    }
    if (uFall.a > 0.0 && ground > 0.0) {
      // Thick under the trees, a few anywhere, more where the wind leaves them
      float under = max(exp(-dot(p.xz - uFallen.xy, p.xz - uFallen.xy) * 0.09), exp(-dot(p.xz - uFallen.zw, p.xz - uFallen.zw) * 0.09));
      float much = uFall.a * (0.05 + 0.6 * under + 0.25 * smoothstep(1.6, 3.4, abs(p.x))) * mix(0.3, 1.5, fbm(p.xz * 1.1 + 20.0, 3));
      for (int i = 0; i < 2; i++) {
        vec2 q = p.xz * (13.0 + 6.0 * float(i)) / uLeaf + float(i) * 31.0;
        vec2 cell = floor(q);
        vec2 to = q - cell - 0.5 - (vec2(hash(cell + 3.0), hash(cell + 71.0)) - 0.5) * 0.5;
        float turn = hash(cell + 17.0) * 6.28;
        to = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * to * vec2(1.0, 1.7);
        albedo = mix(albedo, uFall.rgb * mix(0.65, 1.1, hash(cell + 29.0)), step(hash(cell + 43.0), much) * smoothstep(0.42, 0.3, length(to)) * ground * 0.92);
      }
    }
    if (uSnowed > 0.0) albedo = mix(albedo, vec3(0.75, 0.78, 0.82), uSnowed * smoothstep(0.2, 0.62, part.x) * (1.0 - ground * 0.6));

    float dark = 1.0 - 0.55 * mask.g * ground;
    vec3 lit = uAround * part.x * dark + uKey * part.y * (1.0 - mask.r * ground) + (uBounce + lamps(vec4(0.03, 0.05, 0.01, 0.01))) * part.z;
    lit += lamps(texture(uLampPart, uv) / color.a) * dark;
    vec4 shine = texture(uShine, uv) / color.a;
    vec3 result = albedo * lit + (0.02 + albedo * 1.25) * lamps(shine);

    if (ground > 0.0 && uFlip > 0.0) {
      vec3 drops = rings(p.xz);
      vec2 bump = (vec2(fbm(p.xz * 7.0, 3), fbm(p.xz * 7.0 + 40.0, 3)) - 0.47) * mix(0.05, 0.012, puddles) + drops.xy * 0.02;
      // Rough stone draws reflections out towards the eye
      vec3 mirror = vec3(0.0);
      float rough = mix(1.0, 0.12, puddles);
      for (int i = 0; i < 7; i++) {
        float k = float(i) / 6.0 - 0.35;
        mirror += textureLod(uMirror, clamp(uv + vec2(bump.x, bump.y * 2.0 + k * 0.11 * rough), 0.0, 1.0), 1.0 + 3.0 * rough).rgb;
      }
      mirror /= 7.0;
      float facing = clamp(-rd.y, 0.0, 1.0);
      float fresnel = 0.035 + 0.965 * pow(1.0 - facing, 5.0);
      result += (mirror * min(fresnel * 2.3 + 0.03, 0.95) * mix(0.5, 1.0, puddles) + drops.z * uAround * 0.12) * smoothstep(0.0, 0.5, puddles + 0.06) * mix(1.0, 0.35, mask.g);
    }
    result = distance_(result, t);
    sum = mix(sum, result, color.a);
  }
  // One pixel without a number would spread through the glow
  outColor = vec4(any(isnan(sum)) ? vec3(0.0) : clamp(sum, 0.0, 60.0), 1.0);
}`;

// Light on whatever moves. No shadows between the lamps and it, only between it and the sun
const moving = `
${light}
uniform vec3 uEye;
uniform sampler2DShadow uSunMap;
uniform mat4 uSunLight;
uniform vec4 uNear[20]; // lamps: where, and how strong
uniform vec4 uNearOut[20]; // which way they shine (0 for all around), and which kind

vec3 shaded(vec3 albedo, vec3 p, vec3 n, float thin) {
  float open = mix(0.24, 0.5, smoothstep(0.0, 3.5, p.y));
  vec3 sum = uAround * open * mix(0.5 + 0.5 * n.y, 0.6, thin) * 1.25 + uBounce * 0.35 * (0.6 - 0.4 * n.y);
  vec4 q = uSunLight * vec4(p + n * 0.05, 1.0);
  vec3 at = q.xyz / q.w * 0.5 + 0.5;
  float sun = mix(max(dot(n, uSunFrom), 0.0), 0.45, thin);
  sum += uKey * sun * texture(uSunMap, vec3(at.xy, at.z - 0.001));
  for (int i = 0; i < 20; i++) {
    vec3 to = uNear[i].xyz - p;
    float d2 = dot(to, to);
    vec3 l = to / sqrt(d2);
    float leaving = dot(uNearOut[i].xyz, uNearOut[i].xyz) < 0.5 ? 1.0 : max(-dot(uNearOut[i].xyz, l), 0.0);
    float amount = mix(max(dot(n, l) * 0.85 + 0.15, 0.0), 0.6, thin) * leaving * uNear[i].w / (d2 + 0.35);
    sum += lamps(vec4(equal(vec4(uNearOut[i].w), vec4(1.0, 2.0, 3.0, 4.0))) * amount);
  }
  return albedo * sum;
}
`;

// ---------------------------------------------------------------- people

export const peopleVertex = `${head}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aPart; // which joint moves it, and what it's made of
layout(location = 3) in vec4 aPlace; // x, z, heading, size
layout(location = 4) in vec4 aWalk; // where in the step, how long the step is, kind of umbrella, coat length
layout(location = 5) in vec3 aTop;
layout(location = 6) in vec3 aBottom;
layout(location = 7) in vec4 aHair; // colour, then 1 for a bag and 2 for long hair
layout(location = 8) in vec2 aHere; // how much they are there, how far the umbrella is open

uniform mat4 uCamera;
uniform float uFlip;
uniform float uTime;
uniform vec3 uFlat; // the sun, when only the shadows on the ground are drawn

out vec3 vPosition;
out vec3 vNormal;
out vec3 vColor;
out vec2 vLook;
out float vHere;
out float vBelt; // how high on a robe, for its belt

vec3 p, n;

void bend(vec3 pivot, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  p -= pivot;
  p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) + pivot;
  n = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);
}

void lean(vec3 pivot, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  p -= pivot;
  p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z) + pivot;
  n = vec3(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
}

void main() {
  p = aPosition;
  n = aNormal;
  vBelt = aWalk.w > 0.41 && int(aPart.y + 0.5) == 1 && aPart.x < 0.5 ? aPosition.y : 0.0;
  int joint = int(aPart.x + 0.5);
  int look = int(aPart.y + 0.5);
  float phase = aWalk.x;
  float stride = aWalk.y;
  float held = aWalk.z > 0.5 ? aHere.y : 0.0;
  bool umbrella = held > 0.01;
  vHere = aHere.x;
  bool rides = stride > 5.0;
  if (rides) stride = 0.0;
  float idle = sin(uTime * 0.7 + aPlace.x * 9.0) * (stride < 0.05 ? 1.0 : 0.0);

  float side = joint == 1 || joint == 2 || joint == 5 || joint == 6 ? 1.0 : -1.0;
  float step_ = sin(phase) * side;
  float swing = cos(phase) * side;

  if (look == 9 && aHair.w < 1.5) p = vec3(0.0, 1.5, 0.0);
  if (look == 5 && mod(aHair.w, 2.0) < 0.5) p = vec3(0.0, 1.0, 0.0);
  if (look >= 6 && look < 8 && !umbrella) p = vec3(0.0, 1.0, 0.0);
  if (look == 6) {
    p.xz = vec2(-0.2, 0.0) + (p.xz - vec2(-0.2, 0.0)) * mix(0.1, 1.0, held);
    p.y -= (1.0 - held) * length(aPosition.xz - vec2(-0.2, 0.0)) * 1.1;
  }
  if (look == 8 && !rides) p = vec3(0.0, 1.0, 0.0);

  if (joint == 0 && p.y < 0.95 && look == 1) {
    // The hem: how long the coat is, and how it follows the legs
    float down = (0.95 - p.y) / 0.33;
    p.y -= down * aWalk.w;
    p.xz *= 1.0 + down * aWalk.w * 0.35;
    p.z += down * stride * 0.1 * (p.x > 0.0 ? sin(phase) : -sin(phase)) * abs(p.x) * 6.0;
  }
  if (joint == 2 || joint == 4) bend(vec3(0.0, 0.49, 0.0), rides ? 1.25 + 0.4 * swing : 0.06 + stride * 2.0 * max(swing, 0.0));
  if (joint >= 1 && joint <= 4) bend(vec3(0.0, 0.9, 0.0), rides ? -1.15 - 0.35 * step_ : -stride * step_ + (stride < 0.05 ? 0.0 : -0.06));
  bool holds = umbrella && side < 0.0;
  if (joint == 6 || joint == 8) bend(vec3(0.0, 1.09, 0.0), rides ? -0.35 : mix(-0.25 - stride * 0.5, -1.9, holds ? held : 0.0));
  if (joint >= 5 && joint <= 8) bend(vec3(0.0, 1.36, 0.0), rides ? -0.85 : mix(stride * 0.75 * step_ + idle * 0.04, -0.35, holds ? held : 0.0));
  if (look == 6 || look == 7) {
    lean(vec3(-0.2, 1.1, 0.0), 0.06 + 0.02 * sin(phase));
    bend(vec3(0.0, 1.1, 0.0), 0.16);
  }
  if (joint == 0 || joint >= 5) {
    // The upper body leans into the walk, and turns a little against the legs
    if (look != 8) bend(vec3(0.0, 0.9, 0.0), rides ? 0.28 : stride * 0.1);
    float turn = -0.12 * sin(phase) * stride * 2.0 * smoothstep(0.9, 1.3, p.y);
    if (look < 6) p.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xz;
  }
  if (joint == 9) bend(vec3(0.0, 1.45, 0.0), 0.1 + idle * 0.06);
  if (rides && look != 8) p += vec3(0.0, 0.05, -0.18);
  else p.y -= 0.9 * (1.0 - cos(stride * sin(phase)));

  p *= aPlace.w;
  float c = cos(aPlace.z);
  float s = sin(aPlace.z);
  p.xz = mat2(c, -s, s, c) * p.xz;
  n.xz = mat2(c, -s, s, c) * n.xz;
  p += vec3(aPlace.x, 0.0, aPlace.y);
  vPosition = p;
  vNormal = n;
  vLook = vec2(float(look), aWalk.z);
  vColor = look == 0 ? vec3(0.52, 0.32, 0.21) : look == 1 ? aTop : look == 2 ? aBottom : look == 3 || look == 9 ? aHair.rgb : look == 4 ? vec3(0.03) : look == 5 ? aBottom * 0.5 + aTop * 0.25 : look == 8 ? vec3(0.05, 0.07, 0.09) : vec3(0.4);
  if (look == 6) vColor = aWalk.z < 1.5 ? vec3(0.75, 0.82, 0.86) : aWalk.z < 2.5 ? vec3(0.018, 0.02, 0.026) : aWalk.z < 3.5 ? vec3(0.03, 0.055, 0.15) : aWalk.z < 4.5 ? vec3(0.42, 0.05, 0.04) : aWalk.z < 5.5 ? vec3(0.62, 0.42, 0.1) : vec3(0.8, 0.77, 0.7);
  if (uFlat.y > 0.0) p = vec3(p.xz - uFlat.xz / uFlat.y * p.y, 0.0).xzy;
  gl_Position = uCamera * vec4(p.x, p.y * uFlip, p.z, 1.0);
}`;

export const peopleFragment = `${head}
${moving}
in vec3 vPosition;
in vec3 vNormal;
in vec3 vColor;
in vec2 vLook;
in float vHere;
in float vBelt;
uniform float uFlip;
uniform float uClear; // only what you can see through, or only the rest
out vec4 outColor;
void main() {
  bool cover = vLook.x > 5.5 && vLook.x < 6.5;
  if (cover != (uClear > 0.5)) discard;
  // Coming and going: a finer and finer grid of pixels in the reflection, which has no samples to cover
  if (uFlip < 0.0 && !cover && vHere < fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) + 0.001) discard;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vPosition);
  if (dot(n, v) < 0.0) n = -n;
  float thin = cover ? 0.55 : 0.0;
  vec3 tint = vColor;
  if (vBelt > 0.98 && vBelt < 1.13) tint = dot(vColor, vec3(0.33)) > 0.25 ? vec3(0.2, 0.03, 0.04) : vec3(0.55, 0.42, 0.2);
  vec3 color = shaded(tint, vPosition, n, thin);
  float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float alpha = 1.0;
  if (cover && vLook.y < 1.5) {
    // Clear plastic
    alpha = 0.3 + 0.5 * edge;
    color = color * 0.9 + shaded(vec3(0.5), vPosition, n, 0.0) * edge;
  } else color += shaded(vec3(0.05), vPosition, n, 0.0) * edge;
  outColor = vec4(distance_(color, length(vPosition - uEye)), alpha * vHere);
}`;

export const maskFragment = `${head}
in float vHere;
out vec4 outColor;
void main() { outColor = vec4(vHere, 0.0, 0.0, 1.0); }`;

// The dark under somebody's feet
export const underVertex = `${head}
layout(location = 3) in vec4 aPlace;
layout(location = 8) in vec2 aHere;
uniform mat4 uCamera;
out vec2 vAt;
out float vHere;
void main() {
  vHere = aHere.x;
  vAt = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  gl_Position = uCamera * vec4(aPlace.x + vAt.x * 0.62, 0.005, aPlace.y + vAt.y * 0.62, 1.0);
}`;

export const underFragment = `${head}
in vec2 vAt;
in float vHere;
out vec4 outColor;
void main() { outColor = vec4(0.0, exp(-dot(vAt, vAt) * 4.5) * 0.95 * vHere, 0.0, 1.0); }`;

// ---------------------------------------------------------------- curtains, shapes behind paper, steam

export const clothVertex = `${head}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aOut;
layout(location = 2) in vec4 aCloth; // across the whole curtain, down, a random number, word
layout(location = 3) in vec3 aColor;
layout(location = 4) in vec2 aSize; // metres
uniform mat4 uCamera;
uniform float uFlip;
uniform float uTime;
uniform float uWind;
out vec2 vWord;
out vec3 vPosition;
out vec3 vNormal;
out vec3 vColor;
out vec3 vCloth;
void main() {
  float down = aCloth.y;
  float at = uTime * 1.3 + aCloth.z * 20.0;
  float push = sin(at) * 0.5 + sin(at * 0.37 + aCloth.x * 5.0) * 0.6 + sin(at * 2.3 + aCloth.x * 11.0) * 0.22;
  float swing = down * down * (0.035 + 0.02 * uWind) * push + sin(aCloth.x * 26.0 + at * 0.6) * 0.018 * down;
  vec3 p = aPosition + aOut * swing;
  vPosition = p;
  vNormal = normalize(aOut + vec3(0.0, push * down * 0.25, cos(aCloth.x * 26.0 + at * 0.6) * 0.4 * down));
  vColor = aColor;
  vCloth = aCloth.xyw;
  float tall = min(aSize.y * 0.86, 0.8);
  vWord = vec2((aCloth.x - 0.5) * aSize.x / (tall * 0.5) + 0.5, (down * aSize.y - (aSize.y - tall) * 0.5) / tall);
  gl_Position = uCamera * vec4(p.x, p.y * uFlip, p.z, 1.0);
}`;

export const clothFragment = `${head}
${moving}
uniform sampler2D uWords;
in vec3 vPosition;
in vec3 vNormal;
in vec3 vColor;
in vec3 vCloth;
in vec2 vWord;
out vec4 outColor;
void main() {
  vec2 at = vWord;
  if (dFdx(vCloth.x) < 0.0) at.x = 1.0 - at.x;
  float ink = all(greaterThan(at, vec2(0.02))) && all(lessThan(at, vec2(0.98))) ? texture(uWords, vec2((vCloth.z + at.x) / 6.0, at.y)).r : 0.0;
  vec3 color = mix(vColor, vec3(0.72, 0.69, 0.62), ink);
  vec3 n = normalize(vNormal);
  if (dot(n, uEye - vPosition) < 0.0) n = -n;
  // The shop shines through
  vec3 sum = shaded(color, vPosition, n, 0.25) + (color + 0.015) * SHOP * uLevels.x * 0.42;
  outColor = vec4(distance_(sum, length(vPosition - uEye)), 1.0);
}`;

export const shapeVertex = `${head}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aAt; // metres across and up, width, a random number
uniform mat4 uCamera;
uniform float uFlip;
out vec4 vAt;
void main() {
  vAt = aAt;
  gl_Position = uCamera * vec4(aPosition.x, aPosition.y * uFlip, aPosition.z, 1.0);
}`;

export const shapeFragment = `${head}
in vec4 vAt;
uniform float uTime;
uniform vec4 uLevels;
out vec4 outColor;
void main() {
  // Somebody crosses the room now and then, stops, and goes on
  float turn = uTime * 0.045 + vAt.w * 13.0;
  float there = smoothstep(0.0, 0.12, fract(turn)) * smoothstep(0.75, 0.6, fract(turn));
  float way = fract(turn) * 1.8 + 0.12 * sin(uTime * 0.5 + vAt.w * 40.0);
  float x = mix(-0.3, vAt.z + 0.3, mod(floor(turn), 2.0) < 1.0 ? smoothstep(0.0, 1.1, way) : 1.0 - smoothstep(0.0, 1.1, way));
  vec2 p = vec2(vAt.x - x, vAt.y - 0.62 - 0.02 * sin(uTime * 1.7 + vAt.w * 9.0));
  float head_ = length(p * vec2(1.15, 1.0) - vec2(0.0, 0.42)) - 0.11;
  vec2 q = vec2(abs(p.x), p.y);
  float body = max(length(vec2(max(q.x - 0.08, 0.0), max(q.y - 0.12, 0.0))) - 0.15, q.y - 0.4);
  float shape = smoothstep(0.09, -0.05, min(head_, body)) * there;
  outColor = vec4(vec3(1.0 - 0.62 * shape * smoothstep(0.05, 0.3, max(uLevels.z, uLevels.x))), 1.0);
}`;

export const steamVertex = `${head}
uniform mat4 uCamera;
uniform float uTime;
uniform float uWind;
uniform vec3 uFrom[4];
out vec3 vAt;
out vec3 vPosition;
void main() {
  int puff = gl_InstanceID;
  vec3 from = uFrom[puff % 4];
  float seed = fract(float(puff) * 0.618);
  float age = fract(uTime * 0.16 + seed);
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  float size = 0.12 + age * 0.75;
  vec3 p = from + vec3(sin(age * 5.0 + seed * 9.0) * 0.12, age * 1.9, age * age * 0.12 * uWind);
  p.x += corner.x * size;
  p.y += corner.y * size;
  vAt = vec3(corner, age);
  vPosition = p;
  gl_Position = uCamera * vec4(p, 1.0);
}`;

export const steamFragment = `${head}
${noise}
${moving}
uniform float uTime;
in vec3 vAt;
in vec3 vPosition;
out vec4 outColor;
void main() {
  float shape = smoothstep(1.0, 0.0, length(vAt.xy)) * smoothstep(0.0, 0.15, vAt.z) * smoothstep(1.0, 0.35, vAt.z);
  shape *= smoothstep(0.25, 0.7, fbm(vAt.xy * 1.4 + vAt.z * 3.0 + vPosition.z, 4));
  outColor = vec4(shaded(vec3(0.75), vPosition, vec3(0.0, 0.4, 0.9), 1.0), shape * 0.34);
}`;

// ---------------------------------------------------------------- the picture

export const pictureFragment = `${head}
${noise}
uniform sampler2D uScene;
uniform sampler2D uBlur;
uniform vec2 uResolution;
uniform float uExposure;
uniform float uTime;
uniform float uRain;
uniform float uSnow;
uniform float uSlant;
uniform vec3 uAround;
uniform vec4 uFall;
uniform float uLeaf;
out vec4 outColor;

vec3 soft(vec2 uv, float lod) {
  vec2 px = 1.0 / vec2(textureSize(uBlur, int(lod)));
  vec3 sum = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) sum += textureLod(uBlur, uv + vec2(x, y) * px * 0.75, lod).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
  return sum / 16.0;
}

vec3 film(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec3 color = texture(uScene, uv).rgb;
  vec3 wide = soft(uv, 5.0);
  color = color * 0.9 + soft(uv, 2.0) * 0.045 + soft(uv, 3.0) * 0.04 + wide * 0.035 + soft(uv, 6.0) * 0.03;

  vec2 p = gl_FragCoord.xy / uResolution.y;
  // Rain is only as bright as what's behind it
  vec3 lit = uAround * 0.35 + wide * 0.8;
  if (uFall.a > 0.0) {
    // Petals or leaves that turn over as they come down
    for (int i = 0; i < 6; i++) {
      float near = float(i) / 5.0;
      vec2 q = p * mix(46.0, uLeaf < 1.0 ? 11.0 : 19.0, sqrt(near)) / uLeaf;
      q.y += uTime * mix(1.5, 0.75, near) / uLeaf;
      q.x -= uTime * (uSlant * 0.28 + 0.2) + sin(uTime * 0.7 + float(i) * 2.0 + p.y * 5.0) * 0.6;
      q += float(i) * 53.1;
      vec2 cell = floor(q);
      float seed = hash(cell + 7.0);
      if (seed > uFall.a * 0.085) continue;
      vec2 to = q - cell - 0.5 - (vec2(hash(cell + 19.0), hash(cell + 83.0)) - 0.5) * 0.5;
      float turn = uTime * (0.8 + hash(cell + 5.0)) + seed * 900.0;
      to = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * to;
      to.y /= 0.3 + 0.7 * abs(sin(turn * 1.7 + 1.0));
      // A petal, or a leaf with five points
      float r = uLeaf < 1.0 ? length(to * vec2(1.0, 1.45)) : length(to) * (0.62 + 1.5 * abs(sin(atan(to.y, to.x) * 2.5)));
      vec3 even = mix(lit, vec3(dot(lit, vec3(0.3, 0.5, 0.2))), 0.8);
      color = mix(color, uFall.rgb * (even * 2.1 + 0.008), smoothstep(0.17, 0.135, r) * 0.95);
    }
  }
  if (uSnow > 0.0) {
    for (int i = 0; i < 8; i++) {
      float near = float(i) / 7.0;
      vec2 q = p * mix(74.0, 17.0, sqrt(near));
      q.y += uTime * mix(3.2, 2.2, near);
      q.x -= uTime * uSlant * mix(0.5, 0.3, near) + sin(uTime * 0.5 + float(i) * 2.0 + p.y * 3.0) * 0.4;
      q += float(i) * 37.7;
      vec2 cell = floor(q);
      if (hash(cell + 11.0) > uSnow * 0.75 + 0.08 * smoothstep(0.0, 0.2, uSnow)) continue;
      vec2 at = 0.5 + (vec2(hash(cell + 53.0), hash(cell + 97.0)) - 0.5) * 0.7;
      float size = mix(0.03, 0.09, pow(hash(cell + 151.0), 2.0));
      color = mix(color, lit * 1.6 + 0.01, smoothstep(size + 0.05, max(size - 0.04, 0.0), length(q - cell - at)) * 0.75);
    }
  }
  if (uRain > 0.0) {
    for (int i = 0; i < 6; i++) {
      float near = float(i) / 5.0;
      vec2 q = p;
      q.x += p.y * clamp(uSlant, -12.0, 12.0) * -0.02;
      q *= vec2(mix(230.0, 85.0, near), mix(17.0, 6.0, near));
      float column = floor(q.x);
      q.y += uTime * mix(26.0, 17.0, near) + hash(vec2(column, float(i) * 9.0 + 5.0)) * 40.0;
      vec2 cell = vec2(column, floor(q.y));
      if (hash(cell + float(i) * 131.0) > uRain * 0.3 + 0.04 * smoothstep(0.0, 0.2, uRain)) continue;
      vec2 f = fract(q);
      color += lit * smoothstep(0.3, 0.0, abs(f.x - 0.5)) * smoothstep(0.1, 0.5, f.y) * smoothstep(0.95, 0.7, f.y) * mix(0.1, 0.24, near);
    }
  }

  color = film(color * uExposure);
  color = pow(color, vec3(1.0 / 2.2));
  color *= 1.0 - 0.16 * dot(uv - 0.5, uv - 0.5) * 2.0;
  color += (hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5) / 150.0;
  outColor = vec4(color, 1.0);
}`;
