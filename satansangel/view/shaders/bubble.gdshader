// The edge of a slow-motion bubble: a thin see-through colour.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled;
#include "common.gdshaderinc"
uniform vec3 tint = vec3(1.0);
uniform float strength = 1.0;
void fragment() { ALBEDO = tone(tint); ALPHA = strength; }
