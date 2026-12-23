// Soft round dots: dust, mist and sparks.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, fog_disabled, blend_mix;
uniform vec3 color = vec3(1.0);
uniform vec3 light = vec3(1.0);
uniform float soft = 1.0;
uniform float glint = 0.0;
void place(inout vec4 v, vec2 s, vec2 c, mat4 p, float h, float time, inout vec4 k) { v.xy += c * max(k.x, 1.5 * -v.z * 2.0 / (h * abs(p[1][1]))); }
#include "card.gdshaderinc"
void fragment() {
	float d = length(UV - 0.5);
	if (d > 0.5) discard;
	ALBEDO = color * light + vec3(1.0, 0.55, 0.48) * (1.0 - smoothstep(0.0, 0.22, length(UV - vec2(0.36)))) * glint * dot(light, vec3(0.33));
	ALPHA = col.w * mix(1.0 - smoothstep(0.24, 0.5, d), pow(max(0.0, 1.0 - d * 2.0), 1.75), soft);
}
