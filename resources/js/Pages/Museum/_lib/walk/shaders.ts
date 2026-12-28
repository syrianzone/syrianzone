/** Light to screen, with a grain too fine to see that keeps soft light from showing steps. */
const SHOW = `
vec3 open(vec3 c) { return pow(c, vec3(2.2)); }
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }
vec4 show(vec3 c, float a) {
    float m = max(max(c.r, c.g), c.b);
    c = c / (1.0 + m * 0.3) * 1.3;
    return vec4((pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)) + grain(gl_FragCoord.xy) / 200.0) * a, a);
}`;

/** Walls, floors, frames and pictures: their light came with them. */
export const ROOM = [`#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec3 aDay;
layout(location = 3) in vec3 aNight;
layout(location = 4) in float aShine;
uniform mat4 uView;
uniform vec3 uSlide;
uniform float uDay;
out vec2 vUv; out vec3 vLight; out vec3 vAt; out float vShine;
void main() {
    vUv = aUv;
    vShine = aShine;
    vLight = mix(aNight, aDay, uDay);
    vAt = aAt * vec3(uSlide.z, 1.0, 1.0) + vec3(uSlide.x, 0.0, uSlide.y);
    gl_Position = uView * vec4(vAt, 1.0);
}`, `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vLight; in vec3 vAt; in float vShine;
uniform sampler2D uPicture;
uniform vec3 uEye;
uniform float uGlass, uMood;
out vec4 oColour;
${SHOW}
void main() {
    vec3 c = open(texture(uPicture, vUv).rgb) * vLight;
    float a = 1.0;
    if (uGlass > 0.0) {
        float f = pow(1.0 - clamp(normalize(uEye - vAt).y, 0.0, 1.0), 4.0);
        a = 1.0 - min(0.92, uGlass * vShine * (0.3 + 0.7 * f));
    }
    oColour = show(c * uMood, a);
}`] as const;

/** A thing raised from its photograph: a front and a back that meet at the outline. */
export const FIGURE = [`#version 300 es
layout(location = 0) in vec2 aCorner;
uniform mat4 uView, uPlace;
uniform float uRatio, uDeep, uBack;
uniform sampler2D uShape;
out vec2 vUv; out vec3 vFacing; out vec3 vAt;
float rise(vec2 uv) {
    vec4 s = textureLod(uShape, uv, 0.0);
    return uBack > 0.5 ? -s.g : s.r;
}
void main() {
    vUv = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
    vec2 px = 1.6 / vec2(textureSize(uShape, 0));
    float dx = rise(vUv + vec2(px.x, 0.0)) - rise(vUv - vec2(px.x, 0.0));
    float dy = rise(vUv - vec2(0.0, px.y)) - rise(vUv + vec2(0.0, px.y));
    vec3 n = vec3(-dx * uDeep / (2.0 * px.x * uRatio), -dy * uDeep / (2.0 * px.y), 1.0);
    vec4 at = uPlace * vec4(aCorner * vec2(uRatio, 1.0), rise(vUv) * uDeep, 1.0);
    vAt = at.xyz;
    vFacing = mat3(uPlace) * (uBack > 0.5 ? -n : n);
    gl_Position = uView * at;
}`, `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vFacing; in vec3 vAt;
uniform sampler2D uPicture;
uniform float uBack, uGleam, uMood;
uniform vec3 uEye, uLamp, uTint;
out vec4 oColour;
${SHOW}
void main() {
    vec4 t = texture(uPicture, vUv);
    if (t.a < 0.4) discard;
    vec3 n = normalize(vFacing), v = normalize(uEye - vAt), l = normalize(uLamp - vAt);
    float k = dot(n, l) * 0.5 + 0.5;
    vec3 paint = open(t.rgb);
    vec3 c = paint * mix(0.34, 1.3, k * k) * mix(1.0, 0.6, uBack);
    c += paint * pow(max(0.0, dot(n, normalize(l + v))), 26.0) * uGleam * 1.6;
    oColour = show(c * uTint * uMood, smoothstep(0.4, 0.7, t.a));
}`] as const;

