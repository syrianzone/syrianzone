/**
 * The shaders of the relief. Places are in the atlas drawing's units; the hour
 * grids hold, for every point, when it left the regime, when the SDF took it and
 * when it joined the state, on the story's own clock.
 */

/** The hours are stored around the middle of the story, so half floats keep them within minutes. */
export const HOURS_MIDDLE = 300;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform mat4 u_view;
uniform vec4 u_box;
uniform vec2 u_middle;
uniform float u_t;
uniform float u_wind;
uniform float u_high;
uniform float u_lift;
uniform sampler2D u_hours;
uniform sampler2D u_land;
uniform sampler2D u_noise;
const float MID = ${HOURS_MIDDLE}.0;

float fbm(vec2 p) {
  return textureLod(u_noise, p, 0.0).r * 0.55 + textureLod(u_noise, p * 2.13 + 0.31, 0.0).r * 0.3 + textureLod(u_noise, p * 4.7 + 0.73, 0.0).r * 0.15;
}
// A line on the ground is never as straight as the grid it was measured on.
vec2 bent(vec2 uv) {
  vec2 at = uv * u_box.zw * 0.02;
  return uv + (vec2(fbm(at), fbm(at + 0.5)) - 0.5) * 9.0 / u_box.zw;
}
vec3 hoursAt(vec2 uv) { return textureLod(u_hours, uv, 0.0).rgb * MID + MID; }

// How far a point has come up: the regime's land lies low, freed land stands high.
float risen(vec3 h) {
  float free = smoothstep(0.0, 7.0, u_t - h.r);
  float sdf = smoothstep(0.0, 4.0, u_t - h.g) * (1.0 - smoothstep(-1.0, 7.0, u_t - h.b));
  return mix(free, 0.55, sdf);
}
float heightAt(vec2 uv, float lod) {
  float h = textureLod(u_land, uv, lod).a;
  return h * h * u_high;
}
vec3 place(vec2 at, float up) { return vec3(at.x - u_middle.x, up, at.y - u_middle.y); }
`;

const LIGHT = `
uniform vec3 u_sun;
uniform vec3 u_sun_color;
uniform vec3 u_sky;
uniform vec3 u_air;
uniform float u_night;
`;

/** Puts the four grey pictures of the relief file into one texture. */
export const COMPOSE = [`#version 300 es
out vec2 v_uv;
void main() {
  v_uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(v_uv * 2.0 - 1.0, 0.0, 1.0);
}`, `#version 300 es
precision highp float;
uniform sampler2D u_sheet;
in vec2 v_uv;
out vec4 color;
float part(float n) { return texture(u_sheet, vec2(v_uv.x, (clamp(v_uv.y, 0.001, 0.999) + n) / 4.0)).r; }
void main() { color = vec4(part(0.0), part(1.0), part(2.0), part(3.0)); }`] as const;

export const LAND = [`${HEAD}
in vec2 a_uv;
out vec2 v_uv;
out vec3 v_at;
void main() {
  v_uv = a_uv;
  vec2 at = u_box.xy + a_uv * u_box.zw;
  float up = heightAt(a_uv, 1.0) + risen(hoursAt(bent(a_uv))) * u_lift;
  v_at = place(at, up);
  gl_Position = u_view * vec4(v_at, 1.0);
}`, `${HEAD}${LIGHT}
uniform sampler2D u_zones;
uniform sampler2D u_shape;
uniform vec3 u_free[2];
uniform vec3 u_held[2];
uniform vec3 u_sdf[2];
uniform vec3 u_fire;
uniform vec3 u_ember;
uniform vec3 u_gold;
uniform vec3 u_apart;
uniform float u_px;
uniform float u_seams;
uniform float u_glow;
in vec2 v_uv;
in vec3 v_at;
out vec4 color;

// A cubic B-spline from four reads: the grid's cells never show.
vec4 soft(sampler2D map, vec2 uv) {
  vec2 size = vec2(textureSize(map, 0));
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec2 g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0;
  vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f);
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1;
  vec2 b = w2 + w3;
  vec2 lo = (p - 0.5 + w1 / a) / size;
  vec2 hi = (p + 1.5 + w3 / b) / size;
  return a.y * (a.x * textureLod(map, lo, 0.0) + b.x * textureLod(map, vec2(hi.x, lo.y), 0.0))
       + b.y * (a.x * textureLod(map, vec2(lo.x, hi.y), 0.0) + b.x * textureLod(map, hi, 0.0));
}

