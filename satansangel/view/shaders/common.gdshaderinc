// From light values to screen colours, exactly like the browser game (three.js "ACES filmic" + sRGB).
global uniform float lightness; // the forest is shown a bit brighter than the castle
global uniform float day; // 0 = night, 1 = the bright day of the Golden Clouds
vec3 to_srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(vec3(0.0031308), c)); }
vec3 tone(vec3 c) {
	c *= lightness / 0.6;
	c = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777)) * c;
	c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
	c = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602)) * c;
	return to_srgb(clamp(c, 0.0, 1.0));
}
float bayer_m2(vec2 p) { p = mod(p, 2.0); return mod(p.x * 2.0 + p.y * 3.0, 4.0); }
float bayer4(vec2 p) { p = floor(p); return (bayer_m2(p) * 4.0 + bayer_m2(floor(p * 0.5))) / 16.0; }
