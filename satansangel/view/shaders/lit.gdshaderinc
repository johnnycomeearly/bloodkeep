// The matte, lit PS1 look every solid thing uses. Options are switched on by the small files that include this one:
// BLOODY = blood painted by place in the world, DAMAGE = wounds on enemies, GUN = the first-person weapon.
#include "common.gdshaderinc"
uniform sampler2D tex : source_color, filter_nearest, repeat_enable, hint_default_white;
uniform vec3 tint = vec3(1.0);
uniform vec3 glow = vec3(0.0);
uniform float full = 0.0;
uniform float cut = 0.0;
uniform float rim = 0.0;
uniform float rough = 0.9;
uniform float shine = 0.5; // 0 for things that only glow and catch no light
uniform float metal = 0.0;
uniform float far_fade = 1.0;
uniform float ember = 0.0; // red-hot veins that shine by themselves
uniform float pull = 0.0; // drawn as if a tiny bit closer, to win from what it lies on
varying vec3 w_nrm;
#ifdef BLOODY
varying vec3 w_pos;
float bk_hash(vec2 c) { c = mod(c, 4096.0); vec3 q = fract(vec3(c.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bk_noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(bk_hash(i), bk_hash(i + vec2(1.0, 0.0)), f.x), mix(bk_hash(i + vec2(0.0, 1.0)), bk_hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float bk_fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * bk_noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
#endif
#ifdef DAMAGE
uniform sampler2D gore : filter_nearest, repeat_enable;
instance uniform float dmg = 0.0;
instance uniform float hurt = 0.0;
instance uniform float seed = 0.0;
instance uniform vec4 torn = vec4(0.0); // the opened chest: middle and size of the hole in the skin
varying vec3 l_pos;
#endif

#ifdef BENDS
// elbows, knees and ankles: everything beyond the joint turns with it (joint y and z, angle, how soft the fold is)
instance uniform vec4 bend = vec4(0.0);
instance uniform vec4 bend2 = vec4(0.0);
void fold(inout vec3 v, inout vec3 n, vec4 b, vec2 along) {
	if (b.z == 0.0) return;
	vec2 q = v.yz - b.xy;
	float a = b.z * smoothstep(-b.w, b.w, dot(q, along));
	float c = cos(a), s = sin(a);
	v.yz = b.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c);
	n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
}
#endif

void vertex() {
#ifdef BENDS
	fold(VERTEX, NORMAL, bend2, vec2(-1.0, 0.0));
	fold(VERTEX, NORMAL, bend, length(bend.xy) > 0.0 ? normalize(bend.xy) : vec2(-1.0, 0.0));
#endif
	vec4 v = MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
#ifdef MANY
	// many copies in one go: keeps the light right on copies stretched to other sizes
	NORMAL /= vec3(dot(MODEL_MATRIX[0].xyz, MODEL_MATRIX[0].xyz), dot(MODEL_MATRIX[1].xyz, MODEL_MATRIX[1].xyz), dot(MODEL_MATRIX[2].xyz, MODEL_MATRIX[2].xyz));
#endif
	w_nrm = normalize(MODEL_NORMAL_MATRIX * NORMAL);
#ifdef DAMAGE
	l_pos = VERTEX;
#endif
#ifdef BLOODY
	w_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
#endif
	vec4 c = PROJECTION_MATRIX * v;
#ifdef GUN
	// its own 58 degree view, always in front of the world
	float f = 1.8040478;
	c = vec4(v.x * f * VIEWPORT_SIZE.y / VIEWPORT_SIZE.x, v.y * f * sign(PROJECTION_MATRIX[1][1]), -v.z * 0.9 + 0.0009, -v.z);
#endif
	if (!IN_SHADOW_PASS && c.w > 0.15) {
		// PS1 wobble: corners snap to a coarse screen grid
		vec2 g = vec2(280.0, 210.0) * 0.5;
		c.xy = floor(c.xy / c.w * g + 0.5) / g * c.w;
	}
	c.z *= 1.0 + pull * clamp(c.w / 40.0, 0.0, 3.0);
	POSITION = c;
}

void fragment() {
	vec4 t = texture(tex, UV);
	if (t.a < cut) discard;
#ifdef DAMAGE
	if (torn.z > 0.0 && l_pos.z < 0.02) { vec2 q = (l_pos.xy - torn.xy) / torn.zw; if (dot(q, q) < 1.0) discard; }
#endif
	vec3 col = t.rgb * tint * COLOR.rgb;
#ifdef BLOODY
	{
		vec3 bw = floor(w_pos / 0.025) * 0.025;
		vec3 bn = normalize(w_nrm);
		float amt;
		vec3 bc;
		if (abs(bn.y) > 0.6) {
			vec2 q = bw.xz;
			float region = smoothstep(0.38, 0.62, bk_fbm(q * 0.06 + 3.7));
			amt = smoothstep(0.54, 0.64, bk_fbm(q * 0.42 + 9.1)) * (0.25 + 0.75 * region);
			amt = max(amt, smoothstep(0.7, 0.74, bk_noise(q * 2.3 + 5.0)) * region);
			bc = bn.y > 0.0 ? vec3(0.09, 0.002, 0.002) : vec3(0.08, 0.0025, 0.0025);
		} else {
			float h = bw.x * abs(bn.z) + bw.z * abs(bn.x);
			float region = smoothstep(0.35, 0.65, bk_fbm(vec2(h * 0.09, bw.y * 0.05) + 1.3));
			float drips = smoothstep(0.52, 0.74, bk_noise(vec2(h * 5.3, bw.y * 0.22 + bk_noise(vec2(h * 1.7, 0.0)) * 3.0)));
			float fade = smoothstep(0.25, 0.75, bk_fbm(vec2(h * 0.6, bw.y * 0.35) + 7.7));
			float splash = smoothstep(0.62, 0.7, bk_fbm(vec2(h, bw.y) * 0.55 + 4.2));
			amt = max(drips * fade, splash) * region;
			bc = vec3(0.14, 0.0025, 0.0025);
		}
		col = mix(col, bc, clamp(amt, 0.0, 1.0) * 0.92);
	}
#endif
	vec3 em = glow;
	em += col * ember * clamp((col.r - 0.35) * 3.5, 0.0, 1.0) * clamp((col.r - col.b - 0.25) * 3.0, 0.0, 1.0) * 2.2;
	float wet = 0.0; // fresh wounds shine
#ifdef DAMAGE
	if (dmg > 0.001) {
		float worn = dmg * 0.66; // some skin always stays
		vec2 uv = vec2(UV.x, 1.0 - UV.y);
		float g0 = texture(gore, uv * 1.55 + vec2(seed, seed * 0.73)).r;
		float g1 = texture(gore, uv * 3.4 + vec2(seed * 1.9, 0.37)).r;
		float drip_n = texture(gore, vec2(uv.x * 4.4 + seed * 2.3, uv.y * 0.42 + seed)).r;
		float drip = smoothstep(1.0 - worn * 0.95, 1.0 - worn * 0.45, drip_n) * smoothstep(0.08, 0.55, worn);
		float thr = 1.0 - worn * 1.08;
		float bruise = smoothstep(thr - 0.16, thr + 0.02, g0) * smoothstep(0.04, 0.3, worn);
		col = mix(col, col * vec3(0.55, 0.32, 0.38) + vec3(0.04, 0.004, 0.01), bruise * 0.62);
		float tear = smoothstep(thr - 0.02, thr + 0.07, g0 + (g1 - 0.5) * 0.14);
		float fiber = texture(gore, vec2(uv.x * 5.2 + seed, uv.y * 1.8)).r;
		vec3 muscle = mix(vec3(0.28, 0.014, 0.014), vec3(0.11, 0.005, 0.005), smoothstep(0.32, 0.82, fiber));
		float lip = smoothstep(thr - 0.03, thr + 0.01, g0) * (1.0 - smoothstep(thr + 0.02, thr + 0.08, g0));
		muscle = mix(muscle, vec3(0.05, 0.002, 0.003), lip * 0.75);
		float core = smoothstep(thr + 0.16, thr + 0.34, g0) * smoothstep(0.42, 0.85, worn);
		float grain = smoothstep(0.68, 0.86, g1) * smoothstep(0.55, 0.88, fiber);
		vec3 cavity = mix(vec3(0.038, 0.002, 0.002), vec3(0.46, 0.36, 0.28), grain * 0.82);
		vec3 meat = mix(muscle, cavity, core * 0.88);
		vec3 drip_c = mix(vec3(0.16, 0.004, 0.005), vec3(0.06, 0.001, 0.002), g1);
		float glint = step(0.87, g1) * max(tear, drip * 0.5);
		col = mix(col, mix(drip_c, meat, tear), max(tear * 0.95, drip * 0.68)) + glint * vec3(0.16, 0.018, 0.018);
		wet = clamp(max(tear * 0.7, drip * 0.6), 0.0, 1.0);
	}
	em += vec3(0.85, 0.1, 0.06) * hurt * 0.65;
#endif
	em = mix(em, col * 1.15, full);
#ifdef GUN
	em += vec3(0.30, 0.48, 1.0) * pow(1.0 - clamp(abs(dot(normalize(NORMAL), VIEW)), 0.0, 1.0), 3.0) * rim * 0.5;
#endif
	// soft light from the sky above and the ground below, so nothing is ever pure black
	em += col * (1.0 - metal) * mix(vec3(0.16, 0.11, 0.08), vec3(0.26, 0.29, 0.4), 0.5 * normalize(w_nrm).y + 0.5) * (1.7 + 1.5 * day) / PI;
	// far away things melt into the night air (by day the finished picture gets a white haze instead)
	float ff = (1.0 - day) * far_fade * 0.96 * smoothstep(150.0, 560.0, -VERTEX.z);
	ALBEDO = col * (1.0 - ff);
	EMISSION = mix(em, vec3(0.0099, 0.0142, 0.0262), ff);
	ROUGHNESS = mix(rough, 0.14, wet * 0.9);
	METALLIC = metal;
	SPECULAR = shine;
}