void main() {
  float cover = texture(u_shape, v_uv).r;
  float edge = clamp((cover - 0.5) / max(fwidth(cover), 0.001) + 0.5, 0.0, 1.0);
  if (edge < 0.02) discard;

  vec2 at = u_box.xy + v_uv * u_box.zw;
  vec4 land = texture(u_land, v_uv);
  float high = land.a * land.a;

  vec2 uv = bent(v_uv);
  vec4 raw = soft(u_hours, uv);
  vec3 h = raw.rgb * MID + MID;
  float unit = max(length(dFdx(at)), length(dFdy(at)));

  float held = clamp((h.r - u_t) * 0.8 + 0.5, 0.0, 1.0);
  float sdf = clamp((u_t - h.g) * 0.8 + 0.5, 0.0, 1.0) * clamp((h.b - u_t) * 0.8 + 0.5, 0.0, 1.0);

  // The land's own slope, and the step between low and risen land.
  vec2 e = 1.3 / u_box.zw;
  float east = risen(hoursAt(uv + vec2(e.x, 0.0)));
  float west = risen(hoursAt(uv - vec2(e.x, 0.0)));
  float south = risen(hoursAt(uv + vec2(0.0, e.y)));
  float north = risen(hoursAt(uv - vec2(0.0, e.y)));
  float here = risen(h);
  vec3 n = normalize(vec3((land.r - 0.5) * 5.2 + (west - east) * u_lift / 2.6, 1.0, (land.g - 0.5) * 5.2 + (north - south) * u_lift / 2.6));
  // The foot of a step lies in its shade, its rim in the light.
  vec2 e2 = 3.6 / u_box.zw;
  float around = (risen(hoursAt(uv + vec2(e2.x, 0.0))) + risen(hoursAt(uv - vec2(e2.x, 0.0))) + risen(hoursAt(uv + vec2(0.0, e2.y))) + risen(hoursAt(uv - vec2(0.0, e2.y))) + east + west + south + north) / 8.0;
  float foot = clamp((around - here) * 2.0, -0.5, 1.0);

  // The sun's shadow, walked over the land.
  float shade = 0.0;
  vec2 way = u_sun.xz / max(length(u_sun.xz), 0.001);
  float climb = u_sun.y / max(length(u_sun.xz), 0.001);
  float start = v_at.y + 0.15;
  for (int i = 1; i <= 10; i += 1) {
    float far = float(i * i) * 0.28 + 0.4;
    vec2 q = v_uv + way * far / u_box.zw;
    shade = max(shade, (heightAt(q, 1.0) + risen(hoursAt(q + uv - v_uv)) * u_lift - start - climb * far) / (0.5 + far * 0.12));
  }
  shade = clamp(shade, 0.0, 1.0);

  float tone = smoothstep(0.0, 0.62, land.a) * 0.75 + (fbm(at * 0.012) - 0.5) * 0.5 + 0.1;
  vec3 ground = mix(u_free[0], u_free[1], clamp(tone, 0.0, 1.0));
  ground = mix(ground, mix(u_held[0], u_held[1], clamp(tone, 0.0, 1.0)), held);
  ground = mix(ground, mix(u_sdf[0], u_sdf[1], clamp(tone, 0.0, 1.0)), sdf);

  // Land under others' hands: hatched, never painted as freed.
  vec3 zone = texture(u_zones, v_uv).rgb;
  float lines = smoothstep(0.32, 0.5, abs(fract((at.x + at.y) * 0.32) - 0.5) + unit * 0.05);
  float apart = max(max(zone.r, zone.g * smoothstep(272.0, 280.0, u_t)), zone.b * smoothstep(394.0, 400.0, u_t) * 0.8);
  ground = mix(ground, mix(u_apart, ground, 0.35 + 0.4 * lines), smoothstep(0.35, 0.65, apart));

  float sun = max(dot(n, u_sun), 0.0) * (1.0 - shade);
  float open_ = 0.42 + land.b * 1.16;
  open_ *= 1.0 - 0.62 * max(foot, 0.0);
  sun *= 1.0 - 0.5 * max(foot, 0.0);
  vec3 lit = ground * (1.0 + 0.35 * max(-foot, 0.0)) * (u_sky * open_ * (0.62 + 0.38 * n.y) + u_sun_color * sun * 1.35);

  // The front, where the hour of this point is now.
  float slope = max(length(vec2(dFdx(h.r), dFdy(h.r))), 1e-4);
  float slope2 = max(length(vec2(dFdx(h.b), dFdy(h.b))), 1e-4);
  float wild = 0.72 + 0.56 * fbm(at * 0.06 + vec2(u_wind * 0.05, -u_wind * 0.035));
  float free = 1.0 - sdf;
  float d1 = abs(h.r - u_t) / slope;
  float d2 = mix(1e4, abs(h.b - u_t) / slope2, step(h.g, u_t));
  float quick1 = smoothstep(0.03, 0.35, unit / slope) * step(0.0, h.r) * step(h.r, u_t + 12.0);
  float quick2 = smoothstep(0.03, 0.35, unit / slope2);
  float d = min(d1, d2);
  float quick = d1 < d2 ? quick1 * free : quick2;
  float core = exp(-pow(d / (1.5 * u_px), 2.0));
  float halo = exp(-d / (6.5 * u_px)) * 0.75 + exp(-d / (24.0 * u_px)) * 0.42;
  float fire = quick * wild * u_glow;
  // Behind the front the ground keeps its heat for a few hours.
  float warm = exp(-max(u_t - h.r, 0.0) / 9.0) * step(h.r, u_t) * step(6.0, h.r) * free;
  warm = max(warm, exp(-max(u_t - h.b, 0.0) / 9.0) * step(h.b, u_t) * step(h.g, h.b));
  lit = mix(lit, u_ember * (0.35 + 0.65 * open_), warm * 0.34 * u_glow);
  lit += u_fire * halo * fire + (u_gold + 0.25) * core * fire;

  // The healed map: the old lines, filled with gold.
  float seam = raw.a * 16.0 + (fbm(at * 0.09) - 0.5) * 0.7;
  float vein = smoothstep(0.75 + unit * 0.9, 0.15, seam);
  float shine = 0.7 + 0.3 * sin(at.x * 0.05 - at.y * 0.03 + u_wind * 0.9);
  lit = mix(lit, u_gold * (0.75 + 0.5 * sun) * (0.7 + 0.5 * shine), vein * u_seams);
  lit += u_gold * exp(-max(seam, 0.0) * 0.8) * 0.22 * u_seams * u_glow * shine;

  // Slow clouds' shadows, and the air of the distance.
  float cloud = smoothstep(0.52, 0.72, fbm(at * 0.0032 + vec2(u_wind * 0.004, u_wind * 0.0016)));
  lit *= 1.0 - cloud * 0.16 * (1.0 - u_night);
  lit += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(lit, edge);
}`] as const;

/** The cut edge of the slab, in layers of rock. */
export const WALL = [`${HEAD}
uniform float u_deep;
in vec4 a_wall;
in vec2 a_side;
out vec2 v_wall;
out vec2 v_side;
void main() {
  vec2 uv = (a_wall.xy - u_box.xy) / u_box.zw;
  float top = heightAt(uv, 1.0) + risen(hoursAt(bent(uv))) * u_lift;
  float up = mix(-u_deep, top, a_wall.w);
  v_wall = vec2(a_wall.z, up);
  v_side = a_side;
  gl_Position = u_view * vec4(place(a_wall.xy, up), 1.0);
}`, `${HEAD}${LIGHT}
uniform vec3 u_rock[2];
uniform float u_deep;
in vec2 v_wall;
in vec2 v_side;
out vec4 color;
void main() {
  float bent = v_wall.y + (fbm(vec2(v_wall.x * 0.006, 0.2)) - 0.5) * 7.0;
  float layer = fbm(vec2(v_wall.x * 0.0025, bent * 0.055));
  float fine = fbm(vec2(v_wall.x * 0.02, bent * 0.21));
  vec3 rock = mix(u_rock[0], u_rock[1], smoothstep(0.32, 0.68, layer * 0.7 + fine * 0.3));
  vec3 n = normalize(vec3(v_side.x, 0.15, v_side.y));
  float fall = smoothstep(-u_deep, u_deep * 0.4, v_wall.y);
  vec3 lit = rock * (u_sky * (0.45 + 0.6 * fall) + u_sun_color * max(dot(n, u_sun), 0.0) * 0.95);
  color = vec4(mix(u_air, lit, 0.25 + 0.75 * fall), 1.0);
}`] as const;

/** The slab's soft shadow on the ground under it. */
export const SHADOW = [`${HEAD}
uniform float u_deep;
in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv * 1.5 - 0.25;
  gl_Position = u_view * vec4(place(u_box.xy + v_uv * u_box.zw, -u_deep * 1.9), 1.0);
}`, `${HEAD}${LIGHT}
uniform sampler2D u_shape;
uniform vec4 u_cast;
in vec2 v_uv;
out vec4 color;
void main() {
  vec2 uv = v_uv + u_sun.xz * 0.03;
  float dark = 0.0;
  for (int i = 0; i < 12; i += 1) {
    float a = float(i) * 2.399963;
    vec2 q = uv + vec2(cos(a), sin(a)) * sqrt(float(i) + 0.5) * 0.0125;
    float in_ = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    dark += textureLod(u_shape, clamp(q, 0.0, 1.0), 4.0).r * in_;
  }
  color = vec4(u_cast.rgb, u_cast.a * smoothstep(0.0, 1.0, dark / 12.0));
}`] as const;

/** Every town and village: an ember until it is free, a lamp after. */
export const TOWNS = [`${HEAD}
uniform float u_scale;
uniform float u_night;
in vec3 a_town;
in vec3 a_when;
out float v_lit;
out float v_flash;
out float v_size;
void main() {
  vec2 uv = (a_town.xy - u_box.xy) / u_box.zw;
  float free = step(a_when.x, u_t) * (1.0 - step(a_when.y, u_t) * step(u_t, a_when.z));
  float since = min(u_t - a_when.x, a_when.y < u_t ? u_t - a_when.z : 1e4);
  v_flash = free * exp(-max(since, 0.0) / 5.0) * step(0.0, max(a_when.x, a_when.z * step(a_when.y, a_when.z)));
  v_lit = free;
  vec4 p = u_view * vec4(place(a_town.xy, heightAt(uv, 1.0) + risen(hoursAt(bent(uv))) * u_lift + 0.6 + a_town.z * 0.8), 1.0);
  gl_Position = p;
  v_size = a_town.z;
  gl_PointSize = clamp(u_scale * (0.55 + a_town.z * 1.5) * (1.0 + v_flash * 1.7) / p.w, 1.5, 30.0 + 40.0 * v_flash);
}`, `#version 300 es
precision highp float;
uniform vec3 u_lamp;
uniform vec3 u_ember;
uniform float u_night;
uniform float u_shine;
in float v_lit;
in float v_flash;
in float v_size;
out vec4 color;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float dot_ = smoothstep(0.42, 0.2, r);
  float halo = exp(-r * r * 5.0) * (1.0 - smoothstep(0.8, 1.0, r));
  float on = mix(0.12, 0.5 + 0.5 * u_night, v_lit) * (0.45 + 0.55 * v_size) + v_flash;
  float a = (dot_ * 0.8 + halo * 0.55) * on;
  vec3 c = mix(u_ember, u_lamp, v_lit);
  color = vec4(c * a, a * u_shine);
}`] as const;

/** The ways the forces took: a ribbon over the land, drawn as it advances. */
export const WAYS = [`${HEAD}
uniform float u_wide;
in vec4 a_way;
in vec4 a_run;
in vec2 a_side;
out vec4 v_run;
out float v_side;
out float v_head;
void main() {
  vec2 near = a_way.xy;
  vec4 middle = u_view * vec4(place(near, 6.0), 1.0);
  float wide = u_wide * middle.w * a_run.w;
  vec2 at = near + a_way.zw * wide;
  vec2 uv = (at - u_box.xy) / u_box.zw;
  float up = max(heightAt(uv, 3.0), heightAt(uv, 1.0)) + risen(hoursAt(bent(uv))) * u_lift + 1.1;
  v_side = a_side.x;
  v_head = wide * 2.3 / a_side.y;
  v_run = a_run;
  gl_Position = u_view * vec4(place(at, up), 1.0);
}`, `#version 300 es
precision highp float;
uniform float u_t;
uniform float u_wind;
uniform vec3 u_way;
uniform vec3 u_gold;
uniform float u_shine;
in vec4 v_run;
in float v_side;
in float v_head;
out vec4 color;
void main() {
  // x: how far along, y: start, z: end, in hours of the story.
  float head = clamp((u_t - v_run.y) / (v_run.z - v_run.y), 0.0, 1.0);
  float gone = smoothstep(v_run.z + 4.0, v_run.z + 20.0, u_t);
  float back = head - v_run.x;
  if (back < 0.0 || u_t < v_run.y) discard;
  float across = abs(v_side);
  float inHead = step(back, v_head);
  // The shaft widens towards the head and is thin where it set out.
  float half_ = mix(mix(0.1, 0.42, smoothstep(0.0, 1.0, v_run.x / max(head, 0.01))), back / v_head, inHead);
  float soft = max(fwidth(across), 0.02);
  float body = smoothstep(half_ + soft, half_ - soft, across);
  float beads = 0.8 + 0.2 * sin((v_run.x / v_head) * 1.6 - u_wind * 3.0);
  float a = body * mix(beads * mix(0.25, 0.92, smoothstep(0.0, 0.6, v_run.x / max(head, 0.01))), 1.0, inHead) * (1.0 - gone);
  vec3 c = mix(u_way, u_gold, exp(-back / v_head * 0.6)) * (0.86 + 0.14 * sign(v_side));
  color = vec4(c * a, a * u_shine);
}`] as const;

/** The small models of the cities' landmarks. */
export const MODELS = [`${HEAD}
uniform vec4 u_stand;
uniform float u_turn;
in vec3 a_at;
in vec3 a_normal;
in float a_spin;
out vec3 v_normal;
out float v_up;
void main() {
  vec3 p = a_at;
  vec3 n = a_normal;
  if (a_spin > 0.0) {
    float c = cos(u_turn);
    float s = sin(u_turn);
    p.xy = mat2(c, s, -s, c) * (p.xy - vec2(0.0, a_spin)) + vec2(0.0, a_spin);
    n.xy = mat2(c, s, -s, c) * n.xy;
  }
  vec2 uv = (u_stand.xy - u_box.xy) / u_box.zw;
  float up = heightAt(uv, 3.0) + risen(hoursAt(bent(uv))) * u_lift;
  v_normal = n;
  v_up = p.y;
  vec3 base = place(u_stand.xy, up + 0.1);
  gl_Position = u_view * vec4(base + vec3(p.x, p.y * u_stand.w, p.z) * u_stand.z, 1.0);
}`, `${HEAD}${LIGHT}
uniform vec3 u_stone;
uniform vec3 u_lamp;
uniform vec4 u_stand;
in vec3 v_normal;
in float v_up;
out vec4 color;
void main() {
  vec3 n = normalize(v_normal);
  vec3 lit = u_stone * (u_sky * (0.7 + 0.3 * n.y) + u_sun_color * max(dot(n, u_sun), 0.0) * 1.2);
  lit += u_lamp * u_night * (0.3 + 0.35 * exp(-v_up * 1.6)) * (0.6 + 0.4 * max(n.z, 0.0));
  color = vec4(lit, smoothstep(0.0, 0.25, u_stand.w));
}`] as const;

/** Low cloud over the land; it opens as the first morning begins. */
export const CLOUDS = [`${HEAD}
uniform float u_cloud_high;
in vec2 a_uv;
out vec2 v_at;
void main() {
  v_at = u_box.xy + (a_uv * 1.3 - 0.15) * u_box.zw;
  gl_Position = u_view * vec4(place(v_at, u_cloud_high), 1.0);
}`, `${HEAD}${LIGHT}
uniform vec4 u_cloud;
uniform sampler2D u_shape;
in vec2 v_at;
out vec4 color;
void main() {
  vec2 uv = (v_at - u_box.xy) / u_box.zw;
  float inside = textureLod(u_shape, clamp(uv, 0.0, 1.0), 3.0).r * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec2 drift = vec2(u_wind * 0.0042, u_wind * 0.0015);
  float d = fbm(v_at * 0.0046 + drift) * 0.75 + fbm(v_at * 0.019 - drift * 1.6) * 0.25;
  float a = smoothstep(0.62 - u_cloud.a * 0.22, 0.86 - u_cloud.a * 0.2, d) * u_cloud.a * smoothstep(0.0, 0.8, inside);
  // Clouds are paler than the land under the same sky.
  vec3 sky = mix(vec3(dot(u_sky, vec3(0.3, 0.5, 0.2))), u_sky, 0.45);
  color = vec4(u_cloud.rgb * (sky + u_sun_color * 0.5) * a, a);
}`] as const;
