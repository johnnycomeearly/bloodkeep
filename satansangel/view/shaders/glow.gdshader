// A plain glowing shape: the shotgun blast and the streak of the sword during a finisher.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
#include "common.gdshaderinc"
uniform vec3 tint = vec3(1.0);
uniform float strength = 1.0;
void fragment() { ALBEDO = to_srgb(tint); ALPHA = strength; }
