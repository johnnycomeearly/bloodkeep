// A burning eye in the empty hood: a slanted slit of white-hot fire with flames licking up from it. Always turned to whoever looks.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
#include "common.gdshaderinc"
uniform float side = 1.0; // -1 = left eye, 1 = right eye
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 1.7) * 0.3 + noise(p * 4.3 + 5.1) * 0.15; }
void vertex() {
	vec3 mid = (MODELVIEW_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	POSITION = PROJECTION_MATRIX * vec4(mid + vec3(VERTEX.xy * length(MODEL_MATRIX[0].xyz), 0.0), 1.0);
}
void fragment() {
	vec2 p = (vec2(UV.x, 1.0 - UV.y) - vec2(0.5, 0.36)) * vec2(2.0, 2.6); // x: across, y: up; the eye sits at zero
	float toward = dot(normalize((INV_VIEW_MATRIX * vec4(1.0, 0.0, 0.0, 0.0)).xyz), normalize(MODEL_MATRIX[0].xyz)); // mirrored when seen from the front
	p.x *= side * (toward < 0.0 ? -1.0 : 1.0); // now +x = the outer corner
	float t = TIME, seed = side * 3.7;
	// the slit: low at the nose, high and pointed at the temple
	vec2 e = vec2(p.x, p.y - p.x * 0.42);
	float lid = 0.20 * (1.0 - smoothstep(0.0, 0.62, abs(e.x + 0.02))) * (e.y > 0.0 ? 0.62 : 1.0);
	float flick = 0.9 + 0.1 * sin(t * 17.0 + seed) * sin(t * 7.3);
	float core = smoothstep(0.0, 0.11, lid - abs(e.y) + 0.02) * flick;
	float halo = exp(-dot(e * vec2(1.7, 3.0), e * vec2(1.7, 3.0)) * 2.4) * 0.42 * flick;
	// flames rising from the slit, blown outward
	float up = max(e.y, 0.0), sway = (fbm(vec2(p.y * 2.0 - t * 2.4, seed)) - 0.5) * up * 0.9;
	float fx = e.x - up * 0.34 + sway, wide = 0.46 * (1.0 - smoothstep(0.0, 1.25, up));
	float tongues = fbm(vec2(fx * 5.5 + seed, p.y * 2.6 - t * 3.6));
	float fire = smoothstep(wide, wide * 0.15, abs(fx)) * smoothstep(-0.12, 0.06, e.y) * smoothstep(0.24 + up * 0.42, 0.62 + up * 0.36, tongues + 0.12);
	float heat = clamp(core * 1.25 + fire * 0.85 + halo, 0.0, 1.6);
	vec3 c = mix(vec3(0.45, 0.0, 0.0), vec3(1.0, 0.10, 0.01), smoothstep(0.05, 0.5, heat));
	c = mix(c, vec3(1.0, 0.42, 0.04), smoothstep(0.5, 1.0, heat)); c = mix(c, vec3(1.0, 0.86, 0.45), smoothstep(1.02, 1.45, heat));
	vec2 b = abs(UV - 0.5) * 2.0; float edge = smoothstep(1.0, 0.8, b.x) * smoothstep(1.0, 0.82, b.y);
	ALBEDO = to_srgb(c); ALPHA = clamp(heat, 0.0, 1.0) * edge;
}
