// One sheet of the dense white fog behind the golden gate. The middle sheets are solid across the whole opening.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
uniform float glow = 0.0; // the light inside comes on as the gate opens
uniform vec2 half_size; uniform vec2 open_half; uniform vec2 open_mid;
instance uniform float seed = 0.0; instance uniform float deep = 0.0; instance uniform float solid = 0.0;
varying vec2 p;
float h(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
void vertex() { p = VERTEX.xy; }
void fragment() {
	vec2 q = p * 0.32 + vec2(TIME * 0.05 + seed, TIME * 0.02 - seed * 0.3);
	float f = n(q) * 0.55 + n(q * 2.3 + 4.1) * 0.3 + n(q * 5.1 - 2.7) * 0.15;
	vec2 e = half_size - abs(p), o = open_half - abs(p - open_mid);
	float edge = smoothstep(0.0, 2.6, min(e.x, e.y) + (f - 0.5) * 2.0);
	float a = mix(mix(0.5, 1.0, solid) * (0.55 + 0.45 * f) * edge, 1.0, solid * step(0.0, min(o.x, o.y)));
	float light = 1.0 - clamp(length(p - open_mid) / (half_size.y * 1.4), 0.0, 1.0);
	ALBEDO = vec3(0.86, 0.89, 0.95) * (0.5 + 0.1 * deep + glow * (0.1 + 0.06 * deep + 0.22 * light * deep) + 0.07 * f);
	ALPHA = max(a, solid * edge * 0.9);
}
