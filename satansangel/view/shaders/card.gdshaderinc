// Small pictures that always face you. Each one is a row of numbers: where it is, how big, and a colour + strength.
#include "common.gdshaderinc"
varying vec4 col;
void vertex() {
	vec4 v = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz, 1.0);
	vec2 s = vec2(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz));
	col = INSTANCE_CUSTOM;
	place(v, s, VERTEX.xy, PROJECTION_MATRIX, VIEWPORT_SIZE.y, TIME, col);
	POSITION = PROJECTION_MATRIX * v;
}
