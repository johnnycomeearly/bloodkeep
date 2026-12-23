// A glowing shape that lies still in the world (the light on the ground under a shockwave).
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
#include "common.gdshaderinc"
varying flat vec4 col;
void vertex() { col = INSTANCE_CUSTOM; }
void fragment() { ALBEDO = tone(col.rgb); ALPHA = col.a; }
