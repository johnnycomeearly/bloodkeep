// Drawn right after everything solid: turns light into screen colours, then the PS1 colour steps + dither (not on the sky).
shader_type spatial;
render_mode unshaded, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, fog_disabled;
#include "common.gdshaderinc"
uniform sampler2D scr : hint_screen_texture, filter_nearest, repeat_disable;
uniform sampler2D dep : hint_depth_texture, filter_nearest, repeat_disable;
uniform float lift = 1.0; // slow motion is a touch brighter
const float LEVELS = 24.0;
void vertex() { POSITION = vec4(VERTEX.xy, 1.0, 1.0); }
void fragment() {
	vec3 c = tone(textureLod(scr, SCREEN_UV, 0.0).rgb * lift);
	if (textureLod(dep, SCREEN_UV, 0.0).r > 0.0) c = floor(c * LEVELS + 0.5 + bayer4(FRAGCOORD.xy) - 0.5) / LEVELS;
	ALBEDO = c;
}
