// Thin layers of mist drifting over the forest floor.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
varying vec3 w; varying vec2 k;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
void vertex() { w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; k = COLOR.rg; }
void fragment() {
	vec2 p = w.xz * 0.11 + k.x * 3.7;
	float n = vnoise(p + vec2(TIME * 0.05, TIME * 0.021)) * 0.6 + vnoise(p * 2.3 - vec2(TIME * 0.035, -TIME * 0.05)) * 0.3 + vnoise(p * 5.1 + TIME * 0.02) * 0.1;
	float d = length(w - CAMERA_POSITION_WORLD), thin = 1.0 - k.x;
	float a = 0.17 * (0.15 + 0.85 * smoothstep(0.28, 0.85, n)) * thin * thin * k.y * (1.0 - smoothstep(38.0, 70.0, d)) * smoothstep(0.6, 2.2, d);
	if (a < 0.003) discard;
	ALBEDO = vec3(0.32, 0.38, 0.39);
	ALPHA = a;
}
