// Blood on floors and walls, bullet holes and footprints: thin pictures lying on a surface, with dithered soft edges.
shader_type spatial;
render_mode diffuse_lambert, specular_schlick_ggx, ambient_light_disabled, fog_disabled, cull_disabled;
#include "common.gdshaderinc"
uniform sampler2D tex : source_color, filter_linear, repeat_disable;
uniform vec3 tint = vec3(1.0);
uniform float hard = 0.35;
uniform float spread = 0.3;
varying vec3 w_nrm;
varying float alpha;
void vertex() {
	w_nrm = normalize(MODEL_NORMAL_MATRIX * NORMAL);
	alpha = INSTANCE_CUSTOM.x;
	vec4 c = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	c.z *= 1.004; // always wins from the surface it lies on
	POSITION = c;
}
void fragment() {
	vec4 t = texture(tex, UV);
	if (t.a * alpha < hard + spread * bayer4(FRAGCOORD.xy)) discard;
	ALBEDO = t.rgb * tint;
	EMISSION = ALBEDO * mix(vec3(0.16, 0.11, 0.08), vec3(0.26, 0.29, 0.4), 0.5 * normalize(w_nrm).y + 0.5) * (1.7 + 1.5 * day) / PI;
	ROUGHNESS = 0.9; METALLIC = 0.0; SPECULAR = 0.5;
}
