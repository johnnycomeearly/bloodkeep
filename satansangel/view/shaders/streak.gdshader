// Flying blood drops, stretched along the way they fly.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
uniform sampler2D tex : source_color, filter_linear, repeat_disable;
uniform vec3 light = vec3(1.0);
uniform float blur = 0.045;
varying float a;
void vertex() {
	vec4 v = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz, 1.0);
	vec2 d = (mat3(VIEW_MATRIX) * MODEL_MATRIX[0].xyz).xy;
	float sp = length(d), w = INSTANCE_CUSTOM.x * 0.5;
	d = sp > 1e-4 ? d / sp : vec2(0.0, 1.0);
	v.xy += d * VERTEX.y * 2.0 * (w + min(sp * blur, w * 6.0)) + vec2(-d.y, d.x) * VERTEX.x * 2.0 * w;
	a = INSTANCE_CUSTOM.w;
	POSITION = PROJECTION_MATRIX * v;
}
void fragment() { vec4 t = texture(tex, UV); if (t.a < 0.04) discard; ALBEDO = t.rgb * light * 2.2; ALPHA = t.a * a; }
