// The golden light round God: a thin glowing skin, brightest at the outline, slowly pulsing.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
uniform float strength = 1.0;
void vertex() { VERTEX += NORMAL * 0.035; }
void fragment() {
	float f = pow(1.0 - abs(dot(normalize(NORMAL), VIEW)), 2.2), pulse = 0.8 + 0.2 * sin(TIME * 1.6);
	ALBEDO = vec3(1.0, 0.86, 0.5) * (0.25 + 1.6 * f) * pulse; ALPHA = min(1.0, (0.12 + 0.75 * f) * pulse) * strength;
}
