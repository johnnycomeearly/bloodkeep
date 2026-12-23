// Dark smears that cover what is behind them (blood in the air).
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
uniform sampler2D tex : source_color, filter_linear, repeat_disable;
void place(inout vec4 v, vec2 s, vec2 c, mat4 p, float h, float time, inout vec4 k) { v.xy += c * s; }
#include "card.gdshaderinc"
void fragment() { vec4 t = texture(tex, UV); ALBEDO = tone(t.rgb * col.rgb); ALPHA = t.a * col.a; }
