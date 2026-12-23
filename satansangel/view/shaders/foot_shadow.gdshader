// The soft dark spot on the ground under an enemy; it also shows where a flyer will come down.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
void vertex() { POSITION = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX, 1.0); POSITION.z += 0.00002 * POSITION.w; }
void fragment()
{
	// darkest in the middle, gone at the rim
	float t = clamp((length(UV - 0.5) * 64.0 - 4.0) / 26.0, 0.0, 1.0);
	ALBEDO = vec3(0.0);
	ALPHA = t < 0.55 ? mix(0.68, 0.34, t / 0.55) : mix(0.34, 0.0, (t - 0.55) / 0.45);
}
