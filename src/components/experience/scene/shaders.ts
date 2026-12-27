/*
 * GLSL for the animated effects: frosted cold-room glass, cold mist, air ribbons, frost, the
 * inspection scan plane, the conveyor's chevrons and the delivery route.
 */

export const uvVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/* Small value noise, enough for soft mist and frost and cheap on integrated graphics. */
const noise = /* glsl */ `
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`;

export const glassVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vView = -view.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * view;
  }
`;

/* Fresnel rim light, a bright frosted border on each pane and frost creeping up from the floor. */
export const glassFragment = /* glsl */ `
  uniform vec3 uTint;
  uniform vec3 uRim;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  ${noise}
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    float fresnel = pow(1.0 - facing, 2.2);
    float border = 1.0 - smoothstep(0.0, 0.05, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
    float frost = smoothstep(0.34, 0.0, vUv.y) * (0.55 + 0.45 * noise(vUv * vec2(26.0, 30.0)));
    float alpha = 0.07 + fresnel * 0.42 + border * 0.28 + frost * 0.3;
    vec3 color = mix(uTint, uRim, clamp(fresnel + border, 0.0, 1.0));
    color = mix(color, vec3(1.0), frost * 0.55);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

/* Slow drifting cold mist, thickest near the floor. */
export const mistFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;
  ${noise}
  void main() {
    vec2 p = vec2(vUv.x * 3.0 + uTime * 0.05, vUv.y * 4.0 + uTime * 0.16);
    float n = noise(p) * 0.65 + noise(p * 2.3 - uTime * 0.07) * 0.35;
    float low = smoothstep(1.0, 0.05, vUv.y);
    float sides = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
    gl_FragColor = vec4(uColor, smoothstep(0.35, 0.85, n) * low * sides * uStrength);
    #include <colorspace_fragment>
  }
`;

/* Cold air falling from an evaporator: soft dashes travelling down a ribbon. */
export const ribbonFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float dash = fract(vUv.y * 3.0 - uTime * 0.55 + vUv.x * 0.15);
    float body = smoothstep(0.0, 0.35, dash) * smoothstep(1.0, 0.45, dash);
    float ends = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
    gl_FragColor = vec4(uColor, body * ends * edge * 0.75);
    #include <colorspace_fragment>
  }
`;

/* A sweeping inspection plane; uHit flashes it when a trolley passes through. */
export const scanFragment = /* glsl */ `
  uniform float uTime;
  uniform float uHit;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float sweep = 1.0 - fract(uTime * 0.35);
    float line = smoothstep(0.018, 0.0, abs(vUv.y - sweep));
    float trail = smoothstep(sweep + 0.28, sweep, vUv.y) * step(sweep, vUv.y);
    vec2 cell = abs(fract(vUv * vec2(8.0, 10.0)) - 0.5);
    float grid = step(0.47, max(cell.x, cell.y));
    float frame = 1.0 - smoothstep(0.0, 0.025, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
    float alpha = 0.04 + grid * 0.09 + line * 0.9 + trail * 0.18 + frame * 0.45 + uHit * 0.2;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 1.0));
    #include <colorspace_fragment>
  }
`;

/* Chevrons moving along the belt, in the direction of travel. */
export const beltFragment = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float x = vUv.x * 12.0 - abs(vUv.y - 0.5) * 1.6 - uTime * 1.4;
    float chevron = step(0.72, fract(x));
    float edge = step(vUv.y, 0.06) + step(0.94, vUv.y);
    vec3 belt = vec3(0.20, 0.25, 0.33);
    vec3 color = mix(belt, vec3(0.55, 0.62, 0.72), chevron);
    color = mix(color, vec3(0.80, 0.84, 0.88), clamp(edge, 0.0, 1.0));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

/* Dashes marching out to Kigali with a brighter pulse that runs ahead of them. */
export const routeFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uLength;
  varying vec2 vUv;
  void main() {
    float along = vUv.y * uLength;
    float dash = step(fract(along * 2.6 - uTime * 0.9), 0.55);
    float pulse = exp(-pow((vUv.y - fract(uTime * 0.28) * 1.2) * 9.0, 2.0));
    float alpha = max(dash * 0.75, pulse) * smoothstep(0.0, 0.06, vUv.y);
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.55, 0.55), pulse * 0.6), alpha);
    #include <colorspace_fragment>
  }
`;

/* A soft cone of light under the hygienic light bar. */
export const lightFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uBoost;
  varying vec2 vUv;
  void main() {
    float spread = 0.5 - (1.0 - vUv.y) * 0.08;
    float side = smoothstep(spread, spread - 0.2, abs(vUv.x - 0.5));
    gl_FragColor = vec4(uColor, side * vUv.y * vUv.y * (0.16 + uBoost * 0.3));
    #include <colorspace_fragment>
  }
`;

export const frostVertex = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uScale;
  attribute float aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y = mod(p.y - uTime * (0.08 + aSeed * 0.14), uHeight);
    p.x += sin(uTime * 0.6 + aSeed * 40.0) * 0.08;
    p.z += cos(uTime * 0.5 + aSeed * 31.0) * 0.14;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = (1.6 + aSeed * 3.0) * uScale * (14.0 / -view.z);
    vAlpha = 0.3 + aSeed * 0.55;
  }
`;

export const frostFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(uColor, smoothstep(0.5, 0.15, d) * vAlpha);
    #include <colorspace_fragment>
  }
`;
