// The night sky: stars, Milky Way, drifting clouds and the moon (same maths as the browser game).
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled;
global uniform float day;
const vec3 SUN = vec3(0.11988, 0.97901, 0.15984);
const vec3 MOON = vec3(-0.34096, 0.52147, -0.78220);
varying vec3 vDir;
void vertex() {
  vDir = VERTEX;
  vec4 p = PROJECTION_MATRIX * vec4(mat3(VIEW_MATRIX) * VERTEX, 1.0);
  POSITION = vec4(p.xy, 0.0, p.w);
}
float h13(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

// one layer of stars: a few cells of the sky each hold one star at a random spot
vec3 starLayer(vec3 d, float scale, float density, float px, float bright, float time) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float has = h13(cell + 17.0);
  if (has > density) return vec3(0.0);
  vec3 sp = normalize((cell + 0.2 + 0.6 * h33(cell)) / scale);
  float ang = length(d - sp);
  float mag = pow(h13(cell + 3.1), 5.0);                 // most stars faint, a few bright
  float r = max(px * 0.6, 0.0008);
  float core = exp(-ang * ang / (r * r));
  float tw = 0.8 + 0.2 * sin(time * (1.3 + 3.0 * h13(cell + 9.0)) + 40.0 * h13(cell));
  float t = h13(cell + 5.7);                              // star colour: blue-white, white, warm
  vec3 tint = t < 0.25 ? vec3(0.72, 0.82, 1.0) : t < 0.8 ? vec3(1.0) : t < 0.93 ? vec3(1.0, 0.9, 0.74) : vec3(1.0, 0.76, 0.6);
  return tint * core * (0.0035 + 0.55 * mag) * tw * bright;
}

