// The pools of blood under the castle: dark, glossy, slowly rolling.
shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled, depth_draw_always, blend_mix;
#include "waves.gdshaderinc"
float bh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(bh(i), bh(i + vec2(1.0, 0.0)), f.x), mix(bh(i + vec2(0.0, 1.0)), bh(i + vec2(1.0, 1.0)), f.x), f.y); }
void fragment() {
	vec2 q = floor(w.xz * 12.0) / 12.0;
	vec3 wv = wave(q, TIME), n = normalize(vec3(-wv.y, 1.0, -wv.z)), v = normalize(CAMERA_POSITION_WORLD - w);
	float sw = bn(q * 0.7 + vec2(TIME * 0.03, -TIME * 0.02)) * 0.6 + bn(q * 1.9 - TIME * 0.04) * 0.4;
	vec3 lit = mix(vec3(0.16, 0.008, 0.01), vec3(0.3, 0.02, 0.02), sw) * (0.35 + light * 1.4) * (0.85 + 0.25 * n.y);
	float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
	vec3 r = reflect(-v, n);
	float spec = pow(max(dot(r, normalize(vec3(0.3, 1.0, 0.25))), 0.0), 30.0) + 0.5 * pow(max(dot(r, normalize(vec3(-0.5, 0.8, -0.3))), 0.0), 60.0);
	ALBEDO = lit + (light * 1.2 + vec3(0.12, 0.03, 0.03)) * (spec * 2.2 + fres * 0.6) * vec3(1.0, 0.5, 0.45);
	ALPHA = 1.0;
}
