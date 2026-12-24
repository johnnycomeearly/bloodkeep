// The sea of clouds far below Heaven, out to the horizon.
shader_type spatial;
render_mode unshaded, shadows_disabled, fog_disabled;
uniform sampler2D tex : source_color, filter_nearest, repeat_enable;
varying vec2 at;
void vertex() { at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz * (70.0 / 2600.0); }
void fragment() { ALBEDO = texture(tex, at + TIME * vec2(0.002, -0.0013)).rgb * vec3(0.95, 0.96, 1.0); }
