// Drawn right after everything solid: turns light into screen colours, then the PS1 colour steps + dither (not on the sky).
shader_type spatial;
render_mode unshaded, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, fog_disabled;
#include "common.gdshaderinc"
uniform sampler2D scr : hint_screen_texture, filter_nearest, repeat_disable;
uniform sampler2D dep : hint_depth_texture, filter_nearest, repeat_disable;
uniform float lift = 1.0; // slow motion is a touch brighter
uniform vec4 land = vec4(0.0); // west, north, east, south edge of the clouds: the mountains far beyond them stand clear of the haze
const float LEVELS = 24.0;
void vertex() { POSITION = vec4(VERTEX.xy, 1.0, 1.0); }
void fragment() {
	vec3 c = tone(textureLod(scr, SCREEN_UV, 0.0).rgb * lift);
	float z = textureLod(dep, SCREEN_UV, 0.0).r;
	if (day > 0.0 && z > 0.0) {
		vec4 p = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, z, 1.0);
		vec3 w = (INV_VIEW_MATRIX * vec4(p.xyz / p.w, 1.0)).xyz;
		float d = -p.z / p.w, far = max(max(land.x - w.x, w.x - land.z), max(land.y - w.z, w.z - land.w));
		if (far < 100.0 || w.y < 53.6) c = mix(c, vec3(0.86, 0.9, 0.97), day * max(1.0 - exp(-d * d * 0.00003025), 0.96 * smoothstep(150.0, 560.0, d)));
	}
	if (z > 0.0) c = floor(c * LEVELS + 0.5 + bayer4(FRAGCOORD.xy) - 0.5) / LEVELS;
	ALBEDO = c;
}
