// Dust drifting in the moonbeams.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
void place(inout vec4 v, vec2 s, vec2 c, mat4 p, float h, float time, inout vec4 k) {
	float t = time * 0.12 + k.x;
	k.w = (0.5 + 0.5 * sin(t * 2.3)) * (1.0 - k.y / max(k.z, 0.01));
	v.xyz += vec3(sin(t * 1.3) * 0.18, sin(t * 0.7) * 0.25, cos(t * 1.1) * 0.18);
	v.xy += c * clamp(18.0 / -v.z, 1.0, 3.0) * -v.z * 2.0 / (h * abs(p[1][1]));
}
#include "card.gdshaderinc"
void fragment() { ALBEDO = vec3(0.75, 0.85, 1.0) * 0.55 * col.w; }
