export const VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`;

/**
 * Draws the photograph as loose grain, like pigment on rough paper. The grain stays where it is and
 * the plant moves behind it, so the picture shimmers slightly instead of sliding about.
 *
 * The landing page (apps/site) uses it too, and defines PAGE for the parts only it has: it fills the
 * window, thins into the page at its edges, catches the sun and barely notices a hand.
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
#ifdef PAGE
uniform vec2 edges;          // where the first photograph ends and the last begins, in windows
uniform vec3 paper;
uniform float shade, narrow; // how much to darken behind the words, and whether they are on top
const float HAND_SIZE = 120.0, HAND_PUSH = 0.5, HAND_DUST = 0.8;
#else
const float HAND_SIZE = 14.0, HAND_PUSH = 2.2, HAND_DUST = 4.0;
#endif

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
  float near = exp(-dot(away, away) * HAND_SIZE);
  vec2 brushed = (drag + away * press * 6.0) * near;
  push += root.z * mix(0.4, 1.0, reach) * HAND_PUSH * brushed;

  // Loose grain, scattered further along the wind when it blows.
  vec2 dust = grain * (0.0035 + 0.004 * reach) * vec2(1.0 + abs(breeze) * 5.0 * reach, 1.0)
    * (1.0 + HAND_DUST * min(1.0, length(brushed)));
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
#ifdef PAGE
  // Sun finds its way through: slow patches of light cross the plant, and its brightest parts catch it.
  float sun = noise(at * vec2(1.7, 1.2) + vec2(time * 0.055, -time * 0.03)) - 0.5;
  float glint = noise(at * vec2(9.0, 7.0) + vec2(-time * 0.22, time * 0.13));
  float vivid = max(max(colour.r, colour.g), colour.b) - min(min(colour.r, colour.g), colour.b);
  colour *= 1.0 + sun * 0.5 + (glint - 0.5) * 0.55 * smoothstep(0.25, 0.7, vivid);

  // Printed on rough paper: a loose weave, long fibres and a few worn places.
  vec2 q = gl_FragCoord.xy / max(1.0, scale);
  float weave = noise(vec2(q.x * 0.9, q.y * 0.045)) + noise(vec2(q.x * 0.045, q.y * 0.9)) - 1.0;
  float worn = noise(q * 0.021) * noise(q * 0.34 + 5.0);
  colour *= 1.0 + weave * 0.13;
  colour += (smoothstep(0.52, 0.85, worn) * 0.13 + weave * 0.012) * vec3(1.0, 0.97, 0.9);

  // Darker behind white words: the foot of the opening, then the side the words are on.
  float beside = mix(1.0 - smoothstep(0.25, 0.85, at.x), max(1.0 - smoothstep(0.1, 0.55, at.y), smoothstep(0.8, 0.95, at.y)), narrow);
  beside = max(beside, smoothstep(0.86, 1.0, at.y) * 0.8);
  colour *= 1.0 - 0.62 * shade * beside;
  colour *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.16, at.y)) * (1.0 - shade);
  colour *= 1.0 - 0.5 * (1.0 - shade) * smoothstep(0.45, 1.0, at.y);

  // No edge: the photograph thins into loose grain and the paper shows through, in uneven patches.
  float ragged = at.y + (noise(at * vec2(3.2, 3.2 * size.y / size.x) + 9.0) - 0.5) * 0.34;
  float there = max(1.0 - smoothstep(edges.x - 0.62, edges.x, ragged), smoothstep(edges.y, edges.y + 0.62, ragged));
  float speck = random(cell + 47.9) * 0.62 + 0.19;
  there = smoothstep(speck - 0.19, speck + 0.19, there);
  colour = mix(paper, colour, there);
#endif
  gl_FragColor = vec4(colour, 1.0);
}
`;
