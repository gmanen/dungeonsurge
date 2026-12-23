/**
 * The workshop where a place's surfaces are made: slabs, rock, rubble, timber,
 * iron and cloth, and the fine grain laid over all stone. Each is worked out in two steps, the way a sculptor and then a
 * painter would do it:
 *
 *  1. carve: how high every point stands, and what it is (which stone, how
 *     dirty, how freshly broken);
 *  2. paint: colour from what it is and from the relief itself: dirt settles
 *     where it is low, edges are rubbed pale where it stands out.
 *
 * So a crack is a groove in its stone, and light, dirt and colour follow it.
 * `node look/bake.mjs` runs this in a browser and keeps the pictures in
 * public/surfaces: the game only loads them.
 */
import {
  FloatType,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { SURFACES, type SurfaceKind } from "../src/scene/surfaces.ts";
import { FLOOR_BOND, FLOOR_RUIN } from "../src/scene/textures.ts";

/** How steep the relief is drawn. */
const STEEP: Record<SurfaceKind, number> = {
  slabs: 0.016,
  rock: 0.026,
  rubble: 0.036,
  timber: 0.012,
  iron: 0.007,
  grain: 0.011,
  cloth: 0.01,
};

const VERTEX = /* glsl */ `
out vec2 at;
void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The same hash as `textures.ts`, so that `floorSlab` finds the slabs drawn here. */
const NOISE = /* glsl */ `
precision highp float;
precision highp int;
in vec2 at;
uniform int kind;
float hash(ivec2 p, int seed) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(seed) * 1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float((h ^ (h >> 16)) >> 8) / 16777216.0;
}
ivec2 wrap(ivec2 p, ivec2 n) { return ((p % n) + n) % n; }
/** Value noise with this many cells across the tile, wrapping. */
float noise(vec2 uv, ivec2 cells, int seed) {
  vec2 x = uv * vec2(cells);
  ivec2 i = ivec2(floor(x));
  vec2 f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash(wrap(i, cells), seed), hash(wrap(i + ivec2(1, 0), cells), seed), f.x),
    mix(hash(wrap(i + ivec2(0, 1), cells), seed), hash(wrap(i + ivec2(1, 1), cells), seed), f.x),
    f.y);
}
float fbm(vec2 uv, ivec2 cells, int seed, int octaves) {
  float sum = 0.0;
  float weight = 0.5;
  float total = 0.0;
  for (int i = 0; i < octaves; i++) {
    sum += noise(uv, cells, seed + i) * weight;
    total += weight;
    weight *= 0.5;
    cells *= 2;
  }
  return sum / total;
}
float fbm(vec2 uv, int cells, int seed, int octaves) { return fbm(uv, ivec2(cells), seed, octaves); }
/** Cells of random centres: distance to the border with the next cell, to the centre, and a number each. */
vec3 cells(vec2 uv, ivec2 n, int seed) {
  vec2 x = uv * vec2(n);
  ivec2 i = ivec2(floor(x));
  vec2 f = fract(x);
  vec2 to = vec2(0.0);
  ivec2 mine = ivec2(0);
  float near = 9.0;
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 g = ivec2(a, b);
    ivec2 c = wrap(i + g, n);
    vec2 r = vec2(g) + 0.15 + 0.7 * vec2(hash(c, seed), hash(c, seed + 1)) - f;
    float d = dot(r, r);
    if (d < near) { near = d; to = r; mine = g; }
  }
  float edge = 9.0;
  for (int b = -2; b <= 2; b++) for (int a = -2; a <= 2; a++) {
    ivec2 g = mine + ivec2(a, b);
    ivec2 c = wrap(i + g, n);
    vec2 r = vec2(g) + 0.15 + 0.7 * vec2(hash(c, seed), hash(c, seed + 1)) - f;
    vec2 away = r - to;
    if (dot(away, away) > 0.0001) edge = min(edge, dot(0.5 * (to + r), normalize(away)));
  }
  return vec3(edge, sqrt(near), hash(wrap(i + mine, n), seed + 2));
}
float ramp(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
`;

const CARVE = /* glsl */ `
layout(location = 0) out vec4 height;
layout(location = 1) out vec4 what;
uniform vec3 bond; // rows, columns, seed
uniform vec3 ruin; // shares: whole, split, in three

/** The skin of split and weathered stone: swells, scars, pits, grit. */
float skin(vec2 uv, int n, int seed) {
  vec2 bent = uv + (vec2(noise(uv, ivec2(n * 2), seed + 1), noise(uv, ivec2(n * 2), seed + 2)) - 0.5) * 0.35 / float(n);
  float swell = fbm(bent, n, seed + 3, 3);
  // Flakes: terraces cut into a slow noise, each with a sharp lip.
  float slow = fbm(bent, n * 2, seed + 8, 4) * 5.0;
  float flake = (floor(slow) + smoothstep(0.0, 0.22, fract(slow))) / 5.0;
  float pits = 1.0 - smoothstep(0.0, 0.32, cells(bent, ivec2(n * 14), seed + 14).y);
  pits *= ramp(0.5, 0.66, noise(uv, ivec2(n * 3), seed + 17));
  float grit = fbm(uv, n * 40, seed + 20, 3);
  // Pores, close together where the stone is soft, and long scratches.
  float pores = 1.0 - smoothstep(0.08, 0.36, cells(bent, ivec2(n * 34), seed + 24).y);
  pores *= ramp(0.42, 0.62, noise(uv, ivec2(n * 4), seed + 27));
  vec2 s = vec2(uv.x + uv.y, uv.y - uv.x);
  float scratch = ramp(0.76, 0.9, noise(s, ivec2(n * 5, n * 44), seed + 29)) * ramp(0.5, 0.64, noise(uv, ivec2(n * 2), seed + 30));
  return swell * 0.4 + flake * 0.44 + grit * 0.24 - pits * 0.2 - pores * 0.11 - scratch * 0.1;
}

void slabs() {
  int rows = int(bond.x);
  int columns = int(bond.y);
  int seed = int(bond.z);
  vec2 w = at + (vec2(fbm(at, 16, seed + 40, 3), fbm(at, 16, seed + 50, 3)) - 0.5) * 0.008;
  float y = w.y * bond.x;
  int row = wrap(ivec2(floor(y)), ivec2(rows)).x;
  float x = w.x * bond.y + hash(ivec2(row, 1), seed);
  int column = int(floor(x));
  #define CUT(c) (float(c) + (hash(ivec2(wrap(ivec2(c), ivec2(columns)).x, row), seed) - 0.5) * 0.5)
  int first = x < CUT(column) ? column - 1 : x >= CUT(column + 1) ? column + 1 : column;
  int stone = wrap(ivec2(first), ivec2(columns)).x;
  float left = CUT(first);
  float right = CUT(first + 1);
  ivec2 me = ivec2(stone, row);
  vec2 size = vec2((right - left) / bond.y, 1.0 / bond.x);
  vec2 p = vec2((x - left) / bond.y, fract(y) / bond.x);
  vec2 rim = min(p, size - p);
  // Corners worn round, edges nibbled.
  vec2 corner = max(vec2(0.0), 0.011 - rim);
  float edge = min(0.011, min(max(rim.x, 0.0), 9.0)) ;
  edge = min(rim.x, rim.y);
  if (corner.x > 0.0 && corner.y > 0.0) edge = 0.011 - length(corner);
  float nibble = ramp(0.52, 0.78, fbm(at, 26, seed + 70, 3));
  float worn = fbm(at, 56, seed + 10, 3);
  float inside = edge - 0.0016 - (worn - 0.35) * 0.0028 - nibble * 0.0062;
  float tone = hash(me, seed + 5);
  float hue = hash(me, seed + 6);

  float face = skin(at + vec2(hash(me, seed + 7), hash(me, seed + 8)), 5, seed + 100);
  // Every slab has sunk and tipped its own way; feet have hollowed the middle.
  vec2 tip = (vec2(hash(me, seed + 21), hash(me, seed + 22)) - 0.5) * 0.3;
  float top = 0.78 + tone * 0.1 + dot(p / size - 0.5, tip) + (face - 0.5) * 0.2;
  top -= 0.05 * smoothstep(0.0, 0.03, edge) * hash(me, seed + 23);

  float raw = 0.0;
  float crack = 0.0;
  float shade = 0.5;
  float roll = hash(me, seed + 90);
  if (roll >= ruin.x) {
    bool gone = roll >= ruin.x + ruin.y + ruin.z;
    int pieces = roll < ruin.x + ruin.y ? 2 : 3;
    vec2 j = p + (vec2(fbm(at, 30, seed + 61, 5), fbm(at, 30, seed + 62, 5)) - 0.5) * size.y * 0.5;
    vec2 centre[3];
    for (int i = 0; i < 3; i++) {
      float a = hash(ivec2(stone * 7 + i, row), seed + 63);
      float b = hash(ivec2(stone * 7 + i, row), seed + 64);
      if (!gone) centre[i] = vec2((float(i) + 0.25 + a * 0.5) / float(pieces), b);
      else if (i > 0) centre[i] = vec2((hash(ivec2(stone * 7, row), seed + 63) < 0.5 ? 0.45 : 0.0) + a * 0.55, 0.15 + b * 0.7);
      else centre[i] = vec2(a < 0.5 ? 0.1 + a * 0.3 : 0.72 + a * 0.18, b < 0.5 ? 0.1 : 0.9);
      centre[i] *= size;
    }
    int piece = 0;
    float near = 9.0;
    for (int i = 0; i < pieces; i++) {
      vec2 d = j - centre[i];
      if (dot(d, d) < near) { near = dot(d, d); piece = i; }
    }
    float gap = 9.0;
    int beside = piece;
    for (int i = 0; i < pieces; i++) {
      if (i == piece) continue;
      vec2 d = j - centre[i];
      float away = (dot(d, d) - near) / (2.0 * length(centre[i] - centre[piece]));
      if (away < gap) { gap = away; beside = i; }
    }
    shade = hash(ivec2(stone * 7 + piece, row), seed + 66);
    vec2 lean = (vec2(hash(ivec2(stone * 7 + piece, row), seed + 67), hash(ivec2(stone * 7 + piece, row), seed + 68)) - 0.5);
    top += (shade - 0.5) * 0.1 + dot(p / size - 0.5, lean) * 0.12;
    if (gone && piece == 0) {
      // The inside of the slab: stepped flakes of raw stone going down from the break.
      float facet = cells(at + 0.1 * vec2(worn), ivec2(46), seed + 65).x;
      float deep = smoothstep(0.0, 0.016, gap + (worn - 0.5) * 0.008);
      top = mix(top - 0.2, 0.3 + face * 0.22, deep) - facet * 0.07;
      raw = 1.0;
    } else {
      float width = gone && beside == 0 ? 0.0009 : 0.0004 + ramp(0.35, 0.75, noise(at, ivec2(14), seed + 69)) * 0.0021;
      // A groove with crumbled lips, narrowing as it goes down.
      float lip = 1.0 - smoothstep(width, width + 0.0035 + worn * 0.002, gap);
      float cut = 1.0 - smoothstep(width * 0.35, width + 0.0006, gap);
      top -= lip * 0.07 + cut * 0.42;
      crack = max(cut, lip * 0.25);
      raw = lip * 0.55;
    }
  }
  // Hairlines that wander over some slabs and stop at their edges.
  vec2 h = at + (vec2(fbm(at, 22, seed + 81, 4), fbm(at, 22, seed + 82, 4)) - 0.5) * 0.05;
  float hair = cells(h + hash(me, seed + 83), ivec2(9), seed + 84).x;
  float some = step(0.45, hash(me, seed + 85)) * ramp(0.45, 0.6, noise(at, ivec2(12), seed + 86));
  float line = (1.0 - smoothstep(0.004, 0.022, hair)) * some;
  top -= line * 0.09;
  crack = max(crack, line * 0.55);

  // Between the slabs: packed earth and small gravel, moss where it is damp.
  float round_ = smoothstep(0.0, 0.0085, inside);
  float shoulder = sqrt(clamp(round_ * (2.0 - round_), 0.0, 1.0));
  vec3 gravel = cells(at, ivec2(150), seed + 120);
  float earth = 0.12 + fbm(at, 60, seed + 121, 3) * 0.16 + (gravel.z > 0.62 ? smoothstep(0.0, 0.35, gravel.x) * 0.17 : 0.0);
  float damp = fbm(at, 5, seed + 130, 4);
  float moss = ramp(0.57, 0.66, damp + (fbm(at, 70, seed + 131, 3) - 0.5) * 0.34) * (1.0 - smoothstep(0.0, 0.008, inside + (worn - 0.6) * 0.012));
  earth += moss * (0.2 + 0.3 * noise(at, ivec2(420), seed + 132));
  float in_ = smoothstep(-0.0004, 0.0012, inside);
  height = vec4(mix(earth, max(earth, mix(0.36, top, shoulder)), in_), 0.0, 0.0, 1.0);
  what = vec4(in_ * (1.0 - moss), hue, mix(tone, shade, 0.3), raw * 0.5 + crack * 0.0);
  height.y = crack;
  height.z = moss;
  height.w = in_ > 0.5 ? 0.0 : gravel.z;
}

void rock() {
  float face = skin(at, 3, 300);
  vec2 bent = at + (vec2(fbm(at, 6, 330, 5), fbm(at, 6, 331, 5)) - 0.5) * 0.16;
  float gap = cells(bent, ivec2(4, 5), 332).x;
  float some = ramp(0.5, 0.58, noise(at, ivec2(5), 333));
  float cut = (1.0 - smoothstep(0.004, 0.016, gap)) * some;
  float lip = (1.0 - smoothstep(0.01, 0.06, gap)) * some;
  // The mason's chisel: short slanted strokes, here and there.
  vec2 s = vec2(at.x * 26.0 + at.y * 14.0, at.y * 34.0);
  float stroke = noise(vec2(s.x / 26.0, s.y / 34.0 * 0.4), ivec2(78, 13), 340);
  float dressed = ramp(0.5, 0.62, noise(at, ivec2(4), 341));
  float h = 0.15 + face * 0.72 - cut * 0.3 - lip * 0.06 - ramp(0.55, 0.8, stroke) * 0.1 * dressed;
  height = vec4(h, max(cut, lip * 0.2), 0.0, 0.0);
  what = vec4(1.0, 0.5, fbm(at, 3, 345, 4), lip * 0.4);
}

void rubble() {
  vec2 bent = at + (vec2(fbm(at, 20, 400, 3), fbm(at, 20, 401, 3)) - 0.5) * 0.035;
  vec3 c = cells(bent, ivec2(7), 402);
  float face = skin(at, 5, 410);
  float dome = smoothstep(0.03, 0.26, c.x - (face - 0.5) * 0.08);
  vec3 small = cells(bent, ivec2(34), 404);
  float fill = 0.1 + smoothstep(0.03, 0.3, small.x) * 0.2 * step(0.35, small.z) + fbm(at, 50, 405, 3) * 0.08;
  float stone = dome * (0.42 + c.z * 0.2) + (face - 0.5) * 0.2 * dome;
  float is = step(fill, stone);
  height = vec4(max(fill, stone), 0.0, 0.0, small.z);
  what = vec4(is, is > 0.5 ? c.z : small.z, fract(c.z * 7.3), 0.0);
}

/** Boards run along v; one tile is one wide piece of timber, cut where the model needs it. */
void timber() {
  float drift = (fbm(at, ivec2(4, 1), 500, 3) - 0.5) * 0.16;
  vec2 g = vec2(at.x + drift, at.y);
  // Knots push the grain aside.
  vec3 k = cells(at * vec2(1.0, 1.0), ivec2(4, 3), 501);
  float knot = k.z > 0.6 ? 1.0 - smoothstep(0.02, 0.3, k.y) : 0.0;
  g.x += knot * 0.035;
  float fibre = fbm(g, ivec2(90, 2), 503, 3);
  float ring = 0.5 + 0.5 * sin((g.x * 34.0 + fbm(g, ivec2(5, 1), 506, 3) * 9.0) * 6.2831);
  float eye = k.z > 0.6 ? 0.5 + 0.5 * sin(k.y * 70.0) : 0.0;
  float late = mix(ring, eye, smoothstep(0.25, 0.6, knot));
  // Splits along the grain.
  float strip = fbm(g, ivec2(26, 2), 509, 2);
  float split = 1.0 - smoothstep(0.0, 0.035, abs(strip - 0.5));
  split *= ramp(0.56, 0.66, noise(at, ivec2(7, 3), 512));
  float h = 0.62 + (fibre - 0.5) * 0.42 + late * 0.1 - split * 0.42 - knot * 0.08;
  height = vec4(h, split, 0.0, 0.0);
  what = vec4(1.0, late, fbm(at, ivec2(6, 2), 515, 4), knot);
}

void iron() {
  float hammered = cells(at + 0.02 * vec2(noise(at, ivec2(9), 600)), ivec2(13), 601).y;
  float rust = ramp(0.46, 0.62, fbm(at, 6, 603, 5));
  float crust = fbm(at, 60, 606, 3);
  height = vec4(0.5 + hammered * 0.25 + rust * (crust - 0.35) * 0.5, 0.0, 0.0, 0.0);
  what = vec4(1.0, rust, fbm(at, 4, 609, 3), crust);
}

/** Grains of sand and mineral, seen from close: laid many times over a surface. */
void grain() {
  vec2 bent = at + (vec2(noise(at, ivec2(40), 700), noise(at, ivec2(40), 701)) - 0.5) * 0.012;
  vec3 coarse = cells(bent, ivec2(64), 702);
  vec3 fine = cells(bent, ivec2(150), 705);
  float h = 0.5 + (coarse.z - 0.5) * 0.3 * smoothstep(0.02, 0.2, coarse.x) + (fine.z - 0.5) * 0.34 * smoothstep(0.02, 0.25, fine.x);
  // Pocks of every size, in clusters.
  vec3 hole = cells(bent + (vec2(fbm(at, 50, 715, 2), fbm(at, 50, 716, 2)) - 0.5) * 0.02, ivec2(30), 708);
  float wide = 0.08 + pow(hole.z, 3.0) * 0.4;
  float pock = (1.0 - smoothstep(wide * 0.4, wide, hole.y)) * ramp(0.45, 0.62, noise(at, ivec2(5), 714)) * 0.8;
  h += (fbm(at, 12, 711, 3) - 0.5) * 0.3 - pock * 0.4;
  height = vec4(h, 0.0, 0.0, 0.0);
  what = vec4(1.0, fine.z, coarse.z, 0.0);
}

/** Plain weave of uneven thread, worn thin in places. */
void cloth() {
  float n = 64.0;
  vec2 w = at + (vec2(fbm(at, 8, 800, 3), fbm(at, 8, 801, 3)) - 0.5) * 0.01;
  vec2 x = w * n;
  ivec2 i = ivec2(floor(x));
  vec2 f = fract(x) - 0.5;
  bool over = ((i.x + i.y) & 1) == 0;
  float across = over ? f.x : f.y;
  float along = over ? f.y : f.x;
  float thread = hash(wrap(ivec2(over ? i.x : i.y, over ? 1 : 2), ivec2(64)), 803);
  float h = sqrt(max(0.0, 1.0 - pow(across * (2.1 + thread * 0.3), 2.0))) * (0.55 + 0.45 * cos(along * 3.1416));
  float worn = fbm(at, 5, 806, 4);
  height = vec4(0.2 + h * 0.6 + (fbm(at, 90, 809, 2) - 0.5) * 0.25, 0.0, 0.0, 0.0);
  what = vec4(1.0, worn, thread, 0.0);
}

void main() {
  if (kind == 0) slabs();
  else if (kind == 1) rock();
  else if (kind == 2) rubble();
  else if (kind == 3) timber();
  else if (kind == 4) iron();
  else if (kind == 5) grain();
  else cloth();
}`;

const PAINT = /* glsl */ `
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 shape;
uniform sampler2D carved;
uniform sampler2D what;
uniform float steep;
uniform float texel;
const vec3 PEACH = vec3(0.98, 0.87, 0.78);
const vec3 GREY = vec3(0.9, 0.88, 0.85);
const vec3 LAVENDER = vec3(0.84, 0.84, 0.91);
const vec3 EARTH = vec3(0.4, 0.29, 0.24);
const vec3 MOSS = vec3(0.42, 0.47, 0.22);

vec3 stoneOf(float hue) {
  vec3 base = hue < 0.4 ? PEACH : hue < 0.72 ? GREY : LAVENDER;
  return mix(GREY, base, 0.85);
}

void main() {
  vec4 h = texture(carved, at);
  vec4 w = texture(what, at);
  // The relief against its own surroundings, near and far: hollows and rims.
  float near = h.x - textureLod(carved, at, 3.0).x;
  float mid = h.x - textureLod(carved, at, 4.6).x;
  float far = h.x - textureLod(carved, at, 6.2).x;
  float hollow = clamp(-near * 3.0, 0.0, 1.0) * 0.34 + clamp(-mid * 2.6, 0.0, 1.0) * 0.4 + clamp(-far * 1.6, 0.0, 1.0) * 0.25;
  float rim = clamp(near * 5.0, 0.0, 1.0) * 0.55 + clamp(mid * 2.6, 0.0, 1.0) * 0.45;

  vec3 c;
  float rough = 0.86;
  if (kind == 3) {
    c = mix(vec3(0.98, 0.93, 0.88), vec3(0.74, 0.62, 0.54), w.y * 0.5);
    c *= 0.78 + w.z * 0.42;
    // Old boards go grey where hands do not reach.
    c = mix(c, vec3(0.74, 0.73, 0.76), ramp(0.5, 0.75, w.z) * 0.35);
    c = mix(c, vec3(0.4, 0.27, 0.22), w.w * 0.6);
    c = mix(c, vec3(0.2, 0.13, 0.12), h.y * 0.85);
    rough = 0.72 + w.y * 0.12;
  } else if (kind == 4) {
    c = vec3(0.95) * (0.8 + w.z * 0.3);
    c = mix(c, vec3(1.0, 0.56, 0.34) * (0.55 + w.w * 0.6), w.y * 0.75);
    rough = mix(0.42, 0.9, w.y);
  } else if (kind == 5) {
    c = vec3(0.9);
  } else if (kind == 6) {
    c = vec3(0.92) * (0.8 + w.z * 0.2) * (0.72 + 0.4 * ramp(0.3, 0.6, w.y));
    c = mix(c, c * vec3(0.78, 0.68, 0.6), ramp(0.55, 0.7, fbm(at, 4, 820, 4)) * 0.7);
    rough = 0.95;
  } else {
    float broad = fbm(at, 5, 710, 4);
    float blot = fbm(at, 22, 720, 4);
    c = kind == 1 ? mix(GREY, vec3(0.95, 0.89, 0.86), broad) : stoneOf(kind == 2 ? w.y * 0.8 : w.y);
    if (kind == 2) c = mix(c, GREY, 0.4) * 0.86;
    c *= 0.8 + w.z * 0.2;
    // Veils of other minerals, then blotches with a drying edge.
    c = mix(c, c * vec3(1.07, 0.96, 0.86), ramp(0.5, 0.7, broad) * 0.7);
    c = mix(c, c * vec3(0.86, 0.88, 0.98), ramp(0.5, 0.3, broad) * 0.6);
    float drying = 1.0 - smoothstep(0.0, 0.035, abs(blot - 0.55));
    c *= 1.0 - ramp(0.55, 0.62, blot) * 0.1 - drying * 0.05;
    c *= 0.86 + fbm(at, 130, 730, 3) * 0.28;
    // Mineral: dark and pale specks, more in some stones than in others.
    vec3 speck = cells(at, ivec2(kind == 0 ? 300 : 150), 740);
    float dot_ = 1.0 - smoothstep(0.1, 0.4, speck.y);
    c *= 1.0 - dot_ * (speck.z < 0.16 ? 0.12 + 0.16 * w.z : 0.0);
    c = mix(c, vec3(1.0, 0.97, 0.92), dot_ * (speck.z > 0.9 ? 0.3 : 0.0));
    // Soot and foot dirt rubbed in, and pale lichen in ragged rounds.
    float soot = ramp(0.5, 0.72, fbm(at, 9, 750, 5));
    c *= 1.0 - soot * 0.24;
    vec3 round_ = cells(at + (vec2(fbm(at, 30, 760, 3), fbm(at, 30, 761, 3)) - 0.5) * 0.03, ivec2(9), 762);
    float ring = round_.z > 0.72 ? smoothstep(0.34, 0.2, round_.y) * ramp(0.4, 0.58, fbm(at, 60, 764, 3)) : 0.0;
    c = mix(c, vec3(0.72, 0.74, 0.62), ring * 0.5);
    // Broken faces are raw: cleaner and a touch warmer.
    c = mix(c, c * vec3(1.05, 0.97, 0.9), w.w);
    c = mix(c, EARTH * (0.72 + h.w * 0.75) * (kind == 2 ? vec3(1.0, 1.12, 1.25) : vec3(1.0)), 1.0 - w.x);
    c = mix(c, vec3(0.27, 0.17, 0.15), h.y * 0.75);
    c = mix(c, MOSS * (0.6 + 0.8 * h.x), h.z * 0.8);
    // Trodden smooth on top, dull below.
    rough = mix(0.95, 0.6 + 0.25 * blot, w.x * ramp(0.55, 0.85, h.x));
  }
  c = mix(c, c * vec3(0.4, 0.3, 0.33), hollow);
  c = mix(c, min(vec3(1.0), c * 1.22 + 0.03), rim * (kind == 4 ? 0.8 : 0.62));
  color = vec4(clamp(c, 0.0, 1.0), h.x);

  vec2 e = vec2(texel, 0.0);
  float dx = texture(carved, at - e.xy).x - texture(carved, at + e.xy).x;
  float dy = texture(carved, at - e.yx).x - texture(carved, at + e.yx).x;
  vec3 n = normalize(vec3(vec2(dx, dy) * steep / (2.0 * texel), 1.0));
  shape = vec4(n.xy * 0.5 + 0.5, rough, 1.0);
}`;

/** Makes a surface: its colours, and next to each other its normal's x and y, roughness and height. */
function carve(kind: SurfaceKind): { color: HTMLCanvasElement; relief: HTMLCanvasElement } {
  const size = SURFACES[kind];
  const renderer = new WebGLRenderer();
  if (!renderer.extensions.has("OES_texture_float_linear")) throw new Error("no float textures");
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new OrthographicCamera();
  const draw = (
    target: WebGLRenderTarget,
    fragmentShader: string,
    uniforms: Record<string, unknown>,
  ) => {
    quad.material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: NOISE + fragmentShader,
      uniforms: Object.fromEntries(
        Object.entries({ ...uniforms, kind: Object.keys(SURFACES).indexOf(kind) }).map(
          ([k, value]) => [k, { value }],
        ),
      ),
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  };
  const carved = new WebGLRenderTarget(size, size, {
    count: 2,
    type: FloatType,
    depthBuffer: false,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  draw(carved, CARVE, {
    bond: new Vector3(FLOOR_BOND.rows, FLOOR_BOND.columns, FLOOR_BOND.seed),
    ruin: new Vector3(FLOOR_RUIN.whole, FLOOR_RUIN.split, FLOOR_RUIN.three),
  });
  const done = new WebGLRenderTarget(size, size, { count: 2, depthBuffer: false });
  draw(done, PAINT, {
    carved: carved.textures[0],
    what: carved.textures[1],
    steep: STEEP[kind],
    texel: 1 / size,
  });

  const read = (which: number): Uint8Array => {
    const out = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(done, 0, 0, size, size, out, undefined, which);
    return out;
  };
  const paint = read(0);
  const shape = read(1);
  const canvas = (side: number, fill: (data: Uint8ClampedArray) => void) => {
    const c = document.createElement("canvas");
    c.width = c.height = side;
    const context = c.getContext("2d")!;
    const image = context.createImageData(side, side);
    fill(image.data);
    context.putImageData(image, 0, 0);
    return c;
  };
  // Pictures begin at the top, textures at the bottom.
  const color = canvas(size, (data) => {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const from = ((size - 1 - y) * size + x) * 4;
        const to = (y * size + x) * 4;
        for (let k = 0; k < 3; k++) data[to + k] = paint[from + k]!;
        data[to + 3] = 255;
      }
  });
  // Grey pictures side by side: what is stored as colour would lose its sharpness.
  const relief = canvas(size * 2, (data) => {
    for (let part = 0; part < 4; part++)
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const from = (y * size + x) * 4;
          const value = part < 3 ? shape[from + part]! : paint[from + 3]!;
          const to =
            ((size * 2 - 1 - y - (part >> 1) * size) * size * 2 + x + (part & 1) * size) * 4;
          data[to] = data[to + 1] = data[to + 2] = value;
          data[to + 3] = 255;
        }
  });
  return { color, relief };
}

const kind = new URLSearchParams(location.search).get("kind") as SurfaceKind;
const url = (c: HTMLCanvasElement, quality: number) => c.toDataURL("image/webp", quality);
const { color, relief } = carve(kind);
Object.assign(globalThis, { baked: { color: url(color, 0.88), relief: url(relief, 0.88) } });
