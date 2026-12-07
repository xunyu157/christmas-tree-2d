/*
 * GLSL for the two passes of the renderer.
 *
 * Pass 1 (ribbon): lays pigment into a layer. It writes the pigment's colour
 * and, in alpha, how much of it was deposited. It does not look at the paper's
 * tooth, so overlapping strokes build up deposit the way wax builds up.
 *
 * Pass 2 (composite): decides, pixel by pixel, whether that much deposit is
 * enough to reach the paper at that spot. That is where the grain comes from.
 */

export const RIBBON_VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec4 aRibbon;
in vec4 aColor;
in vec4 aMaterial;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec4 vRibbon;
out vec4 vColor;
out vec4 vMaterial;
out vec2 vDoc;

void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vRibbon = aRibbon;
  vColor = aColor;
  vMaterial = aMaterial;
  vDoc = aPosition;
}
`;

export const RIBBON_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in vec4 vRibbon;   // across, cap, along, flow
in vec4 vColor;
in vec4 vMaterial; // softness, roughness, streak, seed
in vec2 vDoc;

uniform sampler2D uNoise;
uniform float uNoiseTile;

out vec4 finalColor;

void main() {
  float softness = vMaterial.x;
  float roughness = vMaterial.y;
  float streak = vMaterial.z;
  float seed = vMaterial.w;

  // 0 on the centre line, 1 at the edge; end caps are round.
  float r = length(vRibbon.xy);
  float aa = max(fwidth(r), 0.0005);

  // Ragged edge: nudge the edge in and out with grit fixed to the paper.
  float grit = texture(uNoise, vDoc / uNoiseTile).g;
  r += roughness * (grit - 0.5) * 0.5;

  float edge = 1.0 - smoothstep(1.0 - aa, 1.0, r);
  float body = softness > 0.001 ? 1.0 - smoothstep(1.0 - softness, 1.0, r) : 1.0;

  // Streaks that run the length of the stroke, different for every stroke.
  float bands = texture(uNoise, vec2(vRibbon.x * 0.02 + seed * 7.13, vRibbon.z * 0.00012 + seed * 3.71)).g;
  float streaks = 1.0 - streak * smoothstep(0.3, 0.9, bands);

  // Scraped paint: it catches in patches and skips the rest. The patches are
  // fixed to the sheet but shifted for every stroke, so strokes laid over each
  // other fill different gaps, and they break up most towards the edges.
  float skip = 1.0;
  float dry = vColor.a;
  if (dry > 0.0) {
    vec2 q = vDoc / uNoiseTile + seed * vec2(3.17, 7.71);
    float patches = texture(uNoise, q * 2.3).b * 0.65 + texture(uNoise, q * 9.0).r * 0.35;
    float need = dry * (0.55 + 0.45 * r);
    skip = smoothstep(need - 0.06, need + 0.06, patches);
  }

  float deposit = clamp(edge * body * streaks * skip * vRibbon.w, 0.0, 1.0);
  finalColor = vec4(vColor.rgb * deposit, deposit);
}
`;

export const COMPOSITE_VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;

