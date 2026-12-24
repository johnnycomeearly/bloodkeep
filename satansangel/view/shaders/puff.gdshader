// The solid clouds of Heaven: like lit_many, but no shadow ever falls on them.
shader_type spatial;
render_mode diffuse_lambert, specular_schlick_ggx, ambient_light_disabled, fog_disabled, shadows_disabled;
#define MANY
#include "lit.gdshaderinc"
