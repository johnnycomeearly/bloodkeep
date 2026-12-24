// Soft light spilling out of the fog through the open golden gate.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
#include "common.gdshaderinc"
uniform float glow = 0.0;
void fragment() {
	float t = UV.y, a = t < 0.25 ? mix(1.0, 0.7, t / 0.25) : t < 0.65 ? mix(0.7, 0.22, (t - 0.25) / 0.4) : mix(0.22, 0.0, (t - 0.65) / 0.35);
	ALBEDO = tone(vec3(0.1, 0.105, 0.12) * glow); ALPHA = a;
}
