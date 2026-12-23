// The acid in the forest's Black Ravine: churning, glowing green.
shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled, depth_draw_always, blend_mix;
#include "waves.gdshaderinc"
float ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float an(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(ah(i), ah(i + vec2(1.0, 0.0)), f.x), mix(ah(i + vec2(0.0, 1.0)), ah(i + vec2(1.0, 1.0)), f.x), f.y); }
float afbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * an(p); p *= 2.03; a *= 0.5; } return v; }
void fragment() {
	vec2 g = floor(w.xz * 12.0) / 12.0, p = g * 0.24;
	float t = TIME;
	vec2 q = vec2(afbm(p + vec2(0.0, t * 0.06)), afbm(p + vec2(4.1, 2.7) - t * 0.05));
	float swirl = afbm(p * 1.6 + 2.2 * q + vec2(t * 0.03, -t * 0.04));
	float froth = smoothstep(0.58, 0.78, afbm(g * 0.85 + 1.5 * q - vec2(t * 0.08, t * 0.05)));
	// rings of bubbles spreading over the surface
	float phase = fract(t * 0.42 + ah(floor(g * 0.7)));
	float ring = (1.0 - smoothstep(0.0, 0.07, abs(length(fract(g * 0.7) - 0.5) - phase * 0.42))) * (1.0 - phase) * 0.75;
	vec3 col = mix(vec3(0.025, 0.16, 0.02), vec3(0.14, 0.64, 0.06), smoothstep(0.28, 0.66, swirl));
	col = mix(col, vec3(0.58, 1.22, 0.2), clamp(froth * 0.78 + ring * 0.7, 0.0, 1.0));
	col *= 0.88 + 0.12 * sin(t * 1.9 + swirl * 8.0);
	vec3 wv = wave(g, t), n = normalize(vec3(-wv.y, 1.0, -wv.z)), v = normalize(CAMERA_POSITION_WORLD - w);
	col *= 0.86 + 0.2 * wv.x / wave_amp;
	float fres = pow(1.0 - max(dot(n, v), 0.0), 3.2), spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.25, 1.0, 0.3))), 0.0), 22.0);
	col += vec3(0.55, 1.35, 0.25) * (spec * 0.75 + fres * 0.42);
	ALBEDO = col * (0.78 + light * 0.35);
	ALPHA = 1.0;
}