void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}
`;

export const COMPOSITE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUV;

uniform sampler2D uPaint;
uniform sampler2D uLine;
uniform sampler2D uGlow;
uniform sampler2D uFx;      // passing light: sparks and flares over the finished picture
uniform sampler2D uPaper;

uniform vec2 uDocSize;
uniform float uPaperTile;
uniform vec3 uPaperColor;
uniform vec4 uPaintFinish; // grain, gain, body, opacity
uniform vec4 uLineFinish;
uniform vec4 uBoil;        // line shove, paint shove (document units), frame offset xy
uniform vec4 uMist;        // bloom, unused x3
uniform vec4 uPoke;        // a shaken patch: centre xy, reach, sideways shove (document units)
uniform vec4 uLook;        // glow strength, pixel size (document units, 0 = smooth), relief, vignette

out vec4 finalColor;

// 4x4 ordered-dither threshold for a square of the pixel grid, in (0, 1).
float bayer(vec2 cell) {
  const float m[16] = float[16](
    0.0, 8.0, 2.0, 10.0,
    12.0, 4.0, 14.0, 6.0,
    3.0, 11.0, 1.0, 9.0,
    15.0, 7.0, 13.0, 5.0
  );
  ivec2 p = ivec2(mod(cell, 4.0));
  return (m[p.x + p.y * 4] + 0.5) / 16.0;
}

// Pixel art has no half-covered squares: a square is either painted or not.
vec4 snap(vec4 pigment) {
  return pigment.a > 0.5 ? vec4(pigment.rgb / pigment.a, 1.0) : vec4(0.0);
}

float luminance(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// Put one layer of pigment onto whatever is already on the sheet.
vec3 lay(vec3 base, vec4 pigment, float valley, vec4 finish) {
  float deposit = pigment.a;
  if (deposit < 0.002) return base;
  vec3 color = pigment.rgb / deposit;

  // The deeper the valley in the paper, the more deposit it takes to reach it.
  float floor_ = valley * 0.92;
  float caught = smoothstep(floor_, floor_ + 0.16, deposit * finish.y);
  // A thin film of wax lets more paper show than a thick one.
  float thickness = mix(1.0, 0.72 + 0.28 * smoothstep(0.2, 0.95, deposit), finish.x);
  float cover = mix(deposit, caught, finish.x) * thickness * finish.w;

  vec3 dyed = base * mix(vec3(1.0), color, cover); // transparent: darkens what is beneath
  vec3 coated = mix(base, color, cover);           // opaque: covers it
  return mix(dyed, coated, finish.z);
}

void main() {
  vec2 doc = vUV * uDocSize;

  // Pixel art: every point inside a square of the grid shows what is at the
  // square's centre, so the picture is made of flat, hard-edged squares.
  float pixel = uLook.y;
  vec2 cell = vec2(0.0);
  if (pixel > 0.0) {
    cell = floor(doc / pixel);
    doc = (cell + 0.5) * pixel;
  }
  vec2 uv = doc / uDocSize;

  // A touched bough wags: everything painted near it is shoved sideways (and
  // dips a little), most at the centre of the patch. The paper stays put.
  if (uPoke.z > 0.0) {
    vec2 away = (doc - uPoke.xy) / vec2(uPoke.z, uPoke.z * 0.42);
    float hold = exp(-dot(away, away));
    uv -= vec2(uPoke.w, -abs(uPoke.w) * 0.3) * hold / uDocSize;
  }

  vec4 paper = texture(uPaper, doc / uPaperTile);
  float valley = 1.0 - paper.r;

  // "Boil": shove each layer around by a smooth field that jumps a few times
  // a second, as if every frame had been redrawn by hand. The paper stays put.
  vec2 slow = doc / (uPaperTile * 2.5) + uBoil.zw;
  vec2 lineShove = vec2(texture(uPaper, slow).b, texture(uPaper, slow + vec2(0.413, 0.271)).b) - 0.5;
  vec2 paintShove = vec2(texture(uPaper, slow + vec2(0.7, 0.13)).b, texture(uPaper, slow + vec2(0.19, 0.83)).b) - 0.5;

  vec2 paintUV = uv + paintShove * 2.0 * uBoil.y / uDocSize;
  vec4 paint = texture(uPaint, paintUV);
  vec4 line = texture(uLine, uv + lineShove * 2.0 * uBoil.x / uDocSize);
  vec4 glow = texture(uGlow, paintUV);
  if (pixel > 0.0) {
    paint = snap(paint);
    line = snap(line);
  }

  vec3 sheet = uPaperColor * (1.0 - 0.04 * valley) * (0.99 + 0.02 * paper.b);
  // Vignette: the bare sheet falls away into the corners and lifts a little
  // behind the subject, which gives the picture depth.
  if (uLook.w > 0.0) {
    float away = length((uv - vec2(0.5, 0.52)) * vec2(1.0, 0.85)) * 1.6;
    sheet *= 1.0 - 0.7 * uLook.w * smoothstep(0.35, 1.05, away);
    sheet *= 1.0 + 0.9 * uLook.w * (1.0 - smoothstep(0.0, 0.7, away));
    // A ground scrubbed in with a big brush is never even: cloudy patches,
    // a touch warmer and lighter, show through.
    float cloud = texture(uPaper, doc / (uPaperTile * 3.3) + vec2(0.31, 0.77)).b
                * texture(uPaper, doc / (uPaperTile * 1.4) + vec2(0.63, 0.12)).b;
    float patch_ = smoothstep(0.18, 0.5, cloud) * (1.0 - 0.6 * smoothstep(0.5, 1.1, away));
    sheet += uLook.w * patch_ * vec3(0.075, 0.04, 0.11);
    // And a haze of coloured light hangs in the air round the subject.
    sheet += uLook.w * vec3(0.13, 0.07, 0.2) * pow(1.0 - smoothstep(0.0, 0.8, away), 2.0);
  }
  vec3 color = lay(sheet, paint, valley, uPaintFinish);

  // Thick paint stands proud of the surface. Treat brightness as height and
  // light it from the upper left, so the ridges between dabs catch the light.
  if (uLook.z > 0.0 && paint.a > 0.01) {
    vec2 toLight = vec2(-1.1, -1.3) / uDocSize;
    float lit = luminance(texture(uPaint, paintUV + toLight).rgb);
    float shaded = luminance(texture(uPaint, paintUV - toLight).rgb);
    color += uLook.z * (shaded - lit) * 0.55 * paint.a;
  }

  color = lay(color, line, valley, uLineFinish);

  // Bloom: bright paint bleeds light into the air around it, near and far,
  // which is what makes a picture look as if it were seen through mist.
  if (uMist.x > 0.0) {
    vec3 near = vec3(0.0);
    vec3 far = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      float fi = float(i) + 0.5;
      float angle = fi * 2.39996 + bayer(gl_FragCoord.xy) * 6.2832;
      vec2 dir = vec2(cos(angle), sin(angle)) * sqrt(fi / 16.0);
      vec2 a = uv + dir * 14.0 / uDocSize;
      vec2 b = uv + dir * 46.0 / uDocSize;
      near += texture(uPaint, a).rgb + texture(uLine, a).rgb;
      far += texture(uPaint, b).rgb + texture(uLine, b).rgb;
    }
    vec3 light = clamp((near * 0.4 + far * 0.6) / 16.0 * uMist.x, 0.0, 1.0);
    // Mostly into the dark: paint that is already light keeps its colour.
    light *= 1.0 - 0.8 * smoothstep(0.25, 0.8, luminance(clamp(color, 0.0, 1.0)));
    light *= 1.0 - 0.45 * paint.a; // and the shadows inside the subject stay deep
    color = 1.0 - (1.0 - clamp(color, 0.0, 1.0)) * (1.0 - light);
  }

  // Light is added last and ignores the paper. On a pixel grid it is banded
  // and dithered, the way a glow is drawn by hand in pixel art.
  if (glow.a > 0.002) {
    float amount = glow.a;
    if (pixel > 0.0) amount = floor(amount * 4.0 + bayer(cell)) / 4.0;
    vec3 light = clamp(glow.rgb / glow.a * amount * uLook.x, 0.0, 1.0);
    color = 1.0 - (1.0 - clamp(color, 0.0, 1.0)) * (1.0 - light);
  }

  // Passing light goes over everything, unshaken.
  vec4 fx = texture(uFx, vUV);
  if (fx.a > 0.002) {
    color = 1.0 - (1.0 - clamp(color, 0.0, 1.0)) * (1.0 - clamp(fx.rgb, 0.0, 1.0));
  }

  finalColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
