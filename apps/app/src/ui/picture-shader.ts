export const VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`;

/**
 * Draws the photograph as loose grain, like pigment on rough paper. The grain stays where it is and
 * the plant moves behind it, so the picture shimmers slightly instead of sliding about.
 */
export const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 size;
uniform float scale, time, breeze, lift, arrival;
uniform vec2 hand, drag; // where the pointer is, and which way it is brushing
uniform float press;     // how far a touch has pushed the plant apart
uniform sampler2D photo0, photo1;
uniform vec3 shape0, shape1; // width over height, then the focus point
uniform vec3 root0, root1;   // where it is rooted, then how far it leans

float random(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.31 + p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(random(i), random(i + vec2(1, 0)), f.x),
             mix(random(i + vec2(0, 1)), random(i + vec2(1, 1)), f.x), f.y);
}

vec3 look(sampler2D photo, vec3 shape, vec3 root, vec2 at, vec2 grain) {
  // Fill the frame, a little enlarged so that movement never shows an edge.
  float frame = size.x / size.y;
  vec2 crop = frame > shape.x ? vec2(1.0, shape.x / frame) : vec2(frame / shape.x, 1.0);
  crop *= 0.9;
  vec2 from = clamp(shape.yz - crop * 0.5, vec2(0.05), vec2(0.95) - crop);
  vec2 p = from + at * crop;
  p.y += clamp(lift / 9000.0, -0.045, 0.045);

  // Wind crosses from the left in slow, uneven waves. What is far from the root moves most.
  float reach = clamp(length(p - root.xy), 0.0, 1.0);
  reach *= reach;
  float wave = noise(vec2(p.x * 1.6 - time * 0.14, p.y * 1.1 + time * 0.03)) - 0.5;
  float flutter = noise(p * 9.0 + vec2(-time * 0.35, time * 0.1)) - 0.5;
  float lean = root.z * reach * (wave * 2.2 + breeze * 2.4);
  vec2 push = vec2(lean, abs(lean) * 0.25)
    + root.z * reach * flutter * (0.35 + abs(breeze)) * vec2(0.8, 0.5);

  // Even in still air a slow swell passes through, one wave in about thirteen seconds. A second,
  // slower one keeps it from repeating.
  float swell = 0.65 * sin(p.x * 5.0 + p.y * 3.0 - time * 0.48)
    + 0.35 * sin(p.y * 4.0 - p.x * 2.0 - time * 0.31);
  push += root.z * mix(0.3, 1.0, reach) * swell * vec2(0.3, 0.13);

  // A hand brushes past: what is near it is carried along, or parts around a press.
  vec2 away = (at - hand) * vec2(frame, 1.0);
  float near = exp(-dot(away, away) * 14.0);
  vec2 brushed = (drag + away * press * 6.0) * near;
  push += root.z * mix(0.4, 1.0, reach) * 2.2 * brushed;

  // Loose grain, scattered further along the wind when it blows.
  vec2 dust = grain * (0.0035 + 0.004 * reach) * vec2(1.0 + abs(breeze) * 5.0 * reach, 1.0)
    * (1.0 + 4.0 * min(1.0, length(brushed)));
  return texture2D(photo, p - push + dust).rgb;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size;
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, scale * 0.7));
  vec2 grain = vec2(random(cell), random(cell + 71.7)) - 0.5;

  // A new photograph surfaces through the one before, grain by grain, in soft patches and with its
  // brightest parts first. Neither of them moves aside.
  vec3 colour = look(photo0, shape0, root0, at, grain);
  if (arrival < 1.0) {
    float patches = noise(at * vec2(2.6, 2.6 * size.y / size.x) + 4.0);
    float bright = dot(colour, vec3(0.299, 0.587, 0.114));
    float late = patches * 0.5 + (1.0 - bright) * 0.3 + random(cell + 29.3) * 0.14;
    float here = smoothstep(late, late + 0.8, arrival * 1.75);
    colour = mix(look(photo1, shape1, root1, at, grain), colour, here);
  }

  // Pigment catches on the paper unevenly, most of all in the middle tones.
  float light = dot(colour, vec3(0.299, 0.587, 0.114));
  float tooth = random(cell + 13.1) - 0.5;
  float fibre = noise(cell * vec2(0.5, 0.06)) - 0.5;
  colour *= 1.0 + tooth * 0.3 * (1.0 - light * 0.6) + fibre * 0.1;
  colour += tooth * 0.035;
  gl_FragColor = vec4(colour, 1.0);
}
`;
