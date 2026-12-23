// Glow, step 2: the finished picture plus its glow.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
uniform sampler2D near_glow : filter_linear, repeat_disable;
uniform sampler2D wide_glow : filter_linear, repeat_disable;
void fragment() { COLOR = vec4(texture(TEXTURE, UV).rgb + (texture(near_glow, UV).rgb * 0.8 + texture(wide_glow, UV).rgb * 0.8) * 0.3, 1.0); }