/** A vessel turned on its axis, wearing its photograph. */
export const VESSEL = [`#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aFacing;
layout(location = 2) in vec2 aAlong;
uniform mat4 uView, uPlace;
out vec2 vUv; out vec3 vAt; out vec3 vFacing;
void main() {
    vUv = aAlong;
    vec4 at = uPlace * vec4(aAt, 1.0);
    vAt = at.xyz;
    vFacing = mat3(uPlace) * aFacing;
    gl_Position = uView * at;
}`, `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vAt; in vec3 vFacing;
uniform sampler2D uPicture;
uniform float uGleam, uLit, uMood;
uniform vec3 uEye, uLamp, uTint;
out vec4 oColour;
${SHOW}
void main() {
    vec3 paint = open(texture(uPicture, vUv).rgb);
    vec3 n = normalize(vFacing), v = normalize(uEye - vAt), l = normalize(uLamp - vAt);
    if (dot(n, v) < 0.0) n = -n;
    float k = dot(n, l) * 0.5 + 0.5;
    vec3 c = paint * mix(0.42, 1.3, k * k);
    c += (paint + 0.05) * pow(max(0.0, dot(n, normalize(l + v))), 44.0) * uGleam;
    c = c * uTint + paint * vec3(1.0, 0.72, 0.4) * uLit;
    oColour = show(c * uMood, 1.0);
}`] as const;

/** Letters and labels: a flat picture with clear parts. */
export const SIGN = [`#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec2 aUv;
uniform mat4 uView;
out vec2 vUv;
void main() {
    vUv = aUv;
    gl_Position = uView * vec4(aAt, 1.0);
}`, `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uPicture;
uniform vec4 uTint;
out vec4 oColour;
void main() {
    vec4 t = texture(uPicture, vUv);
    oColour = vec4(t.rgb * uTint.rgb, t.a) * uTint.a;
}`] as const;

/** Soft shadows (0), beams of light (1), glass (2) and the glow of a lamp (3), laid over the rooms. */
export const VEILS = [`#version 300 es
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec2 aUv;
layout(location = 2) in float aStrength;
uniform mat4 uView;
out vec2 vUv; out float vStrength;
void main() {
    vUv = aUv;
    vStrength = aStrength;
    gl_Position = uView * vec4(aAt, 1.0);
}`, `#version 300 es
precision highp float;
in vec2 vUv; in float vStrength;
uniform vec4 uTint;
uniform int uKind;
out vec4 oColour;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }
void main() {
    float k = uTint.a * vStrength;
    if (uKind == 0) {
        vec2 d = max(abs(vUv) - vec2(0.38), 0.0) / 0.62;
        oColour = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.0, 1.0, length(d))) * k);
    } else if (uKind == 1) {
        float a = (1.0 - smoothstep(0.0, 1.0, abs(vUv.x))) * pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.03, vUv.y);
        oColour = vec4(uTint.rgb * max(0.0, a * k + grain(gl_FragCoord.xy) / 220.0), 0.0);
    } else if (uKind == 2) {
        vec2 e = smoothstep(vec2(0.0), vec2(0.01), vUv) * smoothstep(vec2(1.0), vec2(0.99), vUv);
        float slant = vUv.x + vUv.y * 0.35, sheen = smoothstep(0.34, 0.4, slant) * smoothstep(0.62, 0.5, slant);
        oColour = vec4(uTint.rgb * ((1.0 - e.x * e.y) * 0.2 + sheen * 0.05 + 0.01) * k, 0.0);
    } else {
        float a = pow(max(0.0, 1.0 - length(vUv)), 2.6);
        oColour = vec4(uTint.rgb * max(0.0, a * k + grain(gl_FragCoord.xy) / 220.0), 0.0);
    }
}`] as const;

/** The sky behind the building. */
export const SKY = [`#version 300 es
layout(location = 0) in vec2 aCorner;
uniform mat3 uRay;
out vec3 vWay;
void main() {
    vWay = uRay * vec3(aCorner * 2.0, 1.0);
    gl_Position = vec4(aCorner * 2.0, 0.9999, 1.0);
}`, `#version 300 es
precision highp float;
in vec3 vWay;
uniform float uDay;
out vec4 oColour;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }
void main() {
    vec3 way = normalize(vWay);
    float up = max(0.0, way.y);
    vec3 day = mix(vec3(0.965, 0.93, 0.87), vec3(0.47, 0.67, 0.86), smoothstep(0.0, 0.5, up));
    vec3 night = mix(vec3(0.17, 0.17, 0.27), vec3(0.018, 0.026, 0.066), smoothstep(0.0, 0.42, up));
    vec2 cell = vec2(atan(way.x, -way.z), asin(way.y)) * 60.0, middle = floor(cell) + 0.5;
    float seed = grain(middle) + 0.5;
    vec2 off = vec2(grain(middle + 7.0), grain(middle + 13.0)) * 0.7;
    float star = smoothstep(0.07, 0.0, length(cell - middle - off)) * step(0.86, seed) * (seed - 0.8) * 5.0;
    night += star * smoothstep(0.05, 0.35, up);
    oColour = vec4(mix(night, day, uDay) + grain(gl_FragCoord.xy) / 200.0, 1.0);
}`] as const;
