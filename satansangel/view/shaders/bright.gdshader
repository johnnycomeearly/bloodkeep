// Glow, step 1: keep only the brightest parts and blur them.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
uniform sampler2D src : filter_linear, repeat_disable;
uniform float keep = 1.0;
uniform vec2 px;
vec3 pick(vec2 uv) { vec3 c = texture(src, uv).rgb; float l = max(c.r, max(c.g, c.b)); return keep > 0.5 ? c * smoothstep(0.85, 0.97, l) : c; }
void fragment() {
	float o[5] = { -3.23, -1.38, 0.0, 1.38, 3.23 };
	float w[5] = { 0.07, 0.316, 0.227, 0.316, 0.07 };
	vec3 c = vec3(0.0);
	for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) c += pick(UV + vec2(o[x], o[y]) * px * 1.8) * w[x] * w[y];
	COLOR = vec4(c, 1.0);
}