void fragment() {
  vec3 d = normalize(vDir);
  float px = max(length(fwidth(d)), 1e-4);                // how much sky one screen pixel covers
  float up = d.y;
  float h = clamp(up, 0.0, 1.0);
  float moonDot = dot(d, MOON);

  // sky gradient: deep navy overhead, softer blue haze near the horizon (same palette as before)
  float horizon = exp(-pow(max(up, 0.0) * 3.8, 1.3));
  vec3 col = mix(vec3(0.030, 0.055, 0.125), vec3(0.075, 0.125, 0.235), horizon);
  col = mix(col, vec3(0.022, 0.040, 0.100), smoothstep(0.35, 1.0, h));
  // moonlight scattering in the air around the moon
  float glow = pow(max(moonDot, 0.0), 8.0) * 0.35 + pow(max(moonDot, 0.0), 60.0) * 0.5 + pow(max(moonDot, 0.0), 600.0) * 0.9;
  col += vec3(0.20, 0.27, 0.42) * glow;
  vec3 c = lin(col);

  // Milky Way: a faint dusty band across the sky
  vec3 bandN = normalize(vec3(0.55, 0.35, 0.76));
  float bd = dot(d, bandN);
  float band = exp(-bd * bd / 0.028);
  float neb = fbm(d * 4.0 + 3.0);
  float dust = smoothstep(0.45, 0.75, fbm(d * 9.0 + 11.0)) * exp(-bd * bd / 0.006);
  float mw = band * (0.35 + 0.9 * neb) * (1.0 - 0.8 * dust);

  // stars fade near the horizon (thicker air) and in the moon's glare
  float vis = smoothstep(-0.02, 0.25, up) * (1.0 - smoothstep(0.75, 0.995, moonDot));
  vec3 stars = starLayer(d, 80.0, 0.022, px, 1.0, TIME) + starLayer(d, 150.0, 0.008 + 0.03 * band, px, 0.5, TIME) + starLayer(d, 260.0, 0.003 + 0.035 * band, px, 0.3, TIME);
  c += lin(vec3(0.40, 0.42, 0.52)) * mw * 0.55 * vis + stars * vis * (1.0 + 0.6 * band);

  // thin clouds drifting slowly, silver where the moon lights them
  if (up > -0.05) {
    vec2 cp = d.xz / (up + 0.18) * 1.3 + vec2(TIME * 0.006, TIME * 0.002);
    float cl = fbm(vec3(cp, 1.0)) * 0.7 + fbm(vec3(cp * 3.1, 4.0)) * 0.3;
    float dens = smoothstep(0.52, 0.78, cl) * smoothstep(-0.05, 0.08, up) * (1.0 - smoothstep(0.45, 0.85, up));
    float lit = pow(max(moonDot, 0.0), 6.0);
    vec3 cloudCol = lin(vec3(0.06, 0.08, 0.13)) + lin(vec3(0.55, 0.62, 0.78)) * lit * (0.4 + 0.6 * (1.0 - dens));
    c = mix(c, cloudCol, dens * 0.85);
  }

  // the moon: sharp disc, darker towards its edge, dark seas and bright craters, thin cloud may pass over it
  float R = 0.05;
  float ma = acos(clamp(moonDot, -1.0, 1.0));
  // soft halo around the moon (light scattering in the eye / air)
  c += lin(vec3(0.55, 0.65, 0.85)) * 0.7 * exp(-max(ma - R, 0.0) / 0.02);
  if (ma < R) {
    vec3 mx = normalize(cross(MOON, vec3(0.0, 1.0, 0.0)));
    vec3 my = cross(mx, MOON);
    vec2 q = vec2(dot(d, mx), dot(d, my)) / R;            // -1..1 across the moon's face
    float rr = dot(q, q);
    float limb = pow(max(0.0, 1.0 - rr), 0.25);
    vec3 sp = vec3(q, sqrt(max(0.0, 1.0 - rr)));
    float seas = smoothstep(0.48, 0.62, fbm(sp * 2.2 + 7.0));
    float crat = 0.0;
    for (int k = 0; k < 3; k++) {
      vec3 g = sp * (5.0 + float(k) * 6.0);
      vec3 cell = floor(g);
      vec3 cpos = cell + 0.5 + 0.3 * (h33(cell) - 0.5);
      float dc = length(g - cpos);
      float rad = 0.18 + 0.2 * h13(cell);
      crat += (smoothstep(rad, rad * 0.7, dc) * -0.25 + smoothstep(rad * 1.25, rad, dc) * smoothstep(rad * 0.9, rad, dc) * 0.35) * step(0.55, h13(cell + 2.0));
    }
    float rough = fbm(sp * 14.0) * 0.18;
    float albedo = clamp(0.92 - 0.38 * seas + crat * 0.5 + rough - 0.09, 0.35, 1.1);
    vec3 moon = lin(vec3(0.93, 0.92, 0.88)) * albedo * (0.55 + 0.45 * limb) * 0.62;
    float edge = smoothstep(R, R - px * 1.5, ma);
    c = mix(c, moon, edge);
  }

  // below the horizon: dark (mountains and trees stand there)
  c *= mix(0.35, 1.0, smoothstep(-0.12, 0.0, up));

  // by day: bright blue, the sun straight overhead, white clouds
  if (day > 0.0) {
    vec3 d2 = mix(lin(vec3(0.80, 0.88, 0.98)), lin(vec3(0.28, 0.50, 0.92)), smoothstep(-0.02, 0.7, up));
    float sd = max(dot(d, SUN), 0.0);
    d2 += lin(vec3(1.0, 0.93, 0.75)) * (pow(sd, 900.0) * 6.0 + pow(sd, 60.0) * 0.6 + pow(sd, 6.0) * 0.18);
    vec2 cp = d.xz / (abs(up) + 0.25) * 1.1 + vec2(TIME * 0.01, TIME * 0.004);
    float cl = smoothstep(0.5, 0.8, fbm(vec3(cp, 2.0)) * 0.7 + fbm(vec3(cp * 2.7, 6.0)) * 0.3);
    d2 = mix(d2, lin(vec3(0.97, 0.97, 1.0)) * (0.85 + 0.3 * sd), cl * 0.75 * smoothstep(-0.02, 0.1, up));
    d2 = mix(d2, lin(vec3(0.88, 0.9, 0.95)), smoothstep(0.0, -0.08, up));
    c = mix(c, d2, day);
  }
  ALBEDO = c;
}
