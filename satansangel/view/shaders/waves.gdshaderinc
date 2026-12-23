// Slow rolling waves for the pools of blood and acid: height, and how steep it is each way.
uniform float wave_amp = 0.03;
uniform float wave_speed = 0.4;
uniform vec3 light = vec3(0.067, 0.064, 0.076);
varying vec3 w;
vec3 wave(vec2 p, float time) {
	float t = time * wave_speed;
	vec4 k = vec4(0.53, 0.91, 1.37, 2.11);
	vec2 d0 = vec2(0.8, 0.6), d1 = vec2(-0.5, 0.86), d2 = vec2(0.96, -0.28), d3 = vec2(-0.7, -0.71);
	float a0 = dot(p, d0) * k.x + t * 0.9, a1 = dot(p, d1) * k.y - t * 1.1, a2 = dot(p, d2) * k.z + t * 1.4, a3 = dot(p, d3) * k.w - t * 1.7;
	vec4 a = vec4(1.0, 0.6, 0.35, 0.2) * wave_amp;
	return vec3(a.x * sin(a0) + a.y * sin(a1) + a.z * sin(a2) + a.w * sin(a3), a.x * k.x * cos(a0) * d0 + a.y * k.y * cos(a1) * d1 + a.z * k.z * cos(a2) * d2 + a.w * k.w * cos(a3) * d3);
}
void vertex() {
	w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	w.y += wave(w.xz, TIME).x;
	POSITION = PROJECTION_MATRIX * VIEW_MATRIX * vec4(w, 1.0);
}
