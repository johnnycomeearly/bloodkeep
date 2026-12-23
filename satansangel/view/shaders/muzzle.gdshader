// The flash at the end of the shotgun.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_add, depth_test_disabled;
uniform sampler2D tex : source_color, filter_linear, repeat_disable;
uniform float turn = 0.0;
uniform float size = 0.9;
#include "common.gdshaderinc"
void vertex() {
	vec3 v = (MODELVIEW_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	v.xy += mat2(vec2(cos(turn), sin(turn)), vec2(-sin(turn), cos(turn))) * VERTEX.xy * size;
	float f = 1.8040478;
	POSITION = vec4(v.x * f * VIEWPORT_SIZE.y / VIEWPORT_SIZE.x, v.y * f * sign(PROJECTION_MATRIX[1][1]), -v.z * 0.95, -v.z);
}
void fragment() { vec4 t = texture(tex, UV); ALBEDO = tone(t.rgb); ALPHA = t.a; }
