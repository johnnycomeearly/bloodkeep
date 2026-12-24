// The lava in hell: hot rock flowing under drifting plates of dark crust with glowing seams.
shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled, depth_draw_always, blend_mix;
#include "waves.gdshaderinc"
float lh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float ln(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(lh(i), lh(i + vec2(1.0, 0.0)), f.x), mix(lh(i + vec2(0.0, 1.0)), lh(i + vec2(1.0, 1.0)), f.x), f.y); }
float lfbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { s += a * ln(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void fragment() {
	vec2 g = floor(w.xz * 12.0) / 12.0, p = g * 0.16;
	float t = TIME;
	vec2 q = vec2(lfbm(p + vec2(0.0, t * 0.035)), lfbm(p + vec2(5.2, 1.3) - t * 0.03));
	vec2 r = vec2(lfbm(p * 1.3 + 3.0 * q + vec2(1.7, 9.2) + t * 0.02), lfbm(p * 1.3 + 3.0 * q + vec2(8.3, 2.8) - t * 0.025));
	float heat = lfbm(p * 1.6 + 2.6 * r);
	float c = lfbm(g * 0.55 + 1.8 * q - t * 0.012);
	float crust = smoothstep(0.5, 0.64, c);
	float seam = (1.0 - smoothstep(0.0, 0.035, abs(c - 0.5))) * (1.0 - crust * 0.6);
	vec3 col = mix(vec3(0.42, 0.045, 0.01), vec3(0.85, 0.3, 0.05), smoothstep(0.38, 0.7, heat));
	col = mix(col, vec3(1.25, 0.8, 0.3), smoothstep(0.7, 0.88, heat) * 0.8);
	col = mix(col, vec3(0.05, 0.012, 0.008) + vec3(0.1, 0.015, 0.0) * heat, crust * 0.9);
	col += vec3(1.0, 0.38, 0.06) * seam * 0.9;
	col *= 0.9 + 0.1 * sin(t * 1.3 + heat * 9.0);
	vec3 wv = wave(w.xz, t), n = normalize(vec3(-wv.y, 1.0, -wv.z)), v = normalize(CAMERA_POSITION_WORLD - w);
	col *= 0.85 + 0.2 * wv.x / wave_amp;
	col += vec3(1.1, 0.55, 0.12) * pow(max(dot(reflect(-v, n), normalize(vec3(0.2, 1.0, 0.3))), 0.0), 18.0) * (1.0 - crust * 0.7) * 0.6;
	ALBEDO = col;
	ALPHA = 1.0;
}
