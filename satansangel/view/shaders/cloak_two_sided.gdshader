shader_type spatial;
render_mode diffuse_lambert, specular_schlick_ggx, ambient_light_disabled, fog_disabled, cull_disabled;
#define BENDS
#include "lit.gdshaderinc"
