// A beam of moonlight falling through a ceiling grate.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled;
varying vec3 n; varying vec3 v; varying vec2 u;
void vertex() { vec4 p = MODELVIEW_MATRIX * vec4(VERTEX, 1.0); n = MODELVIEW_NORMAL_MATRIX * NORMAL; v = -p.xyz; u = UV; }
void fragment() {
	float edge = pow(abs(dot(normalize(n), normalize(v))), 1.6);
	ALBEDO = vec3(0.478, 0.659, 1.0) * 0.16 * edge * (0.9 + 0.1 * sin(TIME * 0.7 + u.x * 12.0));
}
