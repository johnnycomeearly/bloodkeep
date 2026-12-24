// Soft see-through puffs drifting low over the cloud floor.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
uniform sampler2D tex : filter_linear, repeat_disable;
varying float near;
void vertex() {
	float s = INSTANCE_CUSTOM.x;
	vec4 v = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz + vec3(sin(TIME * 0.05 + s) * 2.5, sin(TIME * 0.11 + s * 1.7) * 0.15, cos(TIME * 0.04 + s) * 2.5), 1.0);
	near = clamp(-v.z / 4.0, 0.0, 1.0);
	v.xy += VERTEX.xy * clamp(INSTANCE_CUSTOM.y * 300.0 / max(-v.z, 0.01), 2.0, 220.0) * -v.z * 2.0 / (VIEWPORT_SIZE.y * abs(PROJECTION_MATRIX[1][1]));
	POSITION = PROJECTION_MATRIX * v;
}
void fragment() { ALBEDO = vec3(0.9, 0.92, 0.97); ALPHA = texture(tex, UV).a * 0.32 * near; }
