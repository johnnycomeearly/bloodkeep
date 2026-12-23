// A glowing see-through skin, drawn from the front only (the layers of a fireball).
shader_type spatial;
render_mode unshaded, cull_back, depth_draw_never, shadows_disabled, fog_disabled, blend_add;
#include "common.gdshaderinc"
varying flat vec4 col;
void vertex() { col = INSTANCE_CUSTOM; }
void fragment() { ALBEDO = tone(col.rgb); ALPHA = col.a; }
