import { CatmullRomCurve3, TubeGeometry, ShaderChunk, Shape, ExtrudeGeometry, InstancedBufferGeometry, Box3, BoxGeometry, OrthographicCamera, FramebufferTexture, WebGLRenderTarget, LatheGeometry, IcosahedronGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, ClampToEdgeWrapping, Color, ColorManagement, ConeGeometry, CylinderGeometry, DataTexture, DirectionalLight, DodecahedronGeometry, Euler, Float32BufferAttribute, FogExp2, Group, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, HemisphereLight, NearestFilter, NearestMipmapLinearFilter, Object3D, PerspectiveCamera, PlaneGeometry, PointLight, Points, PointsMaterial, Quaternion, RGBAFormat, RepeatWrapping, RingGeometry, SRGBColorSpace, Scene, ShaderLib, ShaderMaterial, SphereGeometry, SpotLight, Sprite, SpriteMaterial, TorusGeometry, UnsignedByteType, Vector2, Vector3, WebGLRenderer } from "three";
import { FOG_AMOUNT, GREYBOX_MODE, PS1_STYLE, PS1_SETTINGS, REALTIME_SHADOWS, SHADOW_EXTRA } from "./config.js";
import { hasDiscreteGpu } from "./game/settings.js";
// MOBILE (user-agent detect): cap pixel ratio on mobile; real-time shadows default off unless a discrete GPU is detected.
var IS_MOBILE = typeof navigator !== "undefined" && (
	/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Windows Phone/i.test(navigator.userAgent || "") ||
	(navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1)
);
var MOBILE_MAX_PIXEL_RATIO = 1.5;
var SHADOWS_ON = REALTIME_SHADOWS && hasDiscreteGpu();
// FAR FADE (Johnny: "graphic and lighting cutoff"): fog is off, so from high up (title camera, tower tops) you could
// see the floors of the whole joined world run out to a hard edge against the sky. Things beyond FAR_FADE_START
// now melt smoothly into the night air (the scene fog colour); nearby rooms are untouched. The far mountains opt out.
var FAR_FADE_START = 150, FAR_FADE_END = 560, FAR_FADE_MAX = .96;
ShaderChunk.fog_fragment = `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	fogFactor = max( fogFactor, ${FAR_FADE_MAX.toFixed(3)} * smoothstep( ${FAR_FADE_START.toFixed(1)}, ${FAR_FADE_END.toFixed(1)}, vFogDepth ) );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Level } from "./game/rng.js";
import { CELL_SIZE, ENEMY_SCALE, FLYERS, HARPOON_CFG, HIP_JOINT, PART_NAMES, PIVOT_Y } from "./game/constants.js";
import { findForestPassageMouths, computeTowerDoorwayCasing, computeHeavenRealmGate, shouldShowHeavenRealm, computeTowerExitGroundBounds } from "./game/portalGeom.js";
import { getSkeleton, groundedPivotY, localToWorld } from "./game/damage.js";
import { MAX_PARTICLES } from "./game/particles.js";
import { ENEMY_MESHES, ENEMY_MESH_Q } from "./enemyMeshes.js";
import { BLOOD_TEXTURES } from "./bloodTextures.js";

// ===== skybox =====
var SKY_MOON_DIR = new Vector3(-.34, .52, -.78).normalize();
/**
 * Night sky drawn per screen pixel on the graphics card (no stretched picture, so it stays sharp):
 * deep blue gradient with a faint glow at the horizon, pinpoint stars of many brightnesses and colours
 * that twinkle a little, a faint Milky Way band with dark dust lanes, a realistic moon (dark "seas",
 * craters, darker edge) with a soft halo, and thin clouds drifting past, lit silver near the moon.
 * Colours are written as normal screen colours and converted the same way as every other material.
 */
var SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
var SKY_FRAG = `
uniform float uTime;
uniform vec3 uMoonDir;
uniform float uDay;
uniform vec3 uSunDir;
varying vec3 vDir;

float h13(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = .5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

// one layer of stars: a few cells of the sky each hold one star at a random spot
vec3 starLayer(vec3 d, float scale, float density, float px, float bright) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float has = h13(cell + 17.0);
  if (has > density) return vec3(0.0);
  vec3 sp = normalize((cell + .2 + .6 * h33(cell)) / scale);
  float ang = length(d - sp);
  float mag = pow(h13(cell + 3.1), 5.0);                 // most stars faint, a few bright
  float r = max(px * .6, .0008);
  float core = exp(-ang * ang / (r * r));
  float tw = .8 + .2 * sin(uTime * (1.3 + 3.0 * h13(cell + 9.0)) + 40.0 * h13(cell));
  float t = h13(cell + 5.7);                              // star colour: blue-white, white, warm
  vec3 tint = t < .25 ? vec3(.72, .82, 1.0) : t < .8 ? vec3(1.0) : t < .93 ? vec3(1.0, .9, .74) : vec3(1.0, .76, .6);
  return tint * core * (.0035 + .55 * mag) * tw * bright;
}

void main() {
  vec3 d = normalize(vDir);
  float px = max(length(fwidth(d)), 1e-4);                // how much sky one screen pixel covers
  float up = d.y;
  float h = clamp(up, 0.0, 1.0);
  float moonDot = dot(d, uMoonDir);

  // sky gradient: deep navy overhead, softer blue haze near the horizon (same palette as before)
  float horizon = exp(-pow(max(up, 0.0) * 3.8, 1.3));
  vec3 col = mix(vec3(.030, .055, .125), vec3(.075, .125, .235), horizon);
  col = mix(col, vec3(.022, .040, .100), smoothstep(.35, 1.0, h));
  // moonlight scattering in the air around the moon
  float glow = pow(max(moonDot, 0.0), 8.0) * .35 + pow(max(moonDot, 0.0), 60.0) * .5 + pow(max(moonDot, 0.0), 600.0) * .9;
  col += vec3(.20, .27, .42) * glow;
  vec3 c = lin(col);

  // Milky Way: a faint dusty band across the sky
  vec3 bandN = normalize(vec3(.55, .35, .76));
  float bd = dot(d, bandN);
  float band = exp(-bd * bd / .028);
  float neb = fbm(d * 4.0 + 3.0);
  float dust = smoothstep(.45, .75, fbm(d * 9.0 + 11.0)) * exp(-bd * bd / .006);
  float mw = band * (.35 + .9 * neb) * (1.0 - .8 * dust);

  // stars fade near the horizon (thicker air) and in the moon's glare
  float vis = smoothstep(-.02, .25, up) * (1.0 - smoothstep(.75, .995, moonDot));
  vec3 stars = starLayer(d, 80.0, .022, px, 1.0) + starLayer(d, 150.0, .008 + .03 * band, px, .5) + starLayer(d, 260.0, .003 + .035 * band, px, .3);
  c += lin(vec3(.40, .42, .52)) * mw * .55 * vis + stars * vis * (1.0 + .6 * band);

  // thin clouds drifting slowly, silver where the moon lights them
  if (up > -.05) {
    vec2 cp = d.xz / (up + .18) * 1.3 + vec2(uTime * .006, uTime * .002);
    float cl = fbm(vec3(cp, 1.0)) * .7 + fbm(vec3(cp * 3.1, 4.0)) * .3;
    float dens = smoothstep(.52, .78, cl) * smoothstep(-.05, .08, up) * (1.0 - smoothstep(.45, .85, up));
    float lit = pow(max(moonDot, 0.0), 6.0);
    vec3 cloudCol = lin(vec3(.06, .08, .13)) + lin(vec3(.55, .62, .78)) * lit * (.4 + .6 * (1.0 - dens));
    c = mix(c, cloudCol, dens * .85);
  }

  // the moon: sharp disc, darker towards its edge, dark seas and bright craters, thin cloud may pass over it
  float R = .05;
  float ma = acos(clamp(moonDot, -1.0, 1.0));
  // soft halo around the moon (light scattering in the eye / air)
  c += lin(vec3(.55, .65, .85)) * .7 * exp(-max(ma - R, 0.0) / .02);
  if (ma < R) {
    vec3 mx = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
    vec3 my = cross(mx, uMoonDir);
    vec2 q = vec2(dot(d, mx), dot(d, my)) / R;            // -1..1 across the moon's face
    float rr = dot(q, q);
    float limb = pow(max(0.0, 1.0 - rr), .25);
    vec3 sp = vec3(q, sqrt(max(0.0, 1.0 - rr)));
    float seas = smoothstep(.48, .62, fbm(sp * 2.2 + 7.0));
    float crat = 0.0;
    for (int k = 0; k < 3; k++) {
      vec3 g = sp * (5.0 + float(k) * 6.0);
      vec3 cell = floor(g);
      vec3 cpos = cell + .5 + .3 * (h33(cell) - .5);
      float dc = length(g - cpos);
      float rad = .18 + .2 * h13(cell);
      crat += (smoothstep(rad, rad * .7, dc) * -.25 + smoothstep(rad * 1.25, rad, dc) * smoothstep(rad * .9, rad, dc) * .35) * step(.55, h13(cell + 2.0));
    }
    float rough = fbm(sp * 14.0) * .18;
    float albedo = clamp(.92 - .38 * seas + crat * .5 + rough - .09, .35, 1.1);
    vec3 moon = lin(vec3(.93, .92, .88)) * albedo * (.55 + .45 * limb) * .62;
    float edge = smoothstep(R, R - px * 1.5, ma);
    c = mix(c, moon, edge);
  }

  // below the horizon: dark (mountains and trees stand there)
  c *= mix(.35, 1.0, smoothstep(-.12, .0, up));
  // DAY (the Golden Clouds): bright blue sky, blazing sun straight overhead, white clouds, a sea of cloud below
  if (uDay > 0.001) {
    vec3 day = mix(lin(vec3(.80, .88, .98)), lin(vec3(.28, .50, .92)), smoothstep(-.02, .7, up));
    float sd = max(dot(d, uSunDir), 0.0);
    day += lin(vec3(1.0, .93, .75)) * (pow(sd, 900.0) * 6.0 + pow(sd, 60.0) * .6 + pow(sd, 6.0) * .18);
    vec2 cp = d.xz / (abs(up) + .25) * 1.1 + vec2(uTime * .01, uTime * .004);
    float cl = smoothstep(.5, .8, fbm(vec3(cp, 2.0)) * .7 + fbm(vec3(cp * 2.7, 6.0)) * .3);
    day = mix(day, lin(vec3(.97, .97, 1.0)) * (.85 + .3 * sd), cl * .75 * smoothstep(-.02, .1, up));
    day = mix(day, lin(vec3(.88, .9, .95)), smoothstep(.0, -.08, up));
    c = mix(c, day, uDay);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
var NightSkybox = class {
	constructor() {
		const geo = new SphereGeometry(680, 48, 32);
		this.uniforms = {
			uTime: SHARED_UNIFORMS.uTime,
			uMoonDir: { value: SKY_MOON_DIR.clone() },
			uDay: { value: 0 },
			uSunDir: { value: new Vector3(.12, .98, .16).normalize() }
		};
		const mat = new ShaderMaterial({
			vertexShader: SKY_VERT,
			fragmentShader: SKY_FRAG,
			uniforms: this.uniforms,
			side: 1,
			fog: false,
			depthWrite: false
		});
		mat.toneMapped = true;
		this.mesh = new Mesh(geo, mat);
		this.mesh.name = "night_skybox";
		this.mesh.renderOrder = -100;
		this.mesh.frustumCulled = false;
	}
	follow(x, y, z) {
		this.mesh.position.set(x, y, z);
	}
	dispose() {
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}
};


// ===== dynamicLights =====
// The ONLY lighting in the game: real-time point and spot lights, shaded per vertex (Gouraud, like the PS1).
// No ambient, sky, sun, environment map, shadow map or baked lighting.
// Warm vs cool: every fire light is warm orange (0xff6a1a); moonlight and ceiling-grate light are cool blue (0x7aa8ff).
// Green/teal flames (demon forest, crypts) keep their own colour.
var WARM_TORCH = [1, .416, .102];
var COOL_MOON = [.478, .659, 1];
function torchColorOf(t) {
	return t.color && t.color[1] > t.color[0] ? t.color : WARM_TORCH;
}
function torchFlicker(time, seed) {
	const t = time * 9 + seed;
	return .85 + .15 * Math.sin(t) + .08 * Math.sin(t * 2.7 + 1.3) + .05 * Math.sin(t * 5.1);
}
// Lighting is per PIXEL (MeshStandardMaterial): smooth falloff across big walls, no dark patches between vertices.

/** Every lit surface uses this: a per-pixel MeshStandardMaterial, always matte (roughness .9, metalness 0) so
* stone, wood and metal stay gritty instead of plastic or shiny. Old shiny settings passed in are ignored.
* (The name is kept from the old per-vertex version so every caller stays the same.) */
var VertexLitMaterial = class extends MeshStandardMaterial {
	constructor(params = {}) {
		const { roughness, metalness, envMapIntensity, roughnessMap, metalnessMap, bumpMap, bumpScale, normalMap, normalScale, envMap, shadowSide, flatShading, ...rest } = params;
		super({ ...rest, ...(shadowSide !== void 0 ? { shadowSide } : {}), roughness: .9, metalness: 0 });
	}
};
var POINT_POOL = 16;
var SPOT_POOL = 14;
var TORCH_RANGE = 36;
// REAL-TIME SHADOWS: the nearest braziers/lanterns (first SHADOW_POINTS point lights),
// the nearest wall torches/moon windows/grates (first SHADOW_SPOTS spot lights) and the outdoor moon/sun cast shadows.
var SHADOW_POINTS = 4;
var SHADOW_SPOTS = 6;
// the tower level is the heaviest: fewer of its lights are allowed to cast shadows so it can hold 60 fps
var TOWER_SHADOW_POINTS = 2;
var TOWER_SHADOW_SPOTS = 2;
var MOON_SHADOW_SIZE = 2048;
var MOON_SHADOW_HALF = 72;
// Fixed world-space moon/sun direction (aligned with SKY_MOON_DIR azimuth, lower elevation for longer static shadows)
var MOON_DIR = new Vector3(-5.2, 20, -11.9).normalize();
var MOON_RIGHT = new Vector3().crossVectors(new Vector3(0, 1, 0), MOON_DIR).normalize();
var MOON_UP = new Vector3().crossVectors(MOON_DIR, MOON_RIGHT).normalize();
function setupShadow(l, size, far, near = .5) {
	l.castShadow = true;
	l.shadow.mapSize.set(size, size);
	l.shadow.camera.near = near;
	l.shadow.camera.far = far; // used while the light has no cut-off distance (distance 0)
	l.shadow.camera.updateProjectionMatrix?.();
	l.shadow.bias = -.0003;
	l.shadow.normalBias = .025;
}
var VM_LAYER = 1;
var LightRig = class {
	constructor() {
		this.group = new Group();
		this.group.name = "lights";
		this.points = [];
		this.spots = [];
		for (let i = 0; i < POINT_POOL; i++) {
			const l = new PointLight(16777215, 0, TORCH_RANGE, 2);
			l.layers.enable(VM_LAYER);
			this.group.add(l);
			this.points.push(l);
		}
		for (let i = 0; i < SPOT_POOL; i++) {
			const l = new SpotLight(16777215, 0, TORCH_RANGE, 1.05, .6, 2);
			l.layers.enable(VM_LAYER);
			l.target = new Object3D();
			this.group.add(l, l.target);
			this.spots.push(l);
		}
		// the player's own lantern glow, so the area right around you is never pitch black
		this.lantern = new PointLight(new Color(1, .82, .62), 0, 24, 2);
		this.lantern.layers.enable(VM_LAYER);
		// subtle sky/ground fill: cool from above, warm from below, so no corner is ever pure black (Quake-style gloom)
		this.hemi = new HemisphereLight(new Color(.26, .29, .4), new Color(.16, .11, .08), 1);
		this.hemi.layers.enable(VM_LAYER);
		this.group.add(this.hemi);
		// moonlight / sunlight: parallel directional rays so outdoor shadows never rotate or slide as the player moves
		this.moon = new DirectionalLight(new Color(COOL_MOON[0], COOL_MOON[1], COOL_MOON[2]), 0);
		this.moon.layers.enable(VM_LAYER);
		this.moon.target = new Object3D();
		this.group.add(this.lantern, this.moon, this.moon.target);
		this.shadowsEnabled = false;
		this._shadowsConfigured = false;
		this.setShadowsEnabled(SHADOWS_ON);
		this.flashes = [];
		this.outdoor = 0;
		this.active = [];
		this.grates = [];
	}
	setShadowsEnabled(enabled) {
		const on = !!enabled;
		this.shadowsEnabled = on;
		if (on && !this._shadowsConfigured) {
			this._shadowsConfigured = true;
			// shadow reach: cover adjacent rooms and further chunks for braziers, torches, grates, and outdoor moon/sun
			for (let i = 0; i < SHADOW_POINTS; i++) setupShadow(this.points[i], 512, 28);
			for (let i = 0; i < SHADOW_SPOTS; i++) setupShadow(this.spots[i], 512, 36);
			this.moon.castShadow = true;
			this.moon.shadow.mapSize.set(MOON_SHADOW_SIZE, MOON_SHADOW_SIZE);
			const mc = this.moon.shadow.camera;
			mc.left = -MOON_SHADOW_HALF;
			mc.right = MOON_SHADOW_HALF;
			mc.top = MOON_SHADOW_HALF;
			mc.bottom = -MOON_SHADOW_HALF;
			mc.near = 1;
			mc.far = 240;
			mc.updateProjectionMatrix();
			this.moon.shadow.bias = -.0002;
			this.moon.shadow.normalBias = .035;
		}
		for (let i = 0; i < SHADOW_POINTS; i++) {
			const l = this.points[i];
			l.castShadow = on;
			if (on) {
				l.userData.shDark = true;
				l.shadow.autoUpdate = false;
				l.shadow.needsUpdate = true;
			}
		}
		for (let i = 0; i < SHADOW_SPOTS; i++) {
			const l = this.spots[i];
			l.castShadow = on;
			if (on) {
				l.userData.shDark = true;
				l.shadow.autoUpdate = false;
				l.shadow.needsUpdate = true;
			}
		}
		this.moon.castShadow = on;
		if (on) {
			this.moon.userData.shDark = true;
			this.moon.shadow.autoUpdate = false;
			this.moon.shadow.needsUpdate = true;
		}
		this._towerShadowOn = void 0;
	}
	/** Tower level only: let just TOWER_SHADOW_POINTS / TOWER_SHADOW_SPOTS lights cast shadows (all still light the room). */
	setTowerShadowMode(tower) {
		if (!this.shadowsEnabled) return;
		const np = tower ? TOWER_SHADOW_POINTS : SHADOW_POINTS;
		const ns = tower ? TOWER_SHADOW_SPOTS : SHADOW_SPOTS;
		for (let i = 0; i < SHADOW_POINTS; i++) {
			const want = i < np;
			if (this.points[i].castShadow !== want) this.points[i].castShadow = want;
		}
		for (let i = 0; i < SHADOW_SPOTS; i++) {
			const want = i < ns;
			if (this.spots[i].castShadow !== want) this.spots[i].castShadow = want;
		}
	}
	/** A short burst of light (gunshot, impact, spike eruption). */
	flash(x, y, z, r, g, b, intensity, range, dur) {
		this.flashes.push({ x, y, z, r, g, b, intensity, range, dur, t: 0 });
	}
	update(time, dt, player, level, projectiles) {
		const px = player.x, pz = player.z, py = player.eyeY ?? player.y + 1.86;
		this.active.length = 0;
		// ---- moving / temporary lights first: fireballs and flashes ----
		const dyn = [];
		for (const pr of projectiles) if (pr.kind === "fireorb") dyn.push({ x: pr.x, y: pr.y, z: pr.z, r: 1, g: .45, b: .12, i: 9 * torchFlicker(time * 2, pr.id), range: 8 });
		for (let k = this.flashes.length - 1; k >= 0; k--) {
			const f = this.flashes[k];
			f.t += dt;
			if (f.t >= f.dur) {
				this.flashes.splice(k, 1);
				continue;
			}
			const fade = 1 - f.t / f.dur;
			dyn.push({ x: f.x, y: f.y, z: f.z, r: f.r, g: f.g, b: f.b, i: f.intensity * fade * fade, range: f.range });
		}
		dyn.sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
		const dynCount = Math.min(dyn.length, 4);
		// ---- level torches: braziers are point lights, wall torches are spotlights ----
		const braz = [];
		const wall = [];
		// keep nearby shadow-casting lights stable when looking around (mild forward bias only)
		const fx = -Math.sin(player.yaw ?? 0), fz = -Math.cos(player.yaw ?? 0);
		const view = (x, z, d) => d * ((x - px) * fx + (z - pz) * fz > -2 ? 1 : 1.15);
		for (const t of level.torches) {
			const d0 = Math.hypot(t.x - px, t.z - pz) + (t.lantern ? Math.abs(t.y - py) * .6 : 0);
			if (d0 > 120) continue;
			(t.brazier || t.lantern ? braz : wall).push({ t, d: view(t.x, t.z, d0) });
		}
		if (level.towers && level.towers.length) {
			if (this._moonFor !== level) {
				this._moonFor = level;
				this._moon = level.towers.flatMap((T) => T.windows.map((w) => ({ x: T.cx + Math.cos(w.a) * (T.R - .3), y: (w.y0 + w.y1) / 2 - .35, z: T.cz + Math.sin(w.a) * (T.R - .3), nx: -Math.cos(w.a), nz: -Math.sin(w.a), color: COOL_MOON, intensity: 1, moon: true })));
			}
			// windows count as close when they are near in height too
			for (const t of this._moon) {
				const d = Math.hypot(t.x - px, t.z - pz) * .5 + Math.abs(t.y - py) * 1.4;
				if (d < 70) wall.push({ t, d });
			}
		}
		// ceiling grates: cool moonlight falling straight down (prioritized so moonlit rooms ahead look lit before entering)
		for (const g of this.grates) {
			const d = Math.hypot(g.x - px, g.z - pz) + Math.abs(g.y - py) * .5;
			if (d < 64) wall.push({ t: g, d: view(g.x, g.z, d) * .42 });
		}
		braz.sort((a, b) => a.d - b.d);
		wall.sort((a, b) => a.d - b.d);
		let pi = 0;
		// fade the farthest assigned torch out as it nears the edge of the pool, so lights never pop
		const fadeAt = (list, n, k) => {
			const cut = list[n] ? list[n].d : 1e9;
			return Math.max(0, Math.min(1, (cut - list[k].d) / 4));
		};
		// braziers/lanterns get the first point lights (the ones that cast shadows in the shadow build)
		const nb = Math.min(braz.length, POINT_POOL - dynCount);
		for (let k = 0; k < nb; k++) {
			const { t } = braz[k], l = this.points[pi++];
			const fl = torchFlicker(time, t.x * .37 + t.z * .71);
			const it = (t.lantern ? 34 : 46) * t.intensity * fl * fadeAt(braz, nb, k);
			const ly = t.lantern ? t.y : (t.baseY ?? t.y - 1.35) + 1.7;
			const tc = torchColorOf(t);
			l.position.set(t.x, ly, t.z);
			l.color.setRGB(tc[0], tc[1], tc[2]);
			l.intensity = it;
			l.distance = 0; // no cut-off: light fades out naturally with distance
			l.decay = 2;
			this.active.push({ x: t.x, y: ly, z: t.z, r: tc[0], g: tc[1], b: tc[2], i: it, range: TORCH_RANGE });
		}
		for (let k = 0; k < dynCount; k++) {
			const s = dyn[k], l = this.points[pi++];
			l.position.set(s.x, s.y, s.z);
			l.color.setRGB(s.r, s.g, s.b);
			l.intensity = s.i;
			l.distance = s.range;
			this.active.push(s);
		}
		for (; pi < POINT_POOL; pi++) this.points[pi].intensity = 0;
		const ns = Math.min(wall.length, SPOT_POOL);
		for (let k = 0; k < SPOT_POOL; k++) {
			const l = this.spots[k];
			if (k >= ns) {
				l.intensity = 0;
				continue;
			}
			const { t } = wall[k];
			if (t.grate) {
				// straight down from the grate, a slightly tilted cool-blue shaft
				const g = fadeAt(wall, ns, k) * 70;
				l.position.set(t.x, t.y, t.z);
				l.target.position.set(t.x + t.tx, t.y - 6, t.z + t.tz);
				l.angle = .42;
				l.penumbra = .7;
				l.distance = t.dist ?? 15;
				l.color.setRGB(COOL_MOON[0], COOL_MOON[1], COOL_MOON[2]);
				l.intensity = g;
				this.active.push({ x: t.x, y: t.y - 2, z: t.z, r: COOL_MOON[0], g: COOL_MOON[1], b: COOL_MOON[2], i: g * .35, range: 12 });
				continue;
			}
			const fl = t.moon ? 1 : torchFlicker(time, t.x * .37 + t.z * .71);
			// tower level: half the real-time light from its wall torches (moon windows keep their full light)
			const it = (t.moon ? 190 : 52) * t.intensity * fl * fadeAt(wall, ns, k) * (t.level === 3 ? .5 : 1);
			const sx = t.x + t.nx * .45, sy = t.y + .35, sz = t.z + t.nz * .45;
			l.position.set(sx, sy, sz);
			// moonlight falls in a narrower, longer beam angled down into the tower
			if (t.moon) l.target.position.set(sx + t.nx * 3, sy - 1.8, sz + t.nz * 3);
			else l.target.position.set(sx + t.nx * 1.6, sy - 2.6, sz + t.nz * 1.6);
			l.angle = t.moon ? .55 : 1.3;
			l.penumbra = t.moon ? .6 : 1;
			l.distance = 0;
			const tc = t.moon ? COOL_MOON : torchColorOf(t);
			l.color.setRGB(tc[0], tc[1], tc[2]);
			l.intensity = it;
			this.active.push({ x: sx, y: sy, z: sz, r: tc[0], g: tc[1], b: tc[2], i: it * .55, range: TORCH_RANGE });
		}
		// ---- the player's lantern and the moon ----
		// lifted 2.2 m above the eyes with a gentle (linear) falloff: with per-pixel light an eye-level lantern with
		// inverse-square falloff turned anything within ~1.5 m pure white (Johnny's video: glowing white ghouls)
		const roof = level && level.ceilAtForY ? level.ceilAtForY(px, pz, py) : py + 3;
		this.lantern.position.set(px, Math.max(py + .3, Math.min(py + 2.2, roof - .35)), pz);
		this.lantern.intensity = 2.6;
		this.lantern.distance = 0;
		this.lantern.decay = 1;
		this.hemi.intensity = 1.7 + 1.5 * (this.day || 0);
		this.active.push({ x: px, y: py + .15, z: pz, r: 1, g: .82, b: .62, i: 24, range: 26 });
		if (this._level !== level) this._moonBlend = undefined;
		this._level = level;
		const out = (level.isSkyOpenAt ? level.isSkyOpenAt(px, pz, py) : level.isOutdoorAt(px, pz)) ? 1 : 0;
		this.outdoor += (out - this.outdoor) * Math.min(1, dt * 3);
		// With real-time shadows enabled, ceilings & walls physically block the directional moonlight so outdoor
		// moonlit courtyards/terraces stay fully lit even while the player is indoors looking toward them.
		let moonVis = this.outdoor;
		if (this.shadowsEnabled && level && level.regions) {
			let nearOutdoor = out === 1;
			if (!nearOutdoor) {
				const cs = level.cell;
				for (const r of level.regions) {
					if (!r.outdoor) continue;
					const dx = Math.max(r.x * cs - px, 0, px - (r.x + r.w) * cs);
					const dz = Math.max(r.z * cs - pz, 0, pz - (r.z + r.h) * cs);
					if (dx * dx + dz * dz < 90 * 90) {
						nearOutdoor = true;
						break;
					}
				}
			}
			this._moonBlend = (this._moonBlend ?? (nearOutdoor ? 1 : 0)) + ((nearOutdoor ? 1 : 0) - (this._moonBlend ?? (nearOutdoor ? 1 : 0))) * Math.min(1, dt * 6);
			moonVis = Math.max(this.outdoor, this._moonBlend);
		} else this._moonBlend = this.outdoor;
		const day = this.day || 0;
		// Snap the directional shadow frustum to exact world-space texels so static shadows never shift or shimmer
		const texel = MOON_SHADOW_HALF * 2 / MOON_SHADOW_SIZE;
		const u = Math.round((px * MOON_RIGHT.x + py * MOON_RIGHT.y + pz * MOON_RIGHT.z) / texel) * texel;
		const v = Math.round((px * MOON_UP.x + py * MOON_UP.y + pz * MOON_UP.z) / texel) * texel;
		const w = Math.round((px * MOON_DIR.x + py * MOON_DIR.y + pz * MOON_DIR.z) / 4) * 4;
		const tx = MOON_RIGHT.x * u + MOON_UP.x * v + MOON_DIR.x * w;
		const ty = MOON_RIGHT.y * u + MOON_UP.y * v + MOON_DIR.y * w;
		const tz = MOON_RIGHT.z * u + MOON_UP.z * v + MOON_DIR.z * w;
		const moonDist = 90;
		this.moon.target.position.set(tx, ty, tz);
		this.moon.position.set(tx + MOON_DIR.x * moonDist, ty + MOON_DIR.y * moonDist, tz + MOON_DIR.z * moonDist);
		this.moon.target.updateMatrixWorld();
		// by day: a blazing warm-white sun overhead lighting everything
		this.moon.color.setRGB(COOL_MOON[0] + (1 - COOL_MOON[0]) * day, COOL_MOON[1] + (.96 - COOL_MOON[1]) * day, 1 - .12 * day);
		this.moon.intensity = (2.8 + day * 3) * moonVis;
		if (this.shadowsEnabled) {
			const tower = !!level && level.index === 3;
			if (this._towerShadowOn !== tower) {
				this._towerShadowOn = tower;
				this.setTowerShadowMode(tower);
			}
			this._scheduleShadows();
		}
	}
	/**
	 * Shadow builds: redrawing shadow maps is the expensive part (a lamp's shadow = 6 drawings of the room).
	 * - a light that is dark (moon indoors, unused pool light) keeps its old shadow and draws nothing;
	 * - a light that has jumped to another torch (or moon frustum stepped a texel) redraws at once;
	 * - otherwise each shadow light takes turns redrawing across 3 frames, keeping performance smooth.
	 */
	_scheduleShadows() {
		const f = this._shadowFrame = (this._shadowFrame || 0) + 1;
		const job = (l, k, alwaysMoves) => {
			if (!l.castShadow) return; // tower mode: these lights still illuminate, they just don't pay for shadows
			const sh = l.shadow;
			sh.autoUpdate = false;
			const u = l.userData;
			if (l.intensity <= .001) {
				u.shDark = true;
				return;
			}
			if (!u.shPos) {
				u.shPos = new Vector3(1e9, 0, 0);
				u.shTgt = new Vector3(1e9, 0, 0);
			}
			const tgt = l.target ? l.target.position : l.position;
			const jumped = !alwaysMoves && (u.shPos.distanceToSquared(l.position) > 1e-4 || u.shTgt.distanceToSquared(tgt) > 1e-4);
			if (alwaysMoves || u.shDark || jumped || (f + k) % 2 === 0) {
				sh.needsUpdate = true;
				u.shPos.copy(l.position);
				u.shTgt.copy(tgt);
			}
			u.shDark = false;
		};
		for (let i = 0; i < SHADOW_POINTS; i++) job(this.points[i], i, false);
		for (let i = 0; i < SHADOW_SPOTS; i++) job(this.spots[i], i + 1, false);
		job(this.moon, 0, true);
	}
	/**
	* What the live lights add up to at a point. Only for things that cannot take part in real lighting
	* themselves (particle sprites, the first-person weapon in its own scene).
	*/
	sample(x, y, z, nx, ny, nz, out = [0, 0, 0]) {
		let r = 0, g = 0, b = 0;
		for (const s of this.active) {
			const dx = s.x - x, dy = s.y - y, dz = s.z - z;
			const d = Math.hypot(dx, dy, dz) || .01;
			if (d > s.range) continue;
			const win = Math.max(0, 1 - Math.pow(d / s.range, 4));
			let k = s.i / Math.max(d * d, .01) * win * win / Math.PI;
			if (nx || ny || nz) k *= Math.max(0, (dx * nx + dy * ny + dz * nz) / d);
			r += s.r * k;
			g += s.g * k;
			b += s.b * k;
		}
		const sampleOut = this._level && this._level.isOutdoorAt ? ((this._level.isSkyOpenAt ? this._level.isSkyOpenAt(x, z, y) : this._level.isOutdoorAt(x, z)) ? 1 : 0) : this.outdoor;
		const m = this.moon.intensity * sampleOut / Math.PI;
		const mc = this.moon.color;
		const hs = this.hemi.color, hg = this.hemi.groundColor, hk = this.hemi.intensity / Math.PI;
		out[0] = Math.min(1.6, r + mc.r * m + (hs.r + hg.r) * .5 * hk);
		out[1] = Math.min(1.6, g + mc.g * m + (hs.g + hg.g) * .5 * hk);
		out[2] = Math.min(1.6, b + mc.b * m + (hs.b + hg.b) * .5 * hk);
		return out;
	}
};


// ===== textures =====
function hash2D(x, y, seed) {
	let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
	n = Math.imul(n ^ n >>> 13, 1274126177);
	return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function valueNoise(x, y, seed, px, py = px) {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const xf = x - xi;
	const yf = y - yi;
	const ux = xf * xf * (3 - 2 * xf);
	const uy = yf * yf * (3 - 2 * yf);
	const x0 = (xi % px + px) % px;
	const x1 = (x0 + 1) % px;
	const y0 = (yi % py + py) % py;
	const y1 = (y0 + 1) % py;
	const a = hash2D(x0, y0, seed);
	const b = hash2D(x1, y0, seed);
	const c = hash2D(x0, y1, seed);
	const d = hash2D(x1, y1, seed);
	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm$1(x, y, size, seed, freq = 4, octaves = 4) {
	let sum = 0;
	let amp = .5;
	let f = freq;
	let norm = 0;
	for (let i = 0; i < octaves; i++) {
		sum += amp * valueNoise(x / size * f, y / size * f, seed + i * 31, f);
		norm += amp;
		amp *= .5;
		f *= 2;
	}
	return sum / norm;
}
var clamp255 = (v) => v < 0 ? 0 : v > 255 ? 255 : v;
var smoothstep = (e0, e1, x) => {
	const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
	return t * t * (3 - 2 * t);
};
var scaleRgb = (c, k) => [
	c[0] * k,
	c[1] * k,
	c[2] * k
];
function makeCanvas(w, h, fn) {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	const img = ctx.createImageData(w, h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const c = fn(x, y);
		const idx = (y * w + x) * 4;
		img.data[idx] = clamp255(c[0]);
		img.data[idx + 1] = clamp255(c[1]);
		img.data[idx + 2] = clamp255(c[2]);
		img.data[idx + 3] = c[3] === void 0 ? 255 : c[3];
	}
	ctx.putImageData(img, 0, 0);
	return canvas;
}
function toTexture(canvas, { repeat = true, nearest = true, linear = false, worldBlood = false } = {}) {
	const tex = new CanvasTexture(canvas);
	// castle "blood" surfaces: the blood is painted on in the shader from world position (never repeats)
	if (worldBlood) tex.userData.worldBlood = true;
	tex.colorSpace = linear ? "" : SRGBColorSpace;
	if (repeat) {
		tex.wrapS = RepeatWrapping;
		tex.wrapT = RepeatWrapping;
	}
	tex.magFilter = nearest ? NearestFilter : LinearFilter;
	tex.minFilter = nearest ? NearestMipmapLinearFilter : LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	tex.anisotropy = 4;
	return tex;
}
function makeBrickCanvas(seed, opts) {
	return makeCanvas(128, 128, (x, y) => {
		const row = Math.floor(y / 32);
		const ux = (x + row % 2 * 32) % 128;
		const bx = ux % 64;
		const by = y % 32;
		const h = hash2D(Math.floor(ux / 64), row, seed);
		const n = fbm$1(x, y, 128, seed, 8, 3);
		let c;
		if (bx < 2 || by < 2) c = scaleRgb(opts.mortar, .6 + n * .7);
		else {
			const shade = .7 + h * .5 + (n - .5) * .55;
			const bevel = bx < 4 || by < 4 ? 1.14 : bx > 60 || by > 28 ? .78 : 1;
			c = scaleRgb(opts.brick, shade * bevel);
			if (hash2D(x, y, seed + 5) > .93) c = scaleRgb(c, .72);
			if (fbm$1(x + 40, y + 9, 128, seed + 3, 16, 2) > .74) c = scaleRgb(c, .6);
		}
		if (opts.moss && opts.mossC && fbm$1(x, y, 128, seed + 11, 6, 4) * (.4 + y / 128 * .8) > .58 - opts.moss * .2) c = [
			c[0] * .55 + opts.mossC[0] * .4,
			c[1] * .55 + opts.mossC[1] * .4,
			c[2] * .55 + opts.mossC[2] * .4
		];
		if (opts.blood) {
			const amt = smoothstep(.5, .72, valueNoise(x / 128 * 22, y / 128 * 3, seed + 21, 22, 3)) * (1 - .65 * (y / 128)) * opts.blood;
			c = [
				c[0] * (1 - amt) + 105 * amt,
				c[1] * (1 - amt) + 8 * amt,
				c[2] * (1 - amt) + 8 * amt
			];
		}
		return c;
	});
}
function makeFloorCanvas(seed, opts) {
	return makeCanvas(128, 128, (x, y) => {
		const row = Math.floor(y / 32);
		const ux = (x + row % 2 * 16) % 128;
		const bx = ux % 32;
		const by = y % 32;
		const h = hash2D(Math.floor(ux / 32), row, seed);
		const n = fbm$1(x, y, 128, seed, 8, 3);
		let c;
		if (bx < 2 || by < 2) c = scaleRgb(opts.mortar, .55 + n * .6);
		else {
			c = scaleRgb(opts.base, .65 + h * .5 + (n - .5) * .5);
			if (bx < 4 || by < 4) c = scaleRgb(c, 1.1);
			if (hash2D(x, y, seed + 7) > .95) c = scaleRgb(c, .7);
			if (Math.abs(fbm$1(x, y, 128, seed + 13, 6, 3) - .5) < .012) c = scaleRgb(c, .45);
		}
		if (opts.blood) {
			const amt = smoothstep(.55, .66, fbm$1(x, y, 128, seed + 31, 4, 4)) * opts.blood;
			c = [
				c[0] * (1 - amt) + 85 * amt,
				c[1] * (1 - amt) + 6 * amt,
				c[2] * (1 - amt) + 6 * amt
			];
		}
		return c;
	});
}
function makeWoodCanvas(seed, opts) {
	return makeCanvas(128, 128, (x, y) => {
		const plank = Math.floor(y / 16);
		const py = y % 16;
		const h = hash2D(plank, 1, seed);
		// integer-period noise frequencies so wood tiles seamlessly with no edge seams
		const grain = fbm$1(x, y * 2, 128, seed + plank, 2, 3);
		let c = scaleRgb(opts.base, .6 + h * .35 + (grain - .5) * .9);
		if (py < 1) c = scaleRgb(c, .35);
		const band = x % 64;
		if (band < 8) c = scaleRgb(c, .55 + (band < 2 ? 0 : .15));
		if (opts.blood) {
			const amt = smoothstep(.58, .7, fbm$1(x, y, 128, seed + 31, 4, 3)) * opts.blood;
			c = [
				c[0] * (1 - amt) + 80 * amt,
				c[1] * (1 - amt) + 8 * amt,
				c[2] * (1 - amt) + 8 * amt
			];
		}
		return c;
	});
}
function makeBarkCanvas(seed, base) {
	return makeCanvas(128, 128, (x, y) => {
		// tall vertical ridges of bark with dark cracks (integer periods wrap cleanly around trunks)
		const ridge = valueNoise(x / 128 * 8, y / 128 * 2, seed, 8, 2) * .6 + valueNoise(x / 128 * 16, y / 128 * 4, seed + 31, 16, 4) * .4;
		const crack = valueNoise(x / 128 * 12, y / 128 * 2, seed + 5, 12, 2) * .65 + valueNoise(x / 128 * 24, y / 128 * 4, seed + 36, 24, 4) * .35;
		let c = scaleRgb(base, .5 + ridge * .9);
		if (crack > .62) c = scaleRgb(c, .42);
		if (hash2D(x, y, seed + 3) > .96) c = scaleRgb(c, .75);
		return c;
	});
}
/**
 * Realistic forest floor (512 px = 3.2 m, so a leaf is 10-20 px): dark soil with moss patches, then
 * layers of fallen leaves (old dark wet ones underneath, fresher browns/rusts/ochres on top, each with a
 * shadow, centre vein and stem), twigs with little side shoots, pine needles and pebbles.
 * Everything is drawn wrapped around the edges so the texture tiles without seams.
 */
function makeForestFloorCanvas(seed) {
	const W = 512;
	const soil = makeCanvas(W, W, (x, y) => {
		const n = fbm$1(x / 4, y / 4, 128, seed, 5, 5);
		const fine = hash2D(x, y, seed + 3);
		let c = scaleRgb([46, 34, 22], .55 + n * .8 + (fine - .5) * .18);
		const moss = fbm$1(x / 4 + 40, y / 4 + 9, 128, seed + 8, 3, 4);
		if (moss > .6) {
			const m = Math.min(1, (moss - .6) * 6);
			c = [c[0] * (1 - m * .5) + 26 * m, c[1] * (1 - m * .4) + 52 * m * (.8 + fine * .4), c[2] * (1 - m * .5) + 18 * m];
		}
		return c;
	});
	const canvas = document.createElement("canvas");
	canvas.width = W;
	canvas.height = W;
	const g = canvas.getContext("2d");
	g.drawImage(soil, 0, 0);
	let st = (seed * 2654435761 >>> 0) || 1;
	const rnd = () => {
		st ^= st << 13;
		st ^= st >>> 17;
		st ^= st << 5;
		return (st >>> 0) / 4294967296;
	};
	const pick = (a) => a[Math.floor(rnd() * a.length)];
	// draw something 9 times (wrapped copies) so it continues across the tile edges
	const wrap = (x, y, fn) => {
		for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) {
			const px = x + ox, py = y + oy;
			if (px < -60 || px > W + 60 || py < -60 || py > W + 60) continue;
			fn(px, py);
		}
	};
	const rgb = (c, k = 1, a = 1) => `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;
	const leafPath = (len, wid, kind) => {
		g.beginPath();
		g.moveTo(-len / 2, 0);
		if (kind === 0) {
			// pointed oval (beech / birch)
			g.quadraticCurveTo(0, -wid, len / 2, 0);
			g.quadraticCurveTo(0, wid, -len / 2, 0);
		} else if (kind === 1) {
			// wavy lobed edge (oak)
			const n = 4;
			for (let i = 1; i <= n; i++) g.quadraticCurveTo(-len / 2 + (i - .5) * len / n, -wid * (i % 2 ? 1.25 : .7), -len / 2 + i * len / n, -wid * .55 * Math.sin(i / n * Math.PI));
			for (let i = n - 1; i >= 0; i--) g.quadraticCurveTo(-len / 2 + (i + .5) * len / n, wid * (i % 2 ? .7 : 1.25), -len / 2 + i * len / n, wid * .55 * Math.sin(i / n * Math.PI));
		} else {
			// broad, rounded (maple-ish without points)
			g.bezierCurveTo(-len * .3, -wid * 1.4, len * .35, -wid * 1.2, len / 2, 0);
			g.bezierCurveTo(len * .35, wid * 1.2, -len * .3, wid * 1.4, -len / 2, 0);
		}
		g.closePath();
	};
	const old = [[38, 27, 17], [44, 31, 18], [33, 25, 17], [52, 38, 22]];
	const fresh = [[82, 56, 30], [96, 60, 30], [104, 74, 38], [76, 46, 26], [112, 86, 46], [66, 50, 30], [90, 68, 38], [64, 60, 34], [104, 58, 30]];
	const leaf = (x, y, layerFresh) => {
		const kind = rnd() < .45 ? 0 : rnd() < .6 ? 1 : 2;
		const len = 10 + rnd() * 14;
		const wid = len * (kind === 2 ? .38 : .28 + rnd() * .1);
		const rot = rnd() * Math.PI * 2;
		const col = layerFresh ? pick(fresh) : pick(old);
		const shade = .68 + rnd() * .4;
		const curl = rnd() < .3;
		wrap(x, y, (px, py) => {
			g.save();
			g.translate(px, py);
			g.rotate(rot);
			// shadow underneath
			g.save();
			g.translate(1.6, 1.8);
			leafPath(len, wid, kind);
			g.fillStyle = "rgba(10,7,4,0.45)";
			g.fill();
			g.restore();
			leafPath(len, wid, kind);
			const gr = g.createLinearGradient(0, -wid, 0, wid);
			gr.addColorStop(0, rgb(col, shade * (curl ? 1.25 : 1.1)));
			gr.addColorStop(1, rgb(col, shade * (curl ? .6 : .85)));
			g.fillStyle = gr;
			g.fill();
			g.strokeStyle = rgb(col, shade * .55, .6);
			g.lineWidth = .7;
			g.stroke();
			// centre vein + a few side veins + stem
			g.strokeStyle = rgb(col, shade * 1.35, .55);
			g.lineWidth = .8;
			g.beginPath();
			g.moveTo(-len / 2, 0);
			g.lineTo(len / 2 * .9, 0);
			for (let i = 1; i < 4; i++) {
				const vx = -len / 2 + i * len / 4;
				g.moveTo(vx, 0);
				g.lineTo(vx + len * .1, -wid * .55);
				g.moveTo(vx, 0);
				g.lineTo(vx + len * .1, wid * .55);
			}
			g.stroke();
			g.strokeStyle = rgb([60, 40, 22], shade);
			g.lineWidth = 1.1;
			g.beginPath();
			g.moveTo(-len / 2, 0);
			g.lineTo(-len / 2 - 3 - rnd() * 2, (rnd() - .5) * 2);
			g.stroke();
			g.restore();
		});
	};
	const twig = (x, y, big) => {
		const segs = 4 + Math.floor(rnd() * 5);
		const step = big ? 12 + rnd() * 8 : 5 + rnd() * 5;
		let a = rnd() * Math.PI * 2;
		const pts = [[0, 0]];
		for (let i = 0; i < segs; i++) {
			a += (rnd() - .5) * .5;
			const [lx, ly] = pts[pts.length - 1];
			pts.push([lx + Math.cos(a) * step, ly + Math.sin(a) * step]);
		}
		const w0 = big ? 3 + rnd() * 2.5 : 1.1 + rnd() * .9;
		const bark = pick([[64, 50, 38], [74, 60, 46], [56, 44, 34], [86, 72, 56]]);
		const shoots = [];
		for (let i = 1; i < pts.length - 1; i++) if (rnd() < .45) shoots.push([i, (rnd() < .5 ? -1 : 1) * (.5 + rnd() * .5), 3 + rnd() * step * .8]);
		wrap(x, y, (px, py) => {
			const line = (off, color, wk) => {
				g.strokeStyle = color;
				g.lineCap = "round";
				for (let i = 0; i < pts.length - 1; i++) {
					g.lineWidth = Math.max(.6, w0 * (1 - i / pts.length * .6) * wk);
					g.beginPath();
					g.moveTo(px + pts[i][0] + off, py + pts[i][1] + off);
					g.lineTo(px + pts[i + 1][0] + off, py + pts[i + 1][1] + off);
					g.stroke();
				}
				for (const [i, side, l] of shoots) {
					const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
					const dir = Math.atan2(by - ay, bx - ax) + side;
					g.lineWidth = Math.max(.5, w0 * .45 * wk);
					g.beginPath();
					g.moveTo(px + ax + off, py + ay + off);
					g.lineTo(px + ax + Math.cos(dir) * l + off, py + ay + Math.sin(dir) * l + off);
					g.stroke();
				}
			};
			line(1.8, "rgba(8,6,4,0.55)", 1.3);
			line(0, rgb(bark), 1);
			line(-w0 * .25, rgb(bark, 1.45, .5), .35);
		});
	};
	const pebble = (x, y) => {
		const r = 1.5 + rnd() * 3.5;
		const c = pick([[78, 76, 70], [92, 88, 80], [64, 62, 58]]);
		const sx = 1 + rnd() * .5;
		wrap(x, y, (px, py) => {
			g.fillStyle = "rgba(8,6,4,0.5)";
			g.beginPath();
			g.ellipse(px + 1.2, py + 1.4, r * sx, r, 0, 0, Math.PI * 2);
			g.fill();
			const gr = g.createRadialGradient(px - r * .3, py - r * .3, 0, px, py, r * 1.2);
			gr.addColorStop(0, rgb(c, 1.35));
			gr.addColorStop(1, rgb(c, .7));
			g.fillStyle = gr;
			g.beginPath();
			g.ellipse(px, py, r * sx, r, 0, 0, Math.PI * 2);
			g.fill();
		});
	};
	const needle = (x, y) => {
		const a = rnd() * Math.PI * 2, l = 5 + rnd() * 6;
		wrap(x, y, (px, py) => {
			g.strokeStyle = rgb(pick([[110, 74, 34], [90, 60, 30], [70, 52, 30]]));
			g.lineWidth = .7;
			g.beginPath();
			g.moveTo(px, py);
			g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
			g.stroke();
		});
	};
	// bare soil shows through in clearings of the litter
	const bare = (x, y) => fbm$1(x / 4 + 70, y / 4 + 30, 128, seed + 21, 3, 3) > .62;
	for (let i = 0; i < 1500; i++) {
		const x = rnd() * W, y = rnd() * W;
		if (!bare(x, y) || rnd() < .15) leaf(x, y, false);
	}
	for (let i = 0; i < 26; i++) twig(rnd() * W, rnd() * W, false);
	for (let i = 0; i < 1100; i++) {
		const x = rnd() * W, y = rnd() * W;
		if (!bare(x, y) || rnd() < .1) leaf(x, y, true);
	}
	for (let i = 0; i < 160; i++) needle(rnd() * W, rnd() * W);
	for (let i = 0; i < 18; i++) twig(rnd() * W, rnd() * W, false);
	for (let i = 0; i < 4; i++) twig(rnd() * W, rnd() * W, true);
	for (let i = 0; i < 40; i++) pebble(rnd() * W, rnd() * W);
	for (let i = 0; i < 260; i++) {
		const x = rnd() * W, y = rnd() * W;
		if (!bare(x, y)) leaf(x, y, true);
	}
	return canvas;
}
/** Soft cloud surface: white with gentle blue-grey shading. */
function makeCloudCanvas(seed) {
	return makeCanvas(128, 128, (x, y) => {
		const n = fbm$1(x, y, 128, seed, 4, 4), m = fbm$1(x + 31, y + 17, 128, seed + 5, 8, 3);
		const v = .78 + n * .2 + (m - .5) * .08;
		return [228 * v, 232 * v, 246 * v];
	});
}
/** Polished heavenly gold: big tiles (floor) or engraved panels (walls). */
function makeGoldCanvas(seed, panels) {
	return makeCanvas(128, 128, (x, y) => {
		const n = fbm$1(x, y, 128, seed, 5, 4);
		let v = .78 + n * .3;
		const t = panels ? 64 : 32, gx = x % t, gy = y % t;
		if (gx < 2 || gy < 2) v *= .55;
		else if (gx < 4 || gy < 4) v *= 1.25;
		if (panels && (Math.abs(gx - t / 2) < 1 || Math.abs(gy - t / 2) < 1) && (gx > 10 && gx < t - 10 || gy > 10 && gy < t - 10)) v *= .8;
		return [236 * v, 180 * v, 72 * v];
	});
}
/** Hell rock: black basalt with glowing orange cracks (the cracks glow through the material's emissive term). */
function makeHellRockCanvas(seed, crackAmt) {
	return makeCanvas(128, 128, (x, y) => {
		const n = fbm$1(x, y, 128, seed, 5, 4), v = fbm$1(x, y, 128, seed + 3, 2, 3);
		// only a few cracks: integer period wraps seamlessly across tile edges
		const mask = fbm$1(x + 40, y + 9, 128, seed + 5, 2, 2) > .58;
		const crack = mask && Math.abs(v - .5) < .012 * crackAmt;
		if (crack) return [235, 64 + n * 40, 12];
		const near = mask && Math.abs(v - .5) < .035 * crackAmt;
		const c = scaleRgb([92, 70, 62], .55 + n * .75);
		return near ? [c[0] + 26, c[1] + 4, c[2]] : c;
	});
}
/** Lava: bright molten orange with darker crusted rafts. */
function makeLavaCanvas(seed) {
	return makeCanvas(128, 128, (x, y) => {
		const n = fbm$1(x, y, 128, seed, 4, 4), c = fbm$1(x, y, 128, seed + 7, 8, 3);
		const crust = c > .62 ? Math.min(1, (c - .62) * 5) : 0;
		const hot = [255, 80 + n * 90, 10 + n * 25];
		return [hot[0] * (1 - crust * .8) + 40 * crust, hot[1] * (1 - crust * .85) + 18 * crust, hot[2] * (1 - crust) + 10 * crust];
	});
}
/** The flesh door: patches of human skin of different shades sewn together with dark thread. */
function makeFleshDoorCanvas(seed) {
	return makeCanvas(128, 192, (x, y) => {
		const cell = Math.floor(x / 32 + Math.floor(y / 40) * .5), row = Math.floor(y / 40);
		const h = hash2D(cell, row, seed);
		const base = [[214, 160, 136], [190, 132, 112], [226, 178, 150], [170, 112, 96]][Math.floor(h * 4)];
		let c = scaleRgb(base, .78 + fbm$1(x, y, 128, seed + 2, 6, 3) * .35);
		const sx = (x + Math.floor(y / 40) * 16) % 32, sy = y % 40;
		const seamX = sx < 2 || sx > 30, seamY = sy < 2 || sy > 38;
		if (seamX || seamY) {
			c = scaleRgb(c, .55);
			const along = seamX ? y : x;
			if (along % 6 < 2) c = [40, 20, 18];
		}
		if (fbm$1(x, y, 128, seed + 9, 3, 3) > .68) c = [c[0] * .8, c[1] * .45, c[2] * .45];
		return c;
	});
}
function makeCanopyCanvas(seed) {
	return makeCanvas(128, 128, (x, y) => {
		const n = fbm$1(x, y, 128, seed, 5, 4);
		let c = scaleRgb([22, 54, 30], .45 + n * 1.0);
		if (hash2D(Math.floor(x / 4), Math.floor(y / 4), seed + 2) > .86) c = scaleRgb(c, 1.5);
		if (fbm$1(x, y, 128, seed + 11, 3, 3) > .66) c = scaleRgb(c, .35);
		return c;
	});
}
function makeDoorCanvas() {
	return makeCanvas(128, 192, (x, y) => {
		const plank = Math.floor(x / 16);
		const px = x % 16;
		const h = hash2D(plank, 0, 91);
		const grain = fbm$1(x * 2.4, y * .4, 128, 5 + plank, 4, 3);
		let c = scaleRgb([
			78,
			52,
			30
		], .6 + h * .35 + (grain - .5) * .9);
		if (px < 1 || px > 14) c = scaleRgb(c, .4);
		for (const barY of [
			26,
			96,
			166
		]) if (Math.abs(y - barY) < 8) {
			c = scaleRgb([
				58,
				58,
				64
			], .8 + hash2D(x, y, 3) * .3);
			if (Math.abs(y - barY) > 6) c = scaleRgb(c, .6);
			if (px === 8 && (y - barY) % 3 === 0 && Math.abs(y - barY) < 3) c = [
				150,
				150,
				160
			];
			if (x % 16 === 8 && Math.abs(y - barY) === 3) c = [
				150,
				150,
				160
			];
		}
		if (fbm$1(x, y, 128, 77, 4, 3) > .62 && y > 60) c = [
			c[0] * .5 + 60,
			c[1] * .4,
			c[2] * .4
		];
		return c;
	});
}
function makeBannerCanvas() {
	return makeCanvas(64, 128, (x, y) => {
		let c = scaleRgb([
			122,
			18,
			20
		], .7 + fbm$1(x * 2, y * 2, 128, 6, 4, 3) * .5);
		c = scaleRgb(c, (x + y) % 3 === 0 ? .92 : 1);
		if (x < 3 || x > 60 || y < 3) c = [
			150,
			120,
			40
		];
		const cx = 32;
		const dx = Math.abs(x - cx);
		if (dx < 3 && y > 20 && y < 100) c = [
			24,
			14,
			14
		];
		if (Math.abs(y - 48) < 3 && dx < 18) c = [
			24,
			14,
			14
		];
		if (Math.hypot(x - cx, y - 30) < 9) c = [
			26,
			14,
			14
		];
		if (y > 112) {
			if (y > 112 + hash2D(Math.floor(x / 4), 0, 4) * 14) return [
				0,
				0,
				0,
				0
			];
		}
		return [...c, 255];
	});
}
function makeSkinCanvas(seed, opts) {
	return makeCanvas(64, 64, (x, y) => {
		const n = fbm$1(x, y, 64, seed, 4, 4);
		let c = scaleRgb(opts.base, .65 + n * .7);
		if (fbm$1(x + 11, y + 5, 64, seed + 4, 4, 3) > .62) c = [
			c[0] * .8 + opts.blotch[0] * .25,
			c[1] * .8 + opts.blotch[1] * .25,
			c[2] * .8 + opts.blotch[2] * .25
		];
		if (Math.abs(fbm$1(x, y, 64, seed + 8, 4, 3) - .5) < opts.vein) c = [...opts.veinC];
		if (opts.scales) {
			const sx = (x + Math.floor(y / 6) % 2 * 3) % 6;
			const sy = y % 6;
			if (sx === 0 || sy === 0) c = scaleRgb(c, .7);
		}
		if (opts.lava && Math.abs(fbm$1(x, y, 64, seed + 21, 2, 3) - .5) < .02) c = [
			255,
			110 + hash2D(x, y, 2) * 70,
			20
		];
		if (hash2D(x, y, seed + 2) > .97) c = scaleRgb(c, .7);
		return c;
	});
}
function makeClothCanvas(seed, base, dirt = .2, checker = true) {
	return makeCanvas(64, 64, (x, y) => {
		const n = fbm$1(x, y, 64, seed, 4, 3);
		const weave = checker ? (x % 2 === 0 !== (y % 2 === 0) ? 1 : .86) : (.93 + .07 * Math.sin(x * .6) * Math.cos(y * .6));
		let c = scaleRgb(base, (.6 + n * .8) * weave);
		if (fbm$1(x, y, 64, seed + 7, 5, 3) > .7) c = scaleRgb(c, .25);
		if (fbm$1(x, y, 64, seed + 12, 3, 3) > .72 - dirt * .3) c = [
			c[0] * .7 + 38,
			c[1] * .45,
			c[2] * .4
		];
		return c;
	});
}
/** owl plumage: rows of overlapping scalloped feathers (dark tip edge, lighter centre shaft, fine streaks); no stains */
function makeFeatherCanvas(seed, base) {
	return makeCanvas(64, 64, (x, y) => {
		const row = Math.floor(y / 8);
		const u = (x + (row % 2) * 4) % 8, v = y % 8;
		const d = Math.hypot(u - 3.5, (v - 7.5) * .95) / 4.6; // distance from the rounded tip of this feather
		const n = fbm$1(x, y, 64, seed, 4, 3);
		let k = .62 + n * .55 + (1 - v / 8) * .12;
		if (d > .82 && d < 1.02) k *= .55; // dark rim along each feather tip
		if (Math.abs(u - 3.5) < .6 && v < 6) k *= 1.12; // pale shaft
		if (fbm$1(x, y, 64, seed + 7, 6, 3) > .66 && v % 4 === 1) k *= .6; // fine barring
		return scaleRgb(base, k);
	});
}
// clean = no bright rivet dots or white sparkle pixels (Johnny: they showed as white specks on the shotgun, sword guard and knight armour)
function makeMetalCanvas(seed, base, clean = false) {
	return makeCanvas(64, 64, (x, y) => {
		let c = scaleRgb(base, .6 + fbm$1(x, y, 64, seed, 4, 3) * .7);
		const rust = fbm$1(x, y, 64, seed + 5, 4, 4);
		if (rust > .58) c = [
			c[0] * .55 + 90 * (rust - .5),
			c[1] * .5 + 40 * (rust - .5),
			c[2] * .4 + 10
		];
		if (y % 21 === 0 || x % 21 === 0) c = scaleRgb(c, .6);
		if (clean) return c;
		if (x % 21 === 3 && y % 21 === 3) c = [
			170,
			170,
			180
		];
		if (hash2D(x * 3, y, seed + 9) > .985) c = [
			190,
			190,
			200
		];
		return c;
	});
}
function makeBoneCanvas(seed) {
	return makeCanvas(32, 32, (x, y) => {
		return scaleRgb([
			200,
			190,
			160
		], .6 + fbm$1(x * .4, y * 2, 32, seed, 4, 3) * .6);
	});
}
function makeSolidCanvas(r, g, b) {
	return makeCanvas(4, 4, () => [
		r,
		g,
		b
	]);
}
function makeGoreMaskCanvas() {
	return makeCanvas(64, 64, (x, y) => {
		const a = fbm$1(x, y, 64, 1234, 4, 4);
		const b = fbm$1(x + 17, y + 3, 64, 98, 8, 2);
		const v = Math.min(1, Math.max(0, a * .8 + b * .35)) * 255;
		return [
			v,
			v,
			v
		];
	});
}
function makeRadialCanvas(size, stops) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = size;
	const ctx = canvas.getContext("2d");
	const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
	for (const [stop, color] of stops) grad.addColorStop(stop, color);
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, size, size);
	return canvas;
}
function makeFlameCanvas() {
	const canvas = document.createElement("canvas");
	canvas.width = 64;
	canvas.height = 64;
	const ctx = canvas.getContext("2d");
	ctx.translate(32, 57.6);
	const grad = ctx.createRadialGradient(0, -16, 2, 0, -16, 26.88);
	grad.addColorStop(0, "rgba(255,250,200,1)");
	grad.addColorStop(.3, "rgba(255,190,60,0.95)");
	grad.addColorStop(.7, "rgba(230,70,10,0.6)");
	grad.addColorStop(1, "rgba(120,10,0,0)");
	ctx.fillStyle = grad;
	ctx.beginPath();
	ctx.moveTo(0, -54.4);
	ctx.bezierCurveTo(22.4, -32, 20.48, -6.4, 0, 0);
	ctx.bezierCurveTo(-20.48, -6.4, -22.4, -32, 0, -54.4);
	ctx.fill();
	return canvas;
}
/** A texture from one of the Blender-rendered blood images (src/bloodTextures.js). The image decodes a moment
* later, so the texture starts blank and fills in. */
function bloodTexture(name) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 256;
	const tex = toTexture(canvas, { repeat: false, nearest: false });
	const img = new Image();
	img.onload = () => {
		canvas.getContext("2d").drawImage(img, 0, 0, 256, 256);
		tex.needsUpdate = true;
	};
	img.src = BLOOD_TEXTURES[name];
	return tex;
}
function makeBulletHoleCanvas() {
	const canvas = document.createElement("canvas");
	canvas.width = 16;
	canvas.height = 16;
	const ctx = canvas.getContext("2d");
	const grad = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
	grad.addColorStop(0, "rgba(0,0,0,0.95)");
	grad.addColorStop(.45, "rgba(10,8,6,0.8)");
	grad.addColorStop(1, "rgba(10,8,6,0)");
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, 16, 16);
	return canvas;
}
function makeFootprintCanvas() {
	const canvas = document.createElement("canvas");
	canvas.width = 64;
	canvas.height = 128;
	const ctx = canvas.getContext("2d");
	const paintSole = (fill) => {
		ctx.fillStyle = fill;
		ctx.beginPath();
		ctx.moveTo(19, 64);
		ctx.bezierCurveTo(14, 46, 14, 24, 24, 12);
		ctx.bezierCurveTo(30, 6, 40, 7, 45, 16);
		ctx.bezierCurveTo(51, 28, 49, 48, 44, 64);
		ctx.bezierCurveTo(40, 70, 24, 70, 19, 64);
		ctx.closePath();
		ctx.fill();
		ctx.beginPath();
		ctx.moveTo(20, 82);
		ctx.bezierCurveTo(22, 77, 42, 77, 44, 82);
		ctx.bezierCurveTo(47, 94, 46, 108, 40, 116);
		ctx.bezierCurveTo(35, 121, 27, 121, 22, 115);
		ctx.bezierCurveTo(17, 107, 17, 93, 20, 82);
		ctx.closePath();
		ctx.fill();
	};
	ctx.save();
	ctx.filter = "blur(2px)";
	paintSole("rgba(96, 4, 4, 0.45)");
	ctx.restore();
	const grad = ctx.createLinearGradient(0, 8, 0, 122);
	grad.addColorStop(0, "rgba(92, 3, 3, 0.94)");
	grad.addColorStop(.45, "rgba(118, 6, 5, 0.96)");
	grad.addColorStop(.75, "rgba(84, 3, 3, 0.92)");
	grad.addColorStop(1, "rgba(66, 2, 2, 0.9)");
	paintSole(grad);
	ctx.globalCompositeOperation = "destination-out";
	ctx.strokeStyle = "rgba(0,0,0,0.42)";
	ctx.lineWidth = 2.4;
	for (const gy of [
		25,
		36,
		48,
		93,
		104
	]) {
		ctx.beginPath();
		ctx.moveTo(14, gy);
		ctx.lineTo(50, gy + 1.5);
		ctx.stroke();
	}
	ctx.globalCompositeOperation = "source-over";
	for (const [dx, dy, r] of [
		[
			13,
			32,
			2.2
		],
		[
			52,
			42,
			1.8
		],
		[
			49,
			108,
			2
		],
		[
			15,
			98,
			1.6
		],
		[
			32,
			74,
			2.4
		]
	]) {
		ctx.fillStyle = "rgba(108, 5, 4, 0.72)";
		ctx.beginPath();
		ctx.arc(dx, dy, r, 0, Math.PI * 2);
		ctx.fill();
	}
	return canvas;
}
var cachedAtlas = null;
// --- Greybox swatches: in GREYBOX_MODE no canvas textures are drawn. Each texture name becomes a 1x1 flat colour. ---
var GREY_SWATCHES = {
	wall_stone: 0x8d877c,
	wall_crypt: 0x66786a,
	wall_blood: 0x8a5a55,
	wall_courtyard: 0x6f7c92,
	floor_stone: 0x6c655a,
	floor_crypt: 0x56625a,
	floor_blood: 0x634f4a,
	wall_forest: 0x6a4e34,
	floor_forest: 0x4a4a2c,
	floor_cloud: 0xe8ecf6,
	floor_hell: 0x3a2c28,
	wall_hell: 0x3a2c28,
	ceil_hell: 0x2a201e,
	floor_rock: 0x3a2c28,
	wall_rock: 0x3a2c28,
	lava: 0xff7a1a,
	flesh_door: 0xc89078,
	wall_cloud: 0xe8ecf6,
	ceil_cloud: 0xe8ecf6,
	floor_gold: 0xd8a848,
	wall_gold: 0xd8a848,
	ceil_gold: 0xd8a848,
	ceil_forest: 0x2c5a34,
	wall_wood: 0x8a6038,
	floor_wood: 0x9a6c40,
	ceil_wood: 0x6a4a2c,
	wood: 0x6c4a2d,
	iron: 0x4a4f58,
	door: 0x5c4126,
	banner: 0x8c1c1c,
	knight_metal: 0x777f8a,
	knight_cloth: 0x606a75,
	carpet_cloth: 0x7a1c1c
};
var GREY_INVISIBLE = new Set(["glow", "flash", "flame", "hole", "footprint", "bloodPool"]);
function greySwatchColor(key) {
	if (GREY_SWATCHES[key] !== void 0) return GREY_SWATCHES[key];
	if (typeof key === "string" && key.startsWith("wall")) return 0x8d877c;
	if (typeof key === "string" && key.startsWith("floor")) return 0x6c655a;
	return 0x8b8b8b;
}
function makeGreyAtlas() {
	const cache = /* @__PURE__ */ new Map();
	return new Proxy({}, { get(_, key) {
		if (typeof key !== "string") return void 0;
		let tex = cache.get(key);
		if (!tex) {
			const c = new Color(greySwatchColor(key));
			const invisible = GREY_INVISIBLE.has(key);
			tex = new DataTexture(new Uint8Array([
				255,
				255,
				255,
				invisible ? 0 : 255
			]), 1, 1, RGBAFormat, UnsignedByteType);
			tex.needsUpdate = true;
			tex.userData.flat = c;
			cache.set(key, tex);
		}
		return tex;
	} });
}
function getTextures() {
	if (cachedAtlas) return cachedAtlas;
	if (GREYBOX_MODE) {
		cachedAtlas = makeGreyAtlas();
		return cachedAtlas;
	}
	cachedAtlas = {
		wall_stone: toTexture(makeBrickCanvas(1, {
			brick: [
				128,
				118,
				104
			],
			mortar: [
				52,
				46,
				40
			],
			moss: .15,
			mossC: [
				60,
				80,
				40
			]
		})),
		wall_crypt: toTexture(makeBrickCanvas(2, {
			brick: [
				92,
				100,
				92
			],
			mortar: [
				34,
				40,
				36
			],
			moss: .6,
			mossC: [
				50,
				92,
				52
			]
		})),
		wall_blood: toTexture(makeBrickCanvas(3, {
			brick: [
				118,
				92,
				86
			],
			mortar: [
				48,
				30,
				28
			],
			blood: 0
		}), { worldBlood: true }),
		wall_courtyard: toTexture(makeBrickCanvas(4, {
			brick: [
				112,
				120,
				134
			],
			mortar: [
				42,
				46,
				54
			],
			moss: .35,
			mossC: [
				56,
				78,
				62
			]
		})),
		floor_stone: toTexture(makeFloorCanvas(11, {
			base: [
				112,
				104,
				92
			],
			mortar: [
				40,
				36,
				32
			]
		})),
		floor_crypt: toTexture(makeFloorCanvas(12, {
			base: [
				82,
				90,
				84
			],
			mortar: [
				28,
				34,
				30
			]
		})),
		floor_blood: toTexture(makeFloorCanvas(13, {
			base: [
				98,
				82,
				78
			],
			mortar: [
				36,
				26,
				24
			],
			blood: 0
		}), { worldBlood: true }),
		floor_courtyard: toTexture(makeFloorCanvas(14, {
			base: [
				96,
				104,
				118
			],
			mortar: [
				34,
				38,
				46
			]
		})),
		wall_forest: toTexture(makeBarkCanvas(31, [86, 62, 40])),
		floor_forest: toTexture(makeForestFloorCanvas(32)),
		floor_cloud: toTexture(makeCloudCanvas(41)),
		floor_hell: toTexture(makeHellRockCanvas(71, 1)),
		wall_hell: toTexture(makeHellRockCanvas(72, 0)),
		ceil_hell: toTexture(makeHellRockCanvas(73, 0)),
		floor_rock: toTexture(makeHellRockCanvas(74, .8)),
		wall_rock: toTexture(makeHellRockCanvas(75, 0)),
		lava: toTexture(makeLavaCanvas(76), { nearest: true }),
		flesh_door: toTexture(makeFleshDoorCanvas(77)),
		angel_skin: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([236, 212, 192], .9 + fbm$1(x, y, 64, 51, 4, 3) * .18))),
		angel_robe: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([238, 238, 246], .78 + .16 * Math.sin(x * .45 + fbm$1(x, y, 64, 52, 3, 3) * 4) * .5 + fbm$1(x, y, 64, 53, 6, 3) * .16))),
		angel_hair: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([228, 182, 84], .7 + .3 * Math.abs(Math.sin(x * .9 + fbm$1(x, y, 64, 54, 3, 3) * 6))))),
		angel_feather: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([244, 244, 250], .82 + ((x + y * .4) % 8 < 1 ? -.12 : 0) + fbm$1(x, y, 64, 55, 5, 3) * .14))),
		gold_metal: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([236, 176, 70], .72 + fbm$1(x, y, 64, 56, 6, 3) * .4 + (y % 16 < 1 ? -.2 : 0)))),
		cherub_skin: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([226, 164, 138], .9 + fbm$1(x, y, 64, 57, 4, 3) * .16))),
		eye_blue: toTexture(makeSolidCanvas(120, 196, 255)),
		husk_skin: toTexture(makeCanvas(64, 64, (x, y) => { const n = fbm$1(x, y, 64, 81, 4, 4), b = fbm$1(x, y, 64, 82, 3, 3), v = fbm$1(x * 2, y * 2, 64, 83, 6, 3); let c = scaleRgb([186, 136, 112], .78 + n * .28); if (b > .64) c = scaleRgb([150, 104, 104], .78 + n * .26); if (Math.abs(v - .5) < .02) c = scaleRgb([130, 84, 88], 1); if (n > .82) c = scaleRgb([120, 40, 32], .9); return c; })),
		rag_cloth: toTexture(makeCanvas(64, 64, (x, y) => { const n = fbm$1(x, y, 64, 84, 5, 3); const weave = (x % 3 === 0 || y % 3 === 0) ? -.08 : 0; const stain = fbm$1(x, y, 64, 85, 3, 3) > .64 ? -.32 : 0; return scaleRgb([96, 84, 66], .74 + n * .34 + weave + stain); })),
		satan_skin: toTexture(makeCanvas(64, 64, (x, y) => { const n = fbm$1(x, y, 64, 61, 4, 4), v = fbm$1(x * 2, y * 2, 64, 62, 6, 3); return scaleRgb([150, 28, 20], .62 + n * .5 - (Math.abs(v - .5) < .03 ? .3 : 0)); })),
		satan_fur: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([46, 26, 20], .6 + .4 * Math.abs(Math.sin(y * 1.3 + fbm$1(x, y, 64, 63, 4, 3) * 8))))),
		satan_horn: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([70, 56, 44], .7 + ((y % 6) < 1 ? -.25 : 0) + fbm$1(x, y, 64, 64, 5, 3) * .3))),
		satan_wing: toTexture(makeCanvas(64, 64, (x, y) => scaleRgb([70, 14, 12], .6 + fbm$1(x, y, 64, 65, 3, 3) * .5 - (x % 16 < 1 ? .2 : 0)))),
		wall_cloud: toTexture(makeCloudCanvas(42)),
		ceil_cloud: toTexture(makeCloudCanvas(43)),
		floor_gold: toTexture(makeGoldCanvas(44, false)),
		wall_gold: toTexture(makeGoldCanvas(45, true)),
		ceil_gold: toTexture(makeGoldCanvas(46, true)),
		ceil_forest: toTexture(makeCanopyCanvas(33)),
		wall_wood: toTexture(makeWoodCanvas(34, { base: [104, 72, 42] })),
		floor_wood: toTexture(makeWoodCanvas(35, { base: [122, 86, 50] })),
		ceil_wood: toTexture(makeWoodCanvas(36, { base: [90, 62, 38] })),
		ceil_stone: toTexture(makeWoodCanvas(21, { base: [
			74,
			52,
			34
		] })),
		ceil_crypt: toTexture(makeWoodCanvas(22, { base: [
			54,
			56,
			50
		] })),
		ceil_blood: toTexture(makeWoodCanvas(23, {
			base: [
				66,
				40,
				32
			],
			blood: 0
		}), { worldBlood: true }),
		ceil_courtyard: toTexture(makeWoodCanvas(24, { base: [
			48,
			52,
			62
		] })),
		door: toTexture(makeDoorCanvas(), { repeat: false }),
		banner: toTexture(makeBannerCanvas(), { repeat: false }),
		gore: toTexture(makeGoreMaskCanvas(), { linear: true }),
		ghoul_skin: toTexture(makeSkinCanvas(31, {
			base: [
				118,
				126,
				98
			],
			blotch: [
				120,
				40,
				60
			],
			vein: .02,
			veinC: [
				70,
				40,
				80
			]
		})),
		ghoul_cloth: toTexture(makeClothCanvas(32, [
			86,
			74,
			58
		])),
		ghoul_bone: toTexture(makeBoneCanvas(33)),
		// shotgun steel, sword guard + pommel and knight armour: darker, no white specks
		knight_metal: toTexture(makeMetalCanvas(41, [
			80,
			83,
			90
		], true)),
		knight_cloth: toTexture(makeClothCanvas(42, [
			112,
			26,
			26
		])),
		carpet_cloth: (() => {
			const tex = toTexture(makeClothCanvas(42, [
				112,
				26,
				26
			], .2, false), { nearest: false });
			tex.anisotropy = 8;
			return tex;
		})(),
		knight_dark: toTexture(makeSolidCanvas(22, 22, 26)),
		player_gray_skin: toTexture(makeSkinCanvas(43, {
			base: [
				154,
				156,
				162
			],
			blotch: [
				132,
				134,
				140
			],
			vein: .015,
			veinC: [
				112,
				114,
				122
			]
		})),
		bat_membrane: toTexture(makeClothCanvas(44, [
			44,
			44,
			48
		])),
		fiend_skin: toTexture(makeSkinCanvas(51, {
			base: [
				150,
				36,
				26
			],
			blotch: [
				30,
				6,
				6
			],
			vein: 0,
			veinC: [
				0,
				0,
				0
			],
			scales: true,
			lava: true
		})),
		fiend_bone: toTexture(makeBoneCanvas(52)),
		fiend_dark: toTexture(makeSolidCanvas(34, 22, 20)),
		stalker_cloth: toTexture(makeClothCanvas(53, [
			34,
			30,
			38
		], .35)),
		stalker_blade: toTexture(makeMetalCanvas(54, [
			155,
			162,
			180
		])),
		warlock_robe: toTexture(makeClothCanvas(55, [
			76,
			18,
			52
		], .15)),
		warlock_gold: toTexture(makeMetalCanvas(56, [
			186,
			142,
			62
		])),
		jugg_iron: toTexture(makeMetalCanvas(57, [
			58,
			60,
			68
		])),
		jugg_brass: toTexture(makeMetalCanvas(58, [
			166,
			124,
			54
		])),
		garg_stone: toTexture(makeSkinCanvas(59, {
			base: [
				96,
				104,
				116
			],
			blotch: [
				48,
				56,
				64
			],
			vein: .018,
			veinC: [
				40,
				46,
				54
			],
			scales: true
		})),
		garg_wing: toTexture(makeClothCanvas(60, [
			68,
			72,
			82
		], .25)),
		wolf_fur: toTexture(makeSkinCanvas(71, { base: [86, 88, 98], blotch: [34, 36, 44], vein: 0, veinC: [0, 0, 0] })),
		wolf_dark: toTexture(makeSolidCanvas(28, 28, 34)),
		sasq_fur: toTexture(makeSkinCanvas(72, { base: [104, 68, 40], blotch: [52, 30, 16], vein: 0, veinC: [0, 0, 0] })),
		owl_feather: toTexture(makeFeatherCanvas(73, [128, 96, 62])),
		owl_belly: toTexture(makeFeatherCanvas(74, [200, 178, 136])),
		flesh: toTexture(makeSkinCanvas(61, {
			base: [
				150,
				40,
				40
			],
			blotch: [
				60,
				4,
				4
			],
			vein: .03,
			veinC: [
				90,
				10,
				10
			]
		})),
		bone: toTexture(makeBoneCanvas(62)),
		wound: toTexture(makeSolidCanvas(70, 4, 4)),
		white: toTexture(makeSolidCanvas(255, 255, 255)),
		eye_yellow: toTexture(makeSolidCanvas(255, 210, 60)),
		eye_blue: toTexture(makeSolidCanvas(150, 210, 255)),
		eye_orange: toTexture(makeSolidCanvas(255, 150, 30)),
		eye_crimson: toTexture(makeSolidCanvas(255, 50, 38)),
		eye_violet: toTexture(makeSolidCanvas(220, 95, 255)),
		// all plain iron (drawbridge straps/chains, gates, cages, props, weapons): no white specks
		iron: toTexture(makeMetalCanvas(71, [
			70,
			70,
			78
		], true)),
		wood: toTexture(makeWoodCanvas(72, { base: [
			86,
			58,
			34
		] })),
		flame: toTexture(makeFlameCanvas(), {
			repeat: false,
			nearest: false
		}),
		glow: toTexture(makeRadialCanvas(64, [
			[0, "rgba(255,200,120,0.9)"],
			[.4, "rgba(255,120,40,0.35)"],
			[1, "rgba(255,60,0,0)"]
		]), {
			repeat: false,
			nearest: false
		}),
		flash: toTexture(makeRadialCanvas(64, [
			[0, "rgba(255,255,230,1)"],
			[.3, "rgba(255,200,90,0.9)"],
			[1, "rgba(255,100,0,0)"]
		]), {
			repeat: false,
			nearest: false
		}),
		// blood splatter rendered in Blender (tools/blender/blood.py): floor splats, wall splats with drips, pool
		splat: [0, 1, 2, 3, 4].map((i) => bloodTexture(`splat${i}`)),
		wallSplat: [0, 1, 2].map((i) => bloodTexture(`wall${i}`)),
		bloodPool: bloodTexture("pool"),
		footprint: toTexture(makeFootprintCanvas(), {
			repeat: false,
			nearest: false
		}),
		hole: toTexture(makeBulletHoleCanvas(), {
			repeat: false,
			nearest: false
		})
	};
	return cachedAtlas;
}


// ===== shaders =====
var SHARED_UNIFORMS = {
	uTime: { value: 0 },
	uLevels: { value: 34 },
	uBounceScale: { value: .16 },
	uWobbleGrid: { value: 0 }
};
// PS1 look: only changes how things are DRAWN (pixel size, texture filtering, vertex wobble, colour steps, fog).
function ps1Levels(on) {
	return on ? Math.max(2, PS1_SETTINGS.ColorBanding) : 34;
}
function ps1WobbleGrid(on) {
	const a = Math.max(0, Math.min(1, PS1_SETTINGS.WobbleAmount));
	return on && a > 0 ? 400 - 300 * a : 0;
}
function createGreyMaterial(opts) {
	const flat = opts.map && opts.map.userData && opts.map.userData.flat;
	const color = flat ? flat.clone() : new Color(.55, .55, .55);
	const t = opts.tint || [
		1,
		1,
		1
	];
	color.multiply(new Color(Math.min(1, t[0]), Math.min(1, t[1]), Math.min(1, t[2])));
	const mat = new VertexLitMaterial({
		color,
		side: opts.side ?? 0,
		alphaTest: opts.alphaTest ? .5 : 0,
		fog: !opts.noFog
	});
	// Same shape as the detailed material so callers that set uLight / uDmg / uHurt keep working (they do nothing here).
	mat.retroUniforms = {
		uLight: { value: new Color() },
		uDmg: { value: 0 },
		uSeed: { value: 0 },
		uHurt: { value: 0 },
		uFull: { value: 0 },
		uEmissive: { value: 0 }
	};
	return mat;
}
function createRetroMaterial(opts) {
	if (GREYBOX_MODE) return createGreyMaterial(opts);
	const tint = opts.tint || [
		1,
		1,
		1
	];
	const useLightAttr = !!opts.lightAttr;
	const useDamage = !!opts.damage;
	const worldBlood = !!(opts.map && opts.map.userData && opts.map.userData.worldBlood);
	const bumpScale = opts.bumpScale ?? 0;
	const retroUniforms = {
		uLight: { value: new Color(.35, .32, .28) },
		uDmg: { value: 0 },
		uSeed: { value: opts.seed || 0 },
		uHurt: { value: 0 },
		uFull: { value: opts.full || 0 },
		uEmissive: { value: opts.emissive || 0 },
		uRim: { value: opts.rim || 0 }
	};
	const mat = new VertexLitMaterial({
		map: opts.map ?? null,
		color: new Color(tint[0], tint[1], tint[2]),
		roughness: opts.roughness ?? .84,
		metalness: opts.metalness ?? .05,
		bumpMap: bumpScale > 0 ? opts.map : null,
		bumpScale,
		alphaTest: opts.alphaTest ? .5 : 0,
		side: opts.side ?? 0,
		shadowSide: opts.shadowSide ?? opts.side ?? 0,
		depthTest: opts.depthTest ?? true,
		fog: !opts.noFog
	});
	mat.retroUniforms = retroUniforms;
	const useRim = (opts.rim || 0) > 0;
	const cacheKey = `bloodkeep-retro-v3-${useLightAttr ? 1 : 0}-${useDamage ? 1 : 0}-${opts.noFog ? 1 : 0}-${worldBlood ? 1 : 0}-${useRim ? 1 : 0}`;
	mat.customProgramCacheKey = () => cacheKey;
	mat.onBeforeCompile = (shader) => {
		shader.uniforms.uGoreMap = { value: getTextures().gore };
		shader.uniforms.uLight = retroUniforms.uLight;
		shader.uniforms.uDmg = retroUniforms.uDmg;
		shader.uniforms.uSeed = retroUniforms.uSeed;
		shader.uniforms.uHurt = retroUniforms.uHurt;
		shader.uniforms.uFull = retroUniforms.uFull;
		shader.uniforms.uEmissive = retroUniforms.uEmissive;
		shader.uniforms.uRim = retroUniforms.uRim;
		shader.uniforms.uLevels = SHARED_UNIFORMS.uLevels;
		shader.uniforms.uBounceScale = SHARED_UNIFORMS.uBounceScale;
		shader.uniforms.uWobbleGrid = SHARED_UNIFORMS.uWobbleGrid;
		// PS1 vertex wobble: snap every vertex to a coarse screen grid (0 = off).
		if (worldBlood) shader.vertexShader = "varying vec3 vBkW;\nvarying vec3 vBkN;\n" + shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      vBkW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vBkN = normalize(mat3(modelMatrix) * objectNormal);`);
		shader.vertexShader = "uniform float uWobbleGrid;\n" + shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      if (uWobbleGrid > 1.0 && gl_Position.w > 0.15) {
        vec2 bkG = vec2(uWobbleGrid, uWobbleGrid * 0.75) * 0.5;
        gl_Position.xy = floor(gl_Position.xy / gl_Position.w * bkG + 0.5) / bkG * gl_Position.w;
      }`);
		let frag = `
uniform sampler2D uGoreMap;
uniform vec3 uLight;
uniform float uDmg;
uniform float uSeed;
uniform float uHurt;
uniform float uFull;
uniform float uEmissive;
uniform float uRim;
uniform float uLevels;
uniform float uBounceScale;

float bkM2(vec2 p) { p = mod(p, 2.0); return mod(p.x * 2.0 + p.y * 3.0, 4.0); }
${worldBlood ? `
varying vec3 vBkW;
varying vec3 vBkN;
float bkHash(vec2 c) { c = mod(c, 4096.0); vec3 q = fract(vec3(c.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bkNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bkHash(i), bkHash(i + vec2(1.0, 0.0)), f.x), mix(bkHash(i + vec2(0.0, 1.0)), bkHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float bkFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * bkNoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
` : ""}
float bkBayer4(vec2 p) { return (bkM2(p) * 4.0 + bkM2(floor(p * 0.5))) / 16.0; }
` + shader.fragmentShader;
		frag = frag.replace("#include <map_fragment>", `#include <map_fragment>
      vec3 bkRawAlbedo = diffuseColor.rgb;
      float bkWetMask = 0.0;
      ${worldBlood ? `
      {
        // blood from world position: big random patches, drips down walls, never the same twice
        vec3 bw = floor(vBkW / 0.025) * 0.025; // snapped to the texture's pixel size
        vec3 bn = normalize(vBkN);
        float bAmt;
        vec3 bCol;
        if (abs(bn.y) > 0.6) {
          vec2 q = bw.xz;
          float region = smoothstep(0.38, 0.62, bkFbm(q * 0.06 + 3.7));
          bAmt = smoothstep(0.54, 0.64, bkFbm(q * 0.42 + 9.1)) * (0.25 + 0.75 * region);
          bAmt = max(bAmt, smoothstep(0.7, 0.74, bkNoise(q * 2.3 + 5.0)) * region);
          bCol = bn.y > 0.0 ? vec3(0.09, 0.002, 0.002) : vec3(0.08, 0.0025, 0.0025);
        } else {
          float h = bw.x * abs(bn.z) + bw.z * abs(bn.x);
          float region = smoothstep(0.35, 0.65, bkFbm(vec2(h * 0.09, bw.y * 0.05) + 1.3));
          float drips = smoothstep(0.52, 0.74, bkNoise(vec2(h * 5.3, bw.y * 0.22 + bkNoise(vec2(h * 1.7, 0.0)) * 3.0)));
          float fade = smoothstep(0.25, 0.75, bkFbm(vec2(h * 0.6, bw.y * 0.35) + 7.7));
          float splash = smoothstep(0.62, 0.7, bkFbm(vec2(h, bw.y) * 0.55 + 4.2));
          bAmt = max(drips * fade, splash) * region;
          bCol = vec3(0.14, 0.0025, 0.0025);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, bCol, clamp(bAmt, 0.0, 1.0) * 0.92);
      }
      ` : ""}
      ${useDamage ? `
      if (uDmg > 0.001) {
        vec2 gUv = vMapUv * 1.55 + vec2(uSeed, uSeed * 0.73);
        float g0 = texture2D(uGoreMap, gUv).r;
        float g1 = texture2D(uGoreMap, vMapUv * 3.4 + vec2(uSeed * 1.9, 0.37)).r;
        // Gravity-aligned vertical blood streaks running downward from wounds
        float dripN = texture2D(uGoreMap, vec2(vMapUv.x * 4.4 + uSeed * 2.3, vMapUv.y * 0.42 + uSeed)).r;
        float dripMask = smoothstep(1.0 - uDmg * 0.95, 1.0 - uDmg * 0.45, dripN) * smoothstep(0.08, 0.55, uDmg);
        // Layer 1: Dark bruised contusion halo around torn flesh
        float thr = 1.0 - uDmg * 1.08;
        float bruise = smoothstep(thr - 0.16, thr + 0.02, g0) * smoothstep(0.04, 0.3, uDmg);
        vec3 bruiseCol = diffuseColor.rgb * vec3(0.55, 0.32, 0.38) + vec3(0.04, 0.004, 0.01);
        diffuseColor.rgb = mix(diffuseColor.rgb, bruiseCol, bruise * 0.62);
        // Layer 2: Ragged torn skin edge revealing fibrous striated muscle tissue
        float tear = smoothstep(thr - 0.02, thr + 0.07, g0 + (g1 - 0.5) * 0.14);
        float fiber = texture2D(uGoreMap, vec2(vMapUv.x * 5.2 + uSeed, vMapUv.y * 1.8)).r;
        vec3 muscleCol = mix(vec3(0.28, 0.014, 0.014), vec3(0.11, 0.005, 0.005), smoothstep(0.32, 0.82, fiber));
        // Dark lacerated lip right along the torn skin border
        float lip = smoothstep(thr - 0.03, thr + 0.01, g0) * (1.0 - smoothstep(thr + 0.02, thr + 0.08, g0));
        muscleCol = mix(muscleCol, vec3(0.05, 0.002, 0.003), lip * 0.75);
        // Layer 3: Deep visceral cavity + exposed blood-stained ivory bone striations on heavy damage
        float coreMask = smoothstep(thr + 0.16, thr + 0.34, g0) * smoothstep(0.42, 0.85, uDmg);
        float boneGrain = smoothstep(0.68, 0.86, g1) * smoothstep(0.55, 0.88, fiber);
        vec3 cavityCol = mix(vec3(0.038, 0.002, 0.002), vec3(0.46, 0.36, 0.28), boneGrain * 0.82);
        vec3 goreCol = mix(muscleCol, cavityCol, coreMask * 0.88);
        // Apply torn flesh + dripping arterial trails + glossy wet highlights
        float bloodAmt = max(tear * 0.95, dripMask * 0.68);
        vec3 dripCol = mix(vec3(0.16, 0.004, 0.005), vec3(0.06, 0.001, 0.002), g1);
        vec3 finalGore = mix(dripCol, goreCol, tear);
        float wetGlint = step(0.87, g1) * max(tear, dripMask * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, finalGore, bloodAmt) + wetGlint * vec3(0.16, 0.018, 0.018);
        bkWetMask = clamp(max(tear, dripMask * 0.75), 0.0, 1.0);
      }
      ` : ""}
      `);
		if (useDamage) frag = frag.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.14, bkWetMask * 0.9);
        `);
		frag = frag.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      if (uEmissive > 0.001) {
        float glow = uEmissive * clamp((bkRawAlbedo.r - 0.35) * 3.5, 0.0, 1.0) * clamp((bkRawAlbedo.r - bkRawAlbedo.b - 0.25) * 3.0, 0.0, 1.0);
        totalEmissiveRadiance += bkRawAlbedo * glow * 2.2;
      }
      if (uFull > 0.001) {
        totalEmissiveRadiance = mix(totalEmissiveRadiance, diffuseColor.rgb * 1.15, uFull);
      }
      if (uHurt > 0.001) {
        totalEmissiveRadiance += vec3(0.85, 0.1, 0.06) * uHurt * 0.65;
      }
      ${useRim ? `
      {
        // cool-blue rim: edges facing away from the camera catch a thin blue line so silhouettes pop against dark walls
        float bkF = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
        float bkLitHere = 0.5;
        totalEmissiveRadiance += vec3(0.30, 0.48, 1.0) * pow(bkF, 3.0) * uRim * bkLitHere;
      }
      ` : ""}
      `);
		frag = frag.replace("#include <dithering_fragment>", `#include <dithering_fragment>
      float bkDither = bkBayer4(gl_FragCoord.xy) - 0.5;
      gl_FragColor.rgb = floor(clamp(gl_FragColor.rgb, 0.0, 1.0) * uLevels + 0.5 + bkDither) / uLevels;
      `);
		shader.fragmentShader = frag;
	};
	return mat;
}


// ===== glow (bloom) on the final picture =====
// Runs after everything is drawn: copies the finished low-res frame, keeps only the brightest parts
// (fire, lava, bright edges), blurs them at half and quarter size and adds them back softly.
// Working on the finished picture keeps the PS1 colour steps and dithering exactly as they are.
var BLOOM_CFG = { strength: .3, threshold: .85, radius: .2 };
var BLOOM_VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
var BloomPost = class {
	constructor(renderer) {
		this.r = renderer;
		this.w = 0;
		this.h = 0;
		this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
		this.scene = new Scene();
		this.quad = new Mesh(new PlaneGeometry(2, 2));
		this.quad.frustumCulled = false;
		this.scene.add(this.quad);
		const sm = (frag, uniforms, extra = {}) => new ShaderMaterial({ vertexShader: BLOOM_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
		this.bright = sm(`uniform sampler2D tSrc; uniform float uThr; varying vec2 vUv;
void main() { vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(uThr, min(1.0, uThr + 0.12), l), 1.0); }`, { tSrc: { value: null }, uThr: { value: BLOOM_CFG.threshold } });
		this.blur = sm(`uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;
void main() { vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + uStep * 1.38).rgb + texture2D(tSrc, vUv - uStep * 1.38).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + uStep * 3.23).rgb + texture2D(tSrc, vUv - uStep * 3.23).rgb) * 0.07;
  gl_FragColor = vec4(c, 1.0); }`, { tSrc: { value: null }, uStep: { value: new Vector2() } });
		this.add = sm(`uniform sampler2D tA; uniform sampler2D tB; uniform float uStr; uniform float uRad; varying vec2 vUv;
void main() { gl_FragColor = vec4((texture2D(tA, vUv).rgb * (1.0 - uRad) + texture2D(tB, vUv).rgb * (0.6 + uRad)) * uStr, 1.0); }`,
			{ tA: { value: null }, tB: { value: null }, uStr: { value: BLOOM_CFG.strength }, uRad: { value: BLOOM_CFG.radius } }, { blending: 2, transparent: true });
		this.size = new Vector2();
	}
	_rt(w, h) {
		return new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
	}
	_resize(w, h) {
		this.w = w;
		this.h = h;
		this.fb?.dispose();
		for (const t of this.rts || []) t.dispose();
		this.fb = new FramebufferTexture(w, h);
		this.rts = [this._rt(w >> 1, h >> 1), this._rt(w >> 1, h >> 1), this._rt(w >> 2, h >> 2), this._rt(w >> 2, h >> 2)];
	}
	_pass(mat, target) {
		this.quad.material = mat;
		this.r.setRenderTarget(target);
		this.r.render(this.scene, this.cam);
	}
	render() {
		const r = this.r;
		r.getDrawingBufferSize(this.size);
		const w = Math.floor(this.size.x), h = Math.floor(this.size.y);
		if (w < 8 || h < 8) return;
		if (w !== this.w || h !== this.h) this._resize(w, h);
		r.copyFramebufferToTexture(this.fb);
		const [a1, b1, a2, b2] = this.rts;
		const spread = 1 + BLOOM_CFG.radius * 4;
		this.bright.uniforms.tSrc.value = this.fb;
		this._pass(this.bright, a1);
		const blur = (src, dst, dx, dy, tw, th) => {
			this.blur.uniforms.tSrc.value = src.texture;
			this.blur.uniforms.uStep.value.set(dx * spread / tw, dy * spread / th);
			this._pass(this.blur, dst);
		};
		blur(a1, b1, 1, 0, a1.width, a1.height);
		blur(b1, a1, 0, 1, a1.width, a1.height);
		blur(a1, a2, 1, 0, a1.width, a1.height);
		blur(a2, b2, 1, 0, a2.width, a2.height);
		blur(b2, a2, 0, 1, a2.width, a2.height);
		this.add.uniforms.tA.value = a1.texture;
		this.add.uniforms.tB.value = a2.texture;
		this._pass(this.add, null);
	}
	dispose() {
		this.fb?.dispose();
		for (const t of this.rts || []) t.dispose();
		for (const m of [this.bright, this.blur, this.add]) m.dispose();
		this.quad.geometry.dispose();
	}
};

// ===== anti-aliasing (FXAA) on the final picture =====
// Copies the finished low-res frame and smooths hard edges before the browser stretches it to the screen.
// Off by default; the Settings > Video switch turns it on. Mobile forces it off.
var FXAA_FRAG = `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec3 rgbNW = texture2D(tSrc, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  vec3 rgbNE = texture2D(tSrc, vUv + vec2( 1.0, -1.0) * uTexel).rgb;
  vec3 rgbSW = texture2D(tSrc, vUv + vec2(-1.0,  1.0) * uTexel).rgb;
  vec3 rgbSE = texture2D(tSrc, vUv + vec2( 1.0,  1.0) * uTexel).rgb;
  vec3 rgbM = texture2D(tSrc, vUv).rgb;
  vec3 luma = vec3(0.299, 0.587, 0.114);
  float lumaNW = dot(rgbNW, luma);
  float lumaNE = dot(rgbNE, luma);
  float lumaSW = dot(rgbSW, luma);
  float lumaSE = dot(rgbSE, luma);
  float lumaM = dot(rgbM, luma);
  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
  vec2 dir;
  dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
  dir.y = (lumaNW + lumaSW) - (lumaNE + lumaSE);
  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * 0.03125), 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = min(vec2(8.0), max(vec2(-8.0), dir * rcpDirMin)) * uTexel;
  vec3 rgbA = 0.5 * (texture2D(tSrc, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tSrc, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tSrc, vUv + dir * -0.5).rgb + texture2D(tSrc, vUv + dir * 0.5).rgb);
  float lumaB = dot(rgbB, luma);
  if ((lumaB < lumaMin) || (lumaB > lumaMax)) gl_FragColor = vec4(rgbA, 1.0);
  else gl_FragColor = vec4(rgbB, 1.0);
}`;
var FxaaPost = class {
	constructor(renderer) {
		this.r = renderer;
		this.w = 0;
		this.h = 0;
		this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
		this.scene = new Scene();
		this.quad = new Mesh(new PlaneGeometry(2, 2));
		this.quad.frustumCulled = false;
		this.scene.add(this.quad);
		this.mat = new ShaderMaterial({
			vertexShader: BLOOM_VERT,
			fragmentShader: FXAA_FRAG,
			uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() } },
			depthTest: false,
			depthWrite: false,
			toneMapped: false
		});
		this.size = new Vector2();
	}
	_resize(w, h) {
		this.w = w;
		this.h = h;
		this.fb?.dispose();
		this.fb = new FramebufferTexture(w, h);
		// FXAA samples between texels; the default FramebufferTexture is nearest-only
		this.fb.magFilter = LinearFilter;
		this.fb.minFilter = LinearFilter;
		this.fb.needsUpdate = true;
	}
	render() {
		const r = this.r;
		r.getDrawingBufferSize(this.size);
		const w = Math.floor(this.size.x), h = Math.floor(this.size.y);
		if (w < 8 || h < 8) return;
		if (w !== this.w || h !== this.h) this._resize(w, h);
		r.setRenderTarget(null);
		r.copyFramebufferToTexture(this.fb);
		this.mat.uniforms.tSrc.value = this.fb;
		this.mat.uniforms.uTexel.value.set(1 / w, 1 / h);
		this.quad.material = this.mat;
		r.render(this.scene, this.cam);
	}
	dispose() {
		this.fb?.dispose();
		this.mat.dispose();
		this.quad.geometry.dispose();
	}
};

// ===== hell: molten lava drawn per pixel from world position (never repeats, slowly flows and churns) =====
// shared rolling-liquid waves (lava + blood pools): height and slope at a world spot
const LIQUID_WAVES = `
uniform float uTime;
uniform float uWaveAmp;
uniform float uWaveSpeed;
vec3 liquidWave(vec2 p) {
  float t = uTime * uWaveSpeed;
  vec4 k = vec4(0.53, 0.91, 1.37, 2.11);
  vec2 d0 = vec2(0.8, 0.6), d1 = vec2(-0.5, 0.86), d2 = vec2(0.96, -0.28), d3 = vec2(-0.7, -0.71);
  float a0 = dot(p, d0) * k.x + t * 0.9, a1 = dot(p, d1) * k.y - t * 1.1, a2 = dot(p, d2) * k.z + t * 1.4, a3 = dot(p, d3) * k.w - t * 1.7;
  vec4 amp = vec4(1.0, 0.6, 0.35, 0.2) * uWaveAmp;
  float h = amp.x * sin(a0) + amp.y * sin(a1) + amp.z * sin(a2) + amp.w * sin(a3);
  vec2 g = amp.x * k.x * cos(a0) * d0 + amp.y * k.y * cos(a1) * d1 + amp.z * k.z * cos(a2) * d2 + amp.w * k.w * cos(a3) * d3;
  return vec3(h, g);
}`;
const LAVA_VERT = LIQUID_WAVES + `
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += liquidWave(wp.xz).x;
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const LAVA_FRAG = LIQUID_WAVES + `
varying vec3 vW;
float lh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float ln(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lh(i), lh(i + vec2(1, 0)), f.x), mix(lh(i + vec2(0, 1)), lh(i + vec2(1, 1)), f.x), f.y);
}
float lfbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 5; k++) { s += a * ln(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
void main() {
  // chunky retro texels (about 8 cm), in world space so the pattern never tiles
  vec2 w = floor(vW.xz * 12.0) / 12.0;
  vec2 p = w * 0.16;
  float t = uTime;
  vec2 q = vec2(lfbm(p + vec2(0.0, t * 0.035)), lfbm(p + vec2(5.2, 1.3) - t * 0.03));
  vec2 r = vec2(lfbm(p * 1.3 + 3.0 * q + vec2(1.7, 9.2) + t * 0.02), lfbm(p * 1.3 + 3.0 * q + vec2(8.3, 2.8) - t * 0.025));
  float heat = lfbm(p * 1.6 + 2.6 * r);
  // drifting plates of cooling crust with glowing seams between them
  float c = lfbm(w * 0.55 + 1.8 * q - t * 0.012);
  float crust = smoothstep(0.5, 0.64, c);
  float seam = smoothstep(0.035, 0.0, abs(c - 0.5)) * (1.0 - crust * 0.6);
  // hell's exposure is high: keep the base dim so only the hottest streaks and seams blow out into glow
  vec3 deep = vec3(0.42, 0.045, 0.01);
  vec3 hot = vec3(0.85, 0.3, 0.05);
  vec3 white = vec3(1.25, 0.8, 0.3);
  vec3 col = mix(deep, hot, smoothstep(0.38, 0.7, heat));
  col = mix(col, white, smoothstep(0.7, 0.88, heat) * 0.8);
  col = mix(col, vec3(0.05, 0.012, 0.008) + vec3(0.1, 0.015, 0.0) * heat, crust * 0.9);
  col += vec3(1.0, 0.38, 0.06) * seam * 0.9;
  // slow pulse so it breathes
  col *= 0.9 + 0.1 * sin(t * 1.3 + heat * 9.0);
  // liquid: rolling waves brighten on their crests, darken in the troughs, and catch a molten glint
  vec3 wv = liquidWave(vW.xz);
  vec3 N = normalize(vec3(-wv.y, 1.0, -wv.z));
  vec3 V = normalize(cameraPosition - vW);
  float crest = wv.x / max(uWaveAmp, 1e-4);
  col *= 0.85 + 0.2 * crest;
  float glint = pow(max(dot(reflect(-V, N), normalize(vec3(0.2, 1.0, 0.3))), 0.0), 18.0);
  col += vec3(1.1, 0.55, 0.12) * glint * (1.0 - crust * 0.7) * 0.6;
  gl_FragColor = vec4(col, 1.0);
}`;
let _lavaSurfaceMat = null;
function getLavaSurfaceMat() {
	if (!_lavaSurfaceMat) _lavaSurfaceMat = new ShaderMaterial({ uniforms: { uTime: SHARED_UNIFORMS.uTime, uWaveAmp: { value: .045 }, uWaveSpeed: { value: .55 } }, vertexShader: LAVA_VERT, fragmentShader: LAVA_FRAG, fog: false });
	return _lavaSurfaceMat;
}
// castle blood pits: dark, glossy, gently rolling blood (lit by the light sampled where the pool is)
const BLOOD_LIQUID_FRAG = LIQUID_WAVES + `
uniform vec3 uLight;
varying vec3 vW;
float bh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 w = floor(vW.xz * 12.0) / 12.0;
  vec3 wv = liquidWave(w);
  vec3 N = normalize(vec3(-wv.y, 1.0, -wv.z));
  vec3 V = normalize(cameraPosition - vW);
  // thick clots and darker swirls drifting slowly on the surface
  float sw = bn(w * 0.7 + vec2(uTime * 0.03, -uTime * 0.02)) * 0.6 + bn(w * 1.9 - uTime * 0.04) * 0.4;
  vec3 base = mix(vec3(0.16, 0.008, 0.01), vec3(0.3, 0.02, 0.02), sw);
  vec3 lit = base * (0.35 + uLight * 1.4) * (0.85 + 0.25 * N.y);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
  float spec = pow(max(dot(R, normalize(vec3(0.3, 1.0, 0.25))), 0.0), 30.0) + 0.5 * pow(max(dot(R, normalize(vec3(-0.5, 0.8, -0.3))), 0.0), 60.0);
  vec3 col = lit + (uLight * 1.2 + vec3(0.12, 0.03, 0.03)) * (spec * 2.2 + fres * 0.6) * vec3(1.0, 0.5, 0.45);
  gl_FragColor = vec4(col, 1.0);
}`;
function makeBloodLiquidMat(light) {
	return new ShaderMaterial({ uniforms: { uTime: SHARED_UNIFORMS.uTime, uWaveAmp: { value: .03 }, uWaveSpeed: { value: .4 }, uLight: { value: new Color(light[0], light[1], light[2]) } }, vertexShader: LAVA_VERT, fragmentShader: BLOOD_LIQUID_FRAG, fog: false });
}
// forest Black Ravine: churning, glowing, bubbling toxic green acid
const ACID_LIQUID_FRAG = LIQUID_WAVES + `
uniform vec3 uLight;
varying vec3 vW;
float ah(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float an(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ah(i), ah(i + vec2(1, 0)), f.x), mix(ah(i + vec2(0, 1)), ah(i + vec2(1, 1)), f.x), f.y); }
float afbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * an(p); p *= 2.03; a *= 0.5; } return v; }
void main() {
  vec2 w = floor(vW.xz * 12.0) / 12.0;
  float t = uTime;
  vec2 p = w * 0.24;
  vec2 q = vec2(afbm(p + vec2(0.0, t * 0.06)), afbm(p + vec2(4.1, 2.7) - t * 0.05));
  float swirl = afbm(p * 1.6 + 2.2 * q + vec2(t * 0.03, -t * 0.04));
  float froth = smoothstep(0.58, 0.78, afbm(w * 0.85 + 1.5 * q - vec2(t * 0.08, t * 0.05)));
  // caustic bubble rings pulsing across the surface
  vec2 cell = floor(w * 0.7);
  vec2 f = fract(w * 0.7) - 0.5;
  float phase = fract(t * 0.42 + ah(cell));
  float ring = smoothstep(0.07, 0.0, abs(length(f) - phase * 0.42)) * (1.0 - phase) * 0.75;
  vec3 deep = vec3(0.025, 0.16, 0.02);
  vec3 mid = vec3(0.14, 0.64, 0.06);
  vec3 bright = vec3(0.58, 1.22, 0.2);
  vec3 col = mix(deep, mid, smoothstep(0.28, 0.66, swirl));
  col = mix(col, bright, clamp(froth * 0.78 + ring * 0.7, 0.0, 1.0));
  col *= 0.88 + 0.12 * sin(t * 1.9 + swirl * 8.0);
  vec3 wv = liquidWave(w);
  vec3 N = normalize(vec3(-wv.y, 1.0, -wv.z));
  vec3 V = normalize(cameraPosition - vW);
  float crest = wv.x / max(uWaveAmp, 1e-4);
  col *= 0.86 + 0.2 * crest;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 R = reflect(-V, N);
  float spec = pow(max(dot(R, normalize(vec3(0.25, 1.0, 0.3))), 0.0), 22.0);
  col += vec3(0.55, 1.35, 0.25) * (spec * 0.75 + fres * 0.42);
  col *= (0.78 + uLight * 0.35);
  gl_FragColor = vec4(col, 1.0);
}`;
function makeAcidLiquidMat(light) {
	return new ShaderMaterial({ uniforms: { uTime: SHARED_UNIFORMS.uTime, uWaveAmp: { value: .048 }, uWaveSpeed: { value: .68 }, uLight: { value: new Color(light[0], light[1], light[2]) } }, vertexShader: LAVA_VERT, fragmentShader: ACID_LIQUID_FRAG, fog: false });
}

// ===== hell: rock stalactites hanging from the lumpy ceiling (they can crack, fall and shatter) =====
let _stalGeo = null, _stalMat = null;
const _stalDown = new Vector3(0, -1, 0), _stalDir = new Vector3();
/** A rough, knobbly rock spike: base at y 0, tip at y -1 (scaled per spike). Shared. */
function stalactiteGeometry() {
	if (_stalGeo) return _stalGeo;
	// closed at its broad end (solid rock, not a hollow shell)
	const geo = new ConeGeometry(1, 1, 7, 6, false);
	geo.rotateX(Math.PI);
	geo.translate(0, -.5, 0);
	const pos = geo.attributes.position;
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
		const a = Math.atan2(z, x), k = 1 + .22 * Math.sin(a * 3 + y * 7) + .12 * Math.sin(a * 7 - y * 13);
		pos.setXYZ(i, x * k, y, z * k);
	}
	geo.computeVertexNormals();
	return (_stalGeo = geo);
}
function stalactiteMaterial() {
	if (_stalMat) return _stalMat;
	const tex = getTextures();
	return (_stalMat = createRetroMaterial({ map: tex.wall_hell || tex.wall_stone, roughness: .9, metalness: 0, tint: [.85, .72, .66] }));
}
var StalactiteView = class {
	constructor() {
		this.group = new Group();
		this.group.name = "stalactites";
		this.list = null;
		this.mesh = null;
		this._d = new Object3D();
	}
	_build(list) {
		if (this.mesh) {
			this.group.remove(this.mesh);
			this.mesh.dispose();
			this.mesh = null;
		}
		this.list = list;
		if (!list || !list.length) return;
		this.mesh = new InstancedMesh(stalactiteGeometry(), stalactiteMaterial(), list.length);
		this.mesh.frustumCulled = false;
		for (let i = 0; i < list.length; i++) this._place(i, list[i], 0);
		this.mesh.instanceMatrix.needsUpdate = true;
		this.group.add(this.mesh);
	}
	_place(i, st, time) {
		const d = this._d;
		let sx = 0, sz = 0;
		if (st.state === 1) {
			// cracking loose: a quick rattle
			sx = Math.sin(time * 61 + st.id) * .06;
			sz = Math.cos(time * 53 + st.id * 1.7) * .06;
		}
		d.rotation.order = "XYZ";
		d.position.set(st.x + sx, st.top + (st.dy || 0), st.z + sz);
		d.rotation.set(sz * .6, st.id * 1.37, -sx * .6);
		d.scale.set(st.r, st.len, st.r);
		if (st.state === 4) {
			// stuck tip-down in the floor, leaning a little
			d.position.set(st.x, st.fy - .3 + st.len, st.z);
			d.rotation.set(Math.sin(st.id * 3.1) * .12, st.id * 1.37, Math.cos(st.id * 2.3) * .12);
		} else if (st.state === 6 && st.attach && !st.attach.removed) {
			// run right through the body, lying the way it was thrown
			const e = st.attach, sc = ENEMY_SCALE[e.type]?.scale || 1;
			const yaw = st.attachYaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
			const cy = e.y + (e.leapY || 0) + .45 * sc;
			d.rotation.order = "YXZ";
			d.rotation.set(Math.PI / 2 - .15, Math.atan2(-fx, -fz), 0);
			d.position.set(e.x - fx * st.len * .55, cy + .1, e.z - fz * st.len * .55);
		} else if (st.state === 7 || st.state === 8) {
			// thrown: flying point first / buried point first in a wall, ceiling or floor (stump sticking out)
			_stalDir.set(st.dx, st.dy, st.dz).normalize();
			d.quaternion.setFromUnitVectors(_stalDown, _stalDir);
			d.position.set(st.px - _stalDir.x * st.len, st.py - _stalDir.y * st.len, st.pz - _stalDir.z * st.len);
		} else if (st.state === 9 && st.holder && !st.holder.removed) {
			// clutched in Satan's raised claws as he flies and prepares to hurl it
			const e = st.holder, sc = ENEMY_SCALE[e.type]?.scale || 3.1;
			const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
			const tiltY = (e.leapY || 0) > 2 ? -.32 : -.08;
			_stalDir.set(fx, tiltY, fz).normalize();
			d.quaternion.setFromUnitVectors(_stalDown, _stalDir);
			const hx = e.x + fx * 1.35;
			const hy = e.y + (e.leapY || 0) + 1.9 * sc + .35;
			const hz = e.z + fz * 1.35;
			d.position.set(hx - _stalDir.x * st.len * .45, hy - _stalDir.y * st.len * .45, hz - _stalDir.z * st.len * .45);
		} else if (st.state === 3 || st.state === 5 || st.state === 6 || st.state === 9) d.scale.setScalar(0);
		d.updateMatrix();
		this.mesh.setMatrixAt(i, d.matrix);
	}
	update(world, time) {
		const list = world.stalactites;
		if (list !== this.list) this._build(list);
		if (!this.mesh) return;
		let dirty = false;
		for (let i = 0; i < list.length; i++) {
			const st = list[i];
			// still ones only need placing once; falling, rattling and body-stuck ones every frame
			if ((st.state === 0 || st.state === 3 || st.state === 4 || st.state === 5 || st.state === 8) && st._shown === st.state) continue;
			this._place(i, st, time);
			st._shown = st.state;
			dirty = true;
		}
		if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
	}
};

// ===== the Demon Forest: a very low, thin layer of drifting ground mist =====
/**
 * Stacked see-through sheets hugging the forest floor (lowest ~1.1 m). Each sheet's mist comes from slowly drifting
 * world-space noise and thins out going up, so together they read as a soft volume of fog. Fades out toward the
 * tree lines and in the distance. Visual only (no effect on gameplay, sight or the global fog setting).
 */
const FOREST_MIST_LAYERS = [.08, .27, .48, .72, 1];
const FOREST_MIST_VERT = `
attribute float aLayer;
attribute float aEdge;
varying vec3 vWorld;
varying float vLayer;
varying float vEdge;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vLayer = aLayer;
  vEdge = aEdge;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FOREST_MIST_FRAG = `
uniform float uTime;
uniform vec3 uColor;
uniform float uDensity;
varying vec3 vWorld;
varying float vLayer;
varying float vEdge;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vWorld.xz * 0.11 + vLayer * 3.7;
  float n = vnoise(p + vec2(uTime * 0.05, uTime * 0.021)) * 0.6
          + vnoise(p * 2.3 - vec2(uTime * 0.035, -uTime * 0.05)) * 0.3
          + vnoise(p * 5.1 + uTime * 0.02) * 0.1;
  float wisps = smoothstep(0.28, 0.85, n);
  float thin = 1.0 - vLayer;             // thickest at the ground, almost gone at the top sheet
  float dist = length(vWorld - cameraPosition);
  float far = 1.0 - smoothstep(38.0, 70.0, dist);
  float near = smoothstep(0.6, 2.2, dist); // no sheet edge right in your face
  float a = uDensity * (0.15 + 0.85 * wisps) * thin * thin * vEdge * far * near;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;
var ForestGroundFog = class {
	constructor(level) {
		this.group = new Group();
		this.group.name = "forest_mist";
		const cs = CELL_SIZE, N = level.size, rows = Math.ceil(level.grid.length / level.size);
		const open = (cx, cz) => level.inBounds(cx, cz) && !level.isSolid(cx, cz) && level.themeAt(cx, cz) === "forest" && !level.pit[level.idx(cx, cz)];
		// a cell corner keeps full mist only when all four cells around it are open forest floor (soft fade at tree lines)
		const edgeAt = (vx, vz) => (open(vx - 1, vz - 1) && open(vx, vz - 1) && open(vx - 1, vz) && open(vx, vz) ? 1 : 0);
		const pos = [], layer = [], edge = [], idx = [];
		const in1 = .02;
		for (let cz = 0; cz < rows; cz++) for (let cx = 0; cx < N; cx++) {
			if (!open(cx, cz)) continue;
			const x0 = cx * cs, z0 = cz * cs, x1 = x0 + cs, z1 = z0 + cs;
			const corners = [[x0, z0, cx, cz], [x1, z0, cx + 1, cz], [x1, z1, cx + 1, cz + 1], [x0, z1, cx, cz + 1]];
			const gy = corners.map(([x, z]) => level.floorAt(Math.min(Math.max(x, x0 + in1), x1 - in1), Math.min(Math.max(z, z0 + in1), z1 - in1)));
			const ed = corners.map(([, , vx, vz]) => edgeAt(vx, vz));
			FOREST_MIST_LAYERS.forEach((h, li) => {
				const base = pos.length / 3;
				corners.forEach(([x, z], k) => {
					pos.push(x, gy[k] + h, z);
					layer.push(li / FOREST_MIST_LAYERS.length);
					edge.push(ed[k]);
				});
				idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
			});
		}
		if (!pos.length) return;
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
		geo.setAttribute("aLayer", new Float32BufferAttribute(layer, 1));
		geo.setAttribute("aEdge", new Float32BufferAttribute(edge, 1));
		geo.setIndex(idx);
		geo.computeBoundingSphere();
		this.mat = new ShaderMaterial({
			uniforms: { uTime: SHARED_UNIFORMS.uTime, uColor: { value: new Color(.32, .38, .39) }, uDensity: { value: .17 } },
			vertexShader: FOREST_MIST_VERT,
			fragmentShader: FOREST_MIST_FRAG,
			transparent: true,
			depthWrite: false,
			side: 2,
			fog: false
		});
		this.mesh = new Mesh(geo, this.mat);
		this.mesh.renderOrder = 2;
		this.mesh.frustumCulled = false;
		this.group.add(this.mesh);
	}
	dispose() {
		if (this.mesh) this.mesh.geometry.dispose();
		this.mat?.dispose();
	}
};

// ===== the Golden Clouds: puffy clouds, cloud banks, floor fog, sea of clouds, throne room and God =====
function makePuffTexture() {
	const c = document.createElement("canvas");
	c.width = c.height = 64;
	const g = c.getContext("2d");
	for (let i = 0; i < 9; i++) {
		const x = 18 + Math.random() * 28, y = 18 + Math.random() * 28, r = 10 + Math.random() * 14;
		const gr = g.createRadialGradient(x, y, 0, x, y, r);
		gr.addColorStop(0, "rgba(255,255,255,.55)");
		gr.addColorStop(1, "rgba(255,255,255,0)");
		g.fillStyle = gr;
		g.fillRect(0, 0, 64, 64);
	}
	const t = new CanvasTexture(c);
	t.colorSpace = SRGBColorSpace;
	return t;
}
var HeavenView = class {
	constructor(level) {
		this.group = new Group();
		this.group.name = "heaven";
		this.realmGroup = new Group();
		this.realmGroup.name = "heaven_realm";
		this.veilGroup = new Group();
		this.veilGroup.name = "heaven_veil";
		this.group.add(this.realmGroup, this.veilGroup);
		this.mats = [];
		this.geos = [];
		const regs = level.regions.filter((r) => r.cloudy);
		if (!regs.length || GREYBOX_MODE) return;
		const cs = level.cell, atlas = getTextures();
		this.y = Math.min(...regs.map((r) => r.floor ?? 0));
		const cloudMat = createRetroMaterial({ map: atlas.floor_cloud, roughness: 1, metalness: 0, bumpScale: .01, tint: [.92, .93, .97] });
		this.mats.push(cloudMat);
		const puffGeo = new IcosahedronGeometry(1, 2);
		this.geos.push(puffGeo);
		// keep-out boxes: the rooms of the tower level (the Moon Throne room and its corridor sit right against the
		// cloud path and heaven's entrance), so no cloud ever pokes through their walls or wooden roof
		const keepOut = level.regions.filter((r) => !r.cloudy && r.level != null && r.level === level.towerLevel).map((r) => ({
			x0: r.x * cs, x1: (r.x + r.w) * cs, z0: r.z * cs, z1: (r.z + r.h) * cs, y0: (r.floor ?? 0) - 2, y1: (r.ceil ?? (r.floor ?? 0) + 6) + 6
		}));
		// the fog veils beyond the two gates replace the clouds that used to plug those openings
		for (const v of level.fogVeils || []) keepOut.push({ x0: v.x0 - 1.5, x1: v.x1 + 1.5, z0: v.z0 - 1, z1: v.z1 + 2.5, y0: v.y0 - 3, y1: v.y1 + 2 });
		const blocked = (x, y, z, rx, ry, rz) => keepOut.some((b) => x + rx > b.x0 && x - rx < b.x1 && z + rz > b.z0 && z - rz < b.z1 && y + ry > b.y0 && y - ry < b.y1);
		const puffs = [];
		const puff = (x, y, z, r, sy = .75, rim = false) => {
			if (!blocked(x, y, z, r * 1.25, r * sy, r * 1.25)) puffs.push({ x, y, z, r, sy, rim });
		};
		let seed = 77;
		const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
		// 1) walkable clouds: puffs around the rim and underneath, so slabs read as clouds
		for (const cw of level.catwalks) {
			if (cw.theme !== "cloud") continue;
			const w = cw.x1 - cw.x0, d = cw.z1 - cw.z0;
			const topAt = (x, z) => level.catwalkTopAt(cw, Math.min(cw.x1 - .01, Math.max(cw.x0 + .01, x)), Math.min(cw.z1 - .01, Math.max(cw.z0 + .01, z)), .1) ?? cw.y0;
			const per = 2.2;
			const edge = (x, z) => {
				const r = 1.4 + rnd() * 1.1, t = topAt(x, z);
				puff(x, t - r * .62, z, r, .75, true);
			};
			for (let x = cw.x0; x <= cw.x1; x += per) { edge(x, cw.z0); edge(x, cw.z1); }
			for (let z = cw.z0 + per; z < cw.z1; z += per) { edge(cw.x0, z); edge(cw.x1, z); }
			for (let x = cw.x0 + 2; x < cw.x1 - 1; x += 3.5) for (let z = cw.z0 + 2; z < cw.z1 - 1; z += 3.5) {
				const r = 2 + rnd() * 1.4;
				puff(x + rnd() - .5, topAt(x, z) - cw.thickness - r * .45, z + rnd() - .5, r, .6);
			}
		}
		// 2) cloud banks along the edges of the cloud plain (hide the level's edge)
		for (let cz = 0; cz < level.size; cz++) for (let cx = 0; cx < level.size; cx++) {
			const i = level.idx(cx, cz);
			if (level.isSolid(cx, cz) || !regs.some((r) => r.id === level.regionOf[i])) continue;
			const fy = level.floorY[i];
			const narrow = (level.regionOf[i] || "").startsWith("passage");
			for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				if (!level.isSolid(cx + dx, cz + dz)) continue;
				for (let k = 0; k < 2; k++) {
					const along = (k + .5) / 2;
					const ex = (cx + .5 + dx * .5) * cs + (dz ? (along - .5) * cs : 0), ez = (cz + .5 + dz * .5) * cs + (dx ? (along - .5) * cs : 0);
					const r = narrow ? 1.2 + rnd() * .6 : 3.2 + rnd() * 2.4;
					puff(ex + dx * r * .55, fy + r * .2, ez + dz * r * .55, r, .8);
					if (!narrow && rnd() < .6) puff(ex + dx * r, fy + r * 1.1, ez + dz * r, r * .8, .8);
				}
			}
		}
		const mesh = new InstancedMesh(puffGeo, cloudMat, puffs.length);
		mesh.userData.noCast = true; // clouds never darken the sunny clouds below them
		const dummy = new Object3D();
		puffs.forEach((p, k) => {
			dummy.position.set(p.x, p.y, p.z);
			dummy.rotation.set(0, rnd() * 6.28, 0);
			dummy.scale.set(p.r * 1.25, p.r * p.sy, p.r * 1.1);
			dummy.updateMatrix();
			mesh.setMatrixAt(k, dummy.matrix);
			// the puffs round the rim of a walkable cloud are tinted gold, so its edge stands out against the plain
			mesh.setColorAt(k, p.rim ? new Color(1.05, .86, .52) : new Color(1, 1, 1));
		});
		mesh.instanceMatrix.needsUpdate = true;
		mesh.computeBoundingSphere();
		this.realmGroup.add(mesh);
		// 3) low drifting cloud fog over the floor (soft puffs, see-through)
		const fogPos = [], fogSeed = [];
		for (const r of regs) {
			const n = Math.round(r.w * r.h * .16);
			for (let k = 0; k < n; k++) {
				const fx = (r.x + rnd() * r.w) * cs, fy = (r.floor ?? 0) + .2 + rnd() * 1.6, fz = (r.z + rnd() * r.h) * cs, sd = rnd() * 100, sz = 5 + rnd() * 7;
				// fog puffs drift up to 2.5 m and are drawn several metres wide: keep them well clear of the tower rooms
				if (blocked(fx, fy, fz, 2.5 + sz * .5, 2, 2.5 + sz * .5)) continue;
				fogPos.push(fx, fy, fz);
				fogSeed.push(sd, sz);
			}
		}
		const fogGeo = new BufferGeometry();
		fogGeo.setAttribute("position", new Float32BufferAttribute(fogPos, 3));
		fogGeo.setAttribute("aSeed", new Float32BufferAttribute(fogSeed, 2));
		this.puffTex = makePuffTexture();
		const fogMat = new ShaderMaterial({
			uniforms: { uTime: SHARED_UNIFORMS.uTime, tPuff: { value: this.puffTex }, uScale: { value: 300 } },
			vertexShader: `attribute vec2 aSeed; uniform float uTime; uniform float uScale; varying float vA;
void main() {
  vec3 p = position + vec3(sin(uTime * .05 + aSeed.x) * 2.5, sin(uTime * .11 + aSeed.x * 1.7) * .15, cos(uTime * .04 + aSeed.x) * 2.5);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = clamp(-mv.z / 4.0, 0.0, 1.0);
  gl_PointSize = clamp(aSeed.y * uScale / -mv.z, 2.0, 220.0);
  gl_Position = projectionMatrix * mv;
}`,
			fragmentShader: `uniform sampler2D tPuff; varying float vA;
void main() { vec4 t = texture2D(tPuff, gl_PointCoord); gl_FragColor = vec4(vec3(.9, .92, .97), t.a * .32 * vA); }`,
			transparent: true,
			depthWrite: false,
			toneMapped: false
		});
		this.mats.push(fogMat);
		this.fog = new Points(fogGeo, fogMat);
		this.fog.frustumCulled = false;
		this.geos.push(fogGeo);
		this.realmGroup.add(this.fog);
		// 4) a sea of clouds to the horizon, just below the plain (only shown when you are up high)
		const seaTex = getTextures().floor_cloud.clone();
		seaTex.wrapS = seaTex.wrapT = RepeatWrapping;
		seaTex.repeat.set(140, 140);
		seaTex.needsUpdate = true;
		this.seaTex = seaTex;
		const seaGeo = new CircleGeometry(2600, 48);
		seaGeo.rotateX(-Math.PI / 2);
		const seaMat = new MeshBasicMaterial({ map: seaTex, color: new Color(.95, .96, 1), fog: true });
		this.sea = new Mesh(seaGeo, seaMat);
		const cx0 = regs.reduce((a, r) => a + (r.x + r.w / 2) * cs, 0) / regs.length, cz0 = regs.reduce((a, r) => a + (r.z + r.h / 2) * cs, 0) / regs.length;
		this.sea.position.set(cx0, this.y - 3, cz0);
		this.sea.renderOrder = -50;
		this.mats.push(seaMat);
		this.geos.push(seaGeo);
		this.realmGroup.add(this.sea);
		// 5) the throne room: golden pillars, the throne, and God
		const tr = level.regions.find((r) => r.throne);
		if (tr) this._throne(level, tr);
		// 6) golden temples on the cloud plain
		if (level.temples && level.temples.length) this._temples(level);
		// 7) dense glowing fog beyond the two gates
		for (const v of level.fogVeils || []) this._fogVeil(v);
	}
	/** A wall of dense white fog filling the passage beyond a gate, glowing from inside: soft drifting layers, the middle
	* ones completely solid across the whole opening, so nothing behind it can be seen until you walk through. */
	_fogVeil(v) {
		const veil = { v, fogMats: [], glowMat: null, beamMat: null, open: 0 };
		(this.veils ||= []).push(veil);
		const N = 12, W = v.x1 - v.x0 + 6, H = v.y1 - v.y0 + 3, cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2 + 1;
		const geo = new PlaneGeometry(W, H, 1, 1);
		this.geos.push(geo);
		const target = v.gate === 3 ? this.veilGroup : this.realmGroup;
		for (let k = 0; k < N; k++) {
			const t = k / (N - 1);
			// solid in the middle of the passage, wispy toward both ends
			const core = t > .25 && t < .75;
			const mat = new ShaderMaterial({
				uniforms: {
					uTime: SHARED_UNIFORMS.uTime, uSeed: { value: k * 7.31 + v.gate * 3.1 }, uDeep: { value: Math.sin(t * Math.PI) }, uGlow: { value: 0 },
					uA: { value: core ? 1 : .5 }, uSolid: { value: core ? 1 : 0 },
					// the opening that must be fully covered (local plane coordinates)
					uOpen: { value: new Vector2((v.openX1 - v.openX0) / 2 + .6, (v.openY1 - v.y0) / 2 + .6) },
					uOpenC: { value: new Vector2((v.openX0 + v.openX1) / 2 - cx, (v.y0 + v.openY1) / 2 - cy) },
					uHalf: { value: new Vector2(W / 2, H / 2) }
				},
				vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
				fragmentShader: `uniform float uTime, uSeed, uA, uSolid, uDeep, uGlow; uniform vec2 uOpen, uOpenC, uHalf; varying vec2 vP;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vP * .32 + vec2(uTime * .05 + uSeed, uTime * .02 - uSeed * .3);
  float f = n(q) * .55 + n(q * 2.3 + 4.1) * .3 + n(q * 5.1 - 2.7) * .15;
  // soft ragged outline round the whole sheet
  vec2 e = uHalf - abs(vP);
  float edge = smoothstep(0.0, 2.6, min(e.x, e.y) + (f - .5) * 2.0);
  // across the opening itself the solid layers are fully opaque
  vec2 o = uOpen - abs(vP - uOpenC);
  float inOpen = step(0.0, min(o.x, o.y));
  float a = mix(uA * (.55 + .45 * f) * edge, 1.0, uSolid * inOpen);
  a = max(a, uSolid * edge * .9);
  // bright, slightly brighter toward the middle where the light is
  float glow = 1.0 - clamp(length(vP - uOpenC) / (uHalf.y * 1.4), 0.0, 1.0);
  // greyer at the front, glowing white deeper in (kept under the bloom threshold except right at the heart)
  // (the inner glow only lights up once the gate has opened: uGlow 0 -> 1)
  vec3 col = vec3(.86, .89, .95) * (.5 + .1 * uDeep + uGlow * (.1 + .06 * uDeep + .22 * glow * uDeep) + .07 * f);
  gl_FragColor = vec4(col, a);
}`,
				transparent: true, depthWrite: false, side: 2, fog: false, toneMapped: false
			});
			this.mats.push(mat);
			veil.fogMats.push(mat);
			const m = new Mesh(geo, mat);
			m.position.set(cx, cy, v.z1 - .2 - t * (v.z1 - v.z0 - .4));
			// draw the far layers first so the near ones lie over them
			m.renderOrder = 10 + (N - k);
			target.add(m);
		}
		// a blaze of white light in the gateway, and soft beams spilling out of the fog toward the gate
		const glowMat = new SpriteMaterial({ map: getTextures().glow, color: new Color(1, 1.02, 1.05), blending: 2, depthWrite: false, transparent: true, opacity: 0, fog: false });
		this.mats.push(glowMat);
		veil.glowMat = glowMat;
		const glow = new Sprite(glowMat);
		glow.scale.set((v.x1 - v.x0) * 1.6, (v.y1 - v.y0) * 1.1, 1);
		glow.position.set(v.gx, (v.y0 + v.y1) / 2, v.z1 - .6);
		glow.renderOrder = 30;
		target.add(glow);
		const beamMat = new MeshBasicMaterial({ map: makeShaftGradientTexture(), color: new Color(0, 0, 0), transparent: true, blending: 2, depthWrite: false, side: 2, fog: false });
		this.mats.push(beamMat);
		veil.beamMat = beamMat;
		const beamGeo = new CylinderGeometry(2.2, 5.5, 12, 16, 1, true);
		this.geos.push(beamGeo);
		for (const [ox, oy] of [[0, 0], [-1.2, -.8], [1.2, -.6]]) {
			const beam = new Mesh(beamGeo, beamMat);
			// the narrow end sits in the fog, the wide end spreads out through the gate
			beam.rotation.x = -Math.PI / 2 + .12;
			beam.position.set(v.gx + ox, (v.y0 + v.y1) / 2 - 1 + oy, v.z1 + 5.5);
			beam.renderOrder = 29;
			target.add(beam);
		}
	}
	_temples(level) {
		const gold = createRetroMaterial({ map: getTextures().wall_gold, roughness: .35, metalness: .8, bumpScale: .02, tint: [.95, .84, .66] });
		const marble = createRetroMaterial({ map: getTextures().floor_cloud, roughness: .6, metalness: 0, tint: [1.08, 1.03, .92] });
		this.mats.push(gold, marble);
		const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
			const m = new Mesh(geo, mat);
			m.position.set(x, y, z);
			m.rotation.set(rx, ry, rz);
			this.realmGroup.add(m);
			this.geos.push(geo);
			return m;
		};
		// columns: round fluted shafts with a square base and a flared capital
		for (const ob of level.obstacles) {
			if (ob.kind !== "temple_column") continue;
			const x = (ob.x0 + ob.x1) / 2, z = (ob.z0 + ob.z1) / 2, h = ob.maxY - ob.minY, r = (ob.x1 - ob.x0) / 2;
			add(new CylinderGeometry(r * .82, r * .92, h - .8, 16, 4), marble, x, ob.minY + .4 + (h - .8) / 2, z);
			add(new BoxGeometry(r * 2.3, .4, r * 2.3), gold, x, ob.minY + .2, z);
			add(new CylinderGeometry(r * 1.25, r * .85, .4, 16), gold, x, ob.maxY - .2, z);
		}
		for (const t of level.temples) {
			const w = t.x1 - t.x0, d = t.z1 - t.z0, ry = t.roofY;
			// gold cornice band round the roof slab
			add(new BoxGeometry(w - .3, .3, d - .3), gold, t.cx, ry + .15, t.cz);
			if (Math.min(w, d) > 12) {
				// big temples: a round drum (embedded slightly into cornice to avoid coplanar bottom flicker) and golden dome
				const R = Math.min(w, d) * .3;
				add(new CylinderGeometry(R, R, 1.68, 24), marble, t.cx, ry + 1.08, t.cz);
				add(new SphereGeometry(R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), gold, t.cx, ry + 1.88, t.cz);
				add(new ConeGeometry(.35, 2.4, 8), gold, t.cx, ry + 1.88 + R + 1.1, t.cz);
			} else {
				// smaller temples: solid closed triangular pediment roof with outward-wound faces (no coplanar base or side:2)
				const alongX = w >= d, span = (alongX ? d : w) - .4, len = (alongX ? w : d) - .4, hh = span * .28;
				const hx = alongX ? len / 2 : span / 2, hz = alongX ? span / 2 : len / 2, y0 = ry + .28;
				const P = alongX
					? [[-hx, 0, -hz], [-hx, 0, hz], [-hx, hh, 0], [hx, 0, -hz], [hx, 0, hz], [hx, hh, 0]]
					: [[-hx, 0, -hz], [hx, 0, -hz], [0, hh, -hz], [-hx, 0, hz], [hx, 0, hz], [0, hh, hz]];
				// orient every exterior face outward from prism centroid (0, hh/3, 0)
				const rawTris = [[0, 2, 1], [3, 4, 5], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 4]];
				const pos = [];
				const cyC = hh / 3;
				for (const [a1, b1, c1] of rawTris) {
					const A = P[a1], B = P[b1], C = P[c1];
					const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
					const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
					const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
					const mx = (A[0] + B[0] + C[0]) / 3, my = (A[1] + B[1] + C[1]) / 3 - cyC, mz = (A[2] + B[2] + C[2]) / 3;
					const order = nx * mx + ny * my + nz * mz >= 0 ? [A, B, C] : [A, C, B];
					for (const pt of order) pos.push(pt[0], pt[1], pt[2]);
				}
				const pg = new BufferGeometry();
				pg.setAttribute("position", new Float32BufferAttribute(pos, 3));
				pg.computeVertexNormals();
				const uv = new Float32Array(pos.length / 3 * 2);
				for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = (pos[i * 3] + pos[i * 3 + 2]) / 3.2; uv[i * 2 + 1] = pos[i * 3 + 1] / 3.2; }
				pg.setAttribute("uv", new BufferAttribute(uv, 2));
				add(pg, gold, t.cx, y0, t.cz);
			}
			// the temple holding the key glows softly from inside
			if (t.hasKey) {
				const glowMat = new SpriteMaterial({ map: getTextures().glow, color: new Color(1, .85, .4), blending: 2, depthWrite: false, transparent: true, opacity: .14 });
				const gl = new Sprite(glowMat);
				gl.scale.set(6, 6, 1);
				gl.position.set(t.cx, t.floorY + 2, t.cz);
				this.realmGroup.add(gl);
				this.mats.push(glowMat);
			}
		}
	}
	_throne(level, r) {
		const cs = level.cell, y = r.floor ?? 0;
		const gold = createRetroMaterial({ map: getTextures().wall_gold, roughness: .3, metalness: .85, bumpScale: .02, tint: [.9, .8, .64] });
		const robe = createRetroMaterial({ map: getTextures().floor_cloud, roughness: .9, metalness: 0, tint: [1.15, 1.12, 1.05], rim: .25 });
		const skin = createRetroMaterial({ map: getTextures().floor_cloud, roughness: .8, metalness: 0, tint: [1.05, .82, .66], rim: .2 });
		const hair = createRetroMaterial({ map: getTextures().floor_cloud, roughness: .9, metalness: 0, tint: [1.2, 1.2, 1.2], rim: .3 });
		this.mats.push(gold, robe, skin, hair);
		const add = (geo, mat, x, yy, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
			const m = new Mesh(geo, mat);
			m.position.set(x, yy, z);
			m.rotation.set(rx, ry, rz);
			m.scale.set(sx, sy, sz);
			this.realmGroup.add(m);
			this.geos.push(geo);
			return m;
		};
		// two rows of golden pillars along the hall
		for (const px of [r.x + 1.1, r.x + r.w - 1.1]) for (let pz = r.z + 3; pz < r.z + r.h - .5; pz += 2) {
			const X = px * cs, Z = pz * cs;
			add(new CylinderGeometry(.75, .85, 16, 14, 8), gold, X, y + 8, Z);
			add(new BoxGeometry(2.2, .6, 2.2), gold, X, y + 16.2, Z);
			add(new BoxGeometry(2.2, .5, 2.2), gold, X, y + .25, Z);
		}
		// God on a throne of gold, at the far (north) end, facing the hall
		const GX = (r.x + r.w / 2) * cs, GZ = (r.z + 1.7) * cs;
		this.godPos = new Vector3(GX, y, GZ);
		add(new BoxGeometry(12, 1, 7), gold, GX, y + .5, GZ - .5);
		add(new BoxGeometry(9, 1, 5.5), gold, GX, y + 1.5, GZ - .8);
		// the seat: its front edge stops just behind God's legs (it used to stick out past his knees and sliced
		// through the robe, so the lap and the lower robe looked like separate pieces); it reaches down to the step
		add(new BoxGeometry(5.2, 2, 2.4), gold, GX, y + 3, GZ - 1.05);
		add(new BoxGeometry(5.6, 9, 1), gold, GX, y + 7, GZ - 2.6);
		for (const sx of [-1, 1]) add(new BoxGeometry(.8, 1.6, 3.4), gold, GX + sx * 2.6, y + 4.6, GZ - .6);
		for (let k = 0; k < 15; k++) {
			const a = (k / 14 - .5) * Math.PI * 1.1;
			add(new ConeGeometry(.35, 4.5, 6), gold, GX + Math.sin(a) * 3.6, y + 11 + Math.cos(a) * 3.6, GZ - 2.75, 0, 0, -a);
		}
		// God, modelled in Blender (tools/blender/models/god.py): an androgynous figure with long hair, a long white
		// robe and a red sash, seated on the throne at about 3.6x human size, facing the hall
		const GS = 3.6, gy = y + 2.0, gz = GZ - .53;
		const godMats = {
			robe: createRetroMaterial({ map: getTextures().floor_cloud, roughness: .9, metalness: 0, tint: [1.12, 1.1, 1.05] }),
			skin: createRetroMaterial({ map: getTextures().floor_cloud, roughness: .8, metalness: 0, tint: [1.0, .78, .62] }),
			hair: createRetroMaterial({ map: getTextures().floor_cloud, roughness: .9, metalness: 0, tint: [.82, .62, .38] }),
			sash: createRetroMaterial({ map: getTextures().floor_cloud, roughness: .85, metalness: 0, tint: [.85, .08, .06] }),
			eye: new MeshBasicMaterial({ color: new Color(.25, .38, .6) }),
			dark: createRetroMaterial({ map: getTextures().floor_cloud, roughness: .9, metalness: 0, tint: [.3, .2, .14] })
		};
		// glowing aura: a soft golden shell just outside the body, brightest at the silhouette, gently pulsing
		const auraMat = new ShaderMaterial({
			uniforms: { uTime: SHARED_UNIFORMS.uTime, uColor: { value: new Color(1, .86, .5) } },
			vertexShader: `varying vec3 vN; varying vec3 vV;
				void main() { vec4 mv = modelViewMatrix * vec4(position + normal * 0.035, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
			fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
				void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float pulse = 0.8 + 0.2 * sin(uTime * 1.6);
					gl_FragColor = vec4(uColor * (0.25 + 1.6 * f) * pulse, (0.12 + 0.75 * f) * pulse); }`,
			transparent: true, depthWrite: false, blending: 2
		});
		this.mats.push(auraMat);
		for (const [slot, mat] of Object.entries(godMats)) {
			const data = ENEMY_MESHES[`god|body|main|${slot}`];
			this.mats.push(mat);
			if (!data) continue;
			const geo = decodeBakedMesh(data, 1.2);
			const m = add(geo, mat, GX, gy, gz, 0, Math.PI, 0);
			m.scale.setScalar(GS);
			if (slot === "eye" || slot === "dark") continue;
			const aura = add(geo, auraMat, GX, gy, gz, 0, Math.PI, 0);
			aura.scale.setScalar(GS);
			aura.renderOrder = 5;
		}
		// a wide warm light glowing round the whole figure
		const auraGlowMat = new SpriteMaterial({ map: getTextures().glow, color: new Color(1, .88, .55), blending: 2, depthWrite: false, transparent: true, opacity: .3 });
		const auraGlow = new Sprite(auraGlowMat);
		auraGlow.scale.set(9, 11, 1);
		auraGlow.position.set(GX, gy + 3.2, gz + .4);
		this.realmGroup.add(auraGlow);
		this.mats.push(auraGlowMat);
		const halo = add(new TorusGeometry(1.3, .12, 8, 32), new MeshBasicMaterial({ color: new Color(1, .86, .45).multiplyScalar(1.5) }), GX, y + 8.3, GZ - 1.3);
		this.halo = halo;
		const glowMat = new SpriteMaterial({ map: getTextures().glow, color: new Color(1, .9, .6), blending: 2, depthWrite: false, transparent: true, opacity: .35 });
		const glow = new Sprite(glowMat);
		glow.scale.set(11, 11, 1);
		glow.position.set(GX, y + 7.2, GZ - 1.2);
		this.realmGroup.add(glow);
		this.mats.push(glowMat);
	}
	setRealmVisible(show, levelMesh, propsView) {
		this.realmGroup.visible = show;
		if (levelMesh) {
			for (const ch of levelMesh.children) {
				if (/^(floor|wall|ceil)_(cloud|gold)$/.test(ch.name)) ch.visible = show;
			}
		}
		if (propsView?.heavenGroup) propsView.heavenGroup.visible = show;
	}
	update(time, camY, camX, camZ, level, levelMesh, propsView) {
		// Hide floating Heaven realm geometry when viewing from outside Heaven (e.g. nighttime Moon Tower bridges)
		const showRealm = shouldShowHeavenRealm(camX, camY, camZ, level);
		this.setRealmVisible(showRealm, levelMesh, propsView);
		// the sea of clouds is a huge disc at heaven's height: never inside the Moon Tower level (it sliced through
		// the top of the towers as a white floor), only out on the cloud path and in heaven itself
		if (this.sea) this.sea.visible = showRealm && camY > this.y - 12 && !(level && camX != null && level.inTowerArea(camX, camZ));
		if (this.seaTex) this.seaTex.offset.set(time * .002, time * .0013);
		if (this.halo) this.halo.rotation.z = Math.sin(time * .5) * .05;
		// fog veils: the light inside only comes on as the gate in front of it opens (Johnny)
		if (this.veils && level && level.gates) for (const vl of this.veils) {
			const g = level.gates.find((gg) => gg.level === vl.v.gate);
			const target = g ? Math.max(0, Math.min(1, g.open || 0)) : 1;
			vl.open += (target - vl.open) * .08;
			const f = vl.open;
			for (const m of vl.fogMats) m.uniforms.uGlow.value = f;
			vl.glowMat.opacity = .2 * f;
			vl.beamMat.color.setRGB(.1 * f, .105 * f, .12 * f);
			for (const t of level.torches) if (t.veilGate === vl.v.gate) t.intensity = t.veilMax * f;
		}
	}
	dispose() {
		for (const g of this.geos) g.dispose();
		for (const m of this.mats) m.dispose();
		this.puffTex?.dispose();
		this.seaTex?.dispose();
	}
};

// ===== fake light beams + floating dust =====
// A reusable helper: soft translucent cones (glow, no depth write) with a vertical fade-out, and one
// lightweight point cloud of dust motes drifting slowly inside all the beams.
function makeShaftGradientTexture() {
	const c = document.createElement("canvas");
	c.width = 4;
	c.height = 128;
	const g = c.getContext("2d");
	const gr = g.createLinearGradient(0, 0, 0, 128);
	gr.addColorStop(0, "rgba(255,255,255,1)");
	gr.addColorStop(.25, "rgba(255,255,255,.7)");
	gr.addColorStop(.65, "rgba(255,255,255,.22)");
	gr.addColorStop(1, "rgba(255,255,255,0)");
	g.fillStyle = gr;
	g.fillRect(0, 0, 4, 128);
	const t = new CanvasTexture(c);
	t.colorSpace = SRGBColorSpace;
	return t;
}
var LightShafts = class {
	constructor() {
		this.group = new Group();
		this.group.name = "light_shafts";
		this.grad = makeShaftGradientTexture();
		this.uniforms = { tGrad: { value: this.grad }, uTime: SHARED_UNIFORMS.uTime };
		this.mat = new ShaderMaterial({
			uniforms: { ...this.uniforms, uColor: { value: new Color(COOL_MOON[0], COOL_MOON[1], COOL_MOON[2]).multiplyScalar(.16) } },
			vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
			fragmentShader: `uniform sampler2D tGrad; uniform vec3 uColor; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main() {
  float g = texture2D(tGrad, vec2(0.5, 1.0 - vUv.y)).r;
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);   // soft sides, no hard outline
  float shimmer = 0.9 + 0.1 * sin(uTime * 0.7 + vUv.x * 12.0);
  gl_FragColor = vec4(uColor * g * edge * shimmer, 1.0);
}`,
			blending: 2,
			transparent: true,
			depthWrite: false,
			side: 2,
			toneMapped: false
		});
		this.dustPos = [];
		this.dustSeed = [];
		this.dust = null;
	}
	/** Add one beam: top centre (x, y, z), length, top/bottom radius, tilt (radians) and how many dust motes. */
	addShaft(x, y, z, len, rTop, rBot, tiltX = 0, tiltZ = 0, motes = 30) {
		const geo = new CylinderGeometry(rTop, rBot, len, 16, 1, true);
		geo.translate(0, -len / 2, 0);
		const m = new Mesh(geo, this.mat);
		m.position.set(x, y, z);
		m.rotation.set(tiltX, 0, tiltZ);
		m.renderOrder = 5;
		m.frustumCulled = true;
		this.group.add(m);
		m.updateMatrix();
		const v = new Vector3();
		for (let i = 0; i < motes; i++) {
			const f = Math.random();
			const r = (rTop + (rBot - rTop) * f) * Math.sqrt(Math.random()) * .85;
			const a = Math.random() * Math.PI * 2;
			v.set(Math.cos(a) * r, -f * len, Math.sin(a) * r).applyMatrix4(m.matrix);
			this.dustPos.push(v.x, v.y, v.z);
			this.dustSeed.push(Math.random() * 100, len * f, len);
		}
		return m;
	}
	/** Call once after all beams are added: builds the single dust cloud. */
	finish() {
		if (!this.dustPos.length) return;
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(this.dustPos, 3));
		geo.setAttribute("aSeed", new Float32BufferAttribute(this.dustSeed, 3));
		const mat = new ShaderMaterial({
			uniforms: { uTime: SHARED_UNIFORMS.uTime, uColor: { value: new Color(.75, .85, 1).multiplyScalar(.55) } },
			vertexShader: `attribute vec3 aSeed; uniform float uTime; varying float vA;
void main() {
  float t = uTime * 0.12 + aSeed.x;
  vec3 p = position + vec3(sin(t * 1.3) * 0.18, sin(t * 0.7) * 0.25, cos(t * 1.1) * 0.18);
  vA = (0.5 + 0.5 * sin(t * 2.3)) * (1.0 - aSeed.y / max(aSeed.z, 0.01));   // twinkle, fade towards the floor
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(18.0 / -mv.z, 1.0, 3.0);
  gl_Position = projectionMatrix * mv;
}`,
			fragmentShader: `uniform vec3 uColor; varying float vA; void main() { gl_FragColor = vec4(uColor * vA, 1.0); }`,
			blending: 2,
			transparent: true,
			depthWrite: false,
			toneMapped: false
		});
		this.dust = new Points(geo, mat);
		this.dust.frustumCulled = false;
		this.group.add(this.dust);
	}
	dispose() {
		this.group.traverse((o) => {
			if (o.geometry) o.geometry.dispose();
		});
		this.dust?.material.dispose();
		this.mat.dispose();
		this.grad.dispose();
	}
};
/**
 * Iron ceiling grates in the castle's indoor rooms (about one per room, two in big rooms), each with
 * a cool-blue moonlight beam + dust below it. Returns { group, grates } — grates feed the LightRig spotlights.
 */
function buildCeilingGrates(level) {
	const group = new Group();
	group.name = "ceiling_grates";
	const shafts = new LightShafts();
	const grates = [];
	if (GREYBOX_MODE) return { group, grates, shafts };
	const cs = level.cell;
	let seed = (level.seed >>> 0) * 13 + 5 || 1;
	const rand = () => {
		seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 3266489917 >>> 0;
		seed ^= seed >>> 13;
		return (seed >>> 0) / 4294967296;
	};
	const clearOfCatwalks = (x, z, pad) => {
		for (const cw of level.catwalks || []) {
			if (x >= cw.x0 - pad && x <= cw.x1 + pad && z >= cw.z0 - pad && z <= cw.z1 + pad) return false;
		}
		return true;
	};
	const byRegion = new Map();
	for (let cz = 1; cz < level.size - 1; cz++) for (let cx = 1; cx < level.size - 1; cx++) {
		if (level.isSolid(cx, cz)) continue;
		const i = level.idx(cx, cz);
		const theme = level.theme[i];
		// no moonlit grates in the forest, outdoors, or in hell (its caves are lit only by fire)
		if (theme === "forest" || theme === "hell" || theme === "rock" || level.outdoor[i] === 1 || level.pit[i] === 1 || level.slopeDir[i] !== 0 || level.isStairsCell[i] === 1) continue;
		const x = (cx + .5) * cs, z = (cz + .5) * cs;
		if (level.inTowerArea && level.inTowerArea(x, z)) continue;
		const fy = level.floorY[i], cy = level.ceil[i];
		if (!(cy - fy >= 3.4 && cy - fy < 14)) continue;
		// keep clear of raised platforms, walkways and sloped ramps so ceiling light shafts never pass through them
		if (!clearOfCatwalks(x, z, 3.2)) continue;
		// keep clear of torches so the cool beam reads on its own
		if (level.torches.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
		const rid = level.regionOf[i] || "?";
		(byRegion.get(rid) || byRegion.set(rid, []).get(rid)).push({ x, z, fy, cy });
	}
	for (const cells of byRegion.values()) {
		const n = cells.length >= 30 ? 2 : cells.length >= 6 ? 1 : 0;
		for (let k = 0; k < n; k++) {
			const c = cells[Math.floor(rand() * cells.length)];
			if (grates.some((g) => Math.hypot(g.x - c.x, g.z - c.z) < cs * 2)) continue;
			const tx = (rand() - .5) * 1.2, tz = (rand() - .5) * 1.2;
			// clamp the beam if any raised platform or solid obstacle lies beneath its tilted path
			const fullDrop = Math.max(.1, c.cy - c.fy);
			let stopY = c.fy;
			for (let s = 1; s <= 10; s++) {
				const f = s / 10;
				const sx = c.x + (tx / 6) * (f * fullDrop);
				const sz = c.z + (tz / 6) * (f * fullDrop);
				const rad = .95 + (1.6 - .95) * f;
				for (const cw of level.catwalks || []) {
					if (sx < cw.x0 - rad || sx > cw.x1 + rad || sz < cw.z0 - rad || sz > cw.z1 + rad) continue;
					const cxCl = Math.max(cw.x0, Math.min(cw.x1, sx));
					const czCl = Math.max(cw.z0, Math.min(cw.z1, sz));
					const top = level.catwalkTopAt(cw, cxCl, czCl, .05);
					if (top !== null && top < c.cy - .2 && top > stopY) stopY = top;
				}
				for (const ob of level.obstacles || []) {
					if (sx < ob.x0 - rad || sx > ob.x1 + rad || sz < ob.z0 - rad || sz > ob.z1 + rad) continue;
					if (ob.maxY < c.cy - .2 && ob.maxY > stopY) stopY = ob.maxY;
				}
			}
			const drop = Math.max(.5, c.cy - stopY);
			const len = drop + (stopY === c.fy ? .2 : .05);
			const rBot = .95 + (1.6 - .95) * Math.min(1, drop / fullDrop);
			const dist = Math.min(15, Math.max(3, drop + (stopY === c.fy ? 3 : .8)));
			grates.push({ x: c.x, y: c.cy - .08, z: c.z, tx, tz, dist, grate: true, color: COOL_MOON, intensity: 1 });
			shafts.addShaft(c.x, c.cy - .05, c.z, len, .95, rBot, -Math.atan2(tz, 6), Math.atan2(tx, 6), 34);
		}
	}
	shafts.finish();
	group.add(shafts.group);
	// the grate itself: a glowing cool "sky" square behind a lit iron frame and bars
	const atlas = getTextures();
	const ironMat = createRetroMaterial({ map: atlas.iron, roughness: .4, metalness: .7, bumpScale: .02 });
	const skyMat = new MeshBasicMaterial({
		color: new Color(COOL_MOON[0], COOL_MOON[1], COOL_MOON[2]).multiplyScalar(1.7),
		toneMapped: true,
		polygonOffset: true,
		polygonOffsetFactor: -1,
		polygonOffsetUnits: -2
	});
	const parts = [];
	const box = (w, h, d, x, y, z) => {
		const g = new BoxGeometry(w, h, d);
		g.translate(x, y, z);
		parts.push(g);
	};
	const S = 1.5;
	// non-overlapping frame corners and stepped crossbars (eliminates all coplanar grate z-fighting)
	box(S + .12, .1, .12, 0, 0, -S / 2);
	box(S + .12, .1, .12, 0, 0, S / 2);
	box(.12, .1, S - .12, -S / 2, 0, 0);
	box(.12, .1, S - .12, S / 2, 0, 0);
	for (let k = 1; k < 5; k++) {
		box(.05, .07, S - .12, -S / 2 + k * S / 5, -.006, 0);
		box(S - .12, .056, .05, 0, -.018, -S / 2 + k * S / 5);
	}
	const barGeo = mergeGeometries(parts.map((g) => g.toNonIndexed()));
	parts.forEach((g) => g.dispose());
	const skyGeo = new PlaneGeometry(S, S);
	skyGeo.rotateX(Math.PI / 2);
	for (const g of grates) {
		const bars = new Mesh(barGeo, ironMat);
		bars.position.set(g.x, g.y + .02, g.z);
		const sky = new Mesh(skyGeo, skyMat);
		sky.position.set(g.x, g.y + .055, g.z);
		group.add(sky, bars);
	}
	return { group, grates, shafts };
}

// ===== enemyMesh =====
var p = (slot, kind, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0, extra) => ({
	slot,
	kind,
	sx,
	sy,
	sz,
	x,
	y,
	z,
	rx,
	ry,
	rz,
	...extra
});
// Enemy models are filled in below (PART_BLUEPRINTS.<type> = ...); knight armor pieces too.
var KNIGHT_ARMOR_BLUEPRINTS = {};
var PART_BLUEPRINTS = {};
// ---- demon-style organic enemy models (built from tapered limbs, joints, horns, claws) ----
var _hq = new Quaternion();
var _he = new Euler();
var _hd = new Vector3();
var _hy = new Vector3(0, 1, 0);
function _orient(a, b) {
	_hd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
	const len = _hd.length();
	_hd.divideScalar(len || 1);
	_hq.setFromUnitVectors(_hy, _hd);
	_he.setFromQuaternion(_hq, "XYZ");
	return { len, rx: _he.x, ry: _he.y, rz: _he.z };
}
var mid3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
// tapered limb a -> b, radius r0 at a and r1 at b
function lmb(slot, a, b, r0, r1, o = {}) {
	const k = _orient(a, b);
	const m = mid3(a, b);
	const ez = o.ez ?? 1;
	const ex = o.ex ?? 1;
	return p(slot, "cyl", r0 * 2 * ex, k.len, r0 * 2 * ez, m[0], m[1], m[2], k.rx, k.ry, k.rz, {
		seg: o.seg ?? 10,
		topScale: r1 / r0
	});
}
function bll(slot, c, rx, ry = rx, rz = rx, o = {}) {
	return p(slot, "sphere", rx * 2, ry * 2, rz * 2, c[0], c[1], c[2], o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, { seg: o.seg ?? 10 });
}
function spk(slot, a, b, r, sg = 6) {
	const k = _orient(a, b);
	const m = mid3(a, b);
	return p(slot, "cone", r * 2, k.len, r * 2, m[0], m[1], m[2], k.rx, k.ry, k.rz, { seg: sg });
}
// curved tapering horn / tail / tendril through a list of points
function crv(slot, pts, r0, r1, o = {}) {
	const out = [];
	const n = pts.length - 1;
	for (let i = 0; i < n; i++) {
		const ra = r0 + (r1 - r0) * (i / n);
		const rb = r0 + (r1 - r0) * ((i + 1) / n);
		out.push(lmb(slot, pts[i], pts[i + 1], ra, rb, { seg: o.seg ?? 8 }));
		if (i > 0) out.push(bll(slot, pts[i], ra, ra, ra, { seg: o.seg ?? 8 }));
	}
	if (o.tip) out.push(spk(slot, pts[n], [pts[n][0] + (pts[n][0] - pts[n - 1][0]) * .6, pts[n][1] + (pts[n][1] - pts[n - 1][1]) * .6, pts[n][2] + (pts[n][2] - pts[n - 1][2]) * .6], r1, o.seg ?? 8));
	return out;
}
function flap(slot, x, y, z, w, h, rx = 0, rz = 0) {
	return p(slot, "box", w, h, .022, x, y, z, rx, 0, rz);
}
// parametric humanoid arm. cfg: m main slot, j joint slot, c claw slot
function hArm(s, c) {
	const o = [];
	const sh = [-s * .03, .27, 0];
	const el = [s * .01, -.02, -.01];
	const wr = [s * .0, -.3, -.04];
	o.push(bll(c.m, [sh[0], .28, 0], c.sh, c.sh * .88, c.sh * .92, { seg: 12 }));
	o.push(lmb(c.m, sh, el, c.u0, c.u1, { seg: 12 }));
	o.push(bll(c.m, [s * .0, .12, -.03], c.u0 * .9, c.u0 * .75, c.u0 * .8, { seg: 9 }));
	o.push(bll(c.j, el, c.u1 * 1.02, c.u1 * 1.02, c.u1 * 1.02, { seg: 9 }));
	o.push(lmb(c.m, el, wr, c.f0, c.f1, { seg: 10 }));
	o.push(bll(c.m, [0, -.09, -.02], c.f0 * .95, c.f0 * 1.05, c.f0 * .9, { seg: 8 }));
	o.push(bll(c.j, [0, -.3, -.04], c.f1 * 1.05, c.f1 * 1.05, c.f1 * 1.05, { seg: 8 }));
	o.push(bll(c.m, [0, -.37, -.05], c.f1 * 1.15, c.f1 * 1.35, c.f1 * .85, { seg: 8 }));
	const cl = c.claws ?? 3;
	for (let i = 0; i < cl; i++) {
		const t = cl === 1 ? 0 : i / (cl - 1) - .5;
		const x = t * c.f1 * 2.1;
		o.push(lmb(c.m, [x, -.4, -.06], [x * 1.1, -.5, -.11], c.f1 * .32, c.f1 * .24, { seg: 5 }));
		o.push(spk(c.c, [x * 1.1, -.5, -.11], [x * 1.25, -.5 - (c.clawLen ?? .16), -.2], c.f1 * .26, 5));
	}
	o.push(spk(c.c, [-s * c.f1 * .9, -.37, -.07], [-s * c.f1 * 1.6, -.46, -.17], c.f1 * .24, 5));
	return o;
}
// parametric humanoid leg
function hLeg(s, c) {
	const o = [];
	const hip = [0, .33, .01];
	const kn = [0, .0, -.05];
	const an = [0, -.29, .03];
	o.push(bll(c.m, [0, .33, 0], c.t0 * 1.02, c.t0, c.t0, { seg: 12 }));
	o.push(lmb(c.m, hip, kn, c.t0, c.t1, { seg: 12 }));
	o.push(bll(c.m, [0, .17, -.05], c.t0 * .85, c.t0 * .85, c.t0 * .8, { seg: 9 }));
	o.push(bll(c.j, kn, c.t1 * 1.05, c.t1 * 1.05, c.t1 * 1.05, { seg: 9 }));
	o.push(lmb(c.m, kn, an, c.s0, c.s1, { seg: 10 }));
	o.push(bll(c.m, [0, -.1, .02], c.s0 * .85, c.s0 * 1.0, c.s0 * .85, { seg: 8 }));
	o.push(bll(c.j, an, c.s1 * 1.1, c.s1 * 1.1, c.s1 * 1.1, { seg: 8 }));
	o.push(bll(c.f, [0, -.345, -.07], c.s1 * 1.5, c.s1 * .7, c.s1 * 2.5, { seg: 8 }));
	const toes = c.toes ?? 3;
	for (let i = 0; i < toes; i++) {
		const t = toes === 1 ? 0 : i / (toes - 1) - .5;
		const x = t * c.s1 * 2;
		o.push(spk(c.c, [x, -.35, -.15], [x * 1.3, -.37, -.15 - (c.toeLen ?? .17)], c.s1 * .38, 5));
	}
	o.push(spk(c.c, [0, -.32, .05], [0, -.29, .05 + (c.heel ?? .1)], c.s1 * .35, 5));
	if (c.kneeSpike) o.push(spk(c.c, [0, 0, -.1], [0, .04, -.1 - c.kneeSpike], c.t1 * .4, 5));
	return o;
}
var DEMON = {};
DEMON.fiendLeg = (s) => [
	...hLeg(s, { m: "skin", j: "skin", f: "dark", c: "bone", t0: .17, t1: .12, s0: .115, s1: .075, toes: 3, toeLen: .15, heel: .12, kneeSpike: .17 }),
	spk("bone", [s * .1, .05, -.03], [s * .23, .11, .0], .04, 5),
	spk("bone", [0, -.1, -.08], [0, -.05, -.2], .035, 5),
	spk("bone", [0, -.2, .06], [0, -.14, .17], .032, 5)
];
DEMON.fiendArm = (s) => [
	...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .22, u0: .15, u1: .11, f0: .12, f1: .075, claws: 3, clawLen: .17 }),
	spk("bone", [-s * .03, .34, 0], [-s * .05, .55, -.04], .06, 6),
	spk("bone", [s * .1, .32, .0], [s * .27, .45, .02], .05, 6),
	spk("bone", [s * .0, .3, .1], [s * .0, .43, .24], .045, 6),
	spk("bone", [s * .02, -.02, .06], [s * .08, .0, .27], .045, 5),
	spk("bone", [s * .06, -.12, .0], [s * .17, -.1, .0], .03, 5),
	bll("bone", [s * .09, .08, -.06], .035),
	bll("bone", [-s * .08, -.1, -.08], .03)
];
DEMON.fiendTorso = () => [
	bll("skin", [0, .13, .0], .34, .27, .21, { seg: 12 }),
	bll("skin", [-.17, .15, -.1], .2, .15, .13, { seg: 10 }),
	bll("skin", [.17, .15, -.1], .2, .15, .13, { seg: 10 }),
	bll("skin", [0, .3, .05], .35, .13, .17, { seg: 10 }),
	bll("skin", [-.29, .27, .02], .17, .15, .17, { seg: 9 }),
	bll("skin", [.29, .27, .02], .17, .15, .17, { seg: 9 }),
	lmb("skin", [0, .02, 0], [0, -.2, 0], .26, .2, { seg: 12, ez: .78 }),
	bll("skin", [-.075, -.04, -.14], .08, .06, .04, { seg: 7 }),
	bll("skin", [.075, -.04, -.14], .08, .06, .04, { seg: 7 }),
	bll("skin", [-.075, -.14, -.12], .075, .06, .04, { seg: 7 }),
	bll("skin", [.075, -.14, -.12], .075, .06, .04, { seg: 7 }),
	bll("skin", [0, -.3, 0], .24, .1, .17, { seg: 10 }),
	p("metal", "torus", .23, .23, .23, 0, -.25, 0, Math.PI / 2, 0, 0, { seg: 12, tube: .03 }),
	bll("bone", [0, -.27, -.19], .1, .11, .06, { seg: 8 }),
	bll("dark", [-.07, -.285, -.215], .02),
	bll("dark", [.07, -.285, -.215], .02),
	// hide skirt flaps with ragged edges
	flap("cloth", -.17, -.39, -.17, .11, .22, .1, .08),
	flap("cloth", -.06, -.41, -.19, .1, .26, .06),
	flap("cloth", .06, -.4, -.19, .1, .24, .08),
	flap("cloth", .17, -.39, -.17, .11, .21, .1, -.08),
	flap("cloth", -.14, -.4, .17, .13, .22, -.1, -.06),
	flap("cloth", .0, -.42, .2, .14, .26, -.1),
	flap("cloth", .14, -.4, .17, .13, .22, -.1, .06),
	// back ridge spines
	spk("bone", [0, .34, .16], [0, .5, .3], .06, 6),
	spk("bone", [0, .22, .2], [0, .33, .37], .055, 6),
	spk("bone", [0, .1, .21], [0, .18, .38], .05, 6),
	spk("bone", [0, -.02, .2], [0, .02, .35], .045, 6),
	spk("bone", [0, -.14, .18], [0, -.12, .3], .04, 6),
	// sternum / rib nodules
	spk("bone", [0, .26, -.18], [0, .3, -.27], .035, 5),
	spk("bone", [-.14, .2, -.17], [-.2, .22, -.26], .03, 5),
	spk("bone", [.14, .2, -.17], [.2, .22, -.26], .03, 5),
	bll("bone", [-.24, .0, -.07], .035),
	bll("bone", [.24, .04, -.06], .03)
];
DEMON.fiendHead = () => {
	const o = [
		bll("skin", [0, .06, .02], .25, .23, .26, { seg: 12 }),
		bll("skin", [0, .13, -.14], .27, .05, .11, { seg: 8, rx: .3 }),
		bll("skin", [-.11, .1, -.2], .1, .045, .06, { seg: 7, rz: -.35 }),
		bll("skin", [.11, .1, -.2], .1, .045, .06, { seg: 7, rz: .35 }),
		lmb("skin", [0, .01, -.16], [0, -.03, -.33], .11, .075, { seg: 9, ex: 1.15, ez: .8 }),
		bll("skin", [0, -.015, -.34], .085, .05, .05, { seg: 8 }),
		bll("dark", [-.035, -.02, -.375], .015),
		bll("dark", [.035, -.02, -.375], .015),
		bll("skin", [-.15, -.02, -.1], .07, .07, .07, { seg: 7 }),
		bll("skin", [.15, -.02, -.1], .07, .07, .07, { seg: 7 }),
		// mouth: dark cavity, jaw, teeth
		bll("dark", [0, -.085, -.2], .12, .035, .14, { seg: 8 }),
		lmb("skin", [0, -.1, -.03], [0, -.145, -.27], .1, .07, { seg: 9, ex: 1.25, ez: .75 }),
		bll("skin", [0, -.15, -.29], .06, .04, .04, { seg: 7 }),
		bll("skin", [0, -.18, -.12], .1, .05, .1, { seg: 8 }),
		spk("bone", [-.085, -.1, -.26], [-.095, -.19, -.28], .02, 5),
		spk("bone", [.085, -.1, -.26], [.095, -.19, -.28], .02, 5),
		spk("bone", [-.04, -.1, -.31], [-.04, -.17, -.32], .018, 5),
		spk("bone", [.04, -.1, -.31], [.04, -.17, -.32], .018, 5),
		spk("bone", [-.07, -.12, -.27], [-.075, -.05, -.27], .02, 5),
		spk("bone", [.07, -.12, -.27], [.075, -.05, -.27], .02, 5),
		spk("bone", [-.03, -.135, -.3], [-.03, -.08, -.3], .015, 5),
		spk("bone", [.03, -.135, -.3], [.03, -.08, -.3], .015, 5),
		// tusks from lower jaw sweeping up
		...crv("bone", [[-.1, -.15, -.24], [-.14, -.1, -.3], [-.13, .0, -.32]], .026, .008, { seg: 5 }),
		...crv("bone", [[.1, -.15, -.24], [.14, -.1, -.3], [.13, .0, -.32]], .026, .008, { seg: 5 }),
		// glowing eyes in deep sockets under the brow
		bll("dark", [-.085, .075, -.2], .06, .045, .035, { seg: 7 }),
		bll("dark", [.085, .075, -.2], .06, .045, .035, { seg: 7 }),
		p("eye", "sphere", .06, .032, .03, -.085, .07, -.228, 0, 0, -.2, { seg: 6 }),
		p("eye", "sphere", .06, .032, .03, .085, .07, -.228, 0, 0, .2, { seg: 6 }),
		// neck
		lmb("skin", [0, -.12, .06], [0, -.24, .03], .12, .15, { seg: 9 }),
		// ears + cheek spikes + chin
		spk("skin", [-.2, .05, .02], [-.38, .12, .08], .05, 5),
		spk("skin", [.2, .05, .02], [.38, .12, .08], .05, 5),
		spk("bone", [-.17, -.03, -.12], [-.26, -.07, -.17], .03, 5),
		spk("bone", [.17, -.03, -.12], [.26, -.07, -.17], .03, 5),
		spk("bone", [0, -.2, -.14], [0, -.3, -.2], .03, 5)
	];
	for (const s of [-1, 1]) {
		o.push(bll("bone", [s * .14, .17, .0], .075, .07, .075, { seg: 8 }));
		o.push(...crv("bone", [[s * .14, .17, .0], [s * .24, .24, .06], [s * .34, .38, .06], [s * .36, .54, -.04], [s * .29, .66, -.2], [s * .2, .7, -.32]], .085, .014, { seg: 8 }));
		o.push(spk("bone", [s * .2, .7, -.32], [s * .14, .7, -.42], .014, 5));
		o.push(spk("bone", [s * .24, .26, -.02], [s * .31, .3, -.1], .04, 5));
		o.push(spk("bone", [s * .1, .27, .06], [s * .12, .4, .16], .04, 5));
	}
	return o;
};

PART_BLUEPRINTS.fiend = {
	legL: DEMON.fiendLeg(-1),
	legR: DEMON.fiendLeg(1),
	torso: DEMON.fiendTorso(),
	armL: DEMON.fiendArm(-1),
	armR: DEMON.fiendArm(1),
	head: DEMON.fiendHead()
};

// ---- Forest animals (they share the same hitbox skeleton as everything else) ----
// ---- Stone Gargoyle: hunched winged demon carved from weathered stone ----
// flat triangle with a little thickness (used for the wing skin)
function tri(slot, a, b, c, t = .018) {
	return { slot, kind: "tri", pts: [a, b, c], t, sx: 1, sy: 1, sz: 1, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
}
var _lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
DEMON.gargLeg = (s) => [
	// crouched, heavy stone haunches with big talons
	...hLeg(s, { m: "skin", j: "skin", f: "skin", c: "bone", t0: .17, t1: .12, s0: .11, s1: .075, toes: 3, toeLen: .2, heel: .13, kneeSpike: .12 }),
	bll("skin", [s * .04, .2, -.07], .13, .12, .11, { seg: 9 }),
	spk("bone", [s * .06, -.1, .07], [s * .1, -.04, .2], .03, 5)
];
DEMON.gargArm = (s) => [
	...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .2, u0: .14, u1: .1, f0: .11, f1: .075, claws: 4, clawLen: .22 }),
	// stone shoulder knob and elbow spur
	bll("skin", [-s * .02, .36, .03], .14, .09, .13, { seg: 9 }),
	spk("bone", [s * .02, .38, .04], [s * .07, .52, .1], .045, 5),
	spk("bone", [s * .01, -.02, .06], [s * .04, -.02, .24], .04, 5)
];
DEMON.gargTorso = () => {
	const o = [
		// hunched barrel chest leaning forward over a narrow waist
		bll("skin", [0, .16, -.04], .3, .26, .23, { seg: 12 }),
		bll("skin", [-.13, .14, -.18], .14, .13, .08, { seg: 9 }),
		bll("skin", [.13, .14, -.18], .14, .13, .08, { seg: 9 }),
		bll("skin", [0, .34, .1], .26, .14, .2, { seg: 10 }),
		bll("skin", [-.26, .3, .02], .15, .13, .15, { seg: 9 }),
		bll("skin", [.26, .3, .02], .15, .13, .15, { seg: 9 }),
		lmb("skin", [0, .02, -.02], [0, -.24, .0], .2, .17, { seg: 10 }),
		bll("skin", [0, -.05, -.13], .13, .1, .06, { seg: 8 }),
		bll("skin", [0, -.27, .01], .2, .1, .16, { seg: 10 }),
		// cracked stone belt / loincloth plate
		p("dark", "box", .34, .07, .3, 0, -.3, 0, 0, 0, 0),
		// long whip tail with a spade tip
		...crv("skin", [[0, -.25, .14], [0, -.36, .34], [0, -.5, .52], [.05, -.62, .7], [.12, -.66, .86]], .07, .028, { seg: 7 }),
		p("bone", "cone", .16, .18, .03, .14, -.67, .96, Math.PI / 2 + .2, 0, -.4, { seg: 4 })
	];
	// ridge of spikes down the hunched back
	const spine = [[0, .44, .2], [0, .36, .28], [0, .24, .3], [0, .1, .27], [0, -.05, .22]];
	spine.forEach((pt, i) => {
		const len = .17 - i * .022;
		o.push(spk("bone", pt, [0, pt[1] + len * .55, pt[2] + len], .035 - i * .003, 5));
	});
	return o;
};
DEMON.gargHead = () => [
	// heavy skull with a jutting brow and snarling muzzle
	bll("skin", [0, .07, .02], .15, .14, .16, { seg: 12 }),
	p("skin", "box", .27, .06, .09, 0, .1, -.12, .3, 0, 0),
	bll("skin", [-.08, .095, -.14], .055, .035, .04, { seg: 7 }),
	bll("skin", [.08, .095, -.14], .055, .035, .04, { seg: 7 }),
	bll("skin", [0, .0, -.15], .1, .075, .1, { seg: 10 }),
	bll("skin", [0, .02, -.24], .07, .05, .05, { seg: 8 }),
	// nostrils
	bll("dark", [-.025, .04, -.285], .015, .012, .01, { seg: 5 }),
	bll("dark", [.025, .04, -.285], .015, .012, .01, { seg: 5 }),
	// open jaw with fangs
	p("dark", "box", .14, .04, .13, 0, -.045, -.18, .15, 0, 0),
	p("skin", "box", .15, .045, .15, 0, -.1, -.15, .35, 0, 0),
	spk("bone", [-.045, -.02, -.25], [-.05, -.085, -.255], .014, 4),
	spk("bone", [.045, -.02, -.25], [.05, -.085, -.255], .014, 4),
	spk("bone", [-.05, -.1, -.22], [-.055, -.045, -.235], .012, 4),
	spk("bone", [.05, -.1, -.22], [.055, -.045, -.235], .012, 4),
	spk("bone", [0, -.025, -.27], [0, -.06, -.275], .01, 4),
	// burning eyes deep under the brow
	p("eye", "sphere", .045, .03, .03, -.065, .065, -.15, 0, 0, -.25, { seg: 6 }),
	p("eye", "sphere", .045, .03, .03, .065, .065, -.15, 0, 0, .25, { seg: 6 }),
	// pointed bat ears
	p("skin", "cone", .08, .2, .03, -.15, .14, .03, -.2, .3, .9, { seg: 4 }),
	p("skin", "cone", .08, .2, .03, .15, .14, .03, -.2, -.3, -.9, { seg: 4 }),
	// curled ram-like horns sweeping back
	...crv("bone", [[-.08, .17, -.02], [-.14, .27, .04], [-.2, .3, .14], [-.23, .22, .23], [-.2, .12, .22]], .04, .014, { seg: 7, tip: true }),
	...crv("bone", [[.08, .17, -.02], [.14, .27, .04], [.2, .3, .14], [.23, .22, .23], [.2, .12, .22]], .04, .014, { seg: 7, tip: true }),
	// small brow spikes
	spk("bone", [-.04, .16, -.08], [-.05, .23, -.03], .015, 4),
	spk("bone", [.04, .16, -.08], [.05, .23, -.03], .015, 4)
];
// Bat wing hinged at the shoulder (pivot side*.45, .42, .22): bony arm, three long fingers, skin stretched between.
DEMON.gargWing = (s) => {
	const P = [s * .45, .42, .22];
	const E = [s * .72, .74, .32];
	const W = [s * 1.02, .9, .38];
	const F = [
		[s * 1.42, 1.02, .44],
		[s * 1.44, .52, .46],
		[s * 1.22, .1, .42],
		[s * .86, -.14, .34]
	];
	const B = [s * .3, -.12, .2];
	const o = [
		lmb("skin", P, E, .05, .04, { seg: 7 }),
		bll("skin", E, .045, .045, .045, { seg: 7 }),
		lmb("skin", E, W, .04, .03, { seg: 7 }),
		bll("skin", W, .04, .04, .04, { seg: 7 }),
		// thumb claw at the wrist
		spk("bone", W, [s * 1.0, 1.06, .34], .022, 4)
	];
	for (const f of F) o.push(lmb("skin", W, f, .024, .011, { seg: 5 }));
	for (const f of F) o.push(spk("bone", f, _lerp3(W, f, 1.1), .012, 4));
	// skin between fingers, with scalloped (pulled-in) edges
	const fan = [W, ...F];
	for (let i = 0; i < F.length - 1; i++) {
		const a = F[i], b = F[i + 1];
		const m = _lerp3(_lerp3(a, b, .5), W, .2);
		o.push(tri("cloth", W, a, m), tri("cloth", W, m, b));
	}
	// inner skin from the finger down to the arm and the body
	const last = F[F.length - 1];
	const mIn = _lerp3(_lerp3(last, B, .5), P, .18);
	o.push(tri("cloth", E, W, last), tri("cloth", P, E, last), tri("cloth", P, last, mIn), tri("cloth", P, mIn, B));
	return o;
};
PART_BLUEPRINTS.gargoyle = {
	legL: DEMON.gargLeg(-1),
	legR: DEMON.gargLeg(1),
	torso: DEMON.gargTorso(),
	wingL: DEMON.gargWing(-1),
	wingR: DEMON.gargWing(1),
	armL: DEMON.gargArm(-1),
	armR: DEMON.gargArm(1),
	head: DEMON.gargHead()
};
// ---- Detailed models for the rest of the cast (same hitboxes; only the look changes) ----
// ring of fur/feather tufts around a point: cones pointing outward and down
function tuftRing(slot, c, rx, rz, n, len, r, down = .6, a0 = 0, arc = Math.PI * 2) {
	const o = [];
	for (let i = 0; i < n; i++) {
		const a = a0 + arc * (i + .5) / n;
		const dx = Math.sin(a), dz = Math.cos(a);
		const b = [c[0] + dx * rx, c[1], c[2] + dz * rz];
		const side = len * (1 - down * .55);
		o.push(spk(slot, b, [b[0] + dx * side, b[1] - len * down, b[2] + dz * side], r, 4));
	}
	return o;
}
var mirrorX = (list) => list.map((q) => [-q[0], q[1], q[2]]);

// ================= CRYPT GHOUL: starved undead, ribs showing, ragged loincloth =================
DEMON.ghoulLeg = (s) => [
	...hLeg(s, { m: "skin", j: "bone", f: "skin", c: "bone", t0: .1, t1: .072, s0: .072, s1: .048, toes: 3, toeLen: .15, heel: .06 }),
	lmb("cloth", [0, .32, 0], [0, .18, -.01], .118, .106, { seg: 8 }),
	bll("bone", [0, .0, -.06], .045, .05, .035, { seg: 7 }),
	lmb("cloth", [0, -.08, .0], [0, -.13, .01], .068, .066, { seg: 7 })
];
DEMON.ghoulArm = (s) => [
	...hArm(s, { m: "skin", j: "bone", c: "bone", sh: .13, u0: .085, u1: .062, f0: .068, f1: .048, claws: 3, clawLen: .22 }),
	spk("bone", [0, -.02, .04], [s * .02, -.0, .14], .022, 4),
	lmb("cloth", [0, .3, 0], [0, .2, -.01], .11, .095, { seg: 7 })
];
DEMON.ghoulTorso = () => {
	const o = [
		bll("skin", [0, .16, .01], .21, .2, .14, { seg: 11 }),
		bll("skin", [-.23, .27, 0], .11, .095, .105, { seg: 9 }),
		bll("skin", [.23, .27, 0], .11, .095, .105, { seg: 9 }),
		lmb("bone", [-.03, .31, -.12], [-.21, .31, -.05], .018, .016, { seg: 5 }),
		lmb("bone", [.03, .31, -.12], [.21, .31, -.05], .018, .016, { seg: 5 }),
		lmb("bone", [0, .3, -.145], [0, .05, -.14], .022, .018, { seg: 6 }),
		// sunken stomach under the ribcage
		lmb("skin", [0, .04, .01], [0, -.22, .01], .12, .115, { seg: 9 }),
		bll("dark", [0, -.04, -.08], .09, .07, .04, { seg: 8 }),
		bll("skin", [0, -.27, 0], .155, .085, .115, { seg: 9 }),
		// ragged loincloth
		p("cloth", "cyl", .35, .08, .25, 0, -.3, 0, 0, 0, 0, { seg: 9 }),
		flap("cloth", -.08, -.43, -.13, .12, .22, .1, .08),
		flap("cloth", .06, -.45, -.13, .11, .27, .06, -.05),
		flap("cloth", -.06, -.44, .13, .13, .24, -.1, -.06),
		flap("cloth", .09, -.42, .13, .1, .2, -.12, .07)
	];
	// ribs curving round the chest
	for (let i = 0; i < 4; i++) {
		const y = .25 - i * .065;
		for (const s of [-1, 1]) o.push(...crv("bone", [[s * .025, y, -.15], [s * .12, y - .015, -.13], [s * .19, y - .04, -.06]], .019, .014, { seg: 5 }));
	}
	// knobbly spine
	for (let i = 0; i < 7; i++) o.push(bll("bone", [0, .32 - i * .075, .13 - Math.abs(i - 2) * .006], .032, .028, .03, { seg: 6 }));
	return o;
};
DEMON.ghoulHead = () => {
	const o = [
		bll("skin", [0, .075, .015], .13, .14, .145, { seg: 12 }),
		p("skin", "box", .23, .05, .08, 0, .12, -.11, .15, 0, 0),
		bll("dark", [-.062, .065, -.115], .046, .04, .03, { seg: 7 }),
		bll("dark", [.062, .065, -.115], .046, .04, .03, { seg: 7 }),
		bll("eye", [-.062, .065, -.135], .022, .018, .014, { seg: 6 }),
		bll("eye", [.062, .065, -.135], .022, .018, .014, { seg: 6 }),
		bll("skin", [-.095, .0, -.085], .04, .038, .04, { seg: 6 }),
		bll("skin", [.095, .0, -.085], .04, .038, .04, { seg: 6 }),
		bll("dark", [0, .02, -.132], .016, .022, .014, { seg: 5 }),
		// gaping mouth and slack jaw
		p("dark", "box", .15, .085, .13, 0, -.075, -.085),
		p("skin", "box", .17, .05, .19, 0, -.14, -.045, .28, 0, 0),
		lmb("skin", [0, -.12, .04], [0, -.21, .05], .055, .06, { seg: 7 }),
		lmb("dark", [-.03, -.13, .0], [-.04, -.2, .02], .012, .012, { seg: 4 }),
		lmb("dark", [.03, -.13, .0], [.04, -.2, .02], .012, .012, { seg: 4 })
	];
	for (let i = 0; i < 5; i++) {
		const x = (i - 2) * .03;
		o.push(spk("bone", [x, -.035, -.14 + Math.abs(x) * .4], [x * 1.05, -.08 - (i % 2) * .015, -.142 + Math.abs(x) * .4], .013, 4));
		if (i % 2 === 0) o.push(spk("bone", [x, -.13, -.13 + Math.abs(x) * .4], [x, -.09, -.135 + Math.abs(x) * .4], .012, 4));
	}
	// stringy hair hanging off the back of the skull
	for (const [x, z] of [[-.09, .05], [-.04, .1], [.05, .1], [.1, .04]]) {
		o.push(...crv("dark", [[x, .17, z], [x * 1.3, .1, z + .08], [x * 1.4, -.02, z + .1], [x * 1.4, -.1, z + .08]], .012, .005, { seg: 4 }));
	}
	return o;
};
PART_BLUEPRINTS.ghoul = {
	legL: DEMON.ghoulLeg(-1),
	legR: DEMON.ghoulLeg(1),
	torso: DEMON.ghoulTorso(),
	armL: DEMON.ghoulArm(-1),
	armR: DEMON.ghoulArm(1),
	head: DEMON.ghoulHead()
};

// ================= KNIGHT: rotting body under detailed plate (armor breaks off in pieces) =================
var KNIGHT_SWORD = [
	p("metal", "sphere", .075, .075, .075, 0, -.24, -.02, 0, 0, 0, { seg: 7 }),
	p("dark", "cyl", .036, .17, .036, 0, -.34, -.02, 0, 0, 0, { seg: 6 }),
	p("metal", "box", .3, .045, .055, 0, -.43, -.02),
	p("metal", "cone", .045, .09, .045, -.16, -.45, -.02, 0, 0, 2.3, { seg: 4 }),
	p("metal", "cone", .045, .09, .045, .16, -.45, -.02, 0, 0, -2.3, { seg: 4 }),
	p("metal", "box", .082, .76, .028, 0, -.82, -.02),
	p("dark", "box", .022, .64, .034, 0, -.78, -.02),
	p("metal", "cone", .082, .24, .028, 0, -1.31, -.02, Math.PI, 0, 0, { seg: 4 }),
	bll("cloth", [0, -.3, -.02], .03, .02, .03, { seg: 6 })
];
var KNIGHT_CROSSBOW = [
	p("wood", "box", .075, .095, .66, 0, -.34, -.32),
	p("metal", "box", .088, .04, .56, 0, -.295, -.35),
	p("dark", "box", .04, .075, .14, 0, -.41, -.2, .18, 0, 0),
	p("metal", "box", .42, .042, .055, -.2, -.33, -.59, 0, -.24, 0),
	p("metal", "box", .42, .042, .055, .2, -.33, -.59, 0, .24, 0),
	p("metal", "torus", .065, .065, .065, 0, -.34, -.68, Math.PI / 2, 0, 0, { seg: 8, tube: .015 }),
	p("dark", "cyl", .014, .78, .014, 0, -.325, -.52, 0, 0, Math.PI / 2, { seg: 5 }),
	p("wood", "cyl", .022, .48, .022, 0, -.275, -.45, Math.PI / 2, 0, 0, { seg: 6 }),
	p("metal", "cone", .042, .11, .042, 0, -.275, -.73, -Math.PI / 2, 0, 0, { seg: 4 }),
	bll("metal", [-.21, -.33, -.62], .025, .025, .025, { seg: 5 }),
	bll("metal", [.21, -.33, -.62], .025, .025, .025, { seg: 5 })
];
DEMON.knightUnderLeg = (s) => [
	...hLeg(s, { m: "dark", j: "skin", f: "dark", c: "dark", t0: .1, t1: .078, s0: .074, s1: .055, toes: 0, heel: .02 }),
	lmb("cloth", [0, .34, 0], [0, .24, 0], .12, .115, { seg: 8 })
];
DEMON.knightUnderArm = (s) => [
	...hArm(s, { m: "dark", j: "dark", c: "skin", sh: .11, u0: .078, u1: .064, f0: .064, f1: .052, claws: 3, clawLen: .06 })
];
DEMON.knightUnderTorso = () => {
	const o = [
		bll("dark", [0, .14, 0], .2, .22, .14, { seg: 11 }),
		bll("dark", [-.24, .26, 0], .1, .085, .1, { seg: 8 }),
		bll("dark", [.24, .26, 0], .1, .085, .1, { seg: 8 }),
		lmb("dark", [0, .0, 0], [0, -.2, 0], .17, .18, { seg: 9 }),
		p("dark", "box", .43, .07, .3, 0, -.12, 0),
		// red tabard hanging below the breastplate
		p("cloth", "cyl", .39, .26, .25, 0, -.28, 0, 0, 0, 0, { seg: 9 }),
		p("cloth", "box", .28, .56, .032, 0, -.16, -.205, .04, 0, 0),
		p("cloth", "box", .3, .52, .032, 0, -.14, .195, -.04, 0, 0),
		// rotten flesh showing through torn cloth
		bll("skin", [.08, .12, -.13], .07, .09, .03, { seg: 7 })
	];
	for (let i = 0; i < 3; i++) for (const s of [-1, 1]) o.push(lmb("bone", [s * .02, .22 - i * .07, -.142], [s * .16, .2 - i * .07, -.11], .015, .012, { seg: 5 }));
	return o;
};
DEMON.knightUnderHead = () => [
	bll("skin", [0, .045, .01], .112, .122, .122, { seg: 11 }),
	bll("dark", [-.052, .035, -.1], .036, .032, .025, { seg: 6 }),
	bll("dark", [.052, .035, -.1], .036, .032, .025, { seg: 6 }),
	p("eye", "box", .045, .022, .02, -.052, .032, -.118),
	p("eye", "box", .045, .022, .02, .052, .032, -.118),
	bll("dark", [0, .0, -.118], .014, .02, .01, { seg: 5 }),
	p("bone", "box", .15, .06, .14, 0, -.085, -.045, .12, 0, 0),
	p("dark", "box", .12, .03, .02, 0, -.06, -.11),
	lmb("skin", [0, -.1, .03], [0, -.18, .03], .05, .055, { seg: 7 })
];
DEMON.knightArmorLeg = (s) => [
	p("metal", "cyl", .26, .05, .27, 0, .31, 0, 0, 0, 0, { seg: 10 }),
	lmb("metal", [0, .3, 0], [0, .03, -.02], .118, .096, { seg: 10 }),
	bll("metal", [0, -.005, -.04], .1, .088, .1, { seg: 9 }),
	p("metal", "cone", .2, .1, .04, 0, -.005, -.09, -Math.PI / 2, 0, 0, { seg: 4 }),
	spk("metal", [0, 0, -.12], [0, .0, -.18], .035, 4),
	lmb("metal", [0, -.03, 0], [0, -.29, .02], .09, .072, { seg: 9 }),
	p("metal", "box", .02, .24, .03, 0, -.15, -.078, -.06, 0, 0),
	bll("metal", [0, -.35, -.05], .088, .05, .14, { seg: 8 }),
	p("metal", "box", .16, .03, .1, 0, -.33, -.13, .3, 0, 0),
	spk("metal", [0, -.36, -.18], [0, -.37, -.26], .04, 4),
	bll("dark", [s * .085, .22, -.04], .014, .014, .014, { seg: 4 }),
	bll("dark", [s * .085, .12, -.04], .014, .014, .014, { seg: 4 })
];
DEMON.knightArmorArm = (s) => [
	// layered pauldron
	bll("metal", [-s * .04, .32, 0], .165, .12, .155, { seg: 10, rz: -s * .15 }),
	bll("metal", [-s * .02, .245, 0], .15, .065, .145, { seg: 9, rz: -s * .1 }),
	bll("metal", [0, .19, 0], .135, .055, .135, { seg: 9 }),
	p("metal", "torus", .14, .14, .14, -s * .03, .24, 0, Math.PI / 2, -s * .15, 0, { seg: 10, tube: .028 }),
	p("metal", "box", .04, .14, .2, s * .07, .4, 0, 0, 0, -s * .35),
	lmb("metal", [0, .18, 0], [0, .0, -.01], .086, .076, { seg: 9 }),
	bll("metal", [0, -.01, .0], .088, .082, .088, { seg: 8 }),
	spk("metal", [0, -.01, .07], [0, .0, .16], .04, 4),
	lmb("metal", [0, -.02, 0], [0, -.28, -.02], .076, .066, { seg: 9 }),
	p("metal", "cyl", .17, .07, .17, 0, -.29, -.02, 0, 0, 0, { seg: 9, topScale: 1.25 }),
	bll("metal", [0, -.345, -.03], .075, .06, .08, { seg: 8 }),
	p("metal", "box", .13, .03, .05, 0, -.38, -.075),
	bll("dark", [-s * .1, .33, -.08], .016, .016, .016, { seg: 4 }),
	bll("dark", [-s * .1, .33, .08], .016, .016, .016, { seg: 4 })
];
DEMON.knightArmorTorso = () => {
	const o = [
		bll("metal", [0, .14, -.01], .25, .27, .175, { seg: 12 }),
		lmb("metal", [0, .37, -.14], [0, -.06, -.17], .02, .015, { seg: 6 }),
		bll("metal", [0, -.06, -.06], .2, .12, .14, { seg: 10 }),
		bll("metal", [-.27, .26, 0], .12, .1, .12, { seg: 9 }),
		bll("metal", [.27, .26, 0], .12, .1, .12, { seg: 9 }),
		p("metal", "cyl", .26, .09, .24, 0, .39, 0, 0, 0, 0, { seg: 10, topScale: .85 }),
		p("metal", "torus", .16, .16, .16, 0, .35, 0, Math.PI / 2, 0, 0, { seg: 10, tube: .036 }),
		p("dark", "box", .41, .05, .3, 0, -.14, 0),
		p("metal", "box", .07, .06, .05, 0, -.14, -.16),
		// banded faulds and hanging tassets
		p("metal", "cyl", .4, .055, .3, 0, -.18, 0, 0, 0, 0, { seg: 10, topScale: .96 }),
		p("metal", "cyl", .42, .055, .31, 0, -.23, 0, 0, 0, 0, { seg: 10, topScale: .96 }),
		p("metal", "cyl", .44, .055, .32, 0, -.28, 0, 0, 0, 0, { seg: 10, topScale: .96 }),
		p("metal", "box", .17, .18, .03, -.12, -.37, -.15, .15, 0, .05),
		p("metal", "box", .17, .18, .03, .12, -.37, -.15, .15, 0, -.05),
		p("metal", "box", .1, .44, .08, 0, .12, .17)
	];
	for (const [x, y] of [[-.14, .3], [.14, .3], [-.19, .05], [.19, .05]]) o.push(bll("dark", [x, y, -.15], .016, .016, .016, { seg: 4 }));
	return o;
};
DEMON.knightArmorHead = () => [
	p("metal", "cyl", .285, .3, .305, 0, .02, .01, 0, 0, 0, { seg: 12, topScale: .96 }),
	bll("metal", [0, .16, .01], .14, .075, .15, { seg: 10 }),
	p("metal", "torus", .145, .145, .145, 0, .15, .01, Math.PI / 2, 0, 0, { seg: 12, tube: .02 }),
	p("dark", "box", .22, .026, .06, 0, .055, -.15),
	lmb("metal", [0, .2, -.148], [0, -.12, -.152], .02, .016, { seg: 5 }),
	p("dark", "box", .018, .018, .03, .05, -.03, -.15),
	p("dark", "box", .018, .018, .03, .08, -.03, -.145),
	p("dark", "box", .018, .018, .03, .05, -.07, -.15),
	p("dark", "box", .018, .018, .03, .08, -.07, -.145),
	p("metal", "torus", .135, .135, .135, 0, -.135, .01, Math.PI / 2, 0, 0, { seg: 9, tube: .03 }),
	// crest plume
	...crv("cloth", [[0, .2, -.06], [0, .27, .04], [0, .25, .15], [0, .14, .23], [0, .02, .25]], .05, .02, { seg: 6 })
];
PART_BLUEPRINTS.knight = {
	legL: DEMON.knightUnderLeg(-1),
	legR: DEMON.knightUnderLeg(1),
	torso: DEMON.knightUnderTorso(),
	armL: [...DEMON.knightUnderArm(-1), ...KNIGHT_SWORD],
	armR: [...DEMON.knightUnderArm(1), ...KNIGHT_CROSSBOW],
	head: DEMON.knightUnderHead()
};
KNIGHT_ARMOR_BLUEPRINTS.legL = DEMON.knightArmorLeg(-1);
KNIGHT_ARMOR_BLUEPRINTS.legR = DEMON.knightArmorLeg(1);
KNIGHT_ARMOR_BLUEPRINTS.torso = DEMON.knightArmorTorso();
KNIGHT_ARMOR_BLUEPRINTS.armL = DEMON.knightArmorArm(-1);
KNIGHT_ARMOR_BLUEPRINTS.armR = DEMON.knightArmorArm(1);
KNIGHT_ARMOR_BLUEPRINTS.head = DEMON.knightArmorHead();

// ================= BONE STALKER: hooded skeleton assassin with wrist blades =================
DEMON.stalkerLeg = (s) => [
	...hLeg(s, { m: "bone", j: "dark", f: "dark", c: "metal", t0: .07, t1: .052, s0: .055, s1: .04, toes: 1, toeLen: .13, heel: .05 }),
	lmb("cloth", [0, .34, 0], [0, .12, -.02], .112, .09, { seg: 8 }),
	p("dark", "cyl", .1, .03, .1, 0, -.15, .0, 0, 0, 0, { seg: 7 }),
	p("dark", "cyl", .095, .03, .095, 0, -.22, .01, 0, 0, 0, { seg: 7 })
];
DEMON.stalkerArm = (s) => [
	bll("cloth", [-s * .03, .29, 0], .1, .09, .1, { seg: 9 }),
	lmb("cloth", [0, .28, 0], [0, -.0, -.01], .075, .062, { seg: 8 }),
	bll("dark", [0, -.01, -.01], .045, .045, .045, { seg: 6 }),
	lmb("bone", [s * .015, -.02, -.01], [s * .015, -.29, -.02], .028, .022, { seg: 6 }),
	lmb("bone", [-s * .015, -.02, -.01], [-s * .015, -.29, -.02], .024, .02, { seg: 6 }),
	p("metal", "torus", .07, .07, .07, 0, -.3, 0, Math.PI / 2, 0, 0, { seg: 8, tube: .02 }),
	bll("bone", [0, -.34, -.02], .035, .03, .035, { seg: 6 }),
	// long blade strapped to the forearm
	p("metal", "box", .026, .56, .085, s * .03, -.58, -.14, -.35, 0, 0),
	p("metal", "cone", .028, .34, .08, s * .03, -.94, -.32, -2.55, 0, 0, { seg: 4 }),
	p("dark", "box", .03, .5, .02, s * .03, -.57, -.1, -.35, 0, 0),
	spk("metal", [s * .03, -.45, -.03], [s * .03, -.48, .03], .015, 4),
	spk("metal", [s * .03, -.6, -.08], [s * .03, -.63, -.02], .015, 4)
];
DEMON.stalkerTorso = () => {
	const o = [
		bll("cloth", [0, .16, .01], .19, .21, .13, { seg: 11 }),
		bll("cloth", [-.24, .28, 0], .1, .09, .1, { seg: 8 }),
		bll("cloth", [.24, .28, 0], .1, .09, .1, { seg: 8 }),
		bll("dark", [0, .16, -.11], .07, .15, .03, { seg: 8 }),
		lmb("dark", [0, .0, 0], [0, -.22, 0], .14, .15, { seg: 9 }),
		p("dark", "cyl", .32, .06, .23, 0, -.18, 0, 0, 0, 0, { seg: 9 }),
		p("metal", "box", .06, .05, .04, 0, -.18, -.12),
		p("dark", "box", .06, .07, .05, -.13, -.21, -.08),
		p("dark", "box", .06, .07, .05, .13, -.21, -.08),
		p("dark", "box", .05, .5, .02, 0, .1, -.12, 0, 0, .7),
		p("cloth", "box", .24, .36, .035, 0, -.34, -.13, -.08, 0, 0)
	];
	for (let i = 0; i < 3; i++) for (const s of [-1, 1]) o.push(lmb("bone", [s * .015, .24 - i * .065, -.13], [s * .07, .22 - i * .065, -.125], .013, .011, { seg: 4 }));
	// tattered cloak hanging down the back
	const top = [[-.26, .32, .1], [-.13, .36, .14], [0, .37, .15], [.13, .36, .14], [.26, .32, .1]];
	const bot = [[-.3, -.42, .2], [-.18, -.58, .25], [-.06, -.46, .27], [.06, -.62, .27], [.18, -.47, .25], [.3, -.56, .2]];
	for (let i = 0; i < top.length - 1; i++) {
		o.push(tri("cloth", top[i], top[i + 1], bot[i + 1], .014));
		o.push(tri("cloth", top[i], bot[i + 1], bot[i], .014));
		o.push(tri("cloth", top[i + 1], bot[i + 2], bot[i + 1], .014));
	}
	return o;
};
DEMON.stalkerHead = () => [
	bll("cloth", [0, .07, .025], .165, .168, .185, { seg: 11 }),
	spk("cloth", [0, .18, .1], [0, .27, .26], .09, 6),
	bll("dark", [0, .03, -.065], .112, .122, .11, { seg: 10 }),
	bll("bone", [0, .035, -.09], .075, .085, .07, { seg: 9 }),
	bll("dark", [-.032, .045, -.15], .022, .02, .012, { seg: 5 }),
	bll("dark", [.032, .045, -.15], .022, .02, .012, { seg: 5 }),
	p("eye", "sphere", .03, .02, .02, -.032, .045, -.158, 0, 0, -.15, { seg: 6 }),
	p("eye", "sphere", .03, .02, .02, .032, .045, -.158, 0, 0, .15, { seg: 6 }),
	p("bone", "box", .09, .04, .07, 0, -.04, -.12, .15, 0, 0),
	p("dark", "box", .07, .012, .02, 0, -.025, -.155),
	p("cloth", "cyl", .3, .1, .28, 0, -.14, .03, 0, 0, 0, { seg: 10, topScale: .75 })
];
PART_BLUEPRINTS.stalker = {
	legL: DEMON.stalkerLeg(-1),
	legR: DEMON.stalkerLeg(1),
	torso: DEMON.stalkerTorso(),
	armL: DEMON.stalkerArm(-1),
	armR: DEMON.stalkerArm(1),
	head: DEMON.stalkerHead()
};

// ================= PYRE WARLOCK: robed sorcerer, bone mask, horned crown, skull staff =================
DEMON.warlockLeg = (s) => [
	lmb("cloth", [0, .34, 0], [0, -.31, -.01], .13, .165, { seg: 10 }),
	p("metal", "torus", .145, .145, .145, 0, -.3, -.01, Math.PI / 2, 0, 0, { seg: 10, tube: .022 }),
	lmb("dark", [s * .06, .2, -.1], [s * .08, -.28, -.14], .01, .012, { seg: 4 }),
	lmb("dark", [-s * .05, .15, -.11], [-s * .07, -.28, -.15], .01, .012, { seg: 4 }),
	p("dark", "box", .14, .08, .26, 0, -.37, -.06),
	spk("dark", [0, -.37, -.18], [0, -.33, -.26], .03, 4)
];
DEMON.warlockArm = (s, staff) => {
	const o = [
		bll("cloth", [-s * .03, .28, 0], .115, .1, .115, { seg: 9 }),
		lmb("cloth", [0, .28, 0], [0, -.2, -.02], .085, .13, { seg: 9 }),
		p("metal", "torus", .1, .1, .1, 0, -.2, -.02, Math.PI / 2, 0, 0, { seg: 9, tube: .02 }),
		bll("bone", [0, -.3, -.02], .05, .045, .05, { seg: 7 })
	];
	for (let i = 0; i < 3; i++) {
		const x = (i - 1) * .03;
		o.push(lmb("bone", [x, -.33, -.04], [x * 1.2, -.41, -.07], .012, .008, { seg: 4 }));
	}
	if (staff) {
		o.push(
			p("wood", "cyl", .05, 1.55, .05, 0, -.18, -.16, .22, 0, 0, { seg: 7 }),
			p("metal", "torus", .11, .11, .11, 0, .56, -.32, 0, 0, 0, { seg: 9, tube: .024 }),
			p("bone", "sphere", .14, .15, .14, 0, .58, -.32, 0, 0, 0, { seg: 9 }),
			bll("dark", [-.03, .6, -.385], .022, .02, .012, { seg: 5 }),
			bll("dark", [.03, .6, -.385], .022, .02, .012, { seg: 5 }),
			p("eye", "dodec", .15, .19, .15, 0, .76, -.35, 0, 0, 0, { seg: 6 }),
			p("metal", "cone", .04, .18, .04, -.11, .68, -.32, 0, 0, .45, { seg: 5 }),
			p("metal", "cone", .04, .18, .04, .11, .68, -.32, 0, 0, -.45, { seg: 5 }),
			...crv("bone", [[-.06, .62, -.3], [-.13, .66, -.27], [-.16, .74, -.3]], .022, .01, { seg: 5, tip: true }),
			...crv("bone", [[.06, .62, -.3], [.13, .66, -.27], [.16, .74, -.3]], .022, .01, { seg: 5, tip: true }),
			p("metal", "torus", .035, .035, .035, 0, .2, -.24, Math.PI / 2 + .22, 0, 0, { seg: 7, tube: .012 }),
			p("metal", "torus", .035, .035, .035, 0, -.5, -.08, Math.PI / 2 + .22, 0, 0, { seg: 7, tube: .012 })
		);
	} else {
		// fire orb held in the open hand
		o.push(
			p("eye", "sphere", .16, .16, .16, 0, -.44, -.12, 0, 0, 0, { seg: 9 }),
			spk("eye", [-.03, -.4, -.12], [-.05, -.27, -.13], .03, 4),
			spk("eye", [.03, -.4, -.11], [.04, -.29, -.1], .028, 4),
			spk("eye", [0, -.38, -.14], [0, -.24, -.16], .03, 4)
		);
	}
	return o;
};
DEMON.warlockTorso = () => {
	const o = [
		lmb("cloth", [0, .36, 0], [0, -.04, 0], .25, .2, { seg: 11 }),
		lmb("cloth", [0, -.04, 0], [0, -.42, 0], .2, .23, { seg: 11 }),
		bll("metal", [-.28, .28, 0], .13, .1, .13, { seg: 9, rz: .18 }),
		bll("metal", [.28, .28, 0], .13, .1, .13, { seg: 9, rz: -.18 }),
		spk("metal", [-.3, .34, 0], [-.38, .46, .02], .035, 5),
		spk("metal", [.3, .34, 0], [.38, .46, .02], .035, 5),
		p("metal", "cyl", .32, .17, .28, 0, .44, .05, 0, 0, 0, { seg: 10, topScale: 1.4 }),
		p("metal", "torus", .18, .18, .18, 0, .36, 0, Math.PI / 2, 0, 0, { seg: 10, tube: .034 }),
		p("metal", "box", .12, .6, .03, 0, -.02, -.205),
		p("metal", "torus", .07, .07, .07, 0, .16, -.21, 0, 0, 0, { seg: 9, tube: .018 }),
		p("eye", "dodec", .12, .12, .06, 0, .16, -.215, 0, 0, 0, { seg: 6 }),
		p("dark", "cyl", .42, .06, .32, 0, -.12, 0, 0, 0, 0, { seg: 10 }),
		bll("bone", [0, -.12, -.17], .045, .045, .03, { seg: 6 })
	];
	// hanging talismans: chains with little skulls
	for (const x of [-.15, .15]) {
		o.push(lmb("metal", [x, -.13, -.15], [x * 1.1, -.3, -.17], .008, .008, { seg: 4 }));
		o.push(bll("bone", [x * 1.1, -.33, -.17], .03, .032, .028, { seg: 6 }));
	}
	return o;
};
DEMON.warlockHead = () => {
	const o = [
		bll("cloth", [0, .055, .015], .165, .17, .178, { seg: 11 }),
		spk("cloth", [0, .12, .12], [0, .08, .26], .07, 5),
		bll("dark", [0, .025, -.07], .112, .115, .1, { seg: 10 }),
		bll("bone", [0, .03, -.11], .072, .082, .04, { seg: 9 }),
		p("eye", "sphere", .04, .025, .02, -.03, .045, -.148, 0, 0, -.2, { seg: 6 }),
		p("eye", "sphere", .04, .025, .02, .03, .045, -.148, 0, 0, .2, { seg: 6 }),
		p("dark", "box", .05, .01, .02, 0, -.02, -.15),
		p("metal", "torus", .15, .15, .15, 0, .17, .0, Math.PI / 2 + .12, 0, 0, { seg: 12, tube: .02 }),
		p("metal", "cone", .065, .34, .065, -.14, .28, -.02, -.2, 0, .38, { seg: 5 }),
		p("metal", "cone", .065, .34, .065, .14, .28, -.02, -.2, 0, -.38, { seg: 5 }),
		p("metal", "cone", .08, .26, .08, 0, .3, -.04, -.1, 0, 0, { seg: 5 }),
		p("eye", "dodec", .04, .04, .03, 0, .2, -.14, 0, 0, 0)
	];
	for (const a of [-.9, -.5, .5, .9]) o.push(spk("metal", [Math.sin(a) * .15, .18, -Math.cos(a) * .15 + .02], [Math.sin(a) * .17, .27, -Math.cos(a) * .16 + .02], .02, 4));
	return o;
};
PART_BLUEPRINTS.warlock = {
	legL: DEMON.warlockLeg(-1),
	legR: DEMON.warlockLeg(1),
	torso: DEMON.warlockTorso(),
	armL: DEMON.warlockArm(-1, false),
	armR: DEMON.warlockArm(1, true),
	head: DEMON.warlockHead()
};

// ================= JUGGERNAUT: walking furnace in spiked iron, giant hammer =================
DEMON.juggLeg = (s) => [
	p("cloth", "cyl", .28, .06, .29, 0, .32, 0, 0, 0, 0, { seg: 10 }),
	lmb("metal", [0, .32, 0], [0, .02, -.03], .148, .12, { seg: 10 }),
	bll("cloth", [0, -.01, -.05], .13, .11, .13, { seg: 9 }),
	p("cloth", "cone", .1, .14, .1, 0, -.02, -.18, -Math.PI / 2, 0, 0, { seg: 5 }),
	lmb("metal", [0, -.02, -.02], [0, -.3, .0], .118, .13, { seg: 10 }),
	p("cloth", "torus", .12, .12, .12, 0, -.2, 0, Math.PI / 2, 0, 0, { seg: 10, tube: .02 }),
	p("metal", "box", .24, .12, .34, 0, -.37, -.06),
	p("cloth", "box", .25, .03, .35, 0, -.31, -.06),
	spk("metal", [-.07, -.37, -.22], [-.08, -.37, -.3], .03, 4),
	spk("metal", [.07, -.37, -.22], [.08, -.37, -.3], .03, 4),
	bll("dark", [s * .14, .2, -.05], .018, .018, .018, { seg: 4 }),
	bll("dark", [s * .14, .1, -.05], .018, .018, .018, { seg: 4 })
];
DEMON.juggArm = (s, hammer) => {
	const o = [
		bll("metal", [s * .04, .29, 0], .21, .17, .19, { seg: 11, rz: s * .22 }),
		p("cloth", "torus", .18, .18, .18, s * .04, .21, 0, Math.PI / 2, 0, s * .22, { seg: 11, tube: .024 }),
		spk("cloth", [-s * .06, .42, 0], [-s * .1, .6, 0], .045, 5),
		spk("cloth", [-s * .02, .4, -.1], [-s * .03, .55, -.17], .038, 5),
		spk("cloth", [-s * .02, .4, .1], [-s * .03, .55, .17], .038, 5),
		lmb("metal", [0, .22, 0], [0, -.01, 0], .11, .1, { seg: 9 }),
		bll("cloth", [0, -.02, 0], .1, .09, .1, { seg: 8 }),
		lmb("metal", [0, -.02, 0], [0, -.29, -.02], .1, .12, { seg: 9 }),
		p("cloth", "box", .22, .18, .22, 0, -.36, -.02),
		spk("metal", [-.05, -.4, -.12], [-.05, -.41, -.19], .025, 4),
		spk("metal", [.05, -.4, -.12], [.05, -.41, -.19], .025, 4)
	];
	if (hammer) {
		o.push(
			p("wood", "cyl", .065, 1.65, .065, 0, -.78, -.14, .12, 0, 0, { seg: 7 }),
			p("cloth", "torus", .045, .045, .045, 0, -.5, -.105, Math.PI / 2 + .12, 0, 0, { seg: 7, tube: .012 }),
			p("cloth", "box", .12, .18, .14, 0, -1.25, -.2, .12, 0, 0),
			p("metal", "box", .055, .48, .42, 0, -1.28, -.4, .12, 0, 0),
			p("metal", "box", .045, .34, .26, 0, -1.28, .02, .12, 0, 0),
			p("cloth", "box", .065, .5, .05, 0, -1.28, -.42, .12, 0, 0),
			spk("metal", [0, -1.28, -.62], [0, -1.3, -.74], .05, 4),
			spk("metal", [0, -1.28, .15], [0, -1.29, .27], .04, 4),
			p("cloth", "cone", .07, .24, .07, 0, -1.62, -.22, Math.PI + .12, 0, 0, { seg: 5 })
		);
	}
	return o;
};
DEMON.juggTorso = () => {
	const o = [
		bll("metal", [0, .15, 0], .32, .3, .23, { seg: 12 }),
		lmb("metal", [0, -.02, 0], [0, -.3, 0], .25, .23, { seg: 11 }),
		bll("metal", [-.32, .28, 0], .16, .13, .16, { seg: 9 }),
		bll("metal", [.32, .28, 0], .16, .13, .16, { seg: 9 }),
		p("cloth", "torus", .27, .27, .27, 0, .24, 0, Math.PI / 2, 0, 0, { seg: 12, tube: .028 }),
		p("cloth", "torus", .25, .25, .25, 0, -.12, 0, Math.PI / 2, 0, 0, { seg: 12, tube: .028 }),
		// furnace in the chest
		p("dark", "box", .3, .26, .08, 0, .1, -.22),
		p("eye", "box", .22, .16, .04, 0, .1, -.245),
		p("metal", "box", .02, .18, .03, -.06, .1, -.265),
		p("metal", "box", .02, .18, .03, 0, .1, -.265),
		p("metal", "box", .02, .18, .03, .06, .1, -.265),
		// smokestacks on the back
		lmb("metal", [-.12, .3, .2], [-.15, .58, .26], .05, .045, { seg: 8 }),
		lmb("metal", [.12, .3, .2], [.15, .58, .26], .05, .045, { seg: 8 }),
		p("dark", "cyl", .08, .02, .08, -.15, .585, .26, -.2, 0, 0, { seg: 8 }),
		p("dark", "cyl", .08, .02, .08, .15, .585, .26, -.2, 0, 0, { seg: 8 }),
		p("cloth", "cone", .09, .26, .09, -.22, .46, .06, .2, 0, .35, { seg: 5 }),
		p("cloth", "cone", .09, .26, .09, .22, .46, .06, .2, 0, -.35, { seg: 5 })
	];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		o.push(bll("dark", [Math.sin(a) * .29, .24, Math.cos(a) * .21], .02, .02, .02, { seg: 4 }));
	}
	return o;
};
DEMON.juggHead = () => {
	const o = [
		p("metal", "cyl", .34, .34, .35, 0, .03, 0, 0, 0, 0, { seg: 12 }),
		bll("metal", [0, .2, 0], .17, .07, .175, { seg: 10 }),
		p("cloth", "torus", .18, .18, .18, 0, .2, 0, Math.PI / 2, 0, 0, { seg: 12, tube: .034 }),
		p("dark", "box", .26, .08, .08, 0, .05, -.17),
		p("eye", "box", .2, .045, .03, 0, .05, -.195),
		...crv("cloth", [[-.16, .16, -.02], [-.27, .22, -.04], [-.33, .34, -.08], [-.31, .45, -.14]], .05, .018, { seg: 7, tip: true }),
		...crv("cloth", [[.16, .16, -.02], [.27, .22, -.04], [.33, .34, -.08], [.31, .45, -.14]], .05, .018, { seg: 7, tip: true })
	];
	for (let i = 0; i < 5; i++) o.push(p("metal", "box", .018, .12, .02, (i - 2) * .04, -.07, -.178));
	return o;
};
PART_BLUEPRINTS.juggernaut = {
	legL: DEMON.juggLeg(-1),
	legR: DEMON.juggLeg(1),
	torso: DEMON.juggTorso(),
	armL: DEMON.juggArm(-1, false),
	armR: DEMON.juggArm(1, true),
	head: DEMON.juggHead()
};

// ================= WEREWOLF: digitigrade legs, shaggy mane, long snarling snout =================
DEMON.wolfLeg = (s) => [
	bll("skin", [0, .3, .0], .13, .12, .13, { seg: 9 }),
	lmb("skin", [0, .32, 0], [0, .08, -.12], .12, .088, { seg: 9 }),
	bll("skin", [0, .08, -.12], .08, .08, .08, { seg: 7 }),
	lmb("skin", [0, .08, -.12], [0, -.2, .08], .072, .05, { seg: 8 }),
	bll("skin", [0, -.2, .08], .05, .05, .05, { seg: 6 }),
	lmb("skin", [0, -.2, .08], [0, -.33, -.03], .05, .04, { seg: 7 }),
	bll("dark", [0, -.35, -.08], .065, .035, .085, { seg: 7 }),
	spk("bone", [-.035, -.36, -.15], [-.04, -.38, -.22], .016, 4),
	spk("bone", [0, -.36, -.16], [0, -.38, -.24], .016, 4),
	spk("bone", [.035, -.36, -.15], [.04, -.38, -.22], .016, 4),
	...tuftRing("cloth", [0, .2, .02], .1, .1, 5, .12, .035, .7, Math.PI * .5, Math.PI),
	spk("cloth", [0, -.02, .02], [0, -.08, .14], .03, 4)
];
DEMON.wolfArm = (s) => [
	...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .14, u0: .1, u1: .074, f0: .078, f1: .056, claws: 4, clawLen: .18 }),
	...tuftRing("cloth", [0, .3, 0], .12, .12, 5, .12, .035, .6, -Math.PI * .4, Math.PI * .8 + Math.PI),
	spk("cloth", [0, -.03, .05], [s * .02, -.1, .16], .03, 4)
];
DEMON.wolfTorso = () => {
	const o = [
		bll("skin", [0, .12, -.02], .23, .25, .18, { seg: 12 }),
		bll("cloth", [0, .3, .05], .28, .17, .24, { seg: 11 }),
		bll("skin", [-.25, .26, 0], .12, .11, .12, { seg: 9 }),
		bll("skin", [.25, .26, 0], .12, .11, .12, { seg: 9 }),
		lmb("skin", [0, -.02, 0], [0, -.26, 0], .15, .14, { seg: 10 }),
		bll("skin", [0, -.28, 0], .16, .09, .13, { seg: 9 }),
		// bushy tail
		...crv("cloth", [[0, -.28, .14], [0, -.36, .32], [0, -.48, .48], [0, -.6, .58]], .07, .05, { seg: 8 }),
		spk("cloth", [0, -.6, .58], [0, -.72, .68], .05, 6),
		...tuftRing("cloth", [0, .38, .05], .2, .2, 9, .17, .05, .55, Math.PI * .35, Math.PI * 1.3),
		...tuftRing("cloth", [0, .2, .14], .18, .12, 6, .14, .045, .8, Math.PI * .6, Math.PI * .8)
	];
	return o;
};
DEMON.wolfHead = () => {
	const o = [
		bll("skin", [0, .06, .03], .14, .13, .15, { seg: 11 }),
		lmb("skin", [0, .04, -.08], [0, .0, -.33], .085, .048, { seg: 9 }),
		bll("skin", [0, .07, -.12], .07, .05, .06, { seg: 8 }),
		bll("dark", [0, .015, -.345], .03, .025, .028, { seg: 6 }),
		lmb("skin", [0, -.06, -.08], [0, -.1, -.29], .052, .032, { seg: 8 }),
		p("dark", "box", .09, .04, .2, 0, -.045, -.2, -.1, 0, 0),
		bll("eye", [-.075, .085, -.12], .026, .018, .015, { seg: 6 }),
		bll("eye", [.075, .085, -.12], .026, .018, .015, { seg: 6 }),
		spk("skin", [-.09, .16, .03], [-.13, .32, .07], .05, 4),
		spk("skin", [.09, .16, .03], [.13, .32, .07], .05, 4),
		spk("dark", [-.088, .17, .015], [-.12, .29, .05], .028, 4),
		spk("dark", [.088, .17, .015], [.12, .29, .05], .028, 4),
		...tuftRing("cloth", [0, .0, .02], .13, .12, 6, .1, .035, .4, Math.PI * .45, Math.PI * 1.1)
	];
	for (const s of [-1, 1]) {
		o.push(spk("bone", [s * .035, -.02, -.28], [s * .036, -.08, -.29], .013, 4));
		o.push(spk("bone", [s * .03, -.09, -.25], [s * .031, -.04, -.255], .012, 4));
		o.push(spk("bone", [s * .045, -.02, -.2], [s * .046, -.06, -.2], .01, 4));
	}
	return o;
};
PART_BLUEPRINTS.wolf = {
	legL: DEMON.wolfLeg(-1),
	legR: DEMON.wolfLeg(1),
	torso: DEMON.wolfTorso(),
	armL: DEMON.wolfArm(-1),
	armR: DEMON.wolfArm(1),
	head: DEMON.wolfHead()
};

// ================= DEMON OWL: round feathered body, facial disc, hooked beak, feathered wings =================
DEMON.owlLeg = (s) => [
	bll("skin", [0, .22, 0], .11, .15, .11, { seg: 9 }),
	...tuftRing("cloth", [0, .12, 0], .09, .09, 7, .1, .035, .9),
	lmb("bone", [0, .08, 0], [0, -.3, -.02], .036, .03, { seg: 6 }),
	bll("bone", [0, -.32, -.03], .04, .03, .045, { seg: 6 }),
	...crv("bone", [[-.03, -.33, -.06], [-.05, -.34, -.15], [-.055, -.38, -.2]], .016, .008, { seg: 4, tip: true }),
	...crv("bone", [[0, -.33, -.06], [0, -.34, -.16], [0, -.38, -.22]], .016, .008, { seg: 4, tip: true }),
	...crv("bone", [[.03, -.33, -.06], [.05, -.34, -.15], [.055, -.38, -.2]], .016, .008, { seg: 4, tip: true }),
	...crv("bone", [[0, -.33, .0], [0, -.34, .08], [0, -.38, .12]], .014, .007, { seg: 4, tip: true })
];
DEMON.owlArm = (s) => {
	const o = [
		bll("skin", [-s * .03, .28, 0], .11, .1, .11, { seg: 9 }),
		lmb("skin", [0, .27, 0], [0, -.25, -.02], .085, .07, { seg: 9 })
	];
	// feather fringe hanging off the arm
	for (let i = 0; i < 4; i++) {
		const y = .15 - i * .1;
		o.push(tri("cloth", [-s * .02, y + .04, .05], [-s * .02, y - .04, .05], [-s * .03, y - .14, .12], .012));
	}
	o.push(bll("bone", [0, -.3, -.03], .045, .035, .045, { seg: 6 }));
	for (let i = 0; i < 3; i++) {
		const x = (i - 1) * .035;
		o.push(...crv("bone", [[x, -.32, -.05], [x * 1.3, -.4, -.09], [x * 1.4, -.46, -.06]], .016, .008, { seg: 4, tip: true }));
	}
	return o;
};
DEMON.owlTorso = () => {
	const o = [
		bll("skin", [0, .06, 0], .29, .33, .25, { seg: 12 }),
		bll("cloth", [0, .0, -.12], .21, .25, .15, { seg: 11 }),
		bll("skin", [-.27, .26, 0], .13, .11, .13, { seg: 9 }),
		bll("skin", [.27, .26, 0], .13, .11, .13, { seg: 9 })
	];
	// rows of breast feathers
	for (let r = 0; r < 4; r++) {
		const y = .16 - r * .1;
		const n = 5 - (r % 2);
		for (let i = 0; i < n; i++) {
			const x = (i - (n - 1) / 2) * .075;
			const z = -.25 + Math.abs(x) * .45 + Math.abs(y) * .2;
			o.push(spk("dark", [x, y, z], [x, y - .07, z - .015], .022, 4));
		}
	}
	// fanned tail feathers
	for (let i = 0; i < 5; i++) {
		const a = (i - 2) * .22;
		o.push(tri("skin", [Math.sin(a) * .05, -.25, .2], [Math.sin(a) * .09 + .03, -.27, .2], [Math.sin(a) * .2, -.55, .38], .014));
	}
	return o;
};
DEMON.owlWing = (s) => {
	const P = [s * .45, .42, .22];
	const E = [s * .7, .66, .3];
	const W = [s * .98, .74, .36];
	const o = [
		lmb("skin", P, E, .06, .045, { seg: 7 }),
		lmb("skin", E, W, .045, .035, { seg: 7 }),
		bll("skin", E, .05, .05, .05, { seg: 7 }),
		// covert feathers along the top of the wing
		tri("skin", P, W, [s * .7, .4, .3], .03),
		tri("cloth", [s * .5, .35, .25], [s * .92, .62, .35], [s * .72, .22, .3], .02)
	];
	// long primary feathers fanning from the wrist
	for (let i = 0; i < 6; i++) {
		const a = .25 + i * .26;
		const len = .62 - i * .045;
		const tip = [W[0] + s * Math.cos(a) * len, W[1] - Math.sin(a) * len + .1, W[2] + .04];
		const root = _lerp3(W, E, i * .08);
		const back = _lerp3(W, E, i * .08 + .2);
		o.push(tri("skin", root, [back[0], back[1] - .1, back[2]], tip, .016));
		o.push(tri("cloth", root, tip, [tip[0] - s * .05, tip[1] + .06, tip[2]], .012));
	}
	// secondary feathers hanging along the forearm
	for (let i = 0; i < 5; i++) {
		const root = _lerp3(P, W, .2 + i * .17);
		o.push(tri("cloth", root, _lerp3(P, W, .36 + i * .17), [root[0] + s * .06, root[1] - .46 + i * .03, root[2] + .03], .014));
	}
	return o;
};
DEMON.owlHead = () => {
	const o = [
		bll("skin", [0, .06, 0], .22, .2, .21, { seg: 12 }),
		bll("cloth", [-.1, .07, -.17], .11, .11, .035, { seg: 10 }),
		bll("cloth", [.1, .07, -.17], .11, .11, .035, { seg: 10 }),
		p("eye", "sphere", .1, .1, .05, -.1, .08, -.2, 0, 0, 0, { seg: 9 }),
		p("eye", "sphere", .1, .1, .05, .1, .08, -.2, 0, 0, 0, { seg: 9 }),
		bll("dark", [-.1, .08, -.225], .02, .03, .01, { seg: 6 }),
		bll("dark", [.1, .08, -.225], .02, .03, .01, { seg: 6 }),
		lmb("skin", [-.17, .16, -.15], [0, .1, -.2], .02, .018, { seg: 5 }),
		lmb("skin", [.17, .16, -.15], [0, .1, -.2], .02, .018, { seg: 5 }),
		...crv("dark", [[0, .05, -.21], [0, .0, -.26], [0, -.06, -.27], [0, -.1, -.24]], .03, .01, { seg: 5 }),
		p("skin", "cone", .08, .26, .06, -.18, .3, 0, 0, 0, .35, { seg: 4 }),
		p("skin", "cone", .08, .26, .06, .18, .3, 0, 0, 0, -.35, { seg: 4 }),
		spk("skin", [-.14, .22, .05], [-.2, .36, .1], .03, 4),
		spk("skin", [.14, .22, .05], [.2, .36, .1], .03, 4),
		...tuftRing("cloth", [0, -.08, .0], .17, .16, 9, .09, .035, .7)
	];
	return o;
};
PART_BLUEPRINTS.owl = {
	legL: DEMON.owlLeg(-1),
	legR: DEMON.owlLeg(1),
	torso: DEMON.owlTorso(),
	wingL: DEMON.owlWing(-1),
	wingR: DEMON.owlWing(1),
	armL: DEMON.owlArm(-1),
	armR: DEMON.owlArm(1),
	head: DEMON.owlHead()
};


// ================= SATAN: huge red horned devil on goat legs and hooves, bat wings, spaded tail, long claws =================
DEMON.satanLeg = (s) => {
	const o = [
		// goat leg: thick thigh, backward knee, furry shin, long pastern, black split hoof
		lmb("skin", [0, .38, 0], [0, .06, -.09], .19, .14, { seg: 10 }),
		bll("skin", [0, .06, -.09], .12, .12, .12, { seg: 9 }),
		lmb("cloth", [0, .06, -.09], [0, -.2, .1], .12, .085, { seg: 9 }),
		lmb("cloth", [0, -.2, .1], [0, -.39, .02], .075, .06, { seg: 8 }),
		p("dark", "cyl", .13, .08, .16, 0, -.44, -.01, 0, 0, 0, { seg: 8 }),
		p("dark", "box", .02, .08, .17, 0, -.44, -.03),
		...tuftRing("cloth", [0, .02, -.06], 0, 0, 7, .12, .12, .5),
		spk("bone", [0, .1, -.16], [0, .08, -.28], .04, 5)
	];
	return o;
};
DEMON.satanArm = (s) => [
	...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .16, u0: .12, u1: .095, f0: .1, f1: .075, claws: 4, clawLen: .2 }),
	// spiked bone bracer and shoulder horns
	lmb("dark", [0, -.1, -.02], [0, -.27, -.035], .1, .09, { seg: 9 }),
	spk("bone", [-s * .06, -.15, .02], [-s * .2, -.1, .06], .03, 5),
	spk("bone", [-s * .06, -.22, .02], [-s * .2, -.2, .06], .03, 5),
	spk("bone", [-s * .02, .38, 0], [-s * .1, .56, .04], .05, 6)
];
DEMON.satanTorso = () => {
	const o = [
		bll("skin", [0, .17, 0], .24, .24, .16, { seg: 12 }),
		bll("skin", [-.12, .2, -.11], .12, .11, .07, { seg: 9 }),
		bll("skin", [.12, .2, -.11], .12, .11, .07, { seg: 9 }),
		bll("skin", [-.27, .3, 0], .14, .12, .12, { seg: 10 }),
		bll("skin", [.27, .3, 0], .14, .12, .12, { seg: 10 }),
		lmb("skin", [0, .02, 0], [0, -.22, 0], .17, .16, { seg: 10 }),
		...[-.04, -.12, -.2].map((y) => bll("skin", [0, y, -.12], .1, .045, .04, { seg: 8 })),
		bll("skin", [0, -.27, 0], .18, .1, .13, { seg: 10 }),
		// loincloth of black fur and a belt of chains
		p("dark", "cyl", .38, .06, .28, 0, -.2, 0, 0, 0, 0, { seg: 12 }),
		flap("cloth", -.08, -.4, -.14, .14, .26, .08, .05),
		flap("cloth", .08, -.41, -.14, .14, .27, .06, -.05),
		flap("cloth", 0, -.4, .14, .26, .26, -.08, 0)
	];
	// spikes down the spine
	for (let i = 0; i < 6; i++) o.push(spk("bone", [0, .36 - i * .1, .14], [0, .38 - i * .1, .3], .03, 5));
	// great bat wings from the upper back: bony arm with clawed knuckle and leathery membrane
	for (const s of [-1, 1]) {
		const R = [s * .12, .32, .16], E = [s * .5, .62, .34], T = [s * 1.0, .82, .46];
		o.push(lmb("skin", R, E, .05, .04, { seg: 7 }), lmb("skin", E, T, .04, .025, { seg: 7 }), spk("bone", E, [s * .52, .76, .34], .03, 5));
		const fingers = [[s * .95, .1, .5], [s * .75, -.15, .44], [s * .45, -.25, .34]];
		for (const f of fingers) o.push(lmb("skin", E, f, .022, .012, { seg: 5 }));
		o.push(tri("dark", R, E, fingers[2], .015), tri("dark", E, T, fingers[0], .015), tri("dark", E, fingers[0], fingers[1], .015), tri("dark", E, fingers[1], fingers[2], .015));
	}
	// long tail ending in a spade
	const tail = [[0, -.3, .12], [0, -.5, .35], [.08, -.62, .6], [.18, -.55, .82]];
	o.push(...crv("skin", tail, .06, .025, { seg: 7 }));
	o.push(tri("skin", tail[3], [.3, -.48, .94], [.1, -.44, .96], .02), tri("skin", tail[3], [.1, -.44, .96], [.26, -.66, .96], .02));
	return o;
};
DEMON.satanHead = () => {
	const o = [
		bll("skin", [0, .07, 0], .14, .15, .15, { seg: 12 }),
		// heavy brow, glowing eyes, broad nose, jutting jaw full of fangs, pointed goatee
		p("skin", "box", .24, .05, .08, 0, .11, -.11, .2, 0, 0),
		bll("eye", [-.055, .075, -.13], .03, .018, .012, { seg: 6 }),
		bll("eye", [.055, .075, -.13], .03, .018, .012, { seg: 6 }),
		bll("skin", [0, .02, -.15], .05, .04, .05, { seg: 8 }),
		p("skin", "box", .17, .07, .14, 0, -.07, -.09, .2, 0, 0),
		p("dark", "box", .13, .02, .06, 0, -.045, -.15),
		p("cloth", "cone", .05, .16, .05, 0, -.18, -.12, Math.PI, 0, 0, { seg: 7 }),
		spk("skin", [-.13, .08, 0], [-.27, .14, .06], .04, 4),
		spk("skin", [.13, .08, 0], [.27, .14, .06], .04, 4)
	];
	for (const s of [-1, 1]) {
		for (let k = 0; k < 3; k++) o.push(spk("bone", [s * (.02 + k * .03), -.04, -.155], [s * (.02 + k * .03), -.09, -.16], .012, 4));
		// huge curling ram horns
		o.push(...crv("bone", [[s * .08, .17, -.04], [s * .2, .3, 0], [s * .33, .3, .12], [s * .36, .16, .18], [s * .3, .05, .1], [s * .26, .08, -.02]], .06, .018, { seg: 7, tip: true }));
	}
	return o;
};
PART_BLUEPRINTS.satan = {
	legL: DEMON.satanLeg(-1),
	legR: DEMON.satanLeg(1),
	torso: DEMON.satanTorso(),
	armL: DEMON.satanArm(-1),
	armR: DEMON.satanArm(1),
	head: DEMON.satanHead()
};

// ================= HELL FLESH DEMONS: damned humans fused with demons (husk, three-armed brute, crawler) =================
DEMON.fleshTeeth = (n, w, y, z, len, lower) => {
	const o = [];
	for (let i = 0; i < n; i++) {
		const x = (i / (n - 1) - .5) * w;
		const zz = z + Math.abs(x) * .55;
		o.push(spk("bone", [x, y, zz], [x * 1.04, y - len * (i % 2 ? .7 : 1), zz - .004], .012, 4));
		if (lower) o.push(spk("bone", [x, lower, zz + .004], [x, lower + len * (i % 2 ? 1 : .7), zz], .011, 4));
	}
	return o;
};
DEMON.huskLeg = (s) => [
	...hLeg(s, { m: "skin", j: "skin", f: "skin", c: "bone", t0: .105, t1: .078, s0: .075, s1: .052, toes: 3, toeLen: .1, heel: .04 }),
	// tattered trouser leg, torn off at different heights
	lmb("cloth", [0, .34, .0], [0, .1, -.03], .122, .102, { seg: 8 }),
	flap("cloth", s * .07, .05, -.08, .07, .12, .2, s * .12),
	flap("cloth", -s * .05, .03, .06, .06, .14, -.15, -s * .1),
	bll("dark", [s * .02, -.12, -.06], .03, .045, .02, { seg: 6 }),
	bll("bone", [0, .0, -.075], .04, .045, .03, { seg: 7 })
];
DEMON.huskArm = (s) => [
	...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .125, u0: .085, u1: .066, f0: .07, f1: .05, claws: 4, clawLen: .2 }),
	// rag sleeve hanging in strips
	lmb("cloth", [0, .32, 0], [0, .16, -.01], .112, .1, { seg: 7 }),
	flap("cloth", s * .06, .12, -.04, .05, .12, .12, s * .2),
	// bone spur pushing out of the elbow, open sore on the forearm
	spk("bone", [0, -.02, .05], [s * .02, -.02, .16], .022, 4),
	bll("dark", [s * .05, -.16, -.05], .025, .05, .02, { seg: 6 })
];
DEMON.huskTorso = () => {
	const o = [
		bll("skin", [0, .16, .01], .22, .21, .145, { seg: 11 }),
		bll("skin", [-.23, .27, 0], .11, .095, .105, { seg: 9 }),
		bll("skin", [.23, .27, 0], .11, .095, .105, { seg: 9 }),
		lmb("skin", [0, .04, .01], [0, -.22, .01], .15, .14, { seg: 10 }),
		// torn open belly wound
		bll("dark", [.04, -.06, -.12], .08, .06, .04, { seg: 8 }),
		bll("skin", [.02, -.08, -.115], .04, .035, .03, { seg: 6, rz: .4 }),
		bll("skin", [.08, -.05, -.118], .03, .03, .025, { seg: 6 }),
		bll("skin", [0, -.27, 0], .16, .09, .12, { seg: 9 }),
		// what is left of a shirt: a collar and shreds across the back and one shoulder
		p("cloth", "torus", .2, .2, .2, 0, .34, 0, Math.PI / 2, 0, 0, { seg: 10, tube: .026 }),
		p("cloth", "box", .38, .34, .028, 0, .17, .145, -.05, 0, 0),
		flap("cloth", -.16, .14, -.13, .14, .3, .05, .08),
		flap("cloth", -.1, -.03, -.135, .08, .14, .1, -.2),
		flap("cloth", .19, .2, -.12, .07, .14, .02, -.15),
		// trousers held up by rope
		p("cloth", "cyl", .34, .12, .26, 0, -.3, 0, 0, 0, 0, { seg: 9 }),
		p("wood", "torus", .17, .17, .17, 0, -.25, 0, Math.PI / 2, 0, 0, { seg: 10, tube: .014 }),
		flap("cloth", .1, -.42, -.12, .1, .14, .1, .1)
	];
	// ribs showing through the skin on the bare side
	for (let i = 0; i < 4; i++) {
		const y = .26 - i * .06;
		o.push(...crv("bone", [[.03, y, -.15], [.12, y - .015, -.135], [.2, y - .04, -.06]], .016, .012, { seg: 5 }));
	}
	// demon spines sprouting down the back
	for (let i = 0; i < 5; i++) o.push(spk("bone", [0, .3 - i * .08, .14], [0, .32 - i * .08, .22 + (i % 2) * .03], .024, 5));
	return o;
};
DEMON.huskHead = () => {
	const o = [
		// bald lumpy skull, swollen on one side
		bll("skin", [0, .075, .015], .125, .14, .145, { seg: 12 }),
		bll("skin", [.06, .13, .03], .08, .07, .08, { seg: 9 }),
		bll("skin", [-.07, .03, .06], .06, .07, .07, { seg: 8 }),
		p("skin", "box", .22, .045, .07, 0, .12, -.11, .15, 0, 0),
		// two sunken human eyes, plus a third splitting the forehead
		bll("dark", [-.055, .065, -.118], .04, .035, .028, { seg: 7 }),
		bll("dark", [.06, .06, -.118], .046, .04, .03, { seg: 7 }),
		bll("eye", [-.055, .065, -.137], .02, .017, .013, { seg: 6 }),
		bll("eye", [.06, .06, -.14], .024, .02, .014, { seg: 6 }),
		bll("dark", [0, .16, -.13], .03, .04, .024, { seg: 7 }),
		bll("eye", [0, .16, -.146], .018, .026, .012, { seg: 6 }),
		bll("dark", [0, .015, -.135], .016, .02, .012, { seg: 5 }),
		// stub horns breaking through the scalp
		spk("bone", [-.08, .17, -.02], [-.12, .25, .0], .028, 5),
		spk("bone", [.09, .18, .0], [.14, .24, .03], .022, 5),
		// mouth torn wide, back to the ears
		p("dark", "box", .2, .07, .12, 0, -.06, -.08),
		p("skin", "box", .19, .045, .17, 0, -.12, -.05, .22, 0, 0),
		lmb("dark", [-.1, -.05, -.08], [-.13, .0, -.03], .012, .008, { seg: 4 }),
		lmb("dark", [.1, -.05, -.08], [.13, .0, -.03], .012, .008, { seg: 4 }),
		lmb("skin", [0, -.12, .04], [0, -.21, .05], .055, .06, { seg: 7 }),
		...DEMON.fleshTeeth(7, .17, -.03, -.135, .04, -.105)
	];
	return o;
};
PART_BLUEPRINTS.husk = {
	legL: DEMON.huskLeg(-1),
	legR: DEMON.huskLeg(1),
	torso: DEMON.huskTorso(),
	armL: DEMON.huskArm(-1),
	armR: DEMON.huskArm(1),
	head: DEMON.huskHead()
};
// ---- BRUTE: swollen, stitched-together hulk with a third arm and a meat cleaver ----
DEMON.bruteLeg = (s) => [
	...hLeg(s, { m: "skin", j: "skin", f: "skin", c: "bone", t0: .135, t1: .1, s0: .095, s1: .066, toes: 3, toeLen: .1, heel: .05 }),
	lmb("cloth", [0, .34, .0], [0, .14, -.02], .15, .13, { seg: 8 }),
	flap("cloth", s * .08, .1, -.1, .08, .12, .2, s * .1),
	// stitched seam down the thigh
	...[.24, .18, .12, .06].map((y) => p("dark", "box", .05, .008, .01, 0, y, -.13, 0, 0, .4))
];
DEMON.bruteArm = (s) => {
	const o = [
		...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .17, u0: .12, u1: .09, f0: .1, f1: .068, claws: 3, clawLen: .14 }),
		// stitched-on shoulder of a different skin tone
		bll("dark", [-s * .02, .33, 0], .1, .03, .1, { seg: 8 }),
		...[-.08, -.03, .02, .07].map((z) => p("bone", "box", .008, .03, .008, -s * .02, .345, z)),
		bll("cloth", [-s * .02, .3, 0], .16, .1, .15, { seg: 8 })
	];
	if (s > 0) o.push(
		// meat cleaver gripped in the right hand
		p("wood", "cyl", .04, .2, .04, 0, -.44, -.08, Math.PI / 2, 0, 0, { seg: 6 }),
		p("metal", "box", .03, .24, .3, 0, -.56, -.22),
		p("dark", "box", .032, .06, .3, 0, -.45, -.22),
		bll("dark", [0, -.62, -.26], .02, .04, .05, { seg: 5 })
	);
	return o;
};
DEMON.bruteTorso = () => {
	const o = [
		bll("skin", [0, .14, .01], .3, .26, .2, { seg: 12 }),
		bll("skin", [-.28, .26, 0], .15, .13, .14, { seg: 9 }),
		bll("skin", [.28, .26, 0], .15, .13, .14, { seg: 9 }),
		bll("skin", [0, .3, .1], .26, .12, .14, { seg: 10 }),
		lmb("skin", [0, .02, .01], [0, -.22, .01], .24, .22, { seg: 11, ez: .85 }),
		bll("skin", [0, -.08, -.1], .2, .15, .12, { seg: 10 }),
		bll("skin", [0, -.28, 0], .22, .1, .16, { seg: 10 }),
		// stained leather apron
		p("cloth", "box", .36, .5, .03, 0, -.12, -.215, .1, 0, 0),
		p("wood", "torus", .25, .25, .25, 0, -.2, 0, Math.PI / 2, 0, 0, { seg: 12, tube: .02 }),
		lmb("wood", [-.16, .2, -.17], [-.24, .36, -.02], .012, .012, { seg: 4 }),
		lmb("wood", [.16, .2, -.17], [.24, .36, -.02], .012, .012, { seg: 4 }),
		bll("dark", [-.08, -.18, -.235], .06, .05, .01, { seg: 6 }),
		p("cloth", "cyl", .44, .14, .32, 0, -.32, 0, 0, 0, 0, { seg: 10 }),
		// THIRD ARM: a smaller arm grown out of the right side of the ribs
		bll("skin", [.27, .06, -.02], .09, .08, .08, { seg: 8 }),
		lmb("skin", [.27, .06, -.02], [.38, -.12, -.1], .07, .055, { seg: 9 }),
		bll("skin", [.38, -.12, -.1], .057, .057, .057, { seg: 7 }),
		lmb("skin", [.38, -.12, -.1], [.35, -.34, -.2], .055, .04, { seg: 8 }),
		bll("skin", [.35, -.37, -.21], .045, .05, .035, { seg: 7 }),
		spk("bone", [.33, -.39, -.22], [.31, -.5, -.26], .014, 4),
		spk("bone", [.35, -.4, -.22], [.35, -.51, -.27], .014, 4),
		spk("bone", [.37, -.39, -.22], [.4, -.5, -.26], .014, 4),
		spk("bone", [.39, -.12, -.06], [.42, -.1, .02], .02, 4),
		// stitches where the third arm was sewn in
		...[0, 1, 2, 3, 4].map((i) => p("dark", "box", .05, .008, .01, .22 + i * .015, .14 - i * .04, -.11, 0, 0, .9))
	];
	// long stitched scar across the chest
	for (let i = 0; i < 7; i++) o.push(p("dark", "box", .008, .05, .01, -.2 + i * .06, .24 - i * .025, -.19 + Math.abs(i - 3) * .006));
	o.push(lmb("dark", [-.21, .25, -.188], [.17, .09, -.188], .006, .006, { seg: 4 }));
	// demon hump of spines
	for (let i = 0; i < 4; i++) o.push(spk("bone", [(i - 1.5) * .07, .34, .2], [(i - 1.5) * .09, .46, .28], .03, 5));
	return o;
};
DEMON.bruteHead = () => [
	bll("skin", [0, .07, .0], .135, .13, .14, { seg: 12 }),
	p("skin", "box", .25, .05, .08, 0, .1, -.11, .2, 0, 0),
	bll("dark", [-.06, .055, -.118], .036, .03, .025, { seg: 7 }),
	bll("dark", [.06, .055, -.118], .036, .03, .025, { seg: 7 }),
	bll("eye", [-.06, .055, -.135], .017, .014, .012, { seg: 6 }),
	bll("eye", [.06, .055, -.135], .017, .014, .012, { seg: 6 }),
	bll("skin", [0, .01, -.14], .03, .03, .03, { seg: 6 }),
	// huge underbite jaw with tusks
	p("skin", "box", .24, .09, .2, 0, -.08, -.05, -.08, 0, 0),
	p("dark", "box", .17, .025, .02, 0, -.04, -.148),
	spk("bone", [-.08, -.05, -.14], [-.1, .04, -.15], .022, 5),
	spk("bone", [.08, -.05, -.14], [.1, .04, -.15], .022, 5),
	...DEMON.fleshTeeth(5, .12, -.035, -.145, .025, -.05),
	// curved ram horns
	...crv("bone", [[-.1, .14, -.02], [-.18, .2, .02], [-.22, .16, .1], [-.2, .06, .1]], .034, .012, { seg: 6, tip: true }),
	...crv("bone", [[.1, .14, -.02], [.18, .2, .02], [.22, .16, .1], [.2, .06, .1]], .034, .012, { seg: 6, tip: true }),
	// stitched seam across the scalp
	lmb("dark", [-.11, .16, -.04], [.11, .17, .03], .006, .006, { seg: 4 }),
	...[-.08, -.03, .02, .07].map((x) => p("dark", "box", .008, .03, .01, x, .175, -.02 + x * .3))
];
PART_BLUEPRINTS.brute = {
	legL: DEMON.bruteLeg(-1),
	legR: DEMON.bruteLeg(1),
	torso: DEMON.bruteTorso(),
	armL: DEMON.bruteArm(-1),
	armR: DEMON.bruteArm(1),
	head: DEMON.bruteHead()
};
// ---- CRAWLER: an emaciated human running on all fours, spine split open, jaw stretched long ----
DEMON.crawlerLeg = (s) => [
	...hLeg(s, { m: "skin", j: "bone", f: "skin", c: "bone", t0: .09, t1: .066, s0: .066, s1: .044, toes: 4, toeLen: .14, heel: .1 }),
	flap("cloth", s * .06, .22, -.09, .1, .16, .15, s * .1),
	lmb("cloth", [0, .34, 0], [0, .22, -.01], .108, .1, { seg: 7 })
];
DEMON.crawlerArm = (s) => [
	...hArm(s, { m: "skin", j: "bone", c: "bone", sh: .11, u0: .075, u1: .056, f0: .06, f1: .045, claws: 4, clawLen: .24 }),
	spk("bone", [0, -.02, .04], [s * .02, .0, .15], .02, 4),
	bll("dark", [-s * .04, .08, -.06], .025, .05, .02, { seg: 6 })
];
DEMON.crawlerTorso = () => {
	const o = [
		bll("skin", [0, .16, .01], .19, .2, .13, { seg: 11 }),
		bll("skin", [-.21, .27, 0], .1, .09, .1, { seg: 9 }),
		bll("skin", [.21, .27, 0], .1, .09, .1, { seg: 9 }),
		lmb("skin", [0, .04, .01], [0, -.22, .02], .11, .105, { seg: 9 }),
		bll("dark", [0, -.04, -.07], .08, .07, .04, { seg: 8 }),
		bll("skin", [0, -.27, 0], .14, .08, .11, { seg: 9 }),
		// a few rags still clinging on
		flap("cloth", .08, .14, -.12, .14, .22, .05, -.1),
		flap("cloth", -.12, -.05, .12, .1, .2, -.1, .15),
		p("cloth", "cyl", .3, .07, .23, 0, -.31, 0, 0, 0, 0, { seg: 8 })
	];
	for (let i = 0; i < 5; i++) {
		const y = .27 - i * .06;
		for (const s of [-1, 1]) o.push(...crv("bone", [[s * .02, y, -.13], [s * .11, y - .015, -.12], [s * .18, y - .04, -.05]], .016, .012, { seg: 5 }));
	}
	// spine split open: a long ridge of exposed vertebrae and spikes
	o.push(bll("dark", [0, .04, .13], .05, .3, .03, { seg: 8 }));
	for (let i = 0; i < 9; i++) {
		const y = .34 - i * .075;
		o.push(bll("bone", [0, y, .14], .034, .03, .032, { seg: 6 }));
		o.push(spk("bone", [0, y, .16], [0, y + .03, .25 + (i % 3 === 1 ? .06 : 0)], .02, 5));
	}
	return o;
};
DEMON.crawlerHead = () => [
	bll("skin", [0, .08, .03], .12, .13, .14, { seg: 12 }),
	// stretched snout-like jaw full of needle teeth
	lmb("skin", [0, .04, -.06], [0, .02, -.26], .09, .065, { seg: 9, ex: 1.15 }),
	p("dark", "box", .12, .05, .2, 0, -.02, -.17),
	lmb("skin", [0, -.05, -.02], [0, -.07, -.26], .07, .05, { seg: 8, ex: 1.15 }),
	...DEMON.fleshTeeth(9, .12, .0, -.24, .035, -.05),
	...[-.06, -.13, -.2].flatMap((z) => [-1, 1].map((s) => spk("bone", [s * .05, .0, z], [s * .055, -.04, z], .011, 4))),
	// long tongue lolling out
	...crv("dark", [[0, -.04, -.22], [0, -.08, -.3], [.02, -.16, -.33], [.03, -.24, -.3]], .022, .012, { seg: 5 }),
	// sunken human eyes high on the skull
	bll("dark", [-.05, .1, -.1], .035, .03, .025, { seg: 7 }),
	bll("dark", [.05, .1, -.1], .035, .03, .025, { seg: 7 }),
	bll("eye", [-.05, .1, -.118], .017, .014, .012, { seg: 6 }),
	bll("eye", [.05, .1, -.118], .017, .014, .012, { seg: 6 }),
	// matted strands of hair
	...[[-.08, .05], [-.03, .1], [.04, .1], [.09, .04]].flatMap(([x, z]) => crv("dark", [[x, .18, z], [x * 1.3, .1, z + .08], [x * 1.4, -.02, z + .1]], .011, .005, { seg: 4 }))
];
PART_BLUEPRINTS.crawler = {
	legL: DEMON.crawlerLeg(-1),
	legR: DEMON.crawlerLeg(1),
	torso: DEMON.crawlerTorso(),
	armL: DEMON.crawlerArm(-1),
	armR: DEMON.crawlerArm(1),
	head: DEMON.crawlerHead()
};

// ================= ANGEL: tall winged warrior in a flowing white robe, golden breastplate, halo, golden sword =================
DEMON.angelLeg = (s) => [
	...hLeg(s, { m: "skin", j: "skin", f: "skin", c: "skin", t0: .085, t1: .066, s0: .064, s1: .046, toes: 4, toeLen: .07, heel: .07, kneeSpike: 0 }),
	// the robe falls over the leg, widening toward the hem
	lmb("cloth", [0, .36, 0], [0, -.08, .01], .13, .15, { seg: 10 }),
	lmb("cloth", [0, -.08, .01], [0, -.34, .02], .15, .17, { seg: 10 }),
	p("metal", "cyl", .1, .02, .12, 0, -.4, -.02, 0, 0, 0, { seg: 8 }),
	lmb("metal", [0, -.4, -.06], [0, -.32, .04], .012, .012, { seg: 4 })
];
DEMON.angelArm = (s, sword) => {
	const o = [
		...hArm(s, { m: "skin", j: "skin", c: "skin", sh: .11, u0: .07, u1: .056, f0: .058, f1: .045, claws: 3, clawLen: .035 }),
		// wide robe sleeve and a golden bracer
		lmb("cloth", [0, .3, 0], [0, .02, -.01], .1, .12, { seg: 9 }),
		lmb("metal", [0, -.1, -.02], [0, -.26, -.03], .068, .06, { seg: 9 }),
		bll("metal", [-s * .02, .33, 0], .13, .075, .12, { seg: 9 })
	];
	if (sword) {
		// golden sword held forward; the blade has a pale glowing edge
		const H = [0, -.42, -.06];
		o.push(p("metal", "cyl", .035, .14, .035, H[0], H[1], H[2] + .02, Math.PI / 2, 0, 0, { seg: 6 }));
		o.push(p("metal", "box", .26, .035, .05, H[0], H[1], H[2] - .07));
		o.push(bll("metal", [H[0], H[1], H[2] + .1], .035, .035, .035, { seg: 6 }));
		o.push(p("metal", "box", .05, .014, .74, H[0], H[1], H[2] - .45));
		o.push(p("eye", "box", .012, .02, .7, H[0], H[1] + .004, H[2] - .46));
		o.push(spk("metal", [H[0], H[1], H[2] - .82], [H[0], H[1], H[2] - .92], .025, 4));
	}
	return o;
};
DEMON.angelTorso = () => {
	const o = [
		bll("cloth", [0, .16, 0], .19, .21, .135, { seg: 11 }),
		bll("cloth", [-.23, .28, 0], .1, .095, .095, { seg: 9 }),
		bll("cloth", [.23, .28, 0], .1, .095, .095, { seg: 9 }),
		lmb("cloth", [0, .02, 0], [0, -.22, 0], .14, .15, { seg: 10 }),
		// golden breastplate and plated belt
		bll("metal", [0, .18, -.07], .17, .17, .08, { seg: 10 }),
		p("metal", "box", .2, .05, .04, 0, .02, -.12),
		p("metal", "cyl", .32, .06, .25, 0, -.18, 0, 0, 0, 0, { seg: 12 }),
		bll("metal", [0, -.18, -.13], .045, .045, .025, { seg: 7 }),
		// robe skirt flaring down to the knees, and a cloak hanging from the shoulders
		p("cloth", "cyl", .36, .3, .3, 0, -.36, 0, 0, 0, 0, { seg: 12, topScale: .82 }),
		tri("cloth", [-.25, .34, .12], [.25, .34, .12], [0, -.62, .22], .02),
		tri("cloth", [-.25, .34, .12], [-.28, -.55, .2], [0, -.62, .22], .02),
		tri("cloth", [.25, .34, .12], [.28, -.55, .2], [0, -.62, .22], .02),
		// a sash across the chest
		p("metal", "box", .05, .5, .025, 0, .14, -.15, 0, 0, .55)
	];
	return o;
};
DEMON.angelHead = () => [
	bll("skin", [0, .06, 0], .115, .135, .125, { seg: 12 }),
	// long golden hair over the crown and down the back
	bll("bone", [0, .11, .03], .13, .12, .13, { seg: 11 }),
	lmb("bone", [0, .08, .09], [0, -.2, .12], .11, .09, { seg: 9 }),
	lmb("bone", [-.1, .06, .02], [-.11, -.14, .05], .04, .035, { seg: 7 }),
	lmb("bone", [.1, .06, .02], [.11, -.14, .05], .04, .035, { seg: 7 }),
	// calm face: glowing blue eyes, straight nose, closed lips
	bll("eye", [-.045, .07, -.112], .024, .014, .01, { seg: 6 }),
	bll("eye", [.045, .07, -.112], .024, .014, .01, { seg: 6 }),
	p("skin", "box", .025, .055, .03, 0, .035, -.125),
	p("dark", "box", .05, .008, .01, 0, -.01, -.118),
	bll("skin", [0, -.05, -.07], .07, .045, .06, { seg: 8 }),
	// golden halo floating above the head
	p("metal", "torus", .17, .17, .17, 0, .27, .02, Math.PI / 2 - .25, 0, 0, { seg: 16, tube: .014 })
];
DEMON.angelWing = (s) => {
	const P = [s * .45, .42, .22], E = [s * .8, .78, .32], W = [s * 1.18, .92, .42];
	const o = [
		lmb("wood", P, E, .065, .05, { seg: 7 }),
		lmb("wood", E, W, .05, .038, { seg: 7 }),
		bll("wood", E, .055, .055, .055, { seg: 7 }),
		tri("wood", P, W, [s * .8, .48, .36], .03),
		tri("cloth", [s * .5, .36, .26], [s * 1.1, .74, .4], [s * .82, .2, .34], .02)
	];
	for (let i = 0; i < 7; i++) {
		const a = .2 + i * .24, len = .95 - i * .06;
		const tip = [W[0] + s * Math.cos(a) * len, W[1] - Math.sin(a) * len + .1, W[2] + .05];
		const root = _lerp3(W, E, i * .07), back = _lerp3(W, E, i * .07 + .2);
		o.push(tri("wood", root, [back[0], back[1] - .12, back[2]], tip, .016));
		o.push(tri("cloth", root, tip, [tip[0] - s * .06, tip[1] + .07, tip[2]], .012));
	}
	for (let i = 0; i < 5; i++) {
		const root = _lerp3(P, E, .2 + i * .17);
		o.push(tri("wood", root, [root[0] + s * .08, root[1] - .55 + i * .03, root[2] + .03], [root[0] - s * .06, root[1] - .5 + i * .03, root[2] + .03], .014));
	}
	return o;
};
PART_BLUEPRINTS.angel = {
	legL: DEMON.angelLeg(-1),
	legR: DEMON.angelLeg(1),
	torso: DEMON.angelTorso(),
	wingL: DEMON.angelWing(-1),
	wingR: DEMON.angelWing(1),
	armL: DEMON.angelArm(-1, false),
	armR: DEMON.angelArm(1, true),
	head: DEMON.angelHead()
};
// ================= CHERUB: chubby winged child with golden curls, a white sash, a golden bow and a quiver =================
DEMON.cherubLeg = (s) => [
	bll("skin", [0, .26, 0], .13, .16, .13, { seg: 10 }),
	bll("skin", [0, .02, .01], .11, .13, .11, { seg: 10 }),
	bll("skin", [0, -.2, .01], .085, .12, .09, { seg: 9 }),
	bll("skin", [0, -.38, -.04], .07, .05, .11, { seg: 8 }),
	...[-.03, 0, .03].map((x) => bll("skin", [x, -.39, -.14], .022, .02, .025, { seg: 5 }))
];
DEMON.cherubArm = (s, bow) => {
	const o = [
		bll("skin", [0, .3, 0], .1, .1, .1, { seg: 9 }),
		bll("skin", [0, .14, 0], .085, .12, .085, { seg: 9 }),
		bll("skin", [0, -.08, -.01], .075, .12, .075, { seg: 9 }),
		bll("skin", [0, -.28, -.02], .06, .085, .06, { seg: 8 }),
		bll("skin", [0, -.4, -.05], .055, .05, .06, { seg: 8 })
	];
	if (bow) {
		const H = [0, -.42, -.06];
		const top = [[0, -.42, -.06], [0, -.38, -.22], [0, -.3, -.36], [0, -.2, -.44]];
		const bot = [[0, -.42, -.06], [0, -.38, .1], [0, -.3, .24], [0, -.2, .32]];
		o.push(...crv("metal", top, .024, .012, { seg: 6 }), ...crv("metal", bot, .024, .012, { seg: 6 }));
		o.push(lmb("cloth", top[3], bot[3], .004, .004, { seg: 4 }));
		o.push(bll("metal", top[3], .025, .025, .025, { seg: 5 }), bll("metal", bot[3], .025, .025, .025, { seg: 5 }));
	}
	return o;
};
DEMON.cherubTorso = () => {
	const o = [
		bll("skin", [0, .1, 0], .24, .27, .21, { seg: 12 }),
		bll("skin", [0, -.12, -.05], .2, .17, .16, { seg: 11 }),
		bll("skin", [0, -.28, 0], .2, .13, .17, { seg: 10 }),
		bll("skin", [-.22, .26, 0], .1, .1, .1, { seg: 9 }),
		bll("skin", [.22, .26, 0], .1, .1, .1, { seg: 9 }),
		bll("skin", [0, -.06, -.2], .02, .02, .015, { seg: 5 }),
		// white sash from the shoulder to the hip, knotted at the side
		p("cloth", "box", .09, .62, .03, 0, .02, -.2, 0, 0, .6),
		p("cloth", "box", .09, .62, .03, 0, .02, .2, 0, 0, -.6),
		flap("cloth", .2, -.24, 0, .1, .2, 0, .3),
		// quiver of golden arrows on the back
		lmb("cloth", [.1, -.16, .22], [-.06, .3, .24], .055, .05, { seg: 8 })
	];
	for (let i = 0; i < 4; i++) {
		const ox = -.08 + (i % 2) * .03, base = [ox, .27, .24], tip = [ox - .08, .46, .26];
		o.push(lmb("wood", base, tip, .006, .006, { seg: 4 }));
		o.push(tri("cloth", tip, [tip[0] + .03, tip[1] - .07, tip[2]], [tip[0] - .03, tip[1] - .06, tip[2]], .006));
	}
	return o;
};
DEMON.cherubHead = () => {
	const o = [
		bll("skin", [0, .07, 0], .16, .17, .16, { seg: 12 }),
		// round rosy cheeks, button nose, little smile, big blue eyes
		bll("skin", [-.08, .02, -.12], .05, .045, .04, { seg: 7 }),
		bll("skin", [.08, .02, -.12], .05, .045, .04, { seg: 7 }),
		bll("skin", [0, .05, -.16], .025, .022, .02, { seg: 6 }),
		p("dark", "box", .05, .008, .01, 0, -.03, -.15),
		bll("eye", [-.055, .09, -.145], .03, .026, .012, { seg: 7 }),
		bll("eye", [.055, .09, -.145], .03, .026, .012, { seg: 7 }),
		bll("dark", [-.055, .09, -.153], .012, .012, .006, { seg: 5 }),
		bll("dark", [.055, .09, -.153], .012, .012, .006, { seg: 5 })
	];
	// golden curls all over the head
	for (let i = 0; i < 14; i++) {
		const a = i / 14 * Math.PI * 2, r = .14;
		o.push(bll("bone", [Math.cos(a) * r * .85, .17 + Math.sin(i * 1.7) * .03, Math.sin(a) * r * .85 + .02], .055, .05, .055, { seg: 7 }));
	}
	o.push(bll("bone", [0, .22, .02], .1, .06, .1, { seg: 9 }));
	return o;
};
DEMON.cherubWing = (s) => {
	const P = [s * .45, .42, .22], E = [s * .66, .6, .28], W = [s * .86, .66, .32];
	const o = [lmb("wood", P, E, .045, .035, { seg: 6 }), lmb("wood", E, W, .035, .028, { seg: 6 }), tri("wood", P, W, [s * .66, .38, .3], .02)];
	for (let i = 0; i < 5; i++) {
		const a = .3 + i * .28, len = .42 - i * .03;
		const tip = [W[0] + s * Math.cos(a) * len, W[1] - Math.sin(a) * len + .08, W[2] + .03];
		const root = _lerp3(W, E, i * .1);
		o.push(tri("wood", root, [root[0], root[1] - .1, root[2]], tip, .014));
	}
	return o;
};
PART_BLUEPRINTS.cherub = {
	legL: DEMON.cherubLeg(-1),
	legR: DEMON.cherubLeg(1),
	torso: DEMON.cherubTorso(),
	wingL: DEMON.cherubWing(-1),
	wingR: DEMON.cherubWing(1),
	armL: DEMON.cherubArm(-1, true),
	armR: DEMON.cherubArm(1, false),
	head: DEMON.cherubHead()
};

// ================= DEMON ARCHER: lean horned demon in a leather hood and harness, bone-tipped longbow, quiver =================
DEMON.archerLeg = (s) => [
	...hLeg(s, { m: "skin", j: "skin", f: "skin", c: "bone", t0: .1, t1: .074, s0: .074, s1: .05, toes: 3, toeLen: .15, heel: .08, kneeSpike: .1 }),
	lmb("cloth", [0, .34, 0], [0, .16, -.02], .118, .1, { seg: 9 }),
	lmb("cloth", [0, -.06, -.01], [0, -.25, .02], .082, .07, { seg: 8 }),
	p("dark", "cyl", .17, .025, .17, 0, -.1, 0, 0, 0, 0, { seg: 8 }),
	p("dark", "cyl", .15, .025, .15, 0, -.2, .01, 0, 0, 0, { seg: 8 })
];
DEMON.archerArm = (s, bow) => {
	const o = [
		...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .12, u0: .08, u1: .062, f0: .066, f1: .05, claws: 3, clawLen: .11 }),
		// leather bracer and a spiked shoulder guard
		lmb("cloth", [0, -.08, -.02], [0, -.27, -.035], .075, .064, { seg: 8 }),
		bll("metal", [-s * .03, .33, 0], .135, .07, .125, { seg: 9 }),
		spk("metal", [-s * .02, .38, 0], [-s * .06, .5, .02], .03, 5)
	];
	if (bow) {
		// longbow held across the hand: vertical when the arm is raised to shoot; grip is the forward-most point
		const H = [0, -.42, -.06];
		const top = [[0, -.42, -.06], [0, -.4, -.26], [0, -.35, -.44], [0, -.29, -.58]];
		const bot = [[0, -.42, -.06], [0, -.4, .14], [0, -.35, .32], [0, -.29, .46]];
		o.push(...crv("wood", top, .028, .014, { seg: 6 }), ...crv("wood", bot, .028, .014, { seg: 6 }));
		o.push(bll("cloth", H, .04, .045, .04, { seg: 7 }));
		o.push(spk("bone", top[3], [0, -.24, -.66], .016, 4), spk("bone", bot[3], [0, -.24, .54], .016, 4));
		o.push(lmb("dark", [0, -.29, -.58], [0, -.29, .46], .005, .005, { seg: 4 }));
	}
	return o;
};
DEMON.archerTorso = () => {
	const o = [
		bll("skin", [0, .16, 0], .2, .21, .14, { seg: 11 }),
		bll("skin", [-.1, .17, -.1], .1, .1, .06, { seg: 8 }),
		bll("skin", [.1, .17, -.1], .1, .1, .06, { seg: 8 }),
		bll("skin", [-.24, .28, 0], .11, .1, .1, { seg: 9 }),
		bll("skin", [.24, .28, 0], .11, .1, .1, { seg: 9 }),
		lmb("skin", [0, .02, 0], [0, -.22, 0], .14, .14, { seg: 10 }),
		bll("skin", [0, -.05, -.1], .09, .08, .05, { seg: 8 }),
		bll("skin", [0, -.27, 0], .16, .09, .12, { seg: 9 }),
		// leather harness: crossing straps, belt, loin flaps
		p("cloth", "box", .06, .56, .03, 0, .1, -.15, 0, 0, .62),
		p("cloth", "box", .06, .56, .03, 0, .1, .15, 0, 0, -.62),
		p("dark", "cyl", .34, .07, .26, 0, -.18, 0, 0, 0, 0, { seg: 10 }),
		p("metal", "box", .07, .06, .04, 0, -.18, -.13),
		flap("cloth", -.07, -.36, -.13, .12, .26, .08, .05),
		flap("cloth", .07, -.37, -.13, .12, .28, .06, -.05),
		flap("cloth", 0, -.36, .13, .24, .26, -.08, 0),
		// quiver slung across the back, full of arrows
		lmb("cloth", [.12, -.12, .18], [-.08, .36, .21], .065, .06, { seg: 9 }),
		p("metal", "torus", .06, .06, .06, -.08, .36, .21, Math.PI / 2 - .4, 0, -.4, { seg: 8, tube: .012 })
	];
	for (let i = 0; i < 5; i++) {
		const ox = -.1 + (i % 3) * .025, oz = .2 + (i % 2) * .02;
		const base = [ox, .33, oz], tip = [ox - .1, .58, oz + .02];
		o.push(lmb("wood", base, tip, .007, .007, { seg: 4 }));
		o.push(tri("cloth", tip, [tip[0] + .03, tip[1] - .09, tip[2]], [tip[0] - .03, tip[1] - .07, tip[2]], .008));
	}
	// bony ridge down the spine (beside the quiver)
	for (let i = 0; i < 5; i++) o.push(spk("bone", [.05, .3 - i * .09, .14 - i * .004], [.06, .33 - i * .09, .24], .022, 4));
	return o;
};
DEMON.archerHead = () => {
	const o = [
		bll("skin", [0, .06, .0], .125, .13, .135, { seg: 12 }),
		// hood over the back of the skull (face left open)
		bll("cloth", [0, .09, .045], .15, .15, .15, { seg: 11 }),
		p("cloth", "cyl", .28, .1, .26, 0, -.12, .03, 0, 0, 0, { seg: 10, topScale: .8 }),
		p("skin", "box", .2, .045, .07, 0, .1, -.105, .25, 0, 0),
		bll("eye", [-.05, .065, -.12], .026, .016, .012, { seg: 6 }),
		bll("eye", [.05, .065, -.12], .026, .016, .012, { seg: 6 }),
		bll("skin", [0, .0, -.12], .06, .05, .05, { seg: 8 }),
		bll("dark", [0, -.04, -.14], .045, .02, .02, { seg: 6 }),
		p("skin", "box", .12, .04, .12, 0, -.08, -.07, .3, 0, 0),
		// pointed ears sticking out of the hood
		spk("skin", [-.11, .07, .0], [-.24, .14, .06], .035, 4),
		spk("skin", [.11, .07, .0], [.24, .14, .06], .035, 4),
		// swept-back horns through the hood
		...crv("bone", [[-.06, .17, -.03], [-.1, .25, .03], [-.12, .29, .14], [-.1, .27, .24]], .03, .01, { seg: 6, tip: true }),
		...crv("bone", [[.06, .17, -.03], [.1, .25, .03], [.12, .29, .14], [.1, .27, .24]], .03, .01, { seg: 6, tip: true })
	];
	for (const s of [-1, 1]) {
		o.push(spk("bone", [s * .028, -.035, -.15], [s * .03, -.075, -.152], .011, 4));
		o.push(spk("bone", [s * .022, -.07, -.135], [s * .024, -.04, -.138], .009, 4));
	}
	return o;
};
PART_BLUEPRINTS.archer = {
	legL: DEMON.archerLeg(-1),
	legR: DEMON.archerLeg(1),
	torso: DEMON.archerTorso(),
	armL: DEMON.archerArm(-1, true),
	armR: DEMON.archerArm(1, false),
	head: DEMON.archerHead()
};

// ================= SASQUATCH: towering shaggy ape, long arms, heavy brow, fangs =================
DEMON.sasqLeg = (s) => [
	...hLeg(s, { m: "skin", j: "skin", f: "dark", c: "bone", t0: .165, t1: .13, s0: .13, s1: .1, toes: 4, toeLen: .08, heel: .05 }),
	...tuftRing("skin", [0, .1, 0], .14, .14, 7, .12, .04, .85),
	...tuftRing("skin", [0, -.2, 0], .11, .11, 6, .11, .035, .85, .3)
];
DEMON.sasqArm = (s) => [
	...hArm(s, { m: "skin", j: "skin", c: "bone", sh: .2, u0: .14, u1: .12, f0: .125, f1: .1, claws: 4, clawLen: .09 }),
	bll("dark", [0, -.39, -.05], .1, .08, .11, { seg: 8 }),
	...tuftRing("skin", [0, .18, 0], .15, .15, 7, .14, .045, .85),
	...tuftRing("skin", [0, -.12, -.02], .12, .12, 6, .13, .04, .85, .3)
];
DEMON.sasqTorso = () => [
	bll("skin", [0, .12, 0], .33, .3, .24, { seg: 12 }),
	bll("skin", [0, .32, .08], .3, .16, .22, { seg: 11 }),
	bll("skin", [-.34, .28, 0], .18, .15, .18, { seg: 9 }),
	bll("skin", [.34, .28, 0], .18, .15, .18, { seg: 9 }),
	bll("dark", [-.12, .14, -.18], .14, .12, .07, { seg: 9 }),
	bll("dark", [.12, .14, -.18], .14, .12, .07, { seg: 9 }),
	bll("dark", [0, -.08, -.14], .17, .14, .09, { seg: 9 }),
	lmb("skin", [0, -.02, 0], [0, -.3, 0], .26, .24, { seg: 11 }),
	...tuftRing("skin", [0, -.05, 0], .3, .22, 12, .16, .05, .85),
	...tuftRing("skin", [0, -.32, 0], .25, .2, 10, .14, .05, .9, .3),
	...tuftRing("skin", [0, .4, .08], .22, .2, 8, .13, .045, .5, Math.PI * .4, Math.PI * 1.2)
];
DEMON.sasqHead = () => {
	const o = [
		bll("skin", [0, .05, .02], .18, .17, .19, { seg: 12 }),
		spk("skin", [0, .18, .05], [0, .34, .1], .08, 6),
		p("skin", "box", .36, .08, .13, 0, .13, -.15, .2, 0, 0),
		bll("dark", [0, -.03, -.16], .13, .1, .09, { seg: 10 }),
		bll("dark", [0, -.12, -.12], .11, .07, .09, { seg: 9 }),
		bll("dark", [-.03, .0, -.245], .02, .015, .01, { seg: 5 }),
		bll("dark", [.03, .0, -.245], .02, .015, .01, { seg: 5 }),
		p("eye", "sphere", .06, .04, .035, -.08, .08, -.18, 0, 0, 0, { seg: 6 }),
		p("eye", "sphere", .06, .04, .035, .08, .08, -.18, 0, 0, 0, { seg: 6 }),
		spk("bone", [-.05, -.07, -.21], [-.055, -.15, -.215], .018, 4),
		spk("bone", [.05, -.07, -.21], [.055, -.15, -.215], .018, 4),
		spk("bone", [-.06, -.16, -.19], [-.062, -.1, -.2], .015, 4),
		spk("bone", [.06, -.16, -.19], [.062, -.1, -.2], .015, 4),
		...tuftRing("skin", [0, .0, .0], .18, .17, 10, .12, .04, .6, Math.PI * .4, Math.PI * 1.2)
	];
	return o;
};
PART_BLUEPRINTS.sasquatch = {
	legL: DEMON.sasqLeg(-1),
	legR: DEMON.sasqLeg(1),
	torso: DEMON.sasqTorso(),
	armL: DEMON.sasqArm(-1),
	armR: DEMON.sasqArm(1),
	head: DEMON.sasqHead()
};

var SLOT_TEXTURES = {
	ghoul: {
		skin: "ghoul_skin",
		cloth: "ghoul_cloth",
		bone: "ghoul_bone",
		dark: "knight_dark",
		eye: "eye_yellow",
		metal: "iron",
		wood: "wood"
	},
	knight: {
		skin: "ghoul_skin",
		cloth: "knight_cloth",
		bone: "bone",
		dark: "knight_dark",
		eye: "eye_blue",
		metal: "knight_metal",
		wood: "wood"
	},
	fiend: {
		skin: "fiend_skin",
		cloth: "fiend_dark",
		bone: "fiend_bone",
		dark: "fiend_dark",
		eye: "eye_orange",
		metal: "iron",
		wood: "wood"
	},
	stalker: {
		skin: "ghoul_bone",
		cloth: "stalker_cloth",
		bone: "ghoul_bone",
		dark: "knight_dark",
		eye: "eye_violet",
		metal: "stalker_blade",
		wood: "wood"
	},
	warlock: {
		skin: "warlock_robe",
		cloth: "warlock_robe",
		bone: "bone",
		dark: "knight_dark",
		eye: "eye_crimson",
		metal: "warlock_gold",
		wood: "wood"
	},
	juggernaut: {
		skin: "jugg_iron",
		cloth: "jugg_brass",
		bone: "bone",
		dark: "knight_dark",
		eye: "eye_orange",
		metal: "jugg_iron",
		wood: "wood"
	},
	gargoyle: {
		skin: "garg_stone",
		cloth: "garg_wing",
		bone: "bone",
		dark: "knight_dark",
		eye: "eye_crimson",
		metal: "iron",
		wood: "wood"
	},
	wolf: { skin: "wolf_fur", cloth: "wolf_dark", bone: "bone", dark: "wolf_dark", eye: "eye_crimson", metal: "iron", wood: "wood" },
	owl: { skin: "owl_feather", cloth: "owl_belly", bone: "bone", dark: "knight_dark", eye: "eye_yellow", metal: "iron", wood: "wood" },
	sasquatch: { skin: "sasq_fur", cloth: "sasq_fur", bone: "bone", dark: "wolf_dark", eye: "eye_orange", metal: "iron", wood: "wood" },
	husk: { skin: "husk_skin", cloth: "rag_cloth", bone: "bone", dark: "fiend_dark", eye: "eye_crimson", metal: "iron", wood: "wood" },
	brute: { skin: "husk_skin", cloth: "rag_cloth", bone: "bone", dark: "fiend_dark", eye: "eye_crimson", metal: "iron", wood: "wood" },
	crawler: { skin: "husk_skin", cloth: "rag_cloth", bone: "bone", dark: "fiend_dark", eye: "eye_crimson", metal: "iron", wood: "wood" },
	satan: { skin: "satan_skin", cloth: "satan_fur", bone: "satan_horn", dark: "satan_wing", eye: "eye_orange", metal: "iron", wood: "satan_horn" },
	angel: { skin: "angel_skin", cloth: "angel_robe", bone: "angel_hair", dark: "knight_dark", eye: "eye_blue", metal: "gold_metal", wood: "angel_feather" },
	cherub: { skin: "cherub_skin", cloth: "angel_robe", bone: "angel_hair", dark: "knight_dark", eye: "eye_blue", metal: "gold_metal", wood: "angel_feather" },
	archer: { skin: "fiend_skin", cloth: "stalker_cloth", bone: "fiend_bone", dark: "fiend_dark", eye: "eye_crimson", metal: "iron", wood: "wood" }
};
var partGeoCache = /* @__PURE__ */ new Map();
var scratchMat4 = new Matrix4();
var scratchBulkMat4 = new Matrix4();
var scratchQuat = new Quaternion();
var scratchEuler = new Euler();
var scratchPos = new Vector3();
var scratchScale = new Vector3();
function normalizeForMerge(raw) {
	const g = raw.index ? raw.toNonIndexed() : raw;
	if (g !== raw) raw.dispose();
	if (!g.getAttribute("normal")) g.computeVertexNormals();
	if (!g.getAttribute("uv")) {
		const count = g.getAttribute("position").count;
		g.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
	}
	for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
	return g;
}
/** A flat triangle with a little thickness (closed on all sides, so it shows from both faces). */
function makeTriSlab(pts, t) {
	const [a, b, c] = pts.map((q) => new Vector3(q[0], q[1], q[2]));
	const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize().multiplyScalar(t / 2);
	const f = [a, b, c].map((v) => v.clone().add(n));
	const k = [a, b, c].map((v) => v.clone().sub(n));
	const tris = [f[0], f[1], f[2], k[0], k[2], k[1]];
	for (let i = 0; i < 3; i++) {
		const j = (i + 1) % 3;
		tris.push(f[i], k[i], k[j], f[i], k[j], f[j]);
	}
	const pos = new Float32Array(tris.length * 3);
	const uv = new Float32Array(tris.length * 2);
	tris.forEach((v, i) => {
		pos.set([v.x, v.y, v.z], i * 3);
		uv.set([v.x * .9 + .5, v.y * .9 + .5], i * 2);
	});
	const g = new BufferGeometry();
	g.setAttribute("position", new BufferAttribute(pos, 3));
	g.setAttribute("uv", new BufferAttribute(uv, 2));
	g.computeVertexNormals();
	return g;
}
function createPrimitiveGeometry(spec) {
	const seg = spec.seg ?? 8;
	let g;
	switch (spec.kind) {
		case "box":
			g = new BoxGeometry(spec.sx, spec.sy, spec.sz);
			break;
		case "cyl":
			g = new CylinderGeometry(.5 * (spec.topScale ?? 1), .5, 1, seg, Math.max(1, Math.min(8, Math.round(spec.sy / .07))));
			g.scale(spec.sx, spec.sy, spec.sz);
			break;
		case "cone":
			g = new ConeGeometry(.5, 1, seg);
			g.scale(spec.sx, spec.sy, spec.sz);
			break;
		case "sphere":
			g = new SphereGeometry(.5, seg, Math.max(5, Math.ceil(seg * .7)));
			g.scale(spec.sx, spec.sy, spec.sz);
			break;
		case "dodec":
			g = new DodecahedronGeometry(.5, 0);
			g.scale(spec.sx, spec.sy, spec.sz);
			break;
		case "torus": g = new TorusGeometry(spec.sx, spec.tube ?? spec.sx * .24, 6, seg);
			break;
		case "tri": g = makeTriSlab(spec.pts, spec.t ?? .02);
	}
	return normalizeForMerge(g);
}

// ---- "one piece" pass: enemy models are many overlapping shapes; this makes them read as one body ----
// 1. faces buried inside another shape are dropped (never seen, and they cause flicker at the seams)
// 2. where two shapes meet, their shading normals blend into each other, so the seam turns into a soft curve
// 3. one texture projection for the whole body part, so skin / fur / cloth / gore flow across the pieces
// The shapes themselves (the design) are not moved or resized at all.
var FUSE_RADIUS = .07;
var FUSE_UV_SCALE = 1.5;
var _fuseV = new Vector3();
/** Is local point q (in the primitive's own unscaled frame) inside the primitive? margin shrinks it a little. */
function insidePrimitive(spec, q, margin) {
	const k = 1 - margin;
	switch (spec.kind) {
		case "sphere":
		case "dodec": {
			const a = q.x / (spec.sx * .5), b = q.y / (spec.sy * .5), c = q.z / (spec.sz * .5);
			return a * a + b * b + c * c < k * k;
		}
		case "box": return Math.abs(q.x) < spec.sx * .5 * k && Math.abs(q.y) < spec.sy * .5 * k && Math.abs(q.z) < spec.sz * .5 * k;
		case "cyl":
		case "cone": {
			const t = q.y / spec.sy + .5;
			if (t < 0 || t > 1) return false;
			if (t < margin * .5 || t > 1 - margin * .5) return false;
			const top = spec.kind === "cone" ? 0 : spec.topScale ?? 1;
			const rr = .5 * (1 + (top - 1) * t) * k;
			const a = q.x / (spec.sx * rr || 1e-6), c = q.z / (spec.sz * rr || 1e-6);
			return a * a + c * c < 1;
		}
	}
	return false;
}
/** Rough signed distance from local point q to the primitive's surface (negative = inside). */
function primitiveDistance(spec, q) {
	switch (spec.kind) {
		case "sphere":
		case "dodec": {
			const a = spec.sx * .5, b = spec.sy * .5, c = spec.sz * .5;
			return (Math.hypot(q.x / a, q.y / b, q.z / c) - 1) * Math.min(a, b, c);
		}
		case "box": {
			const dx = Math.abs(q.x) - spec.sx * .5, dy = Math.abs(q.y) - spec.sy * .5, dz = Math.abs(q.z) - spec.sz * .5;
			return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0);
		}
		case "cyl":
		case "cone": {
			const t = Math.max(0, Math.min(1, q.y / spec.sy + .5));
			const top = spec.kind === "cone" ? 0 : spec.topScale ?? 1;
			const f = 1 + (top - 1) * t;
			const dr = (Math.hypot(2 * q.x / spec.sx, 2 * q.z / spec.sz) - f) * Math.min(spec.sx, spec.sz) * .5;
			const dy = Math.abs(q.y) - spec.sy * .5;
			return dr > 0 && dy > 0 ? Math.hypot(dr, dy) : Math.max(dr, dy);
		}
	}
	return 1e9;
}
var FUSE_WELD = .07;
function fuseEnemyPrimitives(prims) {
	const solid = (sp) => sp.slot !== "eye" && sp.kind !== "tri" && sp.kind !== "torus";
	// --- 1. drop buried faces ---
	for (let pi = 0; pi < prims.length; pi++) {
		const pr = prims[pi];
		const pos = pr.g.getAttribute("position");
		const n = pos.count;
		const buried = new Uint8Array(n);
		for (let qi = 0; qi < prims.length; qi++) {
			if (qi === pi || !solid(prims[qi].spec)) continue;
			const other = prims[qi];
			for (let i = 0; i < n; i++) {
				if (buried[i]) continue;
				_fuseV.fromBufferAttribute(pos, i).applyMatrix4(other.inv);
				if (insidePrimitive(other.spec, _fuseV, .02)) buried[i] = 1;
			}
		}
		let keep = 0;
		for (let t = 0; t < n; t += 3) if (!(buried[t] && buried[t + 1] && buried[t + 2])) keep += 3;
		if (keep < n) {
			const g = new BufferGeometry();
			for (const name of ["position", "normal", "uv"]) {
				const src = pr.g.getAttribute(name), sz = src.itemSize, out = new Float32Array(keep * sz);
				let o = 0;
				for (let t = 0; t < n; t += 3) {
					if (buried[t] && buried[t + 1] && buried[t + 2]) continue;
					for (let v = 0; v < 3 * sz; v++) out[o++] = src.array[t * sz + v];
				}
				g.setAttribute(name, new BufferAttribute(out, sz));
			}
			pr.g.dispose();
			pr.g = g;
		}
	}
	// --- 2. blend normals across seams (spatial hash of every visible vertex) ---
	const R = FUSE_RADIUS, cellOf = (v) => Math.floor(v / R);
	const grid = new Map();
	const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
	prims.forEach((pr, pi) => {
		if (!solid(pr.spec)) return;
		const pos = pr.g.getAttribute("position");
		for (let i = 0; i < pos.count; i++) {
			const k = key(cellOf(pos.getX(i)), cellOf(pos.getY(i)), cellOf(pos.getZ(i)));
			let b = grid.get(k);
			if (!b) grid.set(k, b = []);
			b.push(pi, i);
		}
	});
	const newNormals = prims.map((pr) => {
		const nrm = pr.g.getAttribute("normal");
		return nrm ? new Float32Array(nrm.array) : null;
	});
	prims.forEach((pr, pi) => {
		if (!solid(pr.spec)) return;
		const pos = pr.g.getAttribute("position"), nrm = pr.g.getAttribute("normal"), out = newNormals[pi];
		for (let i = 0; i < pos.count; i++) {
			const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
			const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
			const cx = cellOf(x), cy = cellOf(y), cz = cellOf(z);
			let sx = 0, sy = 0, sz = 0, sw = 0, dMin = R;
			for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
				const bucket = grid.get(key(cx + a, cy + b, cz + c));
				if (!bucket) continue;
				for (let j = 0; j < bucket.length; j += 2) {
					const qj = bucket[j];
					if (qj === pi) continue;
					const op = prims[qj].g.getAttribute("position"), on = prims[qj].g.getAttribute("normal"), vj = bucket[j + 1];
					const d = Math.hypot(op.getX(vj) - x, op.getY(vj) - y, op.getZ(vj) - z);
					if (d >= R) continue;
					const mx = on.getX(vj), my = on.getY(vj), mz = on.getZ(vj);
					if (mx * nx + my * ny + mz * nz < -.2) continue;
					const w = (1 - d / R) * (1 - d / R);
					sx += mx * w;
					sy += my * w;
					sz += mz * w;
					sw += w;
					if (d < dMin) dMin = d;
				}
			}
			if (sw <= 0) continue;
			// strongest right at the seam, fading to nothing at FUSE_RADIUS
			const blend = (1 - dMin / R) * (1 - dMin / R);
			let ox = nx + sx / sw * blend, oy = ny + sy / sw * blend, oz = nz + sz / sw * blend;
			const l = Math.hypot(ox, oy, oz) || 1;
			out[i * 3] = ox / l;
			out[i * 3 + 1] = oy / l;
			out[i * 3 + 2] = oz / l;
		}
	});
	prims.forEach((pr, pi) => {
		if (newNormals[pi]) pr.g.setAttribute("normal", new BufferAttribute(newNormals[pi], 3));
	});
	// --- 2b. weld the seams: where a shape's surface runs close past another shape, push it out a little
	// along the blended normal (a smooth-union fillet), so the crease between them fills in like sculpted clay.
	// Surface further than the weld size from any other shape does not move.
	const sizes = prims.map((pr) => solid(pr.spec) ? specRadius(pr.spec) : 0);
	prims.forEach((pr, pi) => {
		if (!solid(pr.spec) || sizes[pi] < .03) return;
		const pos = pr.g.getAttribute("position"), nrm = pr.g.getAttribute("normal");
		for (let i = 0; i < pos.count; i++) {
			const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
			let push = 0;
			for (let qi = 0; qi < prims.length; qi++) {
				if (qi === pi || sizes[qi] < .03) continue;
				const k = Math.min(FUSE_WELD, .6 * Math.min(sizes[pi], sizes[qi]));
				_fuseV.set(x, y, z).applyMatrix4(prims[qi].inv);
				const d = primitiveDistance(prims[qi].spec, _fuseV);
				if (d <= 0 || d >= k) continue;
				const h = (k - d) / k;
				push = Math.max(push, h * h * k * .25);
			}
			if (push > 0) pos.setXYZ(i, x + nrm.getX(i) * push, y + nrm.getY(i) * push, z + nrm.getZ(i) * push);
		}
	});
	// --- 3. one texture projection across the part's main body material (skin / fur / scales), so it flows
	// over every piece; details in other materials (face discs, horns, cloth, armour) keep their own mapping ---
	const area = {};
	for (const pr of prims) if (solid(pr.spec)) area[pr.spec.slot] = (area[pr.spec.slot] || 0) + pr.g.getAttribute("position").count;
	const mainSlot = Object.keys(area).sort((a, b) => area[b] - area[a])[0];
	for (const pr of prims) if (pr.spec.slot === mainSlot) boxProjectUV(pr.g);
}
/** One box-projected texture mapping (picked per triangle from its normal), shared by every main-material piece. */
function boxProjectUV(g, S = FUSE_UV_SCALE) {
	const pos = g.getAttribute("position"), nrm = g.getAttribute("normal");
	const uv = new Float32Array(pos.count * 2);
	for (let t = 0; t < pos.count; t += 3) {
		// pick the projection plane from the triangle's average normal
		let ax = 0, ay = 0, az = 0;
		for (let v = t; v < t + 3; v++) {
			ax += Math.abs(nrm.getX(v));
			ay += Math.abs(nrm.getY(v));
			az += Math.abs(nrm.getZ(v));
		}
		for (let v = t; v < t + 3; v++) {
			const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
			if (ax >= ay && ax >= az) {
				uv[v * 2] = z * S;
				uv[v * 2 + 1] = y * S;
			} else if (az >= ay) {
				uv[v * 2] = x * S;
				uv[v * 2 + 1] = y * S;
			} else {
				uv[v * 2] = x * S;
				uv[v * 2 + 1] = z * S + .37;
			}
		}
	}
	g.setAttribute("uv", new BufferAttribute(uv, 2));
}
var _b64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0)).buffer;
function decodeBakedMesh(data, uvScale) {
	const q = new Int16Array(_b64(data[0])), idx = new Uint16Array(_b64(data[1]));
	// the Blender pipeline writes triangles wound inward: flip them so the outside faces the camera
	for (let i = 0; i < idx.length; i += 3) {
		const t = idx[i + 1];
		idx[i + 1] = idx[i + 2];
		idx[i + 2] = t;
	}
	const pos = new Float32Array(q.length);
	for (let i = 0; i < q.length; i++) pos[i] = q[i] / ENEMY_MESH_Q;
	let g = new BufferGeometry();
	g.setAttribute("position", new BufferAttribute(pos, 3));
	g.setIndex(new BufferAttribute(idx, 1));
	g.computeVertexNormals();
	g = normalizeForMerge(g);
	boxProjectUV(g, uvScale);
	return g;
}
// ---- GORE models sculpted in Blender (tools/blender/gore.py), unit size: stump (cut face +y), wound (faces +z),
// ribcage (faces -z), chunk0..3. Materials: flesh, wound, organ, bone. ----
var goreGeoCache = new Map();
function buildGoreModel(name) {
	const g = new Group();
	const mats = { flesh: getFleshMat, wound: getWoundMat, organ: getOrganMat, bone: getBoneMat };
	for (const slot of Object.keys(mats)) {
		const key = `gore|${name}|${slot}`;
		if (!ENEMY_MESHES[key]) continue;
		if (!goreGeoCache.has(key)) goreGeoCache.set(key, decodeBakedMesh(ENEMY_MESHES[key], 3.2));
		const mesh = new Mesh(goreGeoCache.get(key), mats[slot]());
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		g.add(mesh);
	}
	return g;
}
/** The Blender-remodelled skins for one part segment, per material slot (or null if it was never remodelled). */
function bakedSlotGeometries(bakedKey) {
	let out = null;
	for (const slot of ["skin", "cloth", "bone", "dark", "metal", "wood", "eye"]) {
		const data = ENEMY_MESHES[`${bakedKey}|${slot}`];
		if (!data) continue;
		(out ||= {})[slot] = decodeBakedMesh(data);
	}
	return out;
}
function getMergedSpecsGeometries(cacheKey, specs, bulk, bakedKey = cacheKey) {
	const cached = partGeoCache.get(cacheKey);
	if (cached) return cached;
	// Blender-remodelled body: its thick pieces are replaced by the fused skin, the crisp details stay
	const baked = bakedSlotGeometries(bakedKey);
	// a from-scratch model never falls back to its old shapes (a piece it does not have stays empty)
	if (FULL_MODELS.has(bakedKey.split("|")[0])) specs = [];
	else if (baked) specs = specs.filter((sp) => !isFusable(sp));
	scratchBulkMat4.makeScale(bulk, 1, bulk);
	const prims = [];
	for (const spec of specs) {
		const g = createPrimitiveGeometry(spec);
		scratchQuat.setFromEuler(scratchEuler.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0));
		scratchMat4.compose(scratchPos.set(spec.x, spec.y, spec.z), scratchQuat, scratchScale.set(1, 1, 1));
		if (bulk !== 1) scratchMat4.premultiply(scratchBulkMat4);
		g.applyMatrix4(scratchMat4);
		prims.push({ g, spec, inv: scratchMat4.clone().invert() });
	}
	if (prims.length) fuseEnemyPrimitives(prims);
	const groups = {};
	for (const pr of prims) if (pr.g.getAttribute("position").count) (groups[pr.spec.slot] ||= []).push(pr.g);
	if (baked) for (const [slot, g] of Object.entries(baked)) (groups[slot] ||= []).push(g);
	const merged = {};
	for (const slot of Object.keys(groups)) {
		const out = mergeGeometries(groups[slot], false);
		if (!out) throw new Error(`Failed to merge enemy geometry: ${cacheKey}.${slot}`);
		merged[slot] = out;
		for (const g of groups[slot]) g.dispose();
	}
	partGeoCache.set(cacheKey, merged);
	return merged;
}
/**
* Joint sockets: a ball on BOTH sides of every joint, centred exactly on the joint's pivot, so body parts
* always overlap however they swing (no visible gaps at neck, shoulders, hips or wing roots).
* Purely visual: hitboxes (BASE_SKELETON) are untouched. Applies to every enemy type automatically.
*/
var JOINT_CAP_SCALE = { head: .6, armL: .85, armR: .85, legL: .8, legR: .8, wingL: .9, wingR: .9 };
function specRadius(sp) {
	if (sp.kind === "tri") return 0;
	if (sp.kind === "cyl") return Math.min(sp.sx, sp.sz) * .5 * Math.max(.6, Math.min(1, sp.topScale ?? 1));
	if (sp.kind === "cone") return Math.min(sp.sx, sp.sz) * .3;
	if (sp.kind === "torus") return sp.tube ?? sp.sx * .24;
	return Math.min(sp.sx, sp.sy, sp.sz) * .5;
}
function jointCapSpecs(type, part, specs) {
	const sk = getSkeleton(type);
	const bulk = ENEMY_SCALE[type].bulk;
	// joint position in this part's model coordinates (model coords are scaled by bulk on x/z later)
	const localOf = (owner, pt) => {
		const rc = sk[owner].rc;
		return [(pt[0] - rc[0]) / bulk, pt[1] - rc[1], (pt[2] - rc[2]) / bulk];
	};
	const nearest = (pt) => {
		let best = null, bd = 1e9;
		for (const sp of specs) {
			if (sp.slot === "eye" || sp.kind === "tri") continue;
			const r = specRadius(sp);
			if (r < .03) continue;
			const d = Math.hypot(sp.x - pt[0], sp.y - pt[1], sp.z - pt[2]) - r;
			if (d < bd) {
				bd = d;
				best = { slot: sp.slot, r };
			}
		}
		return best || { slot: "skin", r: .1 };
	};
	// the biggest body piece closest to a point: the socket bridges back into it
	const anchorOf = (pt) => {
		let best = null, bd = 1e9;
		for (const sp of specs) {
			if (sp.slot === "eye" || sp.kind === "tri" || specRadius(sp) < .08) continue;
			const d = Math.hypot(sp.x - pt[0], sp.y - pt[1], sp.z - pt[2]);
			if (d < bd) {
				bd = d;
				best = [sp.x, sp.y, sp.z];
			}
		}
		return best;
	};
	const caps = [];
	const add = (pt, scale, bridge = false) => {
		const n = nearest(pt);
		const r = Math.max(.06, Math.min(.16, n.r * scale));
		caps.push(bll(n.slot, pt, r, r, r, { seg: 10 }));
		const a = bridge && anchorOf(pt);
		if (a && Math.hypot(a[0] - pt[0], a[1] - pt[1], a[2] - pt[2]) > .02) caps.push(lmb(n.slot, pt, a, r * .9, r, { seg: 9 }));
	};
	if (part === "torso") {
		// head and arms hang off the torso group at (joint - HIP_JOINT); legs hang off the body root
		const tj = sk.torso.j, trc = sk.torso.rc;
		for (const q of ["head", "armL", "armR"]) {
			const j = sk[q].j;
			const pt = [(j[0] - HIP_JOINT[0] - (trc[0] - tj[0])) / bulk, j[1] - HIP_JOINT[1] - (trc[1] - tj[1]), (j[2] - HIP_JOINT[2] - (trc[2] - tj[2])) / bulk];
			if (q === "head" && type === "fiend") {
				pt[1] += .1;
				pt[2] -= .06 / bulk;
			}
			add(pt, JOINT_CAP_SCALE[q], true);
		}
		for (const q of ["legL", "legR"]) add(localOf("torso", sk[q].j), JOINT_CAP_SCALE[q], true);
		if (FLYERS[type]) for (const s of [-1, 1]) add([s * .45, .42, .22], JOINT_CAP_SCALE.wingL, true);
	} else if (part === "wingL" || part === "wingR") {
		add([(part === "wingL" ? -1 : 1) * .45, .42, .22], JOINT_CAP_SCALE[part]);
	} else if (sk[part]) add(localOf(part, sk[part].j), JOINT_CAP_SCALE[part] ?? .8);
	return caps;
}
function getPartGeometries(type, part) {
	const specs = PART_BLUEPRINTS[type][part];
	if (part.startsWith("wing")) return getMergedSpecsGeometries(`${type}|${part}`, [...specs, ...jointCapSpecs(type, part, specs)], ENEMY_SCALE[type].bulk, `${type}|${part}|W`);
	if (ENEMY_MESHES[`${type}|${part}|segM|skin`] || Object.keys(ENEMY_MESHES).some((k) => k.startsWith(`${type}|${part}|segM|`))) {
		// remodelled part, whole (no hinge): main segment + lower segment together
		const cacheKey = `${type}|${part}|whole`;
		const cached = partGeoCache.get(cacheKey);
		if (cached) return cached;
		const seg = getPartSegments(type, part);
		const merged = {};
		for (const slot of new Set([...Object.keys(seg.main), ...Object.keys(seg.lower || {})])) {
			const list = [seg.main[slot], seg.lower && seg.lower[slot]].filter(Boolean);
			merged[slot] = list.length > 1 ? mergeGeometries(list, false) : list[0];
		}
		partGeoCache.set(cacheKey, merged);
		return merged;
	}
	return getMergedSpecsGeometries(`${type}|${part}`, [...specs, ...jointCapSpecs(type, part, specs)], ENEMY_SCALE[type].bulk);
}
// ---- BLENDER REMODEL: thick body pieces are fused into one smooth sculpted skin in Blender (tools/blender);
// thin or pointy pieces (claws, teeth, spikes, flaps, wing skin, eyes, rings) stay crisp procedural shapes ----
// Enemies modelled completely from scratch in Blender (tools/blender/models/<type>.py): none of their old
// blueprint shapes are drawn, only the new model.
var FULL_MODELS = new Set(["ghoul", "knight", "knight_armor", "fiend", "stalker", "warlock", "juggernaut", "gargoyle", "archer", "wolf", "owl", "sasquatch", "angel", "cherub", "husk", "brute", "crawler", "satan"]);
function isFusable(sp) {
	if (sp.slot === "eye" || sp.kind === "tri" || sp.kind === "torus" || sp.kind === "cone") return false;
	const T = .03;
	if (sp.kind === "cyl") return Math.min(sp.sx, sp.sz) * Math.min(1, sp.topScale ?? 1) >= T;
	return Math.min(sp.sx, sp.sy, sp.sz) >= T;
}
// ---- HINGES: every arm bends at the elbow, every leg at the knee, every mouth opens on a hinged jaw ----
// A part's pieces are split into a main piece and a lower piece that swings on a hinge inside the part.
// Arms: forearm + hand (+ weapon) below the elbow. Legs: shin + foot below the knee. Head: the lower jaw.
// JAW_RULES[type] = [pieces lower than y, and in front of z, belong to the jaw; jaw hinge point [x, y, z]].
var ELBOW_Y = -.02, ELBOW_PIVOT = [0, -.02, -.01];
var KNEE_Y = -.005, KNEE_PIVOT = [0, 0, -.05];
var NO_KNEE = { warlock: 1 };
var JAW_RULES = {
	fiend: [-.06, -.05, [0, -.03, -.08]],
	gargoyle: [-.055, 0, [0, -.03, -.06]],
	ghoul: [-.1, .02, [0, -.08, -.02]],
	knight: [-.07, .02, [0, -.05, 0]],
	stalker: [-.02, -.1, [0, -.01, -.06]],
	warlock: [-.01, -.1, [0, 0, -.06]],
	juggernaut: [-.04, -.1, [0, -.02, -.05]],
	wolf: [-.06, 0, [0, -.02, -.05]],
	owl: [-.05, -.2, [0, -.01, -.2]],
	satan: [-.06, 0, [0, -.02, -.04]],
	husk: [-.085, 0, [0, -.06, -.02]],
	brute: [-.06, 0, [0, -.03, -.02]],
	crawler: [-.03, 0, [0, -.02, -.02]],
	angel: [-.03, 0, [0, -.02, -.02]],
	cherub: [-.02, -.1, [0, -.01, -.06]],
	archer: [-.05, 0, [0, -.02, -.03]],
	sasquatch: [-.08, 0, [0, -.05, -.04]]
};
/** Which hinge a part has: { pivot, isLower(spec) } or null. */
function hingeRule(type, part) {
	if (part === "armL" || part === "armR") return { pivot: ELBOW_PIVOT, isLower: (sp) => sp.y < ELBOW_Y };
	if ((part === "legL" || part === "legR") && !NO_KNEE[type]) return { pivot: KNEE_PIVOT, isLower: (sp) => sp.y < KNEE_Y };
	if (part === "head" && JAW_RULES[type]) {
		const [jy, jz, p0] = JAW_RULES[type];
		// rebuilt models all put the jaw hinge at the same place: mouth line 8 cm below the head centre
		const pivot = FULL_MODELS.has(type) ? [0, -.08, -.02] : p0;
		return { pivot, isLower: (sp) => sp.slot !== "eye" && sp.y < jy && sp.z < jz };
	}
	return null;
}
function splitByHinge(rule, specs) {
	const main = [], lower = [];
	for (const sp of specs) (rule && rule.isLower(sp) ? lower : main).push(sp);
	return { main, lower };
}
/** Geometry for a part in two hinged segments: { main, lower (or null), pivot (already scaled by bulk) }. */
function getPartSegments(type, part, knightArmor = false) {
	const bulk = knightArmor ? ENEMY_SCALE.knight.bulk : ENEMY_SCALE[type].bulk;
	const specs = knightArmor ? KNIGHT_ARMOR_BLUEPRINTS[part] : PART_BLUEPRINTS[type][part];
	const rule = hingeRule(type, part);
	const { main, lower } = splitByHinge(rule, specs);
	const key = `${knightArmor ? "knight_armor" : type}|${part}|seg`;
	const mainAll = knightArmor ? main : [...main, ...jointCapSpecs(type, part, specs)];
	const out = { main: getMergedSpecsGeometries(key + "M", mainAll, bulk), lower: null, pivot: null };
	if (rule && lower.length) {
		out.lower = getMergedSpecsGeometries(key + "L", lower, bulk);
		out.pivot = [rule.pivot[0] * bulk, rule.pivot[1], rule.pivot[2] * bulk];
		out.isLower = rule.isLower;
	}
	return out;
}
/** A part's mesh group with its hinge: returns { group, hinge } (hinge null when the part has none). */
function buildHingedPart(seg, mats) {
	const group = buildGeoGroup(seg.main, mats);
	if (!seg.lower) return { group, hinge: null };
	const hinge = new Group();
	hinge.position.set(seg.pivot[0], seg.pivot[1], seg.pivot[2]);
	const low = buildGeoGroup(seg.lower, mats);
	low.position.set(-seg.pivot[0], -seg.pivot[1], -seg.pivot[2]);
	hinge.add(low);
	group.add(hinge);
	return { group, hinge };
}
function getKnightArmorGeometries(part) {
	if (FULL_MODELS.has("knight_armor")) {
		// rebuilt armour: the whole piece (for broken-off armour gibs) = main + lower segment together
		const cacheKey = `knight_armor|${part}|whole`;
		const cached = partGeoCache.get(cacheKey);
		if (cached) return cached;
		const seg = getPartSegments("knight", part, true);
		const merged = {};
		for (const slot of new Set([...Object.keys(seg.main), ...Object.keys(seg.lower || {})])) {
			const list = [seg.main[slot], seg.lower && seg.lower[slot]].filter(Boolean);
			merged[slot] = list.length > 1 ? mergeGeometries(list, false) : list[0];
		}
		partGeoCache.set(cacheKey, merged);
		return merged;
	}
	return getMergedSpecsGeometries(`knight_armor|${part}`, KNIGHT_ARMOR_BLUEPRINTS[part], ENEMY_SCALE.knight.bulk);
}
var goreDodecGeo = null;
var getGoreDodec = () => goreDodecGeo ||= new DodecahedronGeometry(.55, 0);
function createPartMaterial(type, slot, seed) {
	const texKey = SLOT_TEXTURES[type][slot];
	const tex = getTextures()[texKey];
	const isEye = slot === "eye";
	const isMetal = slot === "metal";
	const mat = createRetroMaterial({
		map: tex,
		seed,
		damage: !isEye,
		full: isEye ? 1 : 0,
		emissive: type === "fiend" && slot === "skin" ? 1 : 0,
		rim: 0,
		roughness: isMetal ? .28 : slot === "bone" ? .52 : slot === "wood" ? .72 : .74,
		metalness: isMetal ? .86 : .05,
		bumpScale: isMetal ? .028 : isEye ? 0 : .024,
		shadowSide: isEye ? void 0 : 2
	});
	return mat;
}
function buildGeoGroup(geos, mats) {
	const g = new Group();
	for (const slot of Object.keys(geos)) {
		const mesh = new Mesh(geos[slot], mats[slot]);
		mesh.castShadow = slot !== "eye";
		mesh.receiveShadow = true;
		g.add(mesh);
	}
	return g;
}
function buildPartGroup(type, part, mats) {
	return buildGeoGroup(getPartGeometries(type, part), mats);
}
var woundMatSingleton = null;
var fleshMatSingleton = null;
var organMatSingleton = null;
var boneMatSingleton = null;
var contactShadowGeo = null;
var contactShadowMat = null;
function getContactShadowResources() {
	if (!contactShadowGeo) {
		contactShadowGeo = new CircleGeometry(.55, 16);
		contactShadowGeo.rotateX(-Math.PI / 2);
	}
	if (!contactShadowMat) {
		const c = document.createElement("canvas");
		c.width = c.height = 64;
		const ctx = c.getContext("2d");
		const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
		grad.addColorStop(0, "rgba(0,0,0,0.68)");
		grad.addColorStop(.55, "rgba(0,0,0,0.34)");
		grad.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, 64, 64);
		contactShadowMat = new MeshBasicMaterial({
			map: new CanvasTexture(c),
			transparent: true,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: -1,
			polygonOffsetUnits: -1
		});
	}
	return {
		geo: contactShadowGeo,
		mat: contactShadowMat
	};
}
var getWoundMat = () => woundMatSingleton ||= createRetroMaterial({
	map: getTextures().wound,
	roughness: .14,
	metalness: .08,
	full: .24
});
var getFleshMat = () => fleshMatSingleton ||= createRetroMaterial({
	map: getTextures().flesh,
	roughness: .18,
	metalness: .06,
	full: .18,
	bumpScale: .03
});
var getOrganMat = () => {
	if (!organMatSingleton) {
		organMatSingleton = createRetroMaterial({
			map: getTextures().flesh,
			roughness: .12,
			metalness: .1,
			full: .2
		});
		organMatSingleton.color.setHex(8131096);
	}
	return organMatSingleton;
};
var getBoneMat = () => boneMatSingleton ||= createRetroMaterial({
	map: getTextures().bone,
	roughness: .48,
	metalness: .05,
	full: .14
});
var acidBoneMatSingleton = null;
var skullDarkMatSingleton = null;
var getAcidBoneMat = () => acidBoneMatSingleton ||= createRetroMaterial({
	map: getTextures().bone,
	tint: [1.05, 1.12, .96],
	roughness: .42,
	metalness: .05,
	full: .3
});
var getSkullDarkMat = () => skullDarkMatSingleton ||= createRetroMaterial({
	map: getTextures().iron,
	tint: [.08, .14, .06],
	roughness: .9
});
/** Torn-off end of a separated body part (Blender gore "stump", flattened). flip: the cut faces down (heads). */
function buildSeverCap(w, d, flip = false) {
	const g = buildGoreModel("stump");
	g.scale.set(w * .95, Math.min(w, d) * .5, d * .95);
	if (flip) g.rotation.x = Math.PI;
	return g;
}
var lerpClamp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
var smooth01 = (t) => {
	const c = Math.max(0, Math.min(1, t));
	return c * c * (3 - 2 * c);
};
var EnemyView = class {
	constructor(enemy, field, world) {
		this.world = world;
		this.rag = null;
		this.root = new Group();
		this.pivot = new Group();
		this.inner = new Group();
		this.g = {};
		this.mats = {};
		this.armorGroups = {};
		this.armorMats = {};
		this.stumps = {};
		this.wingStumps = {};
		this.hinges = {};
		this.segs = {};
		this.woundMeshes = [];
		this.woundRecords = [];
		this.sever = {};
		this.lightT = Math.random() * .3;
		this.light = [
			1,
			1,
			1
		];
		this.e = enemy;
		this.field = field;
		const type = enemy.type;
		this.sk = getSkeleton(type);
		const scaleCfg = ENEMY_SCALE[type];
		this.root.scale.setScalar(scaleCfg.scale);
		this.pivot.position.y = PIVOT_Y;
		this.inner.position.y = -PIVOT_Y;
		this.root.add(this.pivot);
		this.pivot.add(this.inner);
		const csRes = getContactShadowResources();
		this.contactShadow = new Mesh(csRes.geo, csRes.mat);
		this.contactShadow.position.y = .012;
		this.contactShadow.scale.setScalar(scaleCfg.bulk * 1.15);
		this.root.add(this.contactShadow);
		for (const part of PART_NAMES) {
			const slotMats = {};
			this.mats[part] = [];
			const seed = enemy.id * .137 + PART_NAMES.indexOf(part) * .31;
			for (const slot of Object.keys(getPartGeometries(type, part))) {
				const mat = createPartMaterial(type, slot, seed);
				slotMats[slot] = mat;
				this.mats[part].push(mat);
			}
			const seg = getPartSegments(type, part);
			const built = buildHingedPart(seg, slotMats);
			const meshGroup = built.group;
			this.hinges[part] = built.hinge ? [built.hinge] : [];
			this.segs[part] = seg;
			const c = this.sk[part].rc;
			const j = this.sk[part].j;
			meshGroup.position.set(c[0] - j[0], c[1] - j[1], c[2] - j[2]);
			const jointGroup = new Group();
			jointGroup.add(meshGroup);
			if (type === "knight") {
				const armorGeos = getKnightArmorGeometries(part);
				const armorMats = {};
				this.armorMats[part] = [];
				for (const slot of Object.keys(armorGeos)) {
					const mat = createPartMaterial(type, slot, seed + .07);
					armorMats[slot] = mat;
					this.armorMats[part].push(mat);
				}
				const armorBuilt = buildHingedPart(getPartSegments(type, part, true), armorMats);
				const armorGrp = armorBuilt.group;
				if (armorBuilt.hinge) this.hinges[part].push(armorBuilt.hinge);
				armorGrp.position.set(c[0] - j[0], c[1] - j[1], c[2] - j[2]);
				armorGrp.visible = !enemy.parts[part].armorBroken;
				jointGroup.add(armorGrp);
				this.armorGroups[part] = armorGrp;
			}
			this.g[part] = jointGroup;
			if (part === "torso" || part.startsWith("leg")) {
				jointGroup.position.set(j[0], j[1], j[2]);
				this.inner.add(jointGroup);
			}
		}
		for (const part of [
			"head",
			"armL",
			"armR"
		]) {
			const j = this.sk[part].j;
			this.g[part].position.set(j[0] - HIP_JOINT[0], j[1] - HIP_JOINT[1], j[2] - HIP_JOINT[2]);
			this.g.torso.add(this.g[part]);
		}
		this.wings = null;
		if (FLYERS[type]) {
			// Wings are their own groups hinged at the shoulder so they can flap.
			const tc0 = this.sk.torso.rc, tj0 = this.sk.torso.j, bk = scaleCfg.bulk;
			const wmats = {};
			for (const slot of Object.keys(getPartGeometries(type, "wingL"))) {
				wmats[slot] = createPartMaterial(type, slot, enemy.id * .137 + .5);
				this.mats.torso.push(wmats[slot]);
			}
			this.wings = [-1, 1].map((side) => {
				const part = side < 0 ? "wingL" : "wingR";
				const pivot = [side * .45 * bk, .42, .22 * bk];
				const mesh = buildPartGroup(type, part, wmats);
				mesh.position.set(-pivot[0], -pivot[1], -pivot[2]);
				const hinge = new Group();
				hinge.add(mesh);
				hinge.position.set(tc0[0] - tj0[0] + pivot[0], tc0[1] - tj0[1] + pivot[1], tc0[2] - tj0[2] + pivot[2]);
				this.g.torso.add(hinge);
				return hinge;
			});
		}
		if (type === "fiend") {
			this.g.head.position.y += .1;
			this.g.head.position.z -= .06;
		}
		{
			// Neck: a short dark column joining the torso top to the head so there is never a visible gap.
			const hj = this.sk.head.j;
			const nr = .095 * scaleCfg.bulk;
			const headSlots = Object.keys(getPartGeometries(type, "head"));
			const neckMat = this.mats.head[Math.max(0, headSlots.indexOf("skin"))];
			const neck = new Mesh(new CylinderGeometry(nr * .85, nr, .34, 10), neckMat);
			neck.castShadow = true;
			neck.receiveShadow = true;
			neck.position.set(hj[0], hj[1] - HIP_JOINT[1] + .02 + (type === "fiend" ? .1 : 0), hj[2] + (type === "fiend" ? -.06 : 0));
			this.g.torso.add(neck);
			this.neck = neck;
			if (FULL_MODELS.has(type)) neck.visible = false; // a from-scratch model has its own neck
		}
		const ribs = new Group();
		const tc = this.sk.torso.rc;
		const th = this.sk.torso.rh;
		// Snap the exposed chest rupture / ribcage flush to this enemy species' actual sculpted front chest surface
		let chestZ = -th[2] + .02;
		let chestY = .04;
		let chestW = th[0];
		const tSeg = this.segs.torso;
		if (tSeg && tSeg.main) {
			const cGeo = tSeg.main.skin || tSeg.main.cloth || tSeg.main.bone;
			const pos = cGeo && cGeo.getAttribute("position");
			if (pos) {
				let sumZ = 0, sumY = 0, minX = 1e9, maxX = -1e9, cnt = 0;
				for (let i = 0; i < pos.count; i++) {
					const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
					if (vz < -.02 && Math.abs(vx) < th[0] * .75 && vy > -th[1] * .45 && vy < th[1] * .55) {
						sumZ += vz;
						sumY += vy;
						if (vx < minX) minX = vx;
						if (vx > maxX) maxX = vx;
						cnt++;
					}
				}
				if (cnt >= 6) {
					chestZ = sumZ / cnt + .018;
					chestY = sumY / cnt;
					chestW = Math.max(th[0] * .65, Math.min(th[0] * 1.15, (maxX - minX) * .52));
				}
			}
		}
		// Blender gore "ribcage": torn-open chest with ribs, heart, lungs and spilling guts (opens progressively under 60% torso HP)
		const chest = buildGoreModel("ribcage");
		this._ribBaseScale = [chestW * 1.18, th[1] * .96, th[2] * 1.02];
		chest.scale.set(this._ribBaseScale[0], this._ribBaseScale[1], this._ribBaseScale[2]);
		chest.position.set(0, chestY, chestZ);
		ribs.add(chest);
		this._ribChest = chest;
		ribs.position.set(tc[0] - HIP_JOINT[0], tc[1] - HIP_JOINT[1], tc[2] - HIP_JOINT[2]);
		ribs.visible = false;
		this.g.torso.add(ribs);
		this.ribs = ribs;
	}
	/** Elbows, knees and jaw. Elbows bend more the further an arm is raised; knees fold as the foot swings
	* through in a stride; the jaw gapes on attacks, roars and pain, hangs slack in death, and breathes at rest. */
	_poseHinges(e, armLX, armRX, legLX, legRX, posture, phase, walkAmt, time) {
		const H = this.hinges;
		const set = (part, x) => {
			const list = H[part];
			if (list) for (const h of list) h.rotation.x = x;
		};
		const ak = e.attackKind, at = e.attackT || 0;
		// elbows: always a little bent, bend a lot as the arm comes forward in a stride or rises to strike
		const elbow = (armX, swing) => Math.min(1.7, .38 + .7 * Math.max(0, armX - posture.a) + walkAmt * .45 * (.5 + .5 * swing));
		let eL = elbow(armLX, Math.sin(phase)), eR = elbow(armRX, -Math.sin(phase));
		// knees: the swinging leg folds right up as the foot passes under the body, the standing leg stays slightly bent
		let kL = -.14 - walkAmt * 1.15 * Math.max(0, Math.cos(phase));
		let kR = -.14 - walkAmt * 1.15 * Math.max(0, -Math.cos(phase));
		const breathe = .5 + .5 * Math.sin(time * 1.7 + e.id);
		let jaw = .06 + .07 * breathe;
		// hunting: snarling, chomping jaw while it chases
		if (e.alive && e.alert && !e.attackKind) jaw = Math.max(jaw, .16 + .14 * Math.max(0, Math.sin(time * 7 + e.id)));
		if (!e.alive) {
			eL = eR = .35;
			kL = kR = -.25;
			jaw = .38;
		} else if (e.exec && !e.slumped) {
			jaw = .5 + .2 * Math.sin(time * 9);
			eL = eR = .6;
		} else if (e.slumped) {
			const k = Math.min(1, (e.slumpDrop || 0) / Math.max(.01, e.slumpMax || .34));
			kL = kR = -.14 - 1.42 * k;
			eL = eR = .3 + (e.exec ? .4 : 0);
			jaw = e.exec ? .6 + .2 * Math.sin(time * 9) : .3 + .2 * Math.max(0, Math.sin(time * 2.6 + e.id));
		} else {
			if (e.flung) {
				eL = .8 + Math.sin(time * 25 + e.id) * .6;
				eR = .8 - Math.sin(time * 23 + e.id) * .6;
				kL = -.6 - Math.sin(time * 21) * .4;
				kR = -.6 + Math.sin(time * 21) * .4;
				jaw = .65;
			}
			if (ak === "roar" || ak === "screech" || ak === "howl") jaw = Math.max(jaw, .75 * smooth01(at * 4));
			else if (ak === "bite" || ak === "snap" || ak === "peck") jaw = Math.max(jaw, at < .45 ? .8 * smooth01(at / .3) : .8 * (1 - smooth01((at - .45) / .12)));
			else if (ak) jaw = Math.max(jaw, .7 * Math.sin(Math.min(1, at) * Math.PI));
			if (ak === "lunge" || ak === "pounce") {
				kL = kR = at > .4 && at < .8 ? -.15 : -.7 * Math.sin(Math.min(1, at) * Math.PI);
			}
			if (ak === "slam") kL = kR = -.35 * Math.sin(Math.min(1, at) * Math.PI);
			const flinch = Math.min(1, (e.flinch || 0) / .2);
			jaw = Math.max(jaw, .55 * flinch, (e.hurtFlash || 0) > .05 ? .45 : 0);
		}
		if (ak === "grab") {
			eL = eR = .45;   // nearly straight arms, a slight bend at the elbows
			jaw = .55 + .15 * Math.sin(time * 6);
		}
		if (e.debugJaw != null) jaw = e.debugJaw;
		set("armL", eL);
		set("armR", eR);
		set("legL", kL);
		set("legR", kR);
		set("head", -jaw);
	}
	addWound(wound) {
		const part = wound.part;
		if (this.sever[part]) return;
		const skPart = this.sk[part];
		if (!skPart) return;
		const j = skPart.j, rc = skPart.rc;
		// head and arms are children of g.torso (at sk.torso.j) positioned at (j - HIP_JOINT),
		// so their drawn coordinates sit HANG = sk.torso.j - HIP_JOINT higher than raw skeleton j/rc.
		const isUpper = part === "head" || part === "armL" || part === "armR";
		const tj = this.sk.torso.j;
		const hx = isUpper ? tj[0] - HIP_JOINT[0] : 0;
		const hy = (isUpper ? tj[1] - HIP_JOINT[1] : 0) + (part === "head" && this.e.type === "fiend" ? .1 : 0);
		const hz = (isUpper ? tj[2] - HIP_JOINT[2] : 0) + (part === "head" && this.e.type === "fiend" ? -.06 : 0);
		// Target hit point in this part's meshGroup coordinates (same coordinate space as seg.main / seg.lower vertices).
		const hasLocal = Number.isFinite(wound.lx) && Number.isFinite(wound.ly) && Number.isFinite(wound.lz);
		const tx = hasLocal ? wound.lx - (rc[0] + hx) : 0;
		const ty = hasLocal ? wound.ly - (rc[1] + hy) : 0;
		const tz = hasLocal ? wound.lz - (rc[2] + hz) : -skPart.rh[2];
		const seg = this.segs[part];
		const hinge = this.hinges[part] && this.hinges[part][0];
		// Snap onto the closest actual vertex of this part's body surface (skipping eyes, floating halos, horns, weapons)
		// so a hitbox hit on the upper edge or during a hunched pose never leaves a wound floating in mid-air.
		let px = tx, py = ty, pz = tz;
		let nx = tx, ny = ty, nz = tz;
		let onLower = false;
		if (seg) {
			const primarySlots = part === "head"
				? (this.e.type === "knight" || this.e.type === "stalker" || this.e.type === "warlock" ? ["skin", "bone", "cloth"] : ["skin"])
				: ["skin", "cloth"];
			const fallbackSlots = ["skin", "cloth", "bone", "dark"];
			const collect = (slots) => {
				const out = [];
				for (const s of slots) {
					if (seg.main && seg.main[s]) out.push({ geo: seg.main[s], lower: false });
					if (hinge && seg.lower && seg.lower[s]) out.push({ geo: seg.lower[s], lower: true });
				}
				return out;
			};
			let cands = collect(primarySlots);
			if (!cands.length) cands = collect(fallbackSlots);
			let bestD2 = Infinity;
			for (const c of cands) {
				const pos = c.geo.getAttribute("position");
				if (!pos) continue;
				const norm = c.geo.getAttribute("normal");
				for (let i = 0; i < pos.count; i++) {
					const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
					const dx = vx - tx, dy = vy - ty, dz = vz - tz;
					const d2 = dx * dx + dy * dy + dz * dz;
					if (d2 < bestD2) {
						bestD2 = d2;
						px = vx;
						py = vy;
						pz = vz;
						if (norm) {
							nx = norm.getX(i);
							ny = norm.getY(i);
							nz = norm.getZ(i);
						} else {
							nx = vx;
							ny = vy;
							nz = vz;
						}
						onLower = c.lower;
					}
				}
			}
		}
		const out = new Vector3(nx, ny, nz);
		if (out.lengthSq() < 1e-6) out.set(px, py, pz);
		if (out.lengthSq() < 1e-6) out.set(0, 0, -1);
		out.normalize();
		// Seat the crater slightly into the surface so its torn lip hugs the body with no gap.
		px -= out.x * .007;
		py -= out.y * .007;
		pz -= out.z * .007;
		const kind = wound.kind || "blast";
		const maxSize = part === "torso" ? .13 : part === "head" ? .085 : .095;
		const s = Math.min(wound.size || .06, maxSize) * 1.75;
		// Merge nearby hits on the same part into an increasingly deep, shredded cavity with exposed organ/bone detail
		const mergeR = part === "torso" ? .105 : .075;
		let existing = null;
		for (const rec of this.woundRecords) {
			if (rec.part !== part || rec.onLower !== onLower) continue;
			if (Math.hypot(rec.px - px, rec.py - py, rec.pz - pz) < mergeR) {
				existing = rec;
				break;
			}
		}
		if (existing) {
			existing.depth = Math.min(4, existing.depth + 1);
			const grow = 1 + (existing.depth - 1) * .22;
			if (existing.kind === "slash") existing.torn.scale.set(existing.s * 2.35 * grow, existing.s * .68 * grow, existing.s * 1.2 * grow);
			else existing.torn.scale.set(existing.s * 1.5 * grow, existing.s * 1.5 * grow, existing.s * 1.25 * grow);
			// Deep hit #2: add wet dark inner muscle/organ core inside the wound cavity
			if (existing.depth === 2 && !existing.hasCore) {
				existing.hasCore = true;
				const core = new Mesh(getGoreDodec(), getOrganMat());
				core.scale.set(existing.s * .52, existing.s * .45, existing.s * .28);
				core.position.set(0, 0, .003);
				core.castShadow = true;
				existing.grp.add(core);
			}
			// Deep hit #3+: exposed fractured bone splinter jutting slightly from the torn meat
			if (existing.depth >= 3 && !existing.hasBone) {
				existing.hasBone = true;
				const shard = new Mesh(new CylinderGeometry(.005, .013, existing.s * .95, 5), getBoneMat());
				shard.rotation.set(.95, 0, (px * 11 + py * 7) % 3);
				shard.position.set(0, 0, existing.s * .14);
				shard.castShadow = true;
				existing.grp.add(shard);
			}
			return;
		}
		const grp = new Group();
		let parent = this.g[part];
		if (onLower && hinge && seg && seg.pivot) {
			parent = hinge;
			grp.position.set(px - seg.pivot[0], py - seg.pivot[1], pz - seg.pivot[2]);
		} else {
			grp.position.set(px + rc[0] - j[0], py + rc[1] - j[1], pz + rc[2] - j[2]);
		}
		// Weapon-specific 3D gore: sword slashes carve elongated diagonal gashes; blasts/punctures carve ragged craters
		const torn = buildGoreModel("wound");
		if (kind === "slash") {
			torn.scale.set(s * 2.35, s * .62, s * 1.12);
			torn.rotation.z = wound.angle ?? ((px * 13 + py * 9) % 1.2 - .6);
			// Add a dark razor-cut trough along the center of a sword gash
			const gash = new Mesh(new BoxGeometry(s * 1.55, s * .14, s * .18), getWoundMat());
			gash.rotation.z = torn.rotation.z;
			gash.position.z = .004;
			grp.add(gash);
		} else if (kind === "puncture") {
			torn.scale.set(s * 1.35, s * 1.35, s * 1.45);
			torn.rotation.z = (px * 19 + py * 13 + pz * 11) % (Math.PI * 2);
			const hole = new Mesh(new CylinderGeometry(s * .28, s * .18, s * .25, 6), getWoundMat());
			hole.rotation.x = Math.PI / 2;
			hole.position.z = .003;
			grp.add(hole);
		} else {
			torn.scale.set(s * 1.5, s * 1.5, s * 1.2);
			torn.rotation.z = (px * 19 + py * 13 + pz * 11) % (Math.PI * 2);
		}
		grp.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), out);
		grp.add(torn);
		parent.add(grp);
		this.woundMeshes.push(grp);
		this.woundRecords.push({ part, onLower, px, py, pz, grp, torn, s, kind, depth: 1, hasCore: false, hasBone: false });
	}
	breakArmor(part) {
		const grp = this.armorGroups[part];
		if (grp) grp.visible = false;
	}
	severWing(side) {
		if (!this.wings) return;
		const idx = side === "L" ? 0 : 1;
		this.wings[idx].visible = false;
		if (this.wingStumps[side]) return;
		const sgn = side === "L" ? -1 : 1;
		const bulk = ENEMY_SCALE[this.e.type].bulk;
		const tc0 = this.sk.torso.rc, tj0 = this.sk.torso.j;
		const stump = new Group();
		stump.position.set(tc0[0] - tj0[0] + sgn * .42 * bulk, tc0[1] - tj0[1] + .4, tc0[2] - tj0[2] + .22 * bulk);
		const torn = buildGoreModel("stump");
		torn.rotation.x = Math.PI / 2;
		torn.rotation.z = -sgn * .45;
		torn.scale.setScalar(.28 * bulk);
		stump.add(torn);
		const bone = new Mesh(new CylinderGeometry(.016 * bulk, .03 * bulk, .24 * bulk, 6), getBoneMat());
		bone.rotation.z = -sgn * 1.05;
		bone.rotation.x = .35;
		bone.position.set(sgn * .09 * bulk, .04, .06 * bulk);
		bone.castShadow = true;
		stump.add(bone);
		this.g.torso.add(stump);
		this.wingStumps[side] = stump;
	}
	severPart(part) {
		if (this.sever[part]) return;
		this.sever[part] = true;
		this.g[part].visible = false;
		const j = this.sk[part].j;
		const bulk = ENEMY_SCALE[this.e.type].bulk;
		const stump = new Group();
		const torn = buildGoreModel("stump");
		// Jagged fractured bone stub + dark marrow core protruding realistically out of the torn stump
		const addBoneStub = (rTop, rBot, len, px, py, pz, rx, ry, rz) => {
			const b = new Mesh(new CylinderGeometry(rTop, rBot, len, 6), getBoneMat());
			b.position.set(px, py, pz);
			b.rotation.set(rx, ry, rz);
			b.castShadow = true;
			b.receiveShadow = true;
			stump.add(b);
			const tip = new Mesh(new CylinderGeometry(rTop * .62, rTop * .62, .012, 6), getWoundMat());
			tip.position.set(0, len * .5, 0);
			b.add(tip);
		};
		if (part.startsWith("arm")) {
			const side = Math.sign(j[0]);
			torn.rotation.z = -side * Math.PI / 2;
			torn.scale.setScalar(.3 * bulk);
			torn.position.set(side * .33 * bulk, 0, 0);
			addBoneStub(.026 * bulk, .036 * bulk, .15 * bulk, side * .37 * bulk, -.01, 0, 0, 0, -side * (Math.PI / 2 + .18));
			stump.position.set(0, j[1] - HIP_JOINT[1] - .1, 0);
			this.g.torso.add(stump);
		} else if (part === "head") {
			torn.scale.setScalar(.3 * bulk);
			torn.position.set(0, .1, 0);
			// Severed neck spine vertebra stub + dark trachea opening
			addBoneStub(.032 * bulk, .042 * bulk, .13 * bulk, 0, .15, .02 * bulk, -.12, 0, 0);
			const trachea = new Mesh(new CylinderGeometry(.024 * bulk, .024 * bulk, .05, 7), getWoundMat());
			trachea.position.set(0, .12, -.035 * bulk);
			stump.add(trachea);
			stump.position.set(0, j[1] - HIP_JOINT[1] + .02, 0);
			this.g.torso.add(stump);
		} else {
			torn.rotation.x = Math.PI;
			torn.scale.setScalar(.42 * bulk);
			torn.position.set(0, -.24, 0);
			addBoneStub(.038 * bulk, .048 * bulk, .18 * bulk, 0, -.3, 0, Math.PI + .1, 0, (j[0] < 0 ? -.12 : .12));
			stump.position.set(j[0], j[1], j[2]);
			this.inner.add(stump);
		}
		stump.add(torn);
		this.stumps[part] = stump;
	}
	refresh() {
		const e = this.e;
		const hurt = e.hurtFlash > 0 ? Math.min(1, e.hurtFlash / .15) : 0;
		for (const part of PART_NAMES) {
			const pState = e.parts[part];
			const dmg = Math.max(0, Math.min(1, 1 - pState.hp / pState.max));
			for (const m of this.mats[part]) {
				m.retroUniforms.uDmg.value = dmg;
				m.retroUniforms.uHurt.value = hurt;
			}
			// Battle-scar knight armor plates as their armor durability wears down
			if (this.armorMats[part] && pState.armorMax > 0) {
				const aDmg = Math.max(0, Math.min(1, (1 - pState.armor / pState.armorMax) * .72));
				for (const m of this.armorMats[part]) {
					m.retroUniforms.uDmg.value = aDmg;
					m.retroUniforms.uHurt.value = hurt * .6;
				}
			}
		}
		const torso = e.parts.torso;
		const ratio = torso.hp / Math.max(1, torso.max);
		const showRibs = !this.sever.torso && ratio < .6;
		this.ribs.visible = showRibs;
		if (showRibs && this._ribChest && this._ribBaseScale) {
			const open = smooth01((.6 - ratio) / .45);
			const sc = .58 + .48 * open;
			this._ribChest.scale.set(this._ribBaseScale[0] * sc, this._ribBaseScale[1] * (.65 + .38 * open), this._ribBaseScale[2] * (.7 + .35 * open));
		}
	}
	update(time, dt) {
		this.lastDt = dt;
		const e = this.e;
		const g = this.g;
		this.root.visible = !e.removed;
		if (e.removed) return;
		// burning in lava: charred black with a flickering hot glow
		if (e.lavaT !== undefined) {
			const glow = .45 + .35 * Math.sin(time * 23 + e.id) * Math.sin(time * 7.3);
			for (const part of PART_NAMES) for (const m of this.mats[part]) {
				m.retroUniforms.uDmg.value = 1;
				m.retroUniforms.uHurt.value = Math.max(0, glow);
			}
		}
		// melting in green acid: glowing sickly lime as flesh dissolves into the surface
		if (e.acidT !== undefined) {
			const pulse = .5 + .5 * Math.sin(time * 18 + e.id);
			const melt = Math.min(1, e.acidT / 1.35);
			const sc = ENEMY_SCALE[e.type].scale * Math.max(.42, 1 - melt * .45);
			this.root.scale.set(sc, sc * Math.max(.35, 1 - melt * .55), sc);
			for (const part of PART_NAMES) for (const m of this.mats[part]) {
				m.retroUniforms.uDmg.value = Math.min(1, .35 + melt * .65);
				m.retroUniforms.uLight.value.setRGB(.22 + .18 * pulse, 1.4 + .55 * pulse, .18);
			}
		}
		const leapY = e.leapY || 0;
		const baseScale = ENEMY_SCALE[e.type].scale;
		this.root.position.set(e.x, e.y + leapY, e.z);
		this.root.rotation.y = e.yaw;
		this.pivot.position.y = groundedPivotY(e.pitch);
		this.pivot.rotation.x = e.pitch;
		this.contactShadow.visible = e.alive && Math.abs(e.pitch) < .85 && !(this.field && this.field.lights && this.field.lights.shadowsEnabled);
		this.contactShadow.position.y = -leapY / baseScale + .012;
		const shadowFade = Math.max(.35, 1 - leapY * .12);
		this.contactShadow.scale.setScalar(ENEMY_SCALE[e.type].bulk * 1.15 * shadowFade);
		this.lightT -= dt;
		if (this.lightT <= 0 && e.acidT === undefined) {
			this.lightT = .2;
			this.field.sample(e.x, e.y + 1.2 + leapY * .5, e.z, 0, 0, 0, this.light);
			for (const part of PART_NAMES) for (const m of this.mats[part]) m.retroUniforms.uLight.value.setRGB(this.light[0], this.light[1], this.light[2]);
		}
		this.refresh();
		const hasLegL = !e.parts.legL.severed;
		const hasLegR = !e.parts.legR.severed;
		const hasArmL = !e.parts.armL.severed;
		const hasArmR = !e.parts.armR.severed;
		const legs = (hasLegL ? 1 : 0) + (hasLegR ? 1 : 0);
		const type = e.type;
		let legLX = 0;
		let legRX = 0;
		let armLX = 0;
		let armRX = 0;
		let armLZ = 0;
		let armRZ = 0;
		let torsoX = 0;
		let torsoY = 0;
		let torsoZ = 0;
		let headX = 0;
		let headY = 0;
		let headZ = 0;
		let bobY = 0;
		let innerRoll = 0;
		let pivotShiftX = 0;
		let squashY = 0;
		const speed = e.speedNow;
		const phase = e.walkPhase;
		const walkAmt = Math.min(1, speed / (type === "fiend" ? 2.4 : 2.8));
		const posture = type === "ghoul" ? {
			tx: -.28,
			hx: .25,
			a: .55
		} : type === "stalker" ? {
			tx: -.34,
			hx: .3,
			a: .72
		} : type === "gargoyle" || type === "owl" ? {
			tx: -.24,
			hx: .22,
			a: .45
		} : type === "crawler" ? {
			tx: -1.2,
			hx: 1,
			a: 1.25
		} : type === "wolf" ? {
			tx: -.62,
			hx: .5,
			a: .95
		} : type === "sasquatch" ? {
			tx: -.2,
			hx: .16,
			a: .3
		} : type === "fiend" || type === "juggernaut" ? {
			tx: -.14,
			hx: .12,
			a: .25
		} : {
			tx: 0,
			hx: 0,
			a: .08
		};
		// SLUMPED (a large enemy or the boss, almost dead): on its knees, bent over, head hanging, arms dangling,
		// heaving for breath. Satan goes down on all fours so his head comes within reach.
		const slumpBase = () => {
			const k = Math.min(1, (e.slumpDrop || 0) / Math.max(.01, e.slumpMax || .34));
			const heave = Math.sin(time * 2.6 + e.id);
			const sway = Math.sin(time * 1.3 + e.id) * .05;
			const fours = type === "satan";
			torsoX = (fours ? -1.25 : -.55) * k - .05 * heave * k;
			headX = (fours ? .05 : -.55) * k + .06 * heave * k;
			headZ = sway * 1.5 * k;
			armLX = (fours ? 1.3 : .55) * k + sway;
			armRX = (fours ? 1.25 : .5) * k - sway;
			armLZ = -.12 * k;
			armRZ = .12 * k;
			legLX = legRX = 0;
			torsoZ = sway * .6;
			bobY = -(e.slumpDrop || 0);
		};
		if (!e.alive && e.pinned && e.pinned.attach === e) {
			// run through by a stalactite and pinned up: hanging limp, arms and legs dangling, head lolling
			const sway = Math.sin(time * 1.6 + e.id) * .06;
			armLX = .05 + sway;
			armRX = .02 - sway;
			armLZ = -.06;
			armRZ = .06;
			headX = -.75;
			headZ = sway * 1.5;
			torsoX = -.22;
			torsoZ = sway * .5;
			legLX = .18 + sway;
			legRX = .06 - sway;
		} else if (!e.alive) {
			armLX = .25;
			armRX = -.1;
			armLZ = -.25;
			armRZ = .25;
			if (e.state === "headless" && e.deathT < (e.headlessT || 0)) {
				armLX = .7 + Math.sin(time * 13) * .9;
				armRX = .7 + Math.sin(time * 11 + 1) * .9;
				legLX = Math.sin(phase) * .6;
				legRX = -legLX;
				torsoZ = Math.sin(time * 9) * .2;
			}
		} else if (e.exec) {
			const ex = e.exec;
			const pr = ex.t;
			const since = ex.hitSec >= 0 ? (ex.sec ?? 0) - ex.hitSec : 9;
			// a blow lands: a sharp jolt that rings out like a spring, plus a slower ache
			const jolt = Math.exp(-since * 8) * Math.cos(since * 24);
			const ache = Math.exp(-since * 4);
			const hits = ex.hits;
			const sm = (x) => {
				const c = Math.max(0, Math.min(1, x));
				return c * c * (3 - 2 * c);
			};
			if (ex.kind === "g_heart" || ex.kind === "g_helm" || ex.kind === "g_jaw" || ex.kind === "g_devil") {
				slumpBase();
				const fours = type === "satan";
				if (ex.kind === "g_heart") {
					// jolted upright by each thrust, claws come up to the chest, then folds over dead as the heart comes out
					const clutch = sm(hits / 1.2);
					torsoX += .32 * jolt + .12 * clutch;
					headX += .4 * jolt + .25 * ache;
					armLX += .95 * clutch + Math.sin(time * 14) * .12 * clutch;
					armRX += .9 * clutch + Math.sin(time * 12 + 1) * .12 * clutch;
					armLZ = -.4 * clutch;
					armRZ = .4 * clutch;
					if (hits >= 3) {
						const fall = sm(since / .3);
						torsoX = torsoX * (1 - fall) - .95 * fall;
						headX = headX * (1 - fall) - .85 * fall;
						armLX = armLX * (1 - fall) + .2 * fall;
						armRX = armRX * (1 - fall) + .2 * fall;
					}
				} else if (ex.kind === "g_helm") {
					// the helm is hammered down twice, the body reels; the last blow goes straight down through it
					headX -= .4 * jolt + .2 * ache;
					torsoX -= .18 * jolt;
					torsoZ += .16 * jolt * (hits % 2 ? 1 : -1);
					armLX += .25 * ache;
					armRX += .2 * ache;
					if (hits >= 3) {
						torsoZ = Math.sin(time * 38) * .06 * ache;
						armLX = .3 + Math.sin(time * 30) * .2 * ache;
						armRX = .25 - Math.sin(time * 27) * .2 * ache;
					}
				} else if (ex.kind === "g_jaw") {
					// the hand drags its face up by the jaw; the blade goes up under the chin and the head is torn away
					const lift = sm(pr / .22);
					headX += (fours ? .3 : 1.05) * lift + .3 * jolt;
					torsoX += .4 * lift + .15 * jolt;
					armLX += .8 * lift + Math.sin(time * 16) * .15 * lift;
					armRX += .75 * lift + Math.sin(time * 15 + 1) * .15 * lift;
					armLZ = -.35 * lift;
					armRZ = .35 * lift;
				} else {
					// Satan: ridden on shoulders, three furious slashes, then head driven down for the final vertical skull plunge
					const haul = sm(pr / .16) * (1 - sm((pr - .58) / .14));
					const wrench = sm((pr - .58) / .14);
					headX += .16 * haul - .44 * wrench + .24 * jolt;
					torsoX -= .14 * wrench;
					torsoZ += .16 * jolt * (hits % 2 ? 1 : -1);
					armLX += Math.sin(time * 12) * .15 * ache;
					armRX -= Math.sin(time * 11) * .15 * ache;
					if (hits >= 4) {
						const sag = sm(since / .32);
						torsoX -= .34 * sag;
						bobY -= .14 * sag;
					}
				}
			} else if (ex.kind === "stomp" || ex.kind === "curbstomp") {
				const flail = Math.sin(time * 24) * (1 - .3 * hits);
				armLX = Math.PI * .8 + flail * .55;
				armRX = Math.PI * .8 - flail * .55;
				armLZ = -.9;
				armRZ = .9;
				headX = .6 - .5 * jolt;
				torsoY = flail * .08;
				torsoZ = Math.sin(time * 17) * .06;
				squashY = Math.min(.6, .2 * hits + .3 * ache);
			} else if (ex.kind === "stab") {
				// 3 beats: (1) blade driven straight through back out chest, (2) twisted inside, (3) yanked free & collapse
				const impaled = hits >= 1 ? 1 : 0;
				const twisted = hits >= 2 ? 1 : 0;
				const yanked = hits >= 3 ? sm(since / .22) : 0;
				torsoX = (.22 * impaled + .28 * jolt) * (1 - yanked) - .52 * yanked;
				headX = (.45 * impaled + .3 * jolt) * (1 - yanked) - .42 * yanked;
				torsoY = twisted * (1 - yanked) * (.22 * Math.sin(time * 26) + .18 * ache);
				torsoZ = .14 * jolt + twisted * (1 - yanked) * .08 * Math.sin(time * 34);
				armLX = (.6 + .55 * impaled + Math.sin(time * 16) * .18) * (1 - yanked) + .25 * yanked;
				armRX = (.6 + .55 * impaled + Math.sin(time * 14 + 1) * .18) * (1 - yanked) + .25 * yanked;
				armLZ = -.55 * impaled;
				armRZ = .55 * impaled;
				legLX = .28 * yanked;
				legRX = .22 * yanked;
				bobY = -.06 * impaled - .22 * yanked;
			} else if (ex.kind === "gut_impale") {
				// 3 beats: (1) sword driven straight through gut out back, (2) wrenched steeply upward, (3) boot kick blasts chest back
				const impaled = hits >= 1 ? 1 : 0;
				const wrench = hits >= 2 && hits < 3 ? sm(since / .14) : 0;
				const kicked = hits >= 3 ? sm(since / .14) : 0;
				torsoX = (-.42 * impaled + .32 * wrench - .22 * jolt) * (1 - kicked) + (.68 + .35 * jolt) * kicked;
				headX = (-.38 * impaled + .42 * wrench - .2 * jolt) * (1 - kicked) + (.58 + .3 * jolt) * kicked;
				torsoZ = .12 * jolt * (hits % 2 ? 1 : -1);
				armLX = (1.35 * impaled + Math.sin(time * 15) * .16) * (1 - kicked) + (.65 + .45 * ache) * kicked;
				armRX = (1.35 * impaled + Math.sin(time * 13 + 1) * .16) * (1 - kicked) + (.65 + .45 * ache) * kicked;
				armLZ = -.45 * (1 - kicked) - .85 * kicked;
				armRZ = .45 * (1 - kicked) + .85 * kicked;
				legLX = .22 * impaled * (1 - kicked) - .28 * kicked;
				legRX = -.12 * impaled * (1 - kicked) + .2 * kicked;
				bobY = -.1 * impaled * (1 - kicked) - .14 * kicked;
			} else if (ex.kind === "decap") {
				// grabbed by shoulder & neck exposed; after the 0.52 horizontal cleave, body reels sideways and folds
				const pulled = sm(pr / .36);
				const after = hits >= 1 ? sm(since / .28) : 0;
				torsoX = .18 * pulled * (1 - after) - .58 * after;
				headX = .62 * pulled;
				torsoY = hits >= 1 ? -.55 * jolt : 0;
				armLX = (1.15 + Math.sin(time * 16) * .2) * (1 - after) + .2 * after;
				armRX = (1.05 + Math.sin(time * 14 + 1) * .2) * (1 - after) + .2 * after;
				armLZ = -.5;
				armRZ = .5;
				legLX = .32 * after;
				legRX = .36 * after;
				bobY = -.26 * after;
				torsoZ = .18 * jolt;
			} else if (ex.kind === "throat_cleave") {
				// beat 1 (0.26): palm strike snaps head back; beat 2 (0.58): low horizontal cleave spins torso
				const bashed = hits >= 1 ? 1 : 0;
				const cleaved = hits >= 2 ? sm(since / .24) : 0;
				headX = .68 * ache * bashed + .22 * bashed * (1 - cleaved);
				torsoX = .3 * ache * bashed + .12 * bashed * (1 - cleaved) - .42 * cleaved;
				armLX = bashed ? (1.95 + Math.sin(time * 19) * .15) * (1 - cleaved) + .45 * cleaved : posture.a;
				armRX = bashed ? (1.85 + Math.sin(time * 17) * .15) * (1 - cleaved) + .45 * cleaved : posture.a;
				armLZ = -.28 - .35 * cleaved;
				armRZ = .28 + .35 * cleaved;
				torsoY = hits >= 2 ? .62 * jolt : 0;
				torsoZ = hits >= 2 ? .18 * jolt : 0;
				bobY = -.06 * bashed - .2 * cleaved;
			} else if (ex.kind === "point_blank") {
				// beat 1 (0.26): shoulder gripped & shotgun barrel jammed in chest; beat 2 (0.62): blasted violently back
				const jammed = hits >= 1 ? 1 : 0;
				const blasted = hits >= 2 ? sm(since / .15) : 0;
				torsoX = (.22 * jammed + .2 * ache) * (1 - blasted) + (.82 + .42 * jolt) * blasted;
				headX = (.32 * jammed + .24 * ache) * (1 - blasted) + (.75 + .35 * jolt) * blasted;
				torsoZ = .16 * jolt;
				armLX = (.65 * jammed + .35 * ache) * (1 - blasted) + (1.15 + .5 * ache) * blasted;
				armRX = (.65 * jammed + .35 * ache) * (1 - blasted) + (1.15 + .5 * ache) * blasted;
				armLZ = -.55 - .45 * blasted;
				armRZ = .55 + .45 * blasted;
				bobY = -.04 * jammed - .16 * blasted;
			} else if (ex.kind === "spine_rip") {
				// beat 1 (0.34): plunged through lower back -> arches hard; beat 2 (0.68): ripped vertically up spine -> collapses
				const impaled = hits >= 1 ? sm(since / .18) : sm(pr / .34) * .25;
				const torn = hits >= 2 ? sm(since / .2) : 0;
				torsoX = (.65 * impaled + .22 * jolt) * (1 - torn) - .56 * torn;
				headX = .88 * impaled * (1 - torn) - .45 * torn;
				torsoZ = Math.sin(time * 42) * .08 * impaled * (1 - torn);
				armLX = -.45 * impaled * (1 - torn) + .3 * torn;
				armRX = -.45 * impaled * (1 - torn) + .3 * torn;
				armLZ = -.9;
				armRZ = .9;
				legLX = .32 * torn;
				legRX = .32 * torn;
				bobY = -.22 * torn;
			} else {
				const pull = sm(pr / .35);
				torsoX = posture.tx - .22 * pull + .3 * jolt;
				headX = posture.hx - .72 * pull;
				armLX = posture.a + .55 * pull;
				armRX = posture.a + .55 * pull;
				torsoZ = Math.sin(time * 30) * .04 * pull;
			}
		} else if (e.slumped) {
			slumpBase();
		} else if (legs === 0) {
			const arms = (hasArmL ? 1 : 0) + (hasArmR ? 1 : 0);
			const crawl = Math.min(1, speed / .9);
			const cp = phase * 1.6 + e.id;
			const baseA = Math.PI * .8;
			const stroke = (th) => baseA + .72 * Math.sin(th + .55 * Math.sin(th));
			armLX = baseA + (stroke(cp) - baseA) * crawl;
			armRX = baseA + (stroke(cp + Math.PI) - baseA) * crawl;
			armLZ = -.35;
			armRZ = .35;
			const asym = arms === 1 ? 1.7 : 1;
			torsoY = Math.sin(cp) * .2 * asym * crawl;
			torsoZ = Math.sin(cp) * .12 * asym * crawl;
			torsoX = .1 + Math.sin(cp * 2) * .1 * crawl;
			headX = .95 + Math.sin(cp * 2 + 1) * .12 * crawl;
			headY = -Math.sin(cp) * .15 * crawl;
			if (arms === 0) {
				torsoY = Math.sin(cp * .8) * .25 * crawl;
				torsoZ = Math.sin(cp * 1.3) * .28 * crawl;
				headX = .7;
			}
		} else {
			if (legs === 2) {
				const stride = (type === "knight" ? .55 : .8) * walkAmt;
				legLX = Math.sin(phase) * stride;
				legRX = -legLX;
				armLX = posture.a - Math.sin(phase) * stride * .7;
				armRX = posture.a + Math.sin(phase) * stride * .7;
				bobY = Math.abs(Math.sin(phase)) * .04 * walkAmt;
				torsoX = posture.tx * (.6 + .4 * walkAmt);
				headX = posture.hx;
			} else {
				const side = hasLegL ? 1 : -1;
				const hopAmt = Math.min(1, speed / 1.3);
				const hp = phase * 2.3 + e.id;
				const hop = Math.pow(.5 * (1 - Math.cos(hp)), 1.6);
				const swing = Math.cos(hp + .4 * Math.sin(hp));
				const legAng = .62 * swing * hopAmt;
				if (hasLegL) legLX = legAng;
				else legRX = legAng;
				innerRoll = -side * (.14 + .16 * (1 - hop) * hopAmt);
				pivotShiftX = this.sk[hasLegL ? "legL" : "legR"].j[0];
				bobY = hop * .16 * hopAmt;
				torsoX = posture.tx * .7 - .12 * (1 - hop) * hopAmt;
				torsoY = Math.sin(hp) * .18 * hopAmt;
				torsoZ = -innerRoll * .5;
				headX = posture.hx + Math.sin(hp) * .14 * hopAmt;
				headZ = -innerRoll * .6;
				const balance = .55 + .35 * hop;
				if (side > 0) {
					armRZ = balance;
					armRX = posture.a + .7 + .4 * hop;
					armLX = posture.a + .25 * swing;
				} else {
					armLZ = -balance;
					armLX = posture.a + .7 + .4 * hop;
					armRX = posture.a + .25 * swing;
				}
			}
			if (legs === 2 && walkAmt < .08) {
				const idle = Math.sin(time * 1.3 + e.id);
				torsoY = idle * .05;
				armLX = posture.a + idle * .06;
				armRX = posture.a - idle * .06;
				if (type === "ghoul") {
					headY = Math.sin(time * 2.3 + e.id * 2) * .35;
					headX += Math.sin(time * 5 + e.id) * .06;
				} else if (type === "knight") headY = Math.sin(time * .7 + e.id) * .5;
			}
			const ak = e.attackKind;
			const at = e.attackT;
			if (ak) {
				let primary = null;
				let secondary = null;
				if (ak === "claw" || ak === "rake") {
					const swing = (t) => t < .5 ? lerpClamp(.55, 2.5, t / .5) : lerpClamp(2.5, 0, (t - .5) / .25);
					primary = swing(at);
					secondary = swing(at - .12);
					torsoX = -.45 * Math.sin(Math.min(1, at) * Math.PI);
				} else if (ak === "bite" || ak === "snap" || ak === "peck") {
					torsoX = -.65 * Math.sin(Math.min(1, at) * Math.PI);
					headX = .5;
					primary = 1.1;
					secondary = 1.1;
				} else if (ak === "lunge" || ak === "pounce") {
					if (at < .4) {
						const lp = at / .4;
						torsoX = -.55 * lp;
						primary = secondary = -.9 * lp;
					} else if (at < .8) {
						torsoX = -1.15;
						primary = secondary = 2.3;
						legLX = legRX = -.8;
						bobY = 0;
					} else {
						const lp = (at - .8) / .2;
						torsoX = lerpClamp(-1.15, -.2, lp);
						primary = secondary = lerpClamp(2.3, .5, lp);
					}
				} else if (ak === "shoot") {
					const sp = smooth01(at / .35);
					primary = lerpClamp(.05, 1.5, sp);
					secondary = lerpClamp(.05, 1.28, sp);
					armLZ = lerpClamp(0, .25, sp);
					torsoX = -.05 * sp;
					headX = lerpClamp(0, -.05, sp);
				} else if (ak === "sword") {
					primary = at < .55 ? lerpClamp(0, 2.9, at / .55) : lerpClamp(2.9, .2, (at - .55) / .25);
					secondary = .2;
					torsoX = at >= .55 ? -.35 : .15;
				} else if (ak === "roar" || ak === "screech" || ak === "howl") {
					const rp = smooth01(at * 3);
					headX = .75 * rp;
					torsoX = .25 * rp;
					torsoY = Math.sin(time * 45) * .05 * rp;
					armLZ = -1.15 * rp;
					armRZ = 1.15 * rp;
					armLX = armRX = .2 * rp;
				} else if (ak === "charge") {
					torsoX = -.65;
					headX = .45;
					legLX = Math.sin(phase) * 1;
					legRX = -legLX;
					armLX = -.95 + Math.sin(phase) * .3;
					armRX = -.95 - Math.sin(phase) * .3;
					bobY = Math.abs(Math.sin(phase)) * .08;
				} else if (ak === "swipe") {
					primary = at < .5 ? lerpClamp(0, 2.6, at / .5) : lerpClamp(2.6, -.2, (at - .5) / .2);
					secondary = lerpClamp(0, 1, at / .5);
					armRZ = at < .5 ? lerpClamp(0, .4, at / .5) : lerpClamp(.4, -.5, (at - .5) / .2);
					torsoX = -.4 * Math.sin(Math.min(1, at) * Math.PI);
				} else if (ak === "headbutt" || ak === "bodycheck") {
					torsoX = -.55 * Math.sin(Math.min(1, at) * Math.PI);
					headX = .35 * Math.sin(Math.min(1, at) * Math.PI);
				} else if (ak === "combo") {
					const s1 = at < .38 ? lerpClamp(.4, 2.7, at / .38) : lerpClamp(2.7, -.3, (at - .38) / .2);
					const s2 = at < .4 ? .5 : at < .72 ? lerpClamp(.5, 2.8, (at - .4) / .32) : lerpClamp(2.8, -.2, (at - .72) / .2);
					primary = s1;
					secondary = s2;
					torsoY = Math.sin(at * Math.PI * 2) * .55;
					torsoX = -.48;
				} else if (ak === "blink") {
					torsoX = -.7;
					armLX = armRX = -.8;
					armLZ = -.5;
					armRZ = .5;
				} else if (ak === "cast") {
					const cp = smooth01(at / .45);
					primary = lerpClamp(.2, 2.25, cp);
					secondary = lerpClamp(.2, 1.45, cp);
					armLZ = -.45 * cp;
					torsoX = .18 * cp;
					bobY = .12 * Math.sin(time * 5);
				} else if (ak === "wavecast") {
					const wp = at < .65 ? smooth01(at / .65) : 1 - smooth01((at - .65) / .25);
					primary = lerpClamp(.3, 2.85, wp);
					secondary = lerpClamp(.3, 2.65, wp);
					armLZ = -.85 * wp;
					armRZ = .85 * wp;
					torsoX = at < .65 ? .25 * wp : -.55;
					bobY = at < .65 ? .22 * wp : -.1;
				} else if (ak === "grab") {
					// drag to hell: leaning in, both arms reaching forward and down, hands clamped round the player
					primary = secondary = 1.0;
					armLZ = .38;   // (positive left / negative right = arms swing IN toward each other)
					armRZ = -.38;
					torsoX = -.42;
					headX = .25;
				} else if (ak === "slam") {
					if (at < .62) {
						const p0 = smooth01(at / .62);
						primary = lerpClamp(.2, 3.05, p0);
						secondary = lerpClamp(.2, 2.6, p0);
						torsoX = .22 * p0;
					} else {
						const p1 = smooth01((at - .62) / .16);
						primary = lerpClamp(3.05, -.35, p1);
						secondary = lerpClamp(2.6, -.1, p1);
						torsoX = lerpClamp(.22, -.62, p1);
					}
				} else if (ak === "buffet") {
					const bp = Math.sin(Math.min(1, at) * Math.PI);
					armLZ = -1.2 * bp;
					armRZ = 1.2 * bp;
					armLX = armRX = .3;
					torsoX = -.25 * bp;
				} else if (ak === "haymaker") {
					if (at < .5) {
						const wp = smooth01(at / .5);
						primary = lerpClamp(.2, 2.9, wp);
						secondary = lerpClamp(.2, 1.6, wp);
						armRZ = lerpClamp(0, 1.1, wp);
						torsoY = lerpClamp(0, .7, wp);
					} else {
						const sp = smooth01((at - .5) / .22);
						primary = lerpClamp(2.9, .3, sp);
						secondary = 1.6;
						armRZ = lerpClamp(1.1, -.6, sp);
						torsoY = lerpClamp(.7, -.8, sp);
						torsoX = -.3 * sp;
					}
				} else if (ak === "pound") {
					const beat = Math.abs(Math.sin(time * 7));
					armLX = armRX = 1.4 + beat * .5;
					armLZ = -.5 + beat * .3;
					armRZ = .5 - beat * .3;
					torsoX = .25 + beat * .1;
					headX = -.3;
					bobY = -.05 * beat;
				} else if (ak === "dive" || ak === "swoop") {
					if ((e.leapY || 0) > .4) {
						torsoX = -.85;
						headX = .55;
						primary = secondary = 2.25;
						armLZ = -.75;
						armRZ = .75;
						legLX = legRX = -.65;
					} else {
						torsoX = -.5;
						primary = secondary = 1.6;
					}
				} else if (ak === "spit") {
					const sp = smooth01(at / .4);
					headX = .45 * Math.sin(Math.min(1, at) * Math.PI);
					torsoX = -.25 * sp;
					primary = secondary = .9 * sp;
					armLZ = -.6 * sp;
					armRZ = .6 * sp;
				} else if (ak === "stun") {
					headX = .3 + Math.sin(time * 14) * .35;
					headZ = Math.sin(time * 11) * .3;
					torsoX = .3 + Math.sin(time * 5) * .1;
					armLX = armRX = .2;
					legLX = legRX = 0;
				}
				if (primary !== null) {
					if (hasArmR) {
						armRX = primary;
						if (hasArmL && secondary !== null) armLX = secondary;
					} else if (hasArmL) armLX = primary;
				}
			}
		}
		if (e.alive && !e.exec) {
			if (type === "warlock") bobY += .16 + Math.sin(time * 3.4 + e.id) * .08;
			else if (FLYERS[type] && (e.leapY || 0) > .2) bobY += Math.sin(time * 16) * .06;
			else if (type === "satan" && (e.leapY || 0) > .3) {
				const beat = Math.sin(e.flapPhase || time * 7.5);
				bobY += beat * .14;
				torsoX += .16 + beat * .07;
				legLX = .36 + beat * .12;
				legRX = .26 - beat * .12;
			}
		}
		if (e.alive) {
			const flinch = Math.min(1, e.flinch / .2);
			torsoX += .35 * flinch;
			headX += .45 * flinch;
			// Injured body language: wounded torso hunches, crippled arms droop, damaged legs limp visibly
			const torsoRatio = e.parts.torso.hp / Math.max(1, e.parts.torso.max);
			if (torsoRatio < .48 && !e.exec) {
				const hunch = (.48 - torsoRatio) / .48;
				torsoX += .18 * hunch;
				if (this.ribs.visible && this._ribChest) {
					const throb = 1 + .045 * Math.sin(time * 8.5 + e.id);
					this._ribChest.scale.z *= throb;
				}
			}
			if (hasArmL && !e.attackKind && !e.flung) {
				const ar = e.parts.armL.hp / Math.max(1, e.parts.armL.max);
				if (ar < .55) {
					const w = (.55 - ar) / .55;
					armLX *= 1 - .45 * w;
					armLZ -= .14 * w;
				}
			}
			if (hasArmR && !e.attackKind && !e.flung) {
				const ar = e.parts.armR.hp / Math.max(1, e.parts.armR.max);
				if (ar < .55) {
					const w = (.55 - ar) / .55;
					armRX *= 1 - .45 * w;
					armRZ += .14 * w;
				}
			}
			if (legs === 2 && walkAmt > .15 && !e.flung) {
				const lR = e.parts.legL.hp / Math.max(1, e.parts.legL.max);
				const rR = e.parts.legR.hp / Math.max(1, e.parts.legR.max);
				if (lR < .55 && lR < rR) {
					const w = (.55 - lR) / .55 * walkAmt;
					const step = Math.max(0, Math.sin(phase));
					bobY -= .085 * w * step;
					torsoZ -= .14 * w * step;
				} else if (rR < .55 && rR < lR) {
					const w = (.55 - rR) / .55 * walkAmt;
					const step = Math.max(0, -Math.sin(phase));
					bobY -= .085 * w * step;
					torsoZ += .14 * w * step;
				}
			}
			if (e.flung) {
				innerRoll += e.flungRoll || 0;
				const flail = Math.sin(time * 28 + e.id);
				armLX = -2.2 + flail * .85;
				armRX = -2.2 - flail * .85;
				armLZ = -.75;
				armRZ = .75;
				legLX = flail * .9;
				legRX = -flail * .9;
			} else if (e.stagger > 0 || (e.parriedT || 0) > 0) {
				const wob = Math.max(e.stagger, e.parriedT || 0);
				torsoZ += Math.sin(time * 22) * .18 * Math.min(1, wob * 2.5);
				torsoX += .22 * Math.min(1, wob);
			}
		}
		g.legL.rotation.x = legLX;
		g.legR.rotation.x = legRX;
		if (e.throwArm !== void 0 && e.throwArm !== null) {
			if (hasArmL) { armLX = e.throwArm; armLZ = -.25; }
			if (hasArmR) { armRX = e.throwArm; armRZ = .25; }
			torsoX = -.25 * Math.min(1, e.throwArm / 2.6);
		}
		g.armL.rotation.set(armLX, 0, armLZ);
		g.armR.rotation.set(armRX, 0, armRZ);
		g.torso.rotation.set(torsoX, torsoY, torsoZ);
		if (e.alive && !e.exec && !e.flung && !e.slumped && this.world && this.world.player) {
			// the head turns on the neck to follow the player (limited, smoothed)
			const p = this.world.player;
			const want = Math.atan2(-(p.x - e.x), -(p.z - e.z));
			let d = want - e.yaw;
			d = Math.atan2(Math.sin(d), Math.cos(d));
			const target = e.alert || e.distP < 14 ? Math.max(-1, Math.min(1, d)) : Math.sin(time * .6 + e.id) * .45;
			this.headTurn = (this.headTurn || 0) + (target - (this.headTurn || 0)) * Math.min(1, 6 * (this.lastDt || .016));
			headY += this.headTurn;
		}
		g.head.rotation.set(headX, headY, headZ);
		this._poseHinges(e, armLX, armRX, legLX, legRX, posture, phase, walkAmt, time);
		if (this.wings) {
			let flap = 0;
			if (e.wingLost.L && e.wingLost.R) flap = 0;
			if (e.alive && !e.exec) {
				const airborne = (e.leapY || 0) > .3;
				// big fast beats in the air, slow small breathing flaps on the ground
				flap = airborne ? .15 + .75 * Math.sin(e.flapPhase || 0) : -.05 + .1 * Math.sin(time * 2.2 + e.id);
			} else flap = -.3;
			this.wings[0].rotation.set(0, 0, -flap);
			this.wings[1].rotation.set(0, 0, flap);
		}
		this.inner.rotation.z = innerRoll;
		this.root.scale.set(baseScale, baseScale * (1 - squashY), baseScale);
		this.inner.position.set(pivotShiftX * (1 - Math.cos(innerRoll)), -PIVOT_Y + bobY - pivotShiftX * Math.sin(innerRoll), 0);
		if (!e.alive && !e.gibbed) {
			if (!this.rag) this._ragStart(baseScale);
			this._ragUpdate(dt);
		}
	}
	// Ragdoll: 10 verlet points make the skeleton (shoulders, hips, head top, hands, feet, plus a 3D back/spine anchor
	// so the torso stays volumetric and can never fold inside out). Mass-weighted distance + anatomical angle limits
	// and damped floor/wall/ceiling collisions keep corpses weighty and prevent flipping or spinning.
	_ragStart(scale) {
		const g = this.g;
		const e = this.e;
		this.root.updateMatrixWorld(true);
		const V = (grp, x, y, z) => grp.localToWorld(new Vector3(x, y, z));
		const pts = [
			V(g.armL, 0, 0, 0), V(g.armR, 0, 0, 0), V(g.legL, 0, 0, 0), V(g.legR, 0, 0, 0),
			V(g.head, 0, .34, 0), V(g.armL, 0, -.64, 0), V(g.armR, 0, -.64, 0), V(g.legL, 0, -.74, 0), V(g.legR, 0, -.74, 0),
			V(g.torso, 0, 0, .32)
		];
		// Mass distribution: heavy torso/core, medium head, lighter limb tips so snagging feet never whip the body
		const invMass = [.55, .55, .55, .55, .85, 1.15, 1.15, 1.15, 1.15, .55];
		const rads = [.13, .13, .13, .13, .14, .07, .07, .07, .07, .12].map((r) => r * Math.max(.75, Math.min(1.5, scale)));
		const h = 1 / 60;
		// Clamp initial knockback velocity so flung/blasted enemies tumble cleanly without exploding into spins
		let vx = (e.vx || 0) * .72 + (Math.random() - .5) * .9;
		let vz = (e.vz || 0) * .72 + (Math.random() - .5) * .9;
		const spd = Math.hypot(vx, vz);
		const maxSpd = 9.5;
		if (spd > maxSpd) {
			vx = vx / spd * maxSpd;
			vz = vz / spd * maxSpd;
		}
		const vy = Math.max(-6, Math.min(1.8, (e.leapVy || 0) * .45 + .25));
		// Gentle top-heavy tip impulse so standing kills topple naturally instead of popping upward
		const tipScale = spd < 1.2 ? 1.15 : 1.05;
		const tipAng = e.yaw + (Math.random() - .5) * .8;
		const tipX = spd < 1.2 ? Math.sin(tipAng) * 1.1 : 0;
		const tipZ = spd < 1.2 ? Math.cos(tipAng) * 1.1 : 0;
		this.rp = pts.map((p, i) => {
			const isUpper = i === 0 || i === 1 || i === 4 || i === 5 || i === 6 || i === 9;
			const pvx = vx * (i === 4 ? 1.18 : isUpper ? tipScale : .85) + (isUpper ? tipX : 0);
			const pvz = vz * (i === 4 ? 1.18 : isUpper ? tipScale : .85) + (isUpper ? tipZ : 0);
			const pvy = vy * (isUpper ? 1 : .7);
			return {
				x: p.x, y: p.y, z: p.z,
				px: p.x - pvx * h,
				py: p.y - pvy * h,
				pz: p.z - pvz * h,
				w: invMass[i],
				r: rads[i]
			};
		});
		const distOf = (a, b) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y, pts[a].z - pts[b].z);
		// Rigid bones + volumetric 3D torso pyramid (0,1,2,3,9) so torso never inverts
		const exactPairs = [
			[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2],
			[9, 0], [9, 1], [9, 2], [9, 3],
			[4, 0], [4, 1],
			[0, 5], [1, 6], [2, 7], [3, 8]
		];
		this.rc = exactPairs.map(([a, b]) => ({ a, b, len: Math.max(.04, distOf(a, b)), mode: 0 }));
		// Anatomical min/max limits prevent head folding through chest, limbs folding backward over torso, or extreme splits
		const addMin = (a, b, frac) => this.rc.push({ a, b, len: Math.max(.08, distOf(a, b) * frac), mode: 1 });
		const addMax = (a, b, frac) => this.rc.push({ a, b, len: Math.max(.12, distOf(a, b) * frac), mode: 2 });
		addMin(4, 2, .78); // head stays above hips (cannot snap backward through spine)
		addMin(4, 3, .78);
		addMin(4, 9, .72); // head cannot fold through back/chest
		addMax(4, 9, 1.32);
		addMin(7, 0, .62); // legs cannot fold backward up past shoulders
		addMin(8, 1, .62);
		addMax(7, 8, 2.2); // legs don't splay into unnatural 180-degree splits
		addMin(5, 1, .52); // arms don't tangle straight through opposite shoulder
		addMin(6, 0, .52);
		this.rag = new Group();
		this.rag.scale.setScalar(scale);
		this.root.parent.add(this.rag);
		for (const part of PART_NAMES) this.rag.add(g[part]);
		this.contactShadow.visible = false;
		this.ragT = 0;
		this.ragAcc = 0;
		this.ragScale = scale;
		this.ragAsleep = false;
		this._ragScratch = {
			M: new Matrix4(),
			Xa: new Vector3(),
			Ya: new Vector3(),
			Za: new Vector3(),
			sm: new Vector3(),
			hm: new Vector3(),
			tm: new Vector3(),
			torsoX: new Vector3(),
			torsoZ: new Vector3(),
			up: new Vector3(),
			pos: new Vector3(),
			prevX: {}
		};
	}
	/** Where a skewered / spiked body's shoulders are fastened right now (null if free). */
	_ragPin() {
		const e = this.e, st = e.pinned;
		if (st && st.attach === e && (st.state === 7 || st.state === 8)) {
			const back = (e.radius || .4) + .35;
			return { x: st.px - st.dx * back, y: st.py - st.dy * back + .15, z: st.pz - st.dz * back, moving: st.state === 7 };
		}
		// castle pit spike: run through the middle of the body, which drapes limp over it
		if (e.impaledOn) return { x: e.impaledOn.tx, y: e.impaledOn.ty - .05, z: e.impaledOn.tz, drape: true };
		return null;
	}
	_ragUpdate(dt) {
		const w = this.world;
		this.rag.visible = !this.e.removed;
		const pin = this._ragPin();
		const inLiquid = this.e.lavaT !== undefined || this.e.acidT !== undefined;
		// sinking in lava or green acid: the whole ragdoll goes down with the body
		if (inLiquid) {
			this.ragAsleep = false;
			const dy = this.e.y - (this._ragLavaY ?? this.e.y);
			this._ragLavaY = this.e.y;
			if (dy) for (const p of this.rp) { p.y += dy; p.py += dy; }
		}
		if (pin && pin.moving) this.ragAsleep = false;
		const activeWindow = this.ragT < 6 || (pin && this.ragT < 25) || inLiquid;
		if (!this.ragAsleep && activeWindow) {
			this.ragT += dt;
			this.ragAcc = Math.min(this.ragAcc + dt, .05);
			const h = 1 / 60;
			const P = this.rp;
			const maxStep = .26;
			const solveCollisions = (finalPass) => {
				for (const p of P) {
					const dx = p.x - p.px;
					const dz = p.z - p.pz;
					const r = w.physics.moveCircle(p.px, p.pz, dx, dz, Math.max(.1, p.r), p.y - p.r, .28, false);
					const hitWall = Math.hypot(r.x - p.x, r.z - p.z) > 1e-4;
					p.x = r.x;
					p.z = r.z;
					if (hitWall) {
						// Absorb wall impact so hitting walls never injects spin
						p.px = p.x - (p.x - p.px) * .3;
						p.pz = p.z - (p.z - p.pz) * .3;
					}
					// Use small stepHeight (.35m) so limbs near raised ledges never teleport upward onto balconies
					const fy = w.level.floorAtForY(p.x, p.z, p.y, .35) + p.r;
					if (p.y < fy) {
						const vy = p.y - p.py;
						p.y = fy;
						// Heavy flesh thud: damp vertical rebound and apply strong ground friction
						p.py = vy < -.07 && finalPass ? fy + Math.max(-.02, vy * .06) : fy;
						const hSpd = Math.hypot(p.x - p.px, p.z - p.pz);
						const fric = hSpd < .012 ? .35 : .68;
						p.px = p.x - (p.x - p.px) * fric;
						p.pz = p.z - (p.z - p.pz) * fric;
					}
					const cy = w.level.ceilAtForY(p.x, p.z, p.y) - p.r - .05;
					if (p.y > cy && cy > fy) {
						p.y = cy;
						if (p.py < cy) p.py = cy;
					}
				}
			};
			while (this.ragAcc >= h) {
				this.ragAcc -= h;
				for (const p of P) {
					const ox = p.x, oy = p.y, oz = p.z;
					let vx = (p.x - p.px) * .984;
					let vy = (p.y - p.py) * .984 - 22 * h * h;
					let vz = (p.z - p.pz) * .984;
					const m = Math.hypot(vx, vy, vz);
					if (m > maxStep) {
						const k = maxStep / m;
						vx *= k; vy *= k; vz *= k;
					}
					p.x += vx;
					p.y += vy;
					p.z += vz;
					p.px = ox; p.py = oy; p.pz = oz;
				}
				for (let it = 0; it < 6; it++) {
					for (const c of this.rc) {
						const A = P[c.a], B = P[c.b];
						const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
						const d = Math.hypot(dx, dy, dz) || 1e-4;
						if (c.mode === 1 && d >= c.len) continue;
						if (c.mode === 2 && d <= c.len) continue;
						const wSum = A.w + B.w;
						const diff = (d - c.len) / d * (c.mode === 0 ? 1 : .45);
						const kA = diff * (A.w / wSum);
						const kB = diff * (B.w / wSum);
						A.x += dx * kA; A.y += dy * kA; A.z += dz * kA;
						B.x -= dx * kB; B.y -= dy * kB; B.z -= dz * kB;
					}
					if (pin && pin.drape) {
						// spike through the belly: keep torso pyramid draped over the tip
						let mx = 0, my = 0, mz = 0;
						for (const i of [0, 1, 2, 3]) { mx += P[i].x / 4; my += P[i].y / 4; mz += P[i].z / 4; }
						const dx = pin.x - mx, dy = pin.y - my, dz = pin.z - mz;
						for (const i of [0, 1, 2, 3, 9]) {
							const q = P[i];
							q.x += dx; q.y += dy; q.z += dz;
							q.px += dx * .7; q.py += dy * .7; q.pz += dz * .7;
						}
					} else if (pin) {
						// skewered on stalactite: shoulders stay on the spike, rest hangs limp
						const q = P[0], o = P[1];
						const mx = (q.x + o.x) / 2, my = (q.y + o.y) / 2, mz = (q.z + o.z) / 2;
						const dx = pin.x - mx, dy = pin.y - my, dz = pin.z - mz;
						q.x += dx; q.y += dy; q.z += dz;
						q.px += dx * .7; q.py += dy * .7; q.pz += dz * .7;
						o.x += dx; o.y += dy; o.z += dz;
						o.px += dx * .7; o.py += dy * .7; o.pz += dz * .7;
					}
					if (!inLiquid && (it === 2 || it === 5)) solveCollisions(it === 5);
				}
				if (inLiquid) {
					const fy = this.e.y + .07;
					for (const p of P) {
						p.x = p.px + (p.x - p.px) * .5;
						p.z = p.pz + (p.z - p.pz) * .5;
						if (p.y < fy) { p.y = fy; p.py = fy; }
					}
				} else if (this.ragT > .55 && (!pin || !pin.moving)) {
					let maxVel = 0;
					for (const p of P) {
						const v = Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz);
						if (v > maxVel) maxVel = v;
					}
					if (maxVel < .0025) {
						this.ragAsleep = true;
						break;
					}
				}
			}
		}
		const P = this.rp, g = this.g, s = this.ragScale;
		const sc = this._ragScratch;
		const { M, Xa, Ya, Za, sm, hm, tm, torsoX, torsoZ, up, pos, prevX } = sc;
		const sL = P[0], sR = P[1], hL = P[2], hR = P[3], bk = P[9];
		sm.set((sL.x + sR.x) * .5, (sL.y + sR.y) * .5, (sL.z + sR.z) * .5);
		hm.set((hL.x + hR.x) * .5, (hL.y + hR.y) * .5, (hL.z + hR.z) * .5);
		tm.set((sm.x + hm.x) * .5, (sm.y + hm.y) * .5, (sm.z + hm.z) * .5);
		torsoX.set(sR.x - sL.x, sR.y - sL.y, sR.z - sL.z);
		torsoZ.set(bk.x - tm.x, bk.y - tm.y, bk.z - tm.z);
		// Continuous limb basis: uses torsoX (falling back to torsoZ / previous right axis when nearly parallel)
		// so limbs never flip 180 degrees around their bone axis when splayed sideways.
		const aim = (key, grp, ux, uy, uz, px, py, pz) => {
			Ya.set(ux, uy, uz);
			if (Ya.lengthSq() < 1e-8) Ya.set(0, 1, 0);
			else Ya.normalize();
			let ref = torsoX;
			Xa.copy(ref).addScaledVector(Ya, -ref.dot(Ya));
			if (Xa.lengthSq() < .04) {
				const pv = prevX[key];
				if (pv) {
					Xa.copy(pv).addScaledVector(Ya, -pv.dot(Ya));
				}
				if (Xa.lengthSq() < .04) {
					Xa.crossVectors(Ya, torsoZ);
					if (Xa.lengthSq() < 1e-4) Xa.set(1, 0, 0).addScaledVector(Ya, -Ya.x);
				}
			}
			Xa.normalize();
			const pv = prevX[key];
			if (pv && pv.dot(Xa) < 0 && key !== "torso") Xa.negate();
			if (!pv) prevX[key] = Xa.clone();
			else pv.copy(Xa);
			Za.crossVectors(Xa, Ya).normalize();
			Xa.crossVectors(Ya, Za).normalize();
			M.makeBasis(Xa, Ya, Za);
			grp.quaternion.setFromRotationMatrix(M);
			grp.position.set(px / s, py / s, pz / s);
		};
		// Torso: align Ya with spine (hm->sm) and lock +Z to volumetric back anchor P[9] so torso cannot flip front-to-back
		up.subVectors(sm, hm);
		if (up.lengthSq() < 1e-8) up.set(0, 1, 0);
		Ya.copy(up).normalize();
		Za.copy(torsoZ).addScaledVector(Ya, -torsoZ.dot(Ya));
		if (Za.lengthSq() < 1e-5) Za.crossVectors(torsoX, Ya);
		if (Za.lengthSq() < 1e-5) Za.set(0, 0, 1);
		Za.normalize();
		Xa.crossVectors(Ya, Za).normalize();
		if (Xa.dot(torsoX) < 0) {
			Xa.negate();
			Za.negate();
		}
		M.makeBasis(Xa, Ya, Za);
		g.torso.quaternion.setFromRotationMatrix(M);
		pos.copy(hm).addScaledVector(up, .59);
		g.torso.position.set(pos.x / s, pos.y / s, pos.z / s);
		prevX.torso = prevX.torso ? prevX.torso.copy(Xa) : Xa.clone();
		torsoX.copy(Xa);
		torsoZ.copy(Za);
		const headUpX = P[4].x - sm.x, headUpY = P[4].y - sm.y, headUpZ = P[4].z - sm.z;
		const headLen = Math.hypot(headUpX, headUpY, headUpZ) || 1;
		aim("head", g.head, headUpX, headUpY, headUpZ, sm.x + headUpX / headLen * .08 * s, sm.y + headUpY / headLen * .08 * s, sm.z + headUpZ / headLen * .08 * s);
		aim("armL", g.armL, sL.x - P[5].x, sL.y - P[5].y, sL.z - P[5].z, sL.x, sL.y, sL.z);
		aim("armR", g.armR, sR.x - P[6].x, sR.y - P[6].y, sR.z - P[6].z, sR.x, sR.y, sR.z);
		aim("legL", g.legL, hL.x - P[7].x, hL.y - P[7].y, hL.z - P[7].z, hL.x, hL.y, hL.z);
		aim("legR", g.legR, hR.x - P[8].x, hR.y - P[8].y, hR.z - P[8].z, hR.x, hR.y, hR.z);
	}
	dispose() {
		this.rag?.removeFromParent();
		this.root.removeFromParent();
		for (const part of PART_NAMES) {
			for (const m of this.mats[part]) m.dispose();
			for (const m of this.armorMats[part] || []) m.dispose();
		}
	}
};
function buildGibMesh(body, dmg, light) {
	const type = body.type;
	const g = new Group();
	if (body.kind === "bone") {
		const boneMat = body.floating ? getAcidBoneMat() : getBoneMat();
		const s = body.size || 1;
		if (body.part === "skull") {
			const darkMat = getSkullDarkMat();
			const cranium = new Mesh(new SphereGeometry(.13, 9, 7), boneMat);
			cranium.scale.set(.92, 1.02, 1.1);
			cranium.position.set(0, .05, 0);
			g.add(cranium);
			const jaw = new Mesh(new BoxGeometry(.13, .08, .12), boneMat);
			jaw.position.set(0, -.03, .06);
			g.add(jaw);
			for (const sx of [-1, 1]) {
				const eye = new Mesh(new SphereGeometry(.032, 6, 5), darkMat);
				eye.position.set(sx * .048, .055, .105);
				g.add(eye);
			}
			const nose = new Mesh(new ConeGeometry(.018, .035, 4), darkMat);
			nose.position.set(0, .015, .125);
			g.add(nose);
		} else if (body.part === "ribcage") {
			const spine = new Mesh(new CylinderGeometry(.034, .038, .44, 6), boneMat);
			spine.rotation.x = Math.PI / 2;
			spine.position.set(0, -.02, 0);
			g.add(spine);
			for (let i = 0; i < 4; i++) {
				const z = -.15 + i * .1;
				const r = .17 - Math.abs(i - 1.5) * .018;
				const rib = new Mesh(new TorusGeometry(r, .018, 5, 10, Math.PI * 1.25), boneMat);
				rib.rotation.set(0, 0, -Math.PI * .125);
				rib.position.set(0, .02, z);
				g.add(rib);
			}
			const sternum = new Mesh(new BoxGeometry(.06, .024, .26), boneMat);
			sternum.position.set(0, .14, -.01);
			g.add(sternum);
		} else {
			// femur / humerus limb bone with knobs at both ends
			const len = .42;
			const shaft = new Mesh(new CylinderGeometry(.026, .03, len, 6), boneMat);
			shaft.rotation.z = Math.PI / 2;
			g.add(shaft);
			for (const ex of [-len * .5, len * .5]) {
				for (const ez of [-.024, .024]) {
					const knob = new Mesh(new SphereGeometry(.038, 6, 5), boneMat);
					knob.position.set(ex, 0, ez);
					g.add(knob);
				}
			}
		}
		g.scale.setScalar(s);
		return g;
	}
	if (body.kind === "armor") {
		if (body.part === "chunk") {
			const mat = createPartMaterial("knight", "metal", body.id * .37);
			mat.retroUniforms.uDmg.value = .25;
			mat.retroUniforms.uLight.value.setRGB(light[0], light[1], light[2]);
			const s = body.radius * 2.2;
			const shard = new Mesh(getGoreDodec(), mat);
			shard.scale.set(s * 1.35, s * .28, s * .95);
			shard.castShadow = true;
			shard.receiveShadow = true;
			g.add(shard);
			return g;
		}
		const geos = getKnightArmorGeometries(body.armorPart ?? body.part);
		const mats = {};
		for (const slot of Object.keys(geos)) {
			const mat = createPartMaterial("knight", slot, body.id * .31);
			mat.retroUniforms.uDmg.value = .22;
			mat.retroUniforms.uLight.value.setRGB(light[0], light[1], light[2]);
			mats[slot] = mat;
		}
		g.add(buildGeoGroup(geos, mats));
		g.scale.setScalar(ENEMY_SCALE.knight.scale);
		return g;
	}
	if (body.part === "chunk") {
		// Blender gore chunks: meat lump, rib slab, guts, splintered bone in meat
		const chunk = buildGoreModel(`chunk${body.id % 4}`);
		chunk.scale.setScalar(body.radius * 2.15 * 1.1);
		g.add(chunk);
		return g;
	}
	if (type === "player") {
		const cloakM = new MeshStandardMaterial({ color: 0x0d0d12, roughness: .92, metalness: .04, side: 2 });
		const darkM = new MeshStandardMaterial({ color: 0x08080b, roughness: .9, metalness: .08 });
		const skinM = new MeshStandardMaterial({ color: 0x8b9099, roughness: .7, metalness: .04 });
		const fleshM = new MeshStandardMaterial({ color: 0x7d0909, emissive: 0x240202, roughness: .22, metalness: .08 });
		const boneM = new MeshStandardMaterial({ color: 0xd9cdb8, roughness: .52, metalness: .04 });
		const yellowM = new MeshStandardMaterial({ color: 0xe6be26, roughness: .55, metalness: .12 });
		const isLeg = body.part === "legL" || body.part === "legR";
		if (isLeg) {
			const thigh = new Mesh(new CylinderGeometry(.082, .068, .36, 8), darkM);
			thigh.position.set(0, .12, 0);
			const shin = new Mesh(new CylinderGeometry(.068, .06, .24, 8), darkM);
			shin.position.set(0, -.14, 0);
			const boot = new Mesh(new BoxGeometry(.12, .14, .24), darkM);
			boot.position.set(0, -.3, -.04);
			const welt = new Mesh(new BoxGeometry(.126, .016, .246), yellowM);
			welt.position.set(0, -.355, -.04);
			const stump = new Mesh(new SphereGeometry(.085, 7, 6), fleshM);
			stump.position.set(0, .3, 0);
			stump.scale.set(1, .65, 1);
			const bone = new Mesh(new CylinderGeometry(.022, .026, .13, 6), boneM);
			bone.position.set(0, .37, 0);
			g.add(thigh, shin, boot, welt, stump, bone);
		} else {
			const sleeve = new Mesh(new CylinderGeometry(.078, .112, .4, 10, 1, true), cloakM);
			sleeve.position.set(0, .02, 0);
			const hand = new Mesh(new BoxGeometry(.075, .1, .05), skinM);
			hand.position.set(0, -.22, 0);
			const stump = new Mesh(new SphereGeometry(.082, 7, 6), fleshM);
			stump.position.set(0, .22, 0);
			stump.scale.set(1, .65, 1);
			const bone = new Mesh(new CylinderGeometry(.018, .022, .11, 6), boneM);
			bone.position.set(0, .28, 0);
			g.add(sleeve, hand, stump, bone);
		}
		g.scale.setScalar(1.18);
		return g;
	}
	const mats = {};
	for (const slot of Object.keys(getPartGeometries(type, body.part))) {
		const mat = createPartMaterial(type, slot, body.id * .31);
		mat.retroUniforms.uDmg.value = dmg;
		mat.retroUniforms.uLight.value.setRGB(light[0], light[1], light[2]);
		mats[slot] = mat;
	}
	const partGroup = buildPartGroup(type, body.part, mats);
	g.add(partGroup);
	const box = getSkeleton(type)[body.part];
	const cap = buildSeverCap(box.rh[0] * 2 * 1.05, box.rh[2] * 2 * 1.05, box.j[1] < box.c[1]);
	cap.position.set(box.j[0] - box.c[0], box.j[1] - box.c[1], box.j[2] - box.c[2]);
	g.add(cap);
	g.scale.setScalar(ENEMY_SCALE[type].scale);
	return g;
}


// ===== effects =====
var PARTICLE_VERT = `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vA;
varying float vDepth;
void main() {
  vA = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = max(0.0, -mv.z);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, aSize * uScale / max(0.1, -mv.z));
}
`;
var PARTICLE_FRAG = `
uniform vec3 uColor;
uniform vec3 uLight;
uniform float uSoft;
uniform float uSpec;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying float vA;
varying float vDepth;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;

  float edge = mix(1.0 - smoothstep(0.24, 0.5, d), pow(max(0.0, 1.0 - d * 2.0), 1.75), uSoft);
  vec3 col = uColor * uLight;

  // Wet arterial specular glint on droplets and heavy blood clots
  if (uSpec > 0.01) {
    float glint = smoothstep(0.22, 0.0, length(c - vec2(-0.14, -0.14))) * uSpec;
    col += vec3(1.0, 0.55, 0.48) * glint * max(0.35, (uLight.r + uLight.g + uLight.b) * 0.33);
  }

  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
  gl_FragColor = vec4(col, vA * edge);
}
`;
// Flying blood drops and clots: a Blender-rendered droplet image on a little card that always faces the camera
// and is STRETCHED along the drop's flight (motion streak), instead of a round dot.
var STREAK_VERT = `
attribute vec2 corner;
attribute vec3 iPos;
attribute vec3 iVel;
attribute float iSize;
attribute float iAlpha;
uniform float uBlur;
varying vec2 vUv;
varying float vA;
varying float vDepth;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
  float sp = length(vv.xy);
  vec2 ax = sp > 1e-4 ? vv.xy / sp : vec2(0.0, 1.0);
  vec2 ay = vec2(-ax.y, ax.x);
  float w = iSize * 0.5;
  float len = w + min(sp * uBlur, w * 6.0);
  mv.xy += ax * corner.y * len + ay * corner.x * w;
  vUv = corner * 0.5 + 0.5;
  vA = iAlpha;
  vDepth = max(0.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;
var STREAK_FRAG = `
uniform sampler2D uMap;
uniform vec3 uLight;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying vec2 vUv;
varying float vA;
varying float vDepth;
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.04) discard;
  vec3 col = t.rgb * uLight * 2.2;
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
  gl_FragColor = vec4(col, t.a * vA);
}
`;
var ParticleView = class {
	constructor(sim) {
		this.group = new Group();
		this.sim = sim;
		this.kinds = [
			this._make(new Color(.58, .028, .022), 1, .55, .08, .55),
			this._make(new Color(.56, .52, .47), 1, .5, .85, 0),
			this._make(new Color(1, .72, .28), 2, 1.2, .35, 0),
			this._make(new Color(.46, .025, .025), 1, .55, 1, 0),
			this._make(new Color(.32, .012, .014), 1, .6, 0, .72),
			this._make(new Color(.38, 1.15, .16), 1, 1.1, .12, .35),
			this._make(new Color(.28, .92, .16), 1, 1.0, 1, 0),
			this._make(new Color(1.0, .48, .1), 2, 1.4, .65, 0)
		];
		// drops (kind 0) and clots (kind 4) are drawn as stretched Blender droplets
		this.streaks = { 0: this._makeStreak("drop", .045), 4: this._makeStreak("clot", .03) };
		this.kinds[0].pts.visible = false;
		this.kinds[4].pts.visible = false;
	}
	_makeStreak(img, blur) {
		const geo = new InstancedBufferGeometry();
		geo.setAttribute("corner", new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
		geo.setIndex([0, 1, 2, 0, 2, 3]);
		const attr = (n) => new InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * n), n);
		geo.setAttribute("iPos", attr(3));
		geo.setAttribute("iVel", attr(3));
		geo.setAttribute("iSize", attr(1));
		geo.setAttribute("iAlpha", attr(1));
		geo.instanceCount = 0;
		const mat = new ShaderMaterial({
			vertexShader: STREAK_VERT,
			fragmentShader: STREAK_FRAG,
			transparent: true,
			depthWrite: false,
			side: 2,
			uniforms: {
				uMap: { value: bloodTexture(img) },
				uLight: { value: new Color(.6, .6, .6) },
				uBlur: { value: blur },
				uFogColor: { value: new Color(394243) },
				uFogDensity: { value: .044 * Math.sqrt(FOG_AMOUNT) }
			}
		});
		const mesh = new Mesh(geo, mat);
		mesh.frustumCulled = false;
		this.group.add(mesh);
		return { geo, mat, n: 0 };
	}
	_make(color, blending, baseLight, soft, spec) {
		const geo = new BufferGeometry();
		geo.setAttribute("position", new BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
		geo.setAttribute("aSize", new BufferAttribute(new Float32Array(MAX_PARTICLES), 1));
		geo.setAttribute("aAlpha", new BufferAttribute(new Float32Array(MAX_PARTICLES), 1));
		geo.setDrawRange(0, 0);
		const mat = new ShaderMaterial({
			vertexShader: PARTICLE_VERT,
			fragmentShader: PARTICLE_FRAG,
			transparent: true,
			depthWrite: false,
			blending,
			uniforms: {
				uColor: { value: color },
				uLight: { value: new Color(baseLight, baseLight, baseLight) },
				uScale: { value: 300 },
				uSoft: { value: soft },
				uSpec: { value: spec },
				uFogColor: { value: new Color(394243) },
				uFogDensity: { value: .044 * Math.sqrt(FOG_AMOUNT) }
			}
		});
		const pts = new Points(geo, mat);
		pts.frustumCulled = false;
		this.group.add(pts);
		return {
			pts,
			geo,
			mat,
			n: 0,
			baseLight
		};
	}
	setScale(scale) {
		for (const k of this.kinds) k.mat.uniforms.uScale.value = scale;
	}
	setLight(r, g, b) {
		const lr = Math.max(.52, r * 1.15);
		const lg = Math.max(.38, g * 1.05);
		const lb = Math.max(.35, b * 1);
		this.kinds[0].mat.uniforms.uLight.value.setRGB(lr * 1.12, lg * .96, lb * .94);
		this.kinds[1].mat.uniforms.uLight.value.setRGB(Math.max(.28, r * .72), Math.max(.26, g * .7), Math.max(.24, b * .68));
		this.kinds[3].mat.uniforms.uLight.value.setRGB(lr * .95, lg * .82, lb * .82);
		this.kinds[4].mat.uniforms.uLight.value.setRGB(lr * 1.15, lg * .95, lb * .95);
		this.streaks[0].mat.uniforms.uLight.value.setRGB(lr * 1.12, lg * .96, lb * .94);
		this.streaks[4].mat.uniforms.uLight.value.setRGB(lr * 1.15, lg * .95, lb * .95);
	}
	update() {
		const sim = this.sim;
		for (const k of this.kinds) k.n = 0;
		const streaks = this.streaks;
		streaks[0].n = streaks[4].n = 0;
		for (let i = 0; i < sim.count; i++) {
			const kIdx = sim.kind[i];
			const st = streaks[kIdx];
			if (st) {
				const n = st.n++, a = st.geo.attributes, ratio = sim.life[i] / sim.maxLife[i];
				a.iPos.array.set([sim.x[i], sim.y[i], sim.z[i]], n * 3);
				a.iVel.array.set([sim.vx[i], sim.vy[i], sim.vz[i]], n * 3);
				a.iSize.array[n] = sim.size[i] * (kIdx === 4 ? (.85 + .25 * ratio) : .85);
				a.iAlpha.array[n] = Math.min(.98, ratio * (kIdx === 4 ? 3.5 : 3));
				continue;
			}
			const bucket = this.kinds[kIdx];
			if (!bucket) continue;
			const n = bucket.n++;
			const posArr = bucket.geo.attributes.position.array;
			posArr[n * 3] = sim.x[i];
			posArr[n * 3 + 1] = sim.y[i];
			posArr[n * 3 + 2] = sim.z[i];
			const ratio = sim.life[i] / sim.maxLife[i];
			let size = sim.size[i];
			let alpha = Math.min(1, ratio * 3);
			if (kIdx === 1) {
				size = sim.size[i] * (1 + (1 - ratio) * 2.2);
				alpha = .52 * ratio;
			} else if (kIdx === 2) alpha = ratio;
			else if (kIdx === 3) {
				size = sim.size[i] * (1 + (1 - ratio) * 2.6);
				alpha = .62 * Math.sin(Math.min(1, ratio) * Math.PI * .5);
			} else if (kIdx === 4) {
				size = sim.size[i] * (.85 + .25 * ratio);
				alpha = Math.min(.98, ratio * 3.5);
			} else if (kIdx === 5) {
				size = sim.size[i] * (.9 + .25 * ratio);
				alpha = Math.min(.96, ratio * 3);
			} else if (kIdx === 6) {
				size = sim.size[i] * (1 + (1 - ratio) * 2.5);
				alpha = .48 * Math.sin(Math.min(1, ratio) * Math.PI);
			} else if (kIdx === 7) {
				size = sim.size[i] * (.65 + 1.05 * (1 - ratio));
				alpha = .84 * Math.sin(Math.min(1, ratio) * Math.PI);
			}
			bucket.geo.attributes.aSize.array[n] = size;
			bucket.geo.attributes.aAlpha.array[n] = alpha;
		}
		for (const st of [streaks[0], streaks[4]]) {
			st.geo.instanceCount = st.n;
			for (const name of ["iPos", "iVel", "iSize", "iAlpha"]) st.geo.attributes[name].needsUpdate = true;
		}
		for (const k of this.kinds) {
			k.geo.setDrawRange(0, k.n);
			k.geo.attributes.position.needsUpdate = true;
			k.geo.attributes.aSize.needsUpdate = true;
			k.geo.attributes.aAlpha.needsUpdate = true;
		}
	}
};
var MAX_EXPANDING_POOLS = 80;
var DecalView = class {
	constructor(field, level) {
		this.group = new Group();
		this.poolSlots = [];
		this.dummy = new Object3D();
		this.col = new Color();
		this.nextVariant = 0;
		this.nextWallVariant = 0;
		this.field = field;
		this.level = level;
		const atlas = getTextures();
		this.sets = atlas.splat.map((tex) => this._createPool(tex, 180, true, .58, .02, .25));
		this.wallSets = atlas.wallSplat.map((tex) => this._createPool(tex, 150, true, .48, .02, .3));
		this.pools = this._createPool(atlas.bloodPool, MAX_EXPANDING_POOLS, true, .56, .02, .25);
		this.holes = this._createPool(atlas.hole, 220, false);
		const fpCap = 280;
		const fpGeo = new PlaneGeometry(1, 1);
		this.footprintAlphas = new Float32Array(fpCap).fill(1);
		this.footprintAlphaAttr = new InstancedBufferAttribute(this.footprintAlphas, 1);
		fpGeo.setAttribute("aAlpha", this.footprintAlphaAttr);
		const fpMat = new VertexLitMaterial({
			map: atlas.footprint,
			transparent: true,
			depthWrite: false,
			side: 2,
			roughness: .46,
			metalness: .03,
			envMapIntensity: .28,
			polygonOffset: true,
			polygonOffsetFactor: -3,
			polygonOffsetUnits: -3
		});
		fpMat.onBeforeCompile = (shader) => {
			shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vInstAlpha;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvInstAlpha = aAlpha;");
			shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vInstAlpha;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vInstAlpha;");
		};
		const fpMesh = new InstancedMesh(fpGeo, fpMat, fpCap);
		fpMesh.count = 0;
		fpMesh.receiveShadow = true;
		fpMesh.castShadow = false;
		fpMesh.frustumCulled = false;
		fpMesh.setColorAt(0, new Color(1, 1, 1)); // colour slots exist from the start: the first footprint doesn't rebuild the shader
		this.group.add(fpMesh);
		this.footprints = {
			mesh: fpMesh,
			n: fpCap,
			i: 0,
			filled: 0
		};
		for (let i = 0; i < MAX_EXPANDING_POOLS; i++) this.poolSlots.push({
			active: false,
			x: 0,
			y: .012,
			z: 0,
			rot: 0,
			t: 0,
			dur: 2.2,
			target: 1.5
		});
	}
	_createPool(map, capacity, wet, roughnessOverride, metalnessOverride, envMapIntensityOverride) {
		const mesh = new InstancedMesh(new PlaneGeometry(1, 1), new VertexLitMaterial({
			map,
			transparent: true,
			depthWrite: false,
			roughness: roughnessOverride ?? (wet ? .56 : .92),
			metalness: metalnessOverride ?? (wet ? .02 : .02),
			envMapIntensity: envMapIntensityOverride ?? (wet ? .25 : .15),
			polygonOffset: true,
			polygonOffsetFactor: -2,
			polygonOffsetUnits: -2
		}), capacity);
		mesh.count = 0;
		mesh.receiveShadow = true;
		mesh.castShadow = false;
		mesh.frustumCulled = false;
		// colour slots exist from the start, so the first splat/bullet hole doesn't rebuild the shader mid-fight
		mesh.setColorAt(0, new Color(1, 1, 1));
		this.group.add(mesh);
		return {
			mesh,
			n: capacity,
			i: 0,
			filled: 0
		};
	}
	_put(pool, x, y, z, ry, rx, rz, scale, color, tiltQ) {
		const d = this.dummy;
		d.position.set(x, y, z);
		d.rotation.set(rx, ry, rz, "YXZ");
		if (tiltQ) d.quaternion.premultiply(tiltQ);
		d.scale.setScalar(scale);
		d.updateMatrix();
		pool.mesh.setMatrixAt(pool.i, d.matrix);
		pool.mesh.setColorAt(pool.i, color);
		pool.i = (pool.i + 1) % pool.n;
		pool.filled = Math.min(pool.n, pool.filled + 1);
		pool.mesh.count = pool.filled;
		pool.mesh.instanceMatrix.needsUpdate = true;
		if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
	}
	/** Real surface height (ground, ramps, catwalks, obstacle tops) near a reference height. */
	surfaceY(x, z, refY) {
		return refY == null ? this.level.floorAt(x, z) : this.level.floorAtForY(x, z, refY + .2, .6);
	}
	/** Tilt that lays a flat decal onto a sloped surface; also returns a lift so no corner sinks into the slope. */
	slopeTilt(x, z, fy, size) {
		const d = .35;
		const gx = (this.surfaceY(x + d, z, fy) - this.surfaceY(x - d, z, fy)) / (2 * d);
		const gz = (this.surfaceY(x, z + d, fy) - this.surfaceY(x, z - d, fy)) / (2 * d);
		const g = Math.hypot(gx, gz);
		if (g < .02 || g > 1.6) return { q: null, lift: 0, gx: 0, gz: 0 };
		this._tn = this._tn || new Vector3();
		this._up = this._up || new Vector3(0, 1, 0);
		this._tn.set(-gx, 1, -gz).normalize();
		return { q: new Quaternion().setFromUnitVectors(this._up, this._tn), lift: 0, gx, gz };
	}
	/**
	 * Largest splat size (<= size) whose whole footprint lies on the surface: checks 8 points around the rim,
	 * so a splat never sticks out over a platform edge, a step, a pit or into a wall (no blood hanging in the air).
	 * Returns 0 when not even a small splat fits.
	 */
	_fitFloor(x, z, fy, size, gx = 0, gz = 0) {
		const L = this.level;
		for (const k of [1, .72, .5, .34]) {
			const r = size * k * 1.65 * .5 * .82;
			let ok = true;
			for (let a = 0; a < 8 && ok; a++) {
				const dx = Math.cos(a * Math.PI / 4) * r, dz = Math.sin(a * Math.PI / 4) * r;
				const px = x + dx, pz = z + dz;
				if (L.isSolidAt(px, pz) || L.isPitAt(px, pz)) ok = false;
				else if (Math.abs(this.surfaceY(px, pz, fy) - (fy + gx * dx + gz * dz)) > .14) ok = false;
			}
			if (ok) return size * k;
		}
		return 0;
	}
	floor(x, z, size, y) {
		if (this.level.isPitAt(x, z)) return;
		const fy = this.surfaceY(x, z, y);
		if (y != null && Math.abs(fy - y) > 1.6) return;
		const t = this.slopeTilt(x, z, fy, size);
		size = this._fitFloor(x, z, fy, size, t.gx, t.gz);
		if (!size) return;
		const pool = this.sets[this.nextVariant++ % this.sets.length];
		this._put(pool, x, fy + .016 + this.nextVariant % 9 * 5e-4, z, 0, -Math.PI / 2, Math.random() * 6.28, size * 1.65, this.col.setRGB(1, .95, .95), t.q);
	}
	/** Height range of the surface a wall splat sits on: castle wall up to its top, a cover block, or a catwalk side. */
	_wallSpan(x, z, nx, nz) {
		const L = this.level;
		const bx = x - nx * .12, bz = z - nz * .12;
		for (const ob of L.obstacles) if (bx >= ob.x0 - .05 && bx <= ob.x1 + .05 && bz >= ob.z0 - .05 && bz <= ob.z1 + .05) return [ob.minY ?? L.floorAt(x + nx * .3, z + nz * .3), ob.maxY];
		for (const cw of L.catwalks) {
			const top = L.catwalkTopAt(cw, bx, bz, .05);
			if (top !== null) return [top - cw.thickness, top];
		}
		const ox = x + nx * .3, oz = z + nz * .3;
		const cx = Math.floor(ox / L.cell), cz = Math.floor(oz / L.cell);
		return [L.floorAt(ox, oz), L.inTowerArea && L.inTowerArea(ox, oz) ? 200 : L.wallTopAt(cx, cz)];
	}
	/** Forest clearings have no walls any more (trees stand behind the edge), so no wall marks there. */
	_forestEdge(x, z, nx, nz) {
		const L = this.level, cs = L.cell;
		const fx = Math.floor((x + nx * .3) / cs), fz = Math.floor((z + nz * .3) / cs);
		return L.inBounds(fx, fz) && !L.isSolid(fx, fz) && L.theme[L.idx(fx, fz)] === "forest" && L.isSolidAt(x - nx * .3, z - nz * .3);
	}
	/** Where the wall really is behind a splat: slide the point straight back (against the wall's normal) onto the
	* wall face (castle/tower wall, or a cover block). Returns the snapped point, or null when there is no wall face
	* within reach (then the splat would hang in the air, so it is not drawn). */
	_snapToWall(x, z, nx, nz) {
		const L = this.level;
		const back = .45, reach = 1.1;
		const ox = x + nx * back, oz = z + nz * back;
		const hit = L.castGrid(ox, oz, -nx, -nz, reach);
		let best = hit ? hit.t : Infinity;
		for (const ob of L.obstacles) {
			// ray against the block's box (2D slab test)
			let t0 = 0, t1 = reach;
			const ax = [[ox, -nx, ob.x0, ob.x1], [oz, -nz, ob.z0, ob.z1]];
			let ok = true;
			for (const [o, d, lo, hi] of ax) {
				if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { ok = false; break; } continue; }
				let a = (lo - o) / d, b = (hi - o) / d;
				if (a > b) [a, b] = [b, a];
				t0 = Math.max(t0, a); t1 = Math.min(t1, b);
				if (t0 > t1) { ok = false; break; }
			}
			if (ok && t0 < best) best = t0;
		}
		if (!isFinite(best) || best > reach) return null;
		return { x: ox - nx * best, z: oz - nz * best };
	}
	wall(x, y, z, nx, nz, size) {
		if (this._forestEdge(x, z, nx, nz)) return;
		// every wall splat sits flat ON a real wall face (blood drops and gibs report where they were, which can be
		// up to ~30 cm in front of the wall)
		const nl = Math.hypot(nx, nz);
		if (nl < 1e-3) return;
		nx /= nl; nz /= nl;
		const snap = this._snapToWall(x, z, nx, nz);
		if (!snap) return;
		// cloud areas draw no walls at all: nothing to stick to there
		const rg = this.level.regionAt(snap.x + nx * .3, snap.z + nz * .3);
		if (rg && rg.cloudy) return;
		x = snap.x; z = snap.z;
		// keep the splat inside the real height of what it is stuck to (never above a wall top or a cover block)
		const [lo, hi] = this._wallSpan(x, z, nx, nz);
		const room = hi - lo;
		if (room < .25) return;
		size = Math.min(size, room / (1.65 * .82));
		const h = size * 1.65 * .5 * .82;
		y = Math.max(lo + h, Math.min(hi - h, y));
		const pool = this.wallSets[this.nextWallVariant++ % this.wallSets.length];
		const slightTilt = (Math.random() - .5) * .24;
		this._put(pool, x + nx * .018, y, z + nz * .018, Math.atan2(nx, nz), 0, slightTilt, size * 1.65, this.col.setRGB(1, .95, .95));
	}
	pool(x, z, targetSize = 1.9, refY) {
		if (this.level.isPitAt(x, z)) return;
		const fy = this.surfaceY(x, z, refY);
		targetSize = this._fitFloor(x, z, fy, targetSize);
		if (!targetSize) return;
		const idx = this.pools.i;
		const slot = this.poolSlots[idx];
		slot.tilt = this.slopeTilt(x, z, fy, targetSize).q;
		slot.active = true;
		slot.x = x;
		slot.y = fy + .013 + idx % 7 * 4e-4;
		slot.z = z;
		slot.rot = Math.random() * 6.28;
		slot.t = 0;
		slot.dur = 1.9 + Math.random() * .9;
		slot.target = targetSize;
		const d = this.dummy;
		d.position.set(slot.x, slot.y, slot.z);
		d.rotation.set(-Math.PI / 2, 0, slot.rot, "YXZ");
		if (slot.tilt) d.quaternion.premultiply(slot.tilt);
		d.scale.setScalar(.24);
		d.updateMatrix();
		this.pools.mesh.setMatrixAt(idx, d.matrix);
		this.pools.mesh.setColorAt(idx, this.col.setRGB(.98, .92, .92));
		this.pools.i = (this.pools.i + 1) % this.pools.n;
		this.pools.filled = Math.min(this.pools.n, this.pools.filled + 1);
		this.pools.mesh.count = this.pools.filled;
		this.pools.mesh.instanceMatrix.needsUpdate = true;
		if (this.pools.mesh.instanceColor) this.pools.mesh.instanceColor.needsUpdate = true;
	}
	update(dt) {
		let dirty = false;
		const d = this.dummy;
		for (let i = 0; i < this.pools.filled; i++) {
			const slot = this.poolSlots[i];
			if (!slot.active) continue;
			slot.t += dt;
			const p = Math.min(1, slot.t / slot.dur);
			const eased = 1 - Math.pow(1 - p, 3);
			const s = .24 + (slot.target - .24) * eased;
			d.position.set(slot.x, slot.y, slot.z);
			d.rotation.set(-Math.PI / 2, 0, slot.rot, "YXZ");
			if (slot.tilt) d.quaternion.premultiply(slot.tilt);
			d.scale.setScalar(s);
			d.updateMatrix();
			this.pools.mesh.setMatrixAt(i, d.matrix);
			dirty = true;
			if (p >= 1) slot.active = false;
		}
		if (dirty) this.pools.mesh.instanceMatrix.needsUpdate = true;
	}
	footprint(x, y, z, yaw, side, alpha) {
		if (this.level.isPitAt(x, z)) return;
		const fy = this.level.floorAtForY(x, z, y, .6);
		const pool = this.footprints;
		const idx = pool.i;
		const d = this.dummy;
		d.position.set(x, fy + .019 + idx % 11 * 35e-5, z);
		d.rotation.set(-Math.PI / 2, yaw, 0, "YXZ");
		d.scale.set(side * .26, .48, 1);
		d.updateMatrix();
		pool.mesh.setMatrixAt(idx, d.matrix);
		pool.mesh.setColorAt(idx, this.col.setRGB(1, .94, .94));
		this.footprintAlphas[idx] = Math.max(.14, Math.min(.96, alpha));
		this.footprintAlphaAttr.needsUpdate = true;
		pool.i = (pool.i + 1) % pool.n;
		pool.filled = Math.min(pool.n, pool.filled + 1);
		pool.mesh.count = pool.filled;
		pool.mesh.instanceMatrix.needsUpdate = true;
		if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
	}
	disturbPoolsNear(x, z, dirX, dirZ, strength) {
		let dirty = false;
		const d = this.dummy;
		for (let i = 0; i < this.pools.filled; i++) {
			const slot = this.poolSlots[i];
			if (Math.hypot(slot.x - x, slot.z - z) > 2.2) continue;
			const push = .08 * strength;
			slot.x += dirX * push;
			slot.z += dirZ * push;
			slot.target = Math.min(3.5, slot.target + .16 * strength);
			slot.active = true;
			slot.t = Math.min(slot.t, slot.dur * .72);
			const p = Math.min(1, slot.t / slot.dur);
			const s = .24 + (slot.target - .24) * (1 - Math.pow(1 - p, 3));
			d.position.set(slot.x, slot.y, slot.z);
			d.rotation.set(-Math.PI / 2, 0, slot.rot, "YXZ");
			if (slot.tilt) d.quaternion.premultiply(slot.tilt);
			d.scale.setScalar(s);
			d.updateMatrix();
			this.pools.mesh.setMatrixAt(i, d.matrix);
			dirty = true;
		}
		if (dirty) this.pools.mesh.instanceMatrix.needsUpdate = true;
	}
	hole(x, y, z, nx, ny, nz, size) {
		if (Math.abs(ny) <= .5 && this._forestEdge(x, z, nx, nz)) return;
		const col = this.col.setRGB(1, 1, 1);
		const eps = .014;
		if (Math.abs(ny) > .5) this._put(this.holes, x, y + Math.sign(ny) * eps, z, 0, -Math.sign(ny) * Math.PI / 2, Math.random() * 6, size, col);
		else this._put(this.holes, x + nx * eps, y, z + nz * eps, Math.atan2(nx, nz), 0, 0, size, col);
	}
	clear() {
		for (const p of [
			...this.sets,
			...this.wallSets,
			this.pools,
			this.footprints,
			this.holes
		]) {
			p.i = 0;
			p.filled = 0;
			p.mesh.count = 0;
		}
		for (const slot of this.poolSlots) slot.active = false;
	}
};
var PROP_MATS = null;
function buildPropMesh(kind) {
	if (!PROP_MATS) PROP_MATS = {
		wood: new VertexLitMaterial({ color: 8016432 }),
		plank: new VertexLitMaterial({ color: 6240542 }),
		band: new VertexLitMaterial({ color: 3029290 })
	};
	const g = new Group();
	const addPart = (m) => {
		m.castShadow = true;
		m.receiveShadow = true;
		g.add(m);
		return m;
	};
	if (kind === "barrel") {
		addPart(new Mesh(new CylinderGeometry(.3, .27, .85, 12), PROP_MATS.wood));
		for (const y of [-.28, .28]) {
			const band = addPart(new Mesh(new CylinderGeometry(.315, .315, .06, 12), PROP_MATS.band));
			band.position.y = y;
		}
		return g;
	}
	addPart(new Mesh(new BoxGeometry(.6, .6, .6), PROP_MATS.wood));
	for (const y of [-.24, .24]) {
		const slat = addPart(new Mesh(new BoxGeometry(.64, .08, .64), PROP_MATS.plank));
		slat.position.y = y;
	}
	addPart(new Mesh(new BoxGeometry(.04, .618, .622), PROP_MATS.band));
	addPart(new Mesh(new BoxGeometry(.622, .626, .04), PROP_MATS.band));
	return g;
}
/** Loose crates / barrels lying around (and the one an enemy is holding over its head or being harpooned). */
var PropView = class {
	constructor() {
		this.group = new Group();
		this.meshes = new Map();
		this.debris = [];
		this.debrisGeos = null;
	}
	add(p) {
		const m = buildPropMesh(p.kind);
		m.userData.kind = p.kind;
		this.group.add(m);
		this.meshes.set(p.id, m);
	}
	remove(id) {
		const m = this.meshes.get(id);
		if (m) {
			m.removeFromParent();
			this.meshes.delete(id);
		}
	}
	smash({ x, y, z, kind = "crate", dir = null }) {
		if (!PROP_MATS) buildPropMesh(kind);
		if (!this.debrisGeos) {
			this.debrisGeos = {
				plank: new BoxGeometry(.44, .06, .13),
				stave: new BoxGeometry(.1, .46, .06),
				band: new BoxGeometry(.36, .05, .04)
			};
		}
		const bx = dir ? dir.x : 0;
		const by = dir ? Math.max(.2, dir.y) : .45;
		const bz = dir ? dir.z : 0;
		const count = 10;
		for (let i = 0; i < count; i++) {
			const isBand = i >= count - 2;
			const geo = isBand ? this.debrisGeos.band : (kind === "barrel" ? this.debrisGeos.stave : this.debrisGeos.plank);
			const mat = isBand ? PROP_MATS.band : (i % 2 === 0 ? PROP_MATS.wood : PROP_MATS.plank);
			const mesh = new Mesh(geo, mat);
			const ang = (i / count) * Math.PI * 2 + (Math.random() - .5) * .6;
			const spd = 2.6 + Math.random() * 4.2;
			mesh.position.set(x + (Math.random() - .5) * .35, y + (Math.random() - .5) * .3, z + (Math.random() - .5) * .35);
			mesh.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
			const sc = .75 + Math.random() * .55;
			mesh.scale.setScalar(sc);
			this.group.add(mesh);
			this.debris.push({
				mesh,
				vx: Math.cos(ang) * spd + bx * 3.5,
				vy: 2.2 + Math.random() * 3.4 + by * 2.5,
				vz: Math.sin(ang) * spd + bz * 3.5,
				rx: (Math.random() - .5) * 14,
				ry: (Math.random() - .5) * 14,
				rz: (Math.random() - .5) * 14,
				life: 0,
				maxLife: 1.0 + Math.random() * .5,
				baseScale: sc
			});
		}
		// cap total flying shards so rapid multi-breaks stay cheap
		while (this.debris.length > 90) {
			const old = this.debris.shift();
			old.mesh.removeFromParent();
		}
	}
	clear() {
		for (const m of this.meshes.values()) m.removeFromParent();
		this.meshes.clear();
		for (const d of this.debris) d.mesh.removeFromParent();
		this.debris.length = 0;
	}
	update(list, dt = 1 / 60, level = null) {
		for (const p of list) {
			const m = this.meshes.get(p.id);
			if (!m) continue;
			if (p.held) {
				const e = p.held;
				const sc = ENEMY_SCALE[e.type].scale;
				m.position.set(e.x - Math.sin(e.yaw) * .15, e.y + (e.leapY || 0) + 1.9 * sc + .45, e.z - Math.cos(e.yaw) * .15);
				m.rotation.set(0, e.yaw, 0);
				m.scale.setScalar(1);
			} else if (p.harpooned) {
				m.position.set(p.x, p.y + (p.kind === "barrel" ? .425 : .3), p.z);
				m.rotation.set(p.tilt || 0, p.rot, (p.tilt || 0) * .6);
				m.scale.setScalar(.92);
			} else {
				const jolt = p.hitFlash > 0 ? Math.sin(p.hitFlash * 60) * .05 : 0;
				m.position.set(p.x + jolt, p.y + (p.kind === "barrel" ? .425 : .3), p.z - jolt);
				m.rotation.set(jolt * 1.4, p.rot, -jolt * 1.4);
				m.scale.setScalar(p.hitFlash > 0 ? 1 + p.hitFlash * .35 : 1);
			}
		}
		for (let i = this.debris.length - 1; i >= 0; i--) {
			const d = this.debris[i];
			d.life += dt;
			if (d.life >= d.maxLife) {
				d.mesh.removeFromParent();
				this.debris.splice(i, 1);
				continue;
			}
			d.vy -= 18 * dt;
			d.mesh.position.x += d.vx * dt;
			d.mesh.position.y += d.vy * dt;
			d.mesh.position.z += d.vz * dt;
			if (level) {
				const fy = level.floorAtForY(d.mesh.position.x, d.mesh.position.z, d.mesh.position.y + .2, .6) + .05;
				if (d.mesh.position.y < fy) {
					d.mesh.position.y = fy;
					d.vy = Math.abs(d.vy) * .35;
					d.vx *= .62;
					d.vz *= .62;
					d.rx *= .6;
					d.ry *= .6;
					d.rz *= .6;
				}
			}
			d.mesh.rotation.x += d.rx * dt;
			d.mesh.rotation.y += d.ry * dt;
			d.mesh.rotation.z += d.rz * dt;
			const fade = Math.max(0, 1 - Math.max(0, d.life - d.maxLife * .65) / (d.maxLife * .35));
			d.mesh.scale.setScalar(d.baseScale * fade);
		}
	}
};
// Projectiles: real-looking fireballs, blood globs and crossbow bolts, each with a trail.
var TRAIL_LEN = { fireorb: 12, gob: 7, bolt: 6, arrow: 6, stalactite: 8 };
var ProjectileView = class {
	constructor() {
		this.group = new Group();
		this.meshes = /* @__PURE__ */ new Map();
		const add2 = { blending: 2, depthWrite: false, fog: false, transparent: true };
		const glowTex = getTextures().glow;
		// --- fireball ---
		this.fireCoreGeo = new SphereGeometry(.1, 10, 8);
		this.fireCoreMat = new MeshBasicMaterial({ color: new Color(1, .97, .75) });
		this.fireShellGeo = new SphereGeometry(.17, 12, 9);
		this.fireShellMat = new MeshBasicMaterial({ color: new Color(1, .45, .08), transparent: true, opacity: .8, blending: 2, depthWrite: false });
		this.fireOuterMat = new MeshBasicMaterial({ color: new Color(.9, .16, .03), transparent: true, opacity: .55, blending: 2, depthWrite: false });
		this.flameGeo = new ConeGeometry(.075, .42, 6);
		this.flameGeo.translate(0, .21, 0);
		this.flameGeo.rotateX(-Math.PI / 2); // tip points backwards (-z), away from the direction of travel
		this.flameMat = new MeshBasicMaterial({ color: new Color(1, .55, .1).multiplyScalar(1.8), transparent: true, opacity: .75, blending: 2, depthWrite: false });
		this.fireGlowMat = new SpriteMaterial({ map: glowTex, color: new Color(1, .42, .1), ...add2 });
		this.fireHotGlowMat = new SpriteMaterial({ map: glowTex, color: new Color(1, .85, .45).multiplyScalar(1.6), ...add2 });
		// --- blood glob ---
		this.gobGeo = new SphereGeometry(.15, 10, 8);
		this.gobMat = new MeshBasicMaterial({ color: new Color(.42, .02, .03) });
		this.gobShineGeo = new SphereGeometry(.04, 6, 5);
		this.gobShineMat = new MeshBasicMaterial({ color: new Color(1, .55, .5) });
		this.dropGeo = new SphereGeometry(.05, 6, 5);
		this.gobGlowMat = new SpriteMaterial({ map: glowTex, color: new Color(.7, .04, .05), ...add2, opacity: .55 });
		// --- crossbow bolt ---
		this.shaftGeo = new CylinderGeometry(.014, .014, .56, 6);
		this.shaftGeo.rotateX(Math.PI / 2);
		this.shaftMat = new MeshBasicMaterial({ color: new Color(.45, .3, .16) });
		this.headGeo = new ConeGeometry(.035, .12, 4);
		this.headGeo.rotateX(Math.PI / 2);
		this.headMat = new MeshBasicMaterial({ color: new Color(.62, .64, .7) });
		this.vaneGeo = new BoxGeometry(.004, .055, .13);
		this.vaneMat = new MeshBasicMaterial({ color: new Color(.7, .1, .08) });
		this.arrowShaftMat = new MeshBasicMaterial({ color: new Color(.16, .1, .08) });
		this.arrowHeadMat = new MeshBasicMaterial({ color: new Color(.85, .8, .68) });
		this.arrowVaneMat = new MeshBasicMaterial({ color: new Color(.06, .05, .06) });
		this.boltGlowMat = new SpriteMaterial({ map: glowTex, color: new Color(.9, .75, .5), ...add2, opacity: .35 });
		// --- leftover stone shard ---
		this.shardGeo = new ConeGeometry(.1, .48, 5);
		this.shardGeo.rotateX(Math.PI / 2);
		this.shardMat = new MeshBasicMaterial({ color: new Color(.42, .45, .52) });
		this.trailTex = glowTex;
	}
	_trail(g, kind) {
		const n = TRAIL_LEN[kind] || 0;
		const sprites = [];
		for (let i = 0; i < n; i++) {
			const k = i / n;
			let col, blending = 2;
			if (kind === "fireorb") col = new Color(1, .75 - .6 * k, .3 - .28 * k);
			else if (kind === "gob") { col = new Color(.35, .01, .02); blending = 1; }
			else col = new Color(.8, .72, .6);
			const mat = new SpriteMaterial({ map: this.trailTex, color: col, blending, depthWrite: false, fog: false, transparent: true, opacity: 0 });
			const s = new Sprite(mat);
			s.visible = false;
			this.group.add(s);
			sprites.push(s);
		}
		g.userData.trail = { sprites, hist: [], kind };
	}
	add(p) {
		const g = new Group();
		if (p.kind === "crate" || p.kind === "barrel") {
			g.add(buildPropMesh(p.kind));
			g.userData.tumble = true;
		} else if (p.kind === "stalactite") {
			const len = p.stalLen || 2.8;
			const r = p.stalR || .48;
			const spike = new Mesh(stalactiteGeometry(), stalactiteMaterial());
			spike.scale.set(r, len, r);
			spike.rotation.x = -Math.PI / 2;
			spike.position.z = -len * .45;
			g.add(spike);
			this._trail(g, "stalactite");
		} else if (p.kind === "fireorb") {
			const outer = new Mesh(this.fireShellGeo, this.fireOuterMat);
			outer.scale.setScalar(1.35);
			g.add(new Mesh(this.fireCoreGeo, this.fireCoreMat), new Mesh(this.fireShellGeo, this.fireShellMat), outer);
			const flames = [];
			for (let i = 0; i < 7; i++) {
				const f = new Mesh(this.flameGeo, this.flameMat);
				const a = i / 7 * Math.PI * 2;
				f.position.set(Math.cos(a) * .09, Math.sin(a) * .09, -.04);
				f.rotation.set(Math.sin(a) * .5, -Math.cos(a) * .5, 0);
				g.add(f);
				flames.push(f);
			}
			const glow = new Sprite(this.fireGlowMat);
			glow.scale.set(1.5, 1.5, 1);
			const hot = new Sprite(this.fireHotGlowMat);
			hot.scale.set(.6, .6, 1);
			g.add(glow, hot);
			g.userData.fire = { flames, glow, seed: p.id * 1.7 };
			this._trail(g, "fireorb");
		} else if (p.kind === "gob") {
			const blob = new Mesh(this.gobGeo, this.gobMat);
			const shine = new Mesh(this.gobShineGeo, this.gobShineMat);
			shine.position.set(-.05, .07, .06);
			blob.add(shine);
			g.add(blob);
			for (let i = 0; i < 3; i++) {
				const d = new Mesh(this.dropGeo, this.gobMat);
				d.position.set((i - 1) * .1, -.06 + (i % 2) * .1, -.16 - i * .05);
				d.scale.setScalar(.6 + i * .2);
				g.add(d);
			}
			const glow = new Sprite(this.gobGlowMat);
			glow.scale.set(.7, .7, 1);
			g.add(glow);
			g.userData.gob = { blob, seed: p.id * 2.3 };
			this._trail(g, "gob");
		} else if (p.kind === "shard") {
			g.add(new Mesh(this.shardGeo, this.shardMat));
		} else if (p.kind === "arrow") {
			// demon arrow: long dark shaft, barbed bone head, black fletching
			const shaft = new Mesh(this.shaftGeo, this.arrowShaftMat);
			shaft.scale.set(1, 1, 1.45);
			g.add(shaft);
			const head = new Mesh(this.headGeo, this.arrowHeadMat);
			head.position.z = .46;
			head.scale.set(1.1, 1.1, 1.3);
			g.add(head);
			for (let i = 0; i < 3; i++) {
				const v = new Mesh(this.vaneGeo, this.arrowVaneMat);
				const a = i / 3 * Math.PI * 2;
				v.position.set(Math.cos(a) * .03, Math.sin(a) * .03, -.33);
				v.rotation.z = a + Math.PI / 2;
				v.scale.set(1, 1.2, 1.3);
				g.add(v);
			}
			this._trail(g, "arrow");
		} else {
			// crossbow bolt: wooden shaft, iron head in front (+z), red fletching at the back
			g.add(new Mesh(this.shaftGeo, this.shaftMat));
			const head = new Mesh(this.headGeo, this.headMat);
			head.position.z = .33;
			g.add(head);
			for (let i = 0; i < 3; i++) {
				const v = new Mesh(this.vaneGeo, this.vaneMat);
				const a = i / 3 * Math.PI * 2;
				v.position.set(Math.cos(a) * .03, Math.sin(a) * .03, -.21);
				v.rotation.z = a + Math.PI / 2;
				g.add(v);
			}
			const s = new Sprite(this.boltGlowMat);
			s.scale.set(.3, .3, 1);
			s.position.z = .3;
			g.add(s);
			this._trail(g, "bolt");
		}
		this.group.add(g);
		this.meshes.set(p.id, g);
	}
	remove(id) {
		const g = this.meshes.get(id);
		if (g) {
			g.removeFromParent();
			const tr = g.userData.trail;
			if (tr) for (const s of tr.sprites) {
				s.removeFromParent();
				s.material.dispose();
			}
			this.meshes.delete(id);
		}
	}
	update(list) {
		for (const p of list) {
			const g = this.meshes.get(p.id);
			if (!g) continue;
			g.position.set(p.x, p.y, p.z);
			if (g.userData.tumble) g.rotation.set(p.life * 7, p.life * 5, p.life * 3);
			else g.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
			const t = p.life;
			const fire = g.userData.fire;
			if (fire) {
				// flickering flame tongues and a pulsing glow
				fire.flames.forEach((f, i) => {
					const k = .75 + .45 * Math.abs(Math.sin(t * 23 + i * 1.9 + fire.seed));
					f.scale.set(1, 1, k);
				});
				const pulse = 1.4 + .25 * Math.sin(t * 31 + fire.seed);
				fire.glow.scale.set(pulse, pulse, 1);
				g.rotateZ(t * 9);
			}
			const gob = g.userData.gob;
			if (gob) {
				const w = Math.sin(t * 18 + gob.seed) * .12;
				gob.blob.scale.set(1 + w, 1 - w, 1 + w * .5);
			}
			const tr = g.userData.trail;
			if (tr) {
				tr.hist.unshift([p.x, p.y, p.z]);
				if (tr.hist.length > tr.sprites.length + 1) tr.hist.length = tr.sprites.length + 1;
				tr.sprites.forEach((s, i) => {
					const h = tr.hist[i + 1];
					if (!h) {
						s.visible = false;
						return;
					}
					const k = 1 - i / tr.sprites.length;
					s.visible = true;
					s.position.set(h[0], h[1] - (tr.kind === "gob" ? i * .015 : tr.kind === "fireorb" ? -i * .01 : 0), h[2]);
					const size = tr.kind === "fireorb" ? .25 + .7 * k : tr.kind === "gob" ? .08 + .16 * k : .05 + .1 * k;
					s.scale.set(size, size, 1);
					s.material.opacity = (tr.kind === "fireorb" ? .85 : tr.kind === "gob" ? .8 : .3) * k;
				});
			}
		}
	}
	clear() {
		for (const id of [...this.meshes.keys()]) this.remove(id);
	}
};
// Shockwaves. The juggernaut's ground slam ("green") bursts up as a ring of bright green spikes.
var SPIKE_COUNT = 40;
var ShockwaveView = class {
	constructor() {
		this.group = new Group();
		this.meshes = /* @__PURE__ */ new Map();
		this.ringGeo = new RingGeometry(.84, 1, 40);
		this.ringGeo.rotateX(-Math.PI / 2);
		this.torusGeo = new TorusGeometry(.95, .08, 8, 40);
		this.torusGeo.rotateX(Math.PI / 2);
		this.spikeGeo = new ConeGeometry(.16, 1, 5);
		this.spikeGeo.translate(0, .5, 0);
		this.spikeMat = new MeshBasicMaterial({ color: new Color(.05, .85, .04) });
		this.spikeTipMat = new MeshBasicMaterial({ color: new Color(.25, 1, .1) });
		this.spikeGlowMat = new SpriteMaterial({ map: getTextures().glow, color: new Color(.1, .9, .05), blending: 2, depthWrite: false, fog: false, transparent: true });
	}
	_addSpikes(sw) {
		const root = new Group();
		root.position.set(sw.x, sw.y, sw.z);
		const spikes = [];
		for (let ring = 0; ring < 2; ring++) {
			for (let i = 0; i < SPIKE_COUNT; i++) {
				const a = (i + ring * .5) / SPIKE_COUNT * Math.PI * 2;
				const m = new Mesh(this.spikeGeo, (i + ring) % 4 === 0 ? this.spikeTipMat : this.spikeMat);
				// random-looking but fixed lean and height per spike
				const j = Math.sin(i * 12.9898 + ring * 78.233 + sw.id) * 43758.5453;
				const r01 = j - Math.floor(j);
				m.userData = { a, ring, hMul: .35 + r01 * r01 * 1.4, lean: (r01 - .5) * .9 };
				m.visible = false;
				root.add(m);
				spikes.push(m);
			}
		}
		const flash = new Sprite(this.spikeGlowMat);
		flash.scale.set(5, 5, 1);
		flash.position.y = .5;
		root.add(flash);
		const glowMat = new MeshBasicMaterial({ color: new Color(.05, .8, .05), transparent: true, opacity: .45, blending: 2, depthWrite: false, side: 2 });
		const glowRing = new Mesh(this.ringGeo, glowMat);
		glowRing.position.y = .06;
		root.add(glowRing);
		this.group.add(root);
		this.meshes.set(sw.id, { root, spikes, flash, glowRing, glowMat, spikesKind: true });
	}
	add(sw) {
		if (sw.color === "green") return this._addSpikes(sw);
		const col = sw.color === "amber" ? new Color(1, .62, .14) : new Color(1, .16, .24);
		const mat = new MeshBasicMaterial({ color: col, transparent: true, opacity: .9, blending: 2, depthWrite: false, side: 2 });
		const outerMat = new MeshBasicMaterial({ color: col, transparent: true, opacity: .55, blending: 2, depthWrite: false, side: 2 });
		const ring = new Mesh(this.torusGeo, mat);
		const outer = new Mesh(this.ringGeo, outerMat);
		ring.position.set(sw.x, sw.y + .16, sw.z);
		outer.position.set(sw.x, sw.y + .08, sw.z);
		this.group.add(ring, outer);
		this.meshes.set(sw.id, { ring, outer, mat, outerMat });
	}
	remove(id) {
		const entry = this.meshes.get(id);
		if (!entry) return;
		if (entry.spikesKind) {
			entry.root.removeFromParent();
			entry.glowMat.dispose();
		} else {
			entry.ring.removeFromParent();
			entry.outer.removeFromParent();
			entry.mat.dispose();
			entry.outerMat.dispose();
		}
		this.meshes.delete(id);
	}
	update(list) {
		for (const sw of list) {
			const entry = this.meshes.get(sw.id);
			if (!entry) continue;
			const r = Math.max(.25, sw.radius);
			const fade = Math.max(0, 1 - sw.radius / sw.maxRadius);
			if (entry.spikesKind) {
				// outer ring = spikes bursting up at the wave front; inner ring = spikes sinking back behind it
				for (const m of entry.spikes) {
					const d = m.userData;
					const rr = d.ring === 0 ? r : Math.max(.2, r - 1.1);
					const h = (d.ring === 0 ? 1.5 : .8) * d.hMul * (.35 + .65 * fade);
					m.visible = h > .05;
					m.position.set(Math.cos(d.a) * rr, 0, Math.sin(d.a) * rr);
					m.scale.set(1 + r * .03, h, 1 + r * .03);
					m.rotation.set(Math.sin(d.a) * d.lean, 0, -Math.cos(d.a) * d.lean);
				}
				const fl = 5 * fade * fade;
				entry.flash.scale.set(fl, fl, 1);
				entry.flash.visible = fl > .1;
				entry.glowRing.scale.set(r, 1, r);
				entry.glowMat.opacity = .2 + .5 * fade;
				continue;
			}
			entry.ring.scale.set(r, 1 + fade * .4, r);
			entry.outer.scale.set(r * 1.06, 1, r * 1.06);
			entry.mat.opacity = .25 + .72 * fade;
			entry.outerMat.opacity = .15 + .45 * fade;
		}
	}
	clear() {
		for (const id of [...this.meshes.keys()]) this.remove(id);
	}
};
var PickupView = class {
	constructor() {
		this.group = new Group();
		this.items = /* @__PURE__ */ new Map();
		this.glowTex = getTextures().glow;
	}
	_glow(color, size, opacity = .8) {
		const s = new Sprite(new SpriteMaterial({
			map: this.glowTex,
			color,
			blending: 2,
			depthWrite: false,
			fog: false,
			transparent: true,
			opacity
		}));
		s.scale.set(size, size, 1);
		return s;
	}
	add(item) {
		const g = new Group();
		const mat = (rgb, opts = {}) => GREYBOX_MODE ? new VertexLitMaterial({
			color: new Color(rgb[0], rgb[1], rgb[2]),
			emissive: new Color(rgb[0], rgb[1], rgb[2]),
			emissiveIntensity: .3
		}) : new VertexLitMaterial({
			color: new Color(rgb[0], rgb[1], rgb[2]),
			metalness: opts.metalness ?? .2,
			roughness: opts.roughness ?? .4,
			emissive: new Color(rgb[0], rgb[1], rgb[2]),
			emissiveIntensity: opts.emissive ?? .25
		});
		const box = (w, h, d, rgb, x = 0, y = 0, z = 0, opts) => {
			const m = new Mesh(new BoxGeometry(w, h, d), mat(rgb, opts));
			m.position.set(x, y, z);
			m.castShadow = true;
			m.receiveShadow = true;
			g.add(m);
			return m;
		};
		if (item.kind === "health") {
			box(.2, .26, .2, [
				.78,
				.06,
				.08
			], 0, 0, 0, {
				roughness: .22,
				emissive: .35
			});
			box(.08, .08, .08, [
				.45,
				.3,
				.15
			], 0, .17, 0, {
				roughness: .8,
				emissive: .08
			});
			box(.12, .04, .215, [
				.95,
				.9,
				.85
			], 0, 0, 0, {
				roughness: .35,
				emissive: .45
			});
			box(.04, .12, .215, [
				.95,
				.9,
				.85
			], 0, 0, 0, {
				roughness: .35,
				emissive: .45
			});
			g.add(this._glow(new Color(1, .15, .1), 1.6, .6));
		} else if (item.kind === "shells") {
			for (const ox of [
				-.09,
				0,
				.09
			]) {
				const oz = ox === 0 ? .05 : -.03;
				box(.07, .2, .07, [
					.75,
					.08,
					.06
				], ox, 0, oz, {
					roughness: .45,
					emissive: .2
				});
				box(.075, .06, .075, [
					.88,
					.68,
					.24
				], ox, -.1, oz, {
					metalness: .85,
					roughness: .25,
					emissive: .28
				});
			}
			g.add(this._glow(new Color(1, .7, .2), 1.5, .55));
		} else if (item.level === 5 || item.y < -50) {
			// the skull key: a bone shaft with a grinning skull for a bow
			const bone = [.86, .8, .66], dark = [.12, .05, .04];
			const skull = new Mesh(new SphereGeometry(.2, 12, 10), mat(bone, { roughness: .6, emissive: .2 }));
			skull.scale.set(1, 1.05, 1.1);
			skull.position.y = .3;
			g.add(skull);
			box(.22, .09, .18, bone, 0, .14, .04, { roughness: .6, emissive: .2 });
			for (const sx of [-1, 1]) {
				const eye = new Mesh(new SphereGeometry(.05, 8, 6), mat(dark, { emissive: 0 }));
				eye.position.set(sx * .075, .32, .17);
				g.add(eye);
			}
			for (let k = -2; k <= 2; k++) box(.025, .04, .02, [.95, .92, .82], k * .04, .1, .13, { emissive: .2 });
			box(.06, .55, .06, bone, 0, -.2, 0, { roughness: .6, emissive: .2 });
			box(.16, .07, .06, bone, .08, -.42, 0, { emissive: .2 });
			box(.12, .07, .06, bone, .06, -.3, 0, { emissive: .2 });
			g.scale.setScalar(2.6);
			g.add(this._glow(new Color(1, .25, .1), 1.2, .8));
			const beacon = this._glow(new Color(1, .2, .05), 1, .35);
			beacon.scale.set(.35, 3, 1);
			beacon.position.y = 1.2;
			g.add(beacon);
		} else if (item.level === 4 || item.y > 50) {
			// the large golden key of Heaven: ornate bow, long shaft, big bit
			const goldOpts = { metalness: .95, roughness: .15, emissive: .12 };
			const G = [.98, .8, .32];
			const ring = new Mesh(new TorusGeometry(.13, .035, 8, 18), mat(G, goldOpts));
			ring.position.y = .28;
			g.add(ring);
			for (const a of [0, Math.PI / 2]) {
				const cr = new Mesh(new TorusGeometry(.06, .02, 6, 12), mat(G, goldOpts));
				cr.position.set(Math.cos(a) * .13, .28 + Math.sin(a) * .13, 0);
				g.add(cr);
			}
			box(.05, .5, .05, G, 0, -.06, 0, goldOpts);
			box(.16, .06, .05, G, .08, -.26, 0, goldOpts);
			box(.12, .06, .05, G, .06, -.15, 0, goldOpts);
			box(.07, .08, .05, G, .02, -.33, 0, goldOpts);
			g.scale.setScalar(6);  // big, so it is easy to spot from across the clouds
			g.add(this._glow(new Color(1, .88, .4), .7, .35));
			g.userData.lift = 1.9;   // float it higher: the bigger key would otherwise touch the floor
		} else {
			const goldOpts = {
				metalness: .92,
				roughness: .2,
				emissive: .42
			};
			const ring = new Mesh(new TorusGeometry(.11, .03, 6, 10), mat([
				.92,
				.76,
				.32
			], goldOpts));
			ring.position.y = .2;
			ring.castShadow = true;
			ring.receiveShadow = true;
			g.add(ring);
			box(.045, .4, .045, [
				.88,
				.72,
				.3
			], 0, -.02, 0, goldOpts);
			box(.12, .05, .045, [
				.88,
				.72,
				.3
			], .06, -.17, 0, goldOpts);
			box(.09, .05, .045, [
				.88,
				.72,
				.3
			], .05, -.08, 0, goldOpts);
			g.add(this._glow(new Color(1, .85, .3), 2.4, .8));
			const beacon = this._glow(new Color(1, .8, .25), 1, .35);
			beacon.scale.set(.9, 7, 1);
			beacon.position.y = 3;
			g.add(beacon);
		}
		const baseY = item.y + .65 + (g.userData.lift || 0);
		g.position.set(item.x, baseY, item.z);
		this.group.add(g);
		this.items.set(item.id, {
			g,
			base: baseY,
			seed: item.id
		});
	}
	take(id) {
		const entry = this.items.get(id);
		if (entry) {
			entry.g.removeFromParent();
			this.items.delete(id);
		}
	}
	update(time, px, pz, range) {
		for (const entry of this.items.values()) {
			const near = Math.hypot(entry.g.position.x - px, entry.g.position.z - pz) < range;
			entry.g.visible = near;
			if (!near) continue;
			entry.g.position.y = entry.base + Math.sin(time * 2 + entry.seed) * .08;
			entry.g.rotation.y = time * 1.4 + entry.seed;
		}
	}
	clear() {
		for (const entry of this.items.values()) entry.g.removeFromParent();
		this.items.clear();
	}
};
var GibView = class {
	constructor(field) {
		this.group = new Group();
		this.meshes = /* @__PURE__ */ new Map();
		this.light = [
			1,
			1,
			1
		];
		this.field = field;
	}
	add(body) {
		this.field.sample(body.x, .6, body.z, 0, 0, 0, this.light);
		const mesh = buildGibMesh(body, .55, this.light);
		mesh.userData.baseScale = mesh.scale.x || 1;
		this.group.add(mesh);
		this.meshes.set(body.id, mesh);
	}
	remove(id) {
		const g = this.meshes.get(id);
		if (g) {
			g.removeFromParent();
			this.meshes.delete(id);
		}
	}
	update(bodies) {
		for (const b of bodies) {
			const g = this.meshes.get(b.id);
			if (g) {
				g.position.set(b.x, b.y, b.z);
				g.rotation.set(b.rx, b.ry, b.rz);
				if (b.acidT !== undefined) {
					const melt = Math.min(1, b.acidT / .75);
					const base = g.userData.baseScale ?? 1;
					g.scale.setScalar(base * Math.max(.35, 1 - melt * .65));
					g.traverse((o) => {
						if (o.material && o.material.retroUniforms && o.material.retroUniforms.uLight) {
							o.material.retroUniforms.uLight.value.setRGB(.25, 1.55, .2);
						}
					});
				}
			}
		}
	}
	clear() {
		for (const g of this.meshes.values()) g.removeFromParent();
		this.meshes.clear();
	}
};

/** The neon blue broadsword (flat bright colours, so it looks the same in greybox and full mode). */
/**
* Steel longsword (left hand). Same layout as the old sword: grip toward +z, blade along -z, tip at z -.97,
* so every swing/pose lines up. Hand guard = two blackened horns curving forward toward the tip.
* mats: { steel, darkIron, leather, black } (lit materials); falls back to plain lit colours.
*/
function makeSteelSword(mats) {
	const g = new Group();
	const M = mats || {
		steel: new VertexLitMaterial({ color: 0xc4c8d0 }),
		darkIron: new VertexLitMaterial({ color: 0x3a3c42 }),
		leather: new VertexLitMaterial({ color: 0x4a2e1c }),
		black: new VertexLitMaterial({ color: 0x18181c })
	};
	const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
		const m = new Mesh(geo, mat);
		m.position.set(x, y, z);
		m.rotation.set(rx, ry, rz);
		g.add(m);
		return m;
	};
	// blade: diamond cross-section, slight taper, then a sharp point
	{
		const z0 = -.03, z1 = -.84, zt = -.97, w0 = .034, w1 = .026, t = .008;
		const ring = (z, w) => [[-w, 0, z], [0, t, z], [w, 0, z], [0, -t, z]];
		const RINGS = 14;
		const rings = [];
		for (let r = 0; r <= RINGS; r++) rings.push(ring(z0 + (z1 - z0) * r / RINGS, w0 + (w1 - w0) * r / RINGS));
		const A = rings[0], Bq = rings[RINGS], tip = [0, 0, zt];
		const pos = [];
		const tri = (a, b, c) => pos.push(...a, ...b, ...c);
		for (let r = 0; r < RINGS; r++) for (let i = 0; i < 4; i++) {
			const j = (i + 1) % 4, P0 = rings[r], P1 = rings[r + 1];
			tri(P0[i], P1[i], P1[j]);
			tri(P0[i], P1[j], P0[j]);
		}
		for (let i = 0; i < 4; i++) tri(Bq[i], tip, Bq[(i + 1) % 4]);
		tri(A[0], A[2], A[1]);
		tri(A[0], A[3], A[2]);
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
		const uv = new Float32Array(pos.length / 3 * 2);
		for (let i = 0; i < pos.length / 3; i++) {
			uv[i * 2] = pos[i * 3] * 6 + .5;
			uv[i * 2 + 1] = pos[i * 3 + 2] * 1.5;
		}
		geo.setAttribute("uv", new BufferAttribute(uv, 2));
		geo.computeVertexNormals();
		add(geo, M.blade || M.steel, 0, 0, 0);
		// fuller: a darker groove down both faces
		add(new BoxGeometry(.012, .0175, .56), M.darkIron, 0, 0, -.36);
	}
	// ricasso block just above the guard
	add(new BoxGeometry(.05, .02, .05), M.steel, 0, 0, -.045);
	// guard: a centre block with two horns sweeping out and curving forward toward the tip
	add(new BoxGeometry(.075, .04, .045), M.darkIron, 0, 0, -.012);
	add(new SphereGeometry(.022, 8, 6), M.darkIron, 0, 0, -.012);
	for (const s of [-1, 1]) {
		const pts = [[s * .028, 0, -.012], [s * .058, .003, -.018], [s * .084, .004, -.036], [s * .098, .003, -.064], [s * .1, 0, -.094], [s * .092, -.002, -.12]];
		for (let i = 0; i < pts.length - 1; i++) {
			const a = pts[i], b = pts[i + 1];
			const ra = .014 * (1 - i / (pts.length - 1)) + .0035, rb = .014 * (1 - (i + 1) / (pts.length - 1)) + .0035;
			const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
			const len = Math.hypot(dx, dy, dz);
			const seg = new Mesh(new CylinderGeometry(rb, ra, len, 7), M.darkIron);
			seg.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
			seg.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(dx / len, dy / len, dz / len));
			g.add(seg);
			if (i > 0) add(new SphereGeometry(ra, 7, 5), M.darkIron, a[0], a[1], a[2]);
		}
		const last = pts[pts.length - 1], prev = pts[pts.length - 2];
		const tipCone = new Mesh(new ConeGeometry(.0045, .03, 6), M.darkIron);
		const tdx = last[0] - prev[0], tdy = last[1] - prev[1], tdz = last[2] - prev[2], tl = Math.hypot(tdx, tdy, tdz);
		tipCone.position.set(last[0] + tdx / tl * .014, last[1] + tdy / tl * .014, last[2] + tdz / tl * .014);
		tipCone.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(tdx / tl, tdy / tl, tdz / tl));
		g.add(tipCone);
	}
	// grip: leather wrap with raised cord rings
	add(new CylinderGeometry(.017, .019, .19, 10), M.leather, 0, 0, .1, Math.PI / 2);
	for (let i = 0; i < 5; i++) add(new TorusGeometry(.0185, .0035, 5, 12), M.black, 0, 0, .025 + i * .036);
	// pommel
	add(new SphereGeometry(.03, 10, 8), M.darkIron, 0, 0, .215);
	add(new ConeGeometry(.012, .03, 6), M.darkIron, 0, 0, .25, Math.PI / 2);
	return g;
}
function swordKeys(t, a) {
	// piecewise-linear keyframes [t0, v0, t1, v1, ...] with smoothing
	for (let i = 0; i < a.length - 2; i += 2) {
		if (t <= a[i + 2]) {
			const u = (t - a[i]) / (a[i + 2] - a[i]);
			const e = u * u * (3 - 2 * u);
			return a[i + 1] + (a[i + 3] - a[i + 1]) * e;
		}
	}
	return a[a.length - 1];
}
/** Places the left-hand sword: hidden at rest, drawn over the left shoulder from the back to slash across view, then sheathed back over the shoulder. */
function poseSword(sw, sword, show, swayX, swayY, time, bobP = 0, bobA = 0) {
	const active = !!(show && sword && sword.t >= 0);
	if (!active) {
		sw.visible = false;
		return;
	}
	const rawT = Math.min(1, sword.t / Math.max(.01, sword.dur));
	// Wait briefly while the front left hand lifts off the shotgun pump (0..0.08), then draw from back, slash, and sheathe before returning to pump (0.91..1)
	if (rawT < .08 || rawT > .91) {
		sw.visible = false;
		return;
	}
	sw.visible = true;
	const t = (rawT - .08) / .83;
	const sx = swayX * .6;
	const sy = swayY * .6;
	sw.position.set(
		swordKeys(t, [0, -.44, .12, -.5, .24, -.46, .4, -.02, .58, .34, .74, -.18, .88, -.46, 1, -.46]) - sx,
		swordKeys(t, [0, .46, .12, .3, .24, .12, .4, -.14, .58, -.34, .74, .08, .88, .32, 1, .48]) + sy,
		swordKeys(t, [0, .06, .12, -.22, .24, -.42, .4, -.6, .58, -.48, .74, -.4, .88, -.16, 1, .1])
	);
	sw.rotation.set(
		swordKeys(t, [0, 1.78, .12, 1.28, .24, .78, .4, .22, .58, -.16, .74, .85, .88, 1.48, 1, 1.88]),
		swordKeys(t, [0, .58, .12, .86, .24, 1.08, .4, -.22, .58, -1.28, .74, .48, .88, .64, 1, .54]),
		swordKeys(t, [0, .92, .12, 1.05, .24, .88, .4, -.18, .58, -.82, .74, .52, .88, .9, 1, .94])
	);
}
var HarpoonView = class {
	constructor() {
		this.group = new Group();
		this.spear = new Group();
		this.startV = new Vector3();
		this.endV = new Vector3();
		this.midV = new Vector3();
		this.dirV = new Vector3();
		this.upV = new Vector3(0, 1, 0);
		this.fwdScratch = {
			x: 0,
			y: 0,
			z: 0
		};
		const stdOrFlat = (o) => GREYBOX_MODE ? new VertexLitMaterial({ color: o.color }) : new VertexLitMaterial(o);
		const steelMat = stdOrFlat({ color: 0x9a948c });
		const brassMat = stdOrFlat({ color: 0x8a4a26 });
		const chainMat = stdOrFlat({ color: 0x5c4630 });
		const shaft = new Mesh(new CylinderGeometry(.014, .014, .72, 6), steelMat);
		shaft.rotation.x = Math.PI / 2;
		shaft.position.z = -.28;
		const tip = new Mesh(new ConeGeometry(.042, .22, 4), steelMat);
		tip.rotation.x = Math.PI / 2;
		tip.position.z = .14;
		const barbL = new Mesh(new BoxGeometry(.08, .015, .13), steelMat);
		barbL.position.set(-.036, 0, 0);
		barbL.rotation.y = .48;
		const barbR = new Mesh(new BoxGeometry(.08, .015, .13), steelMat);
		barbR.position.set(.036, 0, 0);
		barbR.rotation.y = -.48;
		const collar = new Mesh(new BoxGeometry(.04, .04, .05), brassMat);
		collar.position.z = -.06;
		this.spear.add(shaft, tip, barbL, barbR, collar);
		this.cable = new Mesh(new CylinderGeometry(.01, .01, 1, 5), chainMat);
		this.cable.frustumCulled = false;
		this.segs = [];
		for (let i = 0; i < 21; i++) {
			const sg = new Mesh(new CylinderGeometry(.011, .011, 1, 5), chainMat);
			sg.frustumCulled = false;
			sg.visible = false;
			this.segs.push(sg);
			this.group.add(sg);
		}
		// The exact limb/head torn off (or being thrown) rides on the spear tip.
		this.carryHolder = new Group();
		this.carryHolder.position.z = .02;
		this.carryHolder.visible = false;
		this.carryKey = null;
		this.carryMats = [];
		this.carryLight = [1, 1, 1];
		this.spear.add(this.carryHolder);
		this.group.add(this.spear, this.cable);
		this.group.visible = false;
	}
	_setCarry(carry) {
		const key = carryKeyOf(carry);
		if (key === this.carryKey) return;
		this.carryKey = key;
		const h = this.carryHolder;
		if (GREYBOX_MODE) for (const c of h.children) c.traverse((o) => o.geometry?.dispose());
		for (const c of [...h.children]) h.remove(c);
		for (const m of this.carryMats) m.dispose();
		this.carryMats = [];
		h.visible = !!carry;
		if (!carry) return;
		// 1.5x real size so the torn-off piece reads clearly while it is reeled in
		const built = buildCarriedPart(carry, 0, 1.5);
		this.carryMats = built.mats;
		h.add(built.group);
	}
	update(harpoon, player, field = null) {
		if (harpoon.phase === "idle" || harpoon.phase === "aiming") {
			this.group.visible = false;
			return;
		}
		this.group.visible = true;
		this._setCarry(harpoon.carry || harpoon.thrown || null);
		if (this.carryKey && field) {
			const l = field.sample(harpoon.x, harpoon.y, harpoon.z, 0, 0, 0, this.carryLight);
			for (const m of this.carryMats) m.retroUniforms?.uLight.value.setRGB(l[0], l[1], l[2]);
		}
		const fwd = player.forward(this.fwdScratch);
		const rightX = Math.cos(player.yaw);
		const rightZ = -Math.sin(player.yaw);
		this.startV.set(player.x + fwd.x * .56 + rightX * .2, player.eyeY - .21 + fwd.y * .56, player.z + fwd.z * .56 + rightZ * .2);
		this.endV.set(harpoon.x, harpoon.y, harpoon.z);
		this.spear.position.copy(this.endV);
		this.spear.lookAt(harpoon.x + harpoon.dx, harpoon.y + harpoon.dy, harpoon.z + harpoon.dz);
		const R = harpoon.rope;
		if (R && R.active) {
			this.cable.visible = false;
			for (let i = 0; i < this.segs.length; i++) {
				const sg = this.segs[i];
				if (i >= R.n - 1) { sg.visible = false; continue; }
				const a = i * 3;
				this.startV.set(R.x[a], R.x[a + 1], R.x[a + 2]);
				this.endV.set(R.x[a + 3], R.x[a + 4], R.x[a + 5]);
				this.dirV.subVectors(this.endV, this.startV);
				const l = this.dirV.length();
				if (l < 1e-4) { sg.visible = false; continue; }
				sg.visible = true;
				this.midV.addVectors(this.startV, this.endV).multiplyScalar(.5);
				sg.position.copy(this.midV);
				sg.scale.set(1, l * 1.04, 1);
				this.dirV.divideScalar(l);
				sg.quaternion.setFromUnitVectors(this.upV, this.dirV);
			}
			return;
		}
		for (const sg of this.segs) sg.visible = false;
		this.dirV.subVectors(this.endV, this.startV);
		const len = this.dirV.length();
		if (len > .05) {
			this.cable.visible = true;
			this.midV.addVectors(this.startV, this.endV).multiplyScalar(.5);
			this.cable.position.copy(this.midV);
			this.cable.scale.set(1, len, 1);
			this.dirV.divideScalar(len);
			this.cable.quaternion.setFromUnitVectors(this.upV, this.dirV);
		} else this.cable.visible = false;
	}
};


// ===== exteriorWorld =====
function hash2(x, y) {
	let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
	n = Math.imul(n ^ n >>> 13, 1274126177);
	return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function noise2(x, y) {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const xf = x - xi;
	const yf = y - yi;
	const ux = xf * xf * (3 - 2 * xf);
	const uy = yf * yf * (3 - 2 * yf);
	const a = hash2(xi, yi);
	const b = hash2(xi + 1, yi);
	const c = hash2(xi, yi + 1);
	const d = hash2(xi + 1, yi + 1);
	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, octaves = 4) {
	let sum = 0;
	let amp = .5;
	let freq = 1;
	for (let i = 0; i < octaves; i++) {
		sum += amp * noise2(x * freq, y * freq);
		freq *= 2.05;
		amp *= .5;
	}
	return sum;
}
function ridgeFbm(x, y, octaves = 4) {
	let sum = 0;
	let amp = .55;
	let freq = 1;
	for (let i = 0; i < octaves; i++) {
		const n = 1 - Math.abs(noise2(x * freq, y * freq) * 2 - 1);
		sum += amp * n * n;
		freq *= 2.1;
		amp *= .48;
	}
	return sum;
}
/**
* Renders the gothic alpine landscape surrounding the castle:
* - Undulating dark forest valley ground outside the fortress perimeter
* - Dense instanced gothic conifer pine forest encircling all four walls
* - Panoramic 360-degree jagged alpine mountain range with moonlit snow-capped peaks
* - Monumental exterior corner watchtowers & outer fortress silhouettes
*/
var ExteriorWorld = class {
	constructor(level) {
		this.group = new Group();
		this.disposables = [];
		this.group.name = "exterior_world";
		const worldSpan = level.size * level.cell;
		const centerX = worldSpan * .5;
		const centerZ = worldSpan * .5;
		let minCx = level.size;
		let maxCx = 0;
		let minCz = level.size;
		let maxCz = 0;
		for (const r of level.regions) {
			minCx = Math.min(minCx, r.x);
			maxCx = Math.max(maxCx, r.x + r.w);
			minCz = Math.min(minCz, r.z);
			maxCz = Math.max(maxCz, r.z + r.h);
		}
		let castleMinX = (minCx - 1.2) * level.cell;
		let castleMaxX = (maxCx + 1.2) * level.cell;
		let castleMinZ = (minCz - 1.2) * level.cell;
		let castleMaxZ = (maxCz + 1.2) * level.cell;
		// keep-out boxes: the ground sinks and no trees grow inside these (one per level + each passage)
		const towerRect = () => {
			// the towers stand alone in the forest: their grounds are just the towers and bridges, trees grow up close
			let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
			for (const T of level.towers) {
				const r = T.ROUT + 2;
				a = Math.min(a, T.cx - r); b = Math.max(b, T.cx + r); c = Math.min(c, T.cz - r); d = Math.max(d, T.cz + r);
			}
			for (const br of level.towerBridges || []) {
				a = Math.min(a, br.x0 - 2); b = Math.max(b, br.x1 + 2); c = Math.min(c, br.z0 - 2); d = Math.max(d, br.z1 + 2);
			}
			return { minX: a, maxX: b, minZ: c, maxZ: d };
		};
		const regionRect = (list) => {
			let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
			for (const r of list) {
				a = Math.min(a, r.x);
				b = Math.max(b, r.x + r.w);
				c = Math.min(c, r.z);
				d = Math.max(d, r.z + r.h);
			}
			return { minX: (a - 1.2) * level.cell, maxX: (b + 1.2) * level.cell, minZ: (c - 1.2) * level.cell, maxZ: (d + 1.2) * level.cell };
		};
		this.rects = [];
		this.forestPitBoxes = [];
		for (const r of level.regions) {
			if (r.pit && r.theme === "forest") {
				this.forestPitBoxes.push({
					minX: r.x * level.cell,
					maxX: (r.x + r.w) * level.cell,
					minZ: r.z * level.cell,
					maxZ: (r.z + r.h) * level.cell
				});
			}
		}
		let castleRect = null;
		if (level.subs) {
			for (const sub of level.subs) {
				if (!sub) continue;
				const rc = sub.tower && level.tower ? towerRect() : regionRect(level.regions.filter((r) => r.level === sub.index && !r.id.startsWith("passage")));
				rc.strip = true;
				rc.forest = !!sub.forest;
				this.rects.push(rc);
				if (sub.index === 1) castleRect = rc;
			}
			for (const r of level.regions) if (r.id.startsWith("passage")) {
				const rc = regionRect([r]);
				rc.minX -= level.cell * .6;
				rc.maxX += level.cell * .6;
				this.rects.push(rc);
			}
		} else {
			const rc = level.tower ? towerRect() : { minX: castleMinX, maxX: castleMaxX, minZ: castleMinZ, maxZ: castleMaxZ };
			rc.strip = true;
			rc.forest = !!level.forest;
			this.rects.push(rc);
			if (!level.tower) castleRect = rc;
		}
		// the bigger the world, the further out the forest ring and mountains
		this.spread = Math.max(0, worldSpan * .5 - 184.5);
		this._buildValleyTerrain(centerX, centerZ, castleMinX, castleMaxX, castleMinZ, castleMaxZ);
		this._buildPineForest(centerX, centerZ, castleMinX, castleMaxX, castleMinZ, castleMaxZ);
		this._buildMountainRing(centerX, centerZ);
		if (castleRect) this._buildOuterWatchtowers(castleRect.minX, castleRect.maxX, castleRect.minZ, castleRect.maxZ);
	}
	/** bounding box of every level / passage keep-out box */
	_worldBox() {
		let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
		for (const r of this.rects) { minX = Math.min(minX, r.minX); maxX = Math.max(maxX, r.maxX); minZ = Math.min(minZ, r.minZ); maxZ = Math.max(maxZ, r.maxZ); }
		return { minX, maxX, minZ, maxZ };
	}
	/** Is (x, z) inside (or within pad of) any keep-out box? */
	_inRects(x, z, pad) {
		for (const r of this.rects) if (x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad) return true;
		return false;
	}
	_terrainHeightAt(x, z, centerX, centerZ, minX, maxX, minZ, maxZ) {
		let nonForestDist = 1e9;
		let forestDist = 1e9;
		for (const r of this.rects) {
			const dx = Math.max(r.minX - x, 0, x - r.maxX);
			const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
			const d = Math.hypot(dx, dz);
			if (r.forest) forestDist = Math.min(forestDist, d);
			else nonForestDist = Math.min(nonForestDist, d);
		}
		if (nonForestDist <= .1) return -16;
		const outDist = Math.min(nonForestDist, forestDist);
		const fBlend = forestDist < 1e8 ? Math.max(0, Math.min(1, (nonForestDist - forestDist + 24) / 48)) : 0;
		const ramp = Math.min(1, Math.max(0, outDist - 12 * fBlend) / (22 + 8 * fBlend));
		const hills = (fbm(x * .011 + 3.1, z * .011 + 7.4, 3) - .35) * 14 * ramp;
		// foothills rise with the distance from the NEAREST level, not from the world centre: the joined world is
		// long, so measuring from its centre raised 100 m hills right behind the castle walls that hid the
		// mountains and sky (Johnny: "large gray patches" over the castle)
		const foothillLift = Math.min(28, Math.max(0, (outDist - 140) * .1));
		const baseY = -1.4 + 1.34 * fBlend;
		return baseY + hills + foothillLift;
	}
	_buildValleyTerrain(centerX, centerZ, minX, maxX, minZ, maxZ) {
		const wb = this._worldBox();
		centerX = (wb.minX + wb.maxX) / 2; centerZ = (wb.minZ + wb.maxZ) / 2;
		const size = Math.max(980 + this.spread * 2, Math.max(wb.maxX - wb.minX, wb.maxZ - wb.minZ) + 2 * 560);
		const segs = Math.min(140, Math.round(size / 13.6));
		const geo = new PlaneGeometry(size, size, segs, segs);
		geo.rotateX(-Math.PI / 2);
		const pos = geo.attributes.position;
		const uv = geo.attributes.uv;
		const colors = new Float32Array(pos.count * 3);
		for (let i = 0; i < pos.count; i++) {
			const wx = pos.getX(i) + centerX;
			const wz = pos.getZ(i) + centerZ;
			const wy = this._terrainHeightAt(wx, wz, centerX, centerZ, minX, maxX, minZ, maxZ);
			pos.setXYZ(i, wx, wy, wz);
			// world-space UVs matching buildLevelMesh's floor_forest (3.2 m tile) so the forest floor carries on seamlessly
			uv.setXY(i, wx / 3.2, wz / 3.2);
			const n = fbm(wx * .025, wz * .025, 2);
			const rocky = Math.max(0, Math.min(1, (wy - 8) / 24));
			const shade = .92 + n * .14;
			colors[i * 3] = shade * (1 - rocky * .22);
			colors[i * 3 + 1] = shade * (1 - rocky * .16);
			colors[i * 3 + 2] = shade * (1 - rocky * .06);
		}
		// Skip triangles overlapping forest pits (Black Ravine) so valley terrain never bridges over the acid chasm
		if (this.forestPitBoxes.length && geo.index) {
			const src = geo.index.array;
			const keep = [];
			for (let i = 0; i < src.length; i += 3) {
				const a = src[i], b = src[i + 1], c = src[i + 2];
				const tMinX = Math.min(pos.getX(a), pos.getX(b), pos.getX(c));
				const tMaxX = Math.max(pos.getX(a), pos.getX(b), pos.getX(c));
				const tMinZ = Math.min(pos.getZ(a), pos.getZ(b), pos.getZ(c));
				const tMaxZ = Math.max(pos.getZ(a), pos.getZ(b), pos.getZ(c));
				let hitsPit = false;
				for (const p of this.forestPitBoxes) {
					if (tMaxX > p.minX && tMinX < p.maxX && tMaxZ > p.minZ && tMinZ < p.maxZ) {
						hitsPit = true;
						break;
					}
				}
				if (!hitsPit) keep.push(a, b, c);
			}
			geo.setIndex(keep);
		}
		geo.setAttribute("color", new BufferAttribute(colors, 3));
		geo.computeVertexNormals();
		geo.computeBoundingSphere();
		const mat = createRetroMaterial({
			map: getTextures().floor_forest,
			roughness: .78,
			metalness: .08,
			bumpScale: .035,
			noFog: true // keeps the forest floor texture visible out to the distant trees (FAR FADE skips it)
		});
		mat.vertexColors = true;
		const mesh = new Mesh(geo, mat);
		mesh.receiveShadow = true;
		mesh.name = "valley_terrain";
		this.group.add(mesh);
		this.disposables.push(geo, mat);
	}
	_buildPineForest(centerX, centerZ, minX, maxX, minZ, maxZ) {
		let seed = 42071;
		const rand = () => {
			seed = seed * 16807 % 2147483647;
			return seed / 2147483647;
		};
		const trees = [];
		const grow = 1 + this.spread / 184.5;
		const targetCount = Math.round(860 * grow);
		const maxAttempts = Math.round(6500 * grow);
		for (let attempt = 0; attempt < maxAttempts && trees.length < targetCount; attempt++) {
			const angle = rand() * Math.PI * 2;
			const band = rand();
			const dist = 165 + this.spread + Math.pow(band, .85) * 195;
			const wx = centerX + Math.cos(angle) * dist + (rand() - .5) * 28;
			const wz = centerZ + Math.sin(angle) * dist + (rand() - .5) * 28;
			if (this._inRects(wx, wz, 9)) continue;
			const wy = this._terrainHeightAt(wx, wz, centerX, centerZ, minX, maxX, minZ, maxZ);
			if (wy < -6) continue;
			const h = 13 + rand() * 17;
			const r = 2.6 + rand() * 2.5;
			trees.push({
				x: wx,
				y: wy - .6,
				z: wz,
				h,
				r,
				rot: rand() * Math.PI * 2,
				tint: .72 + rand() * .52
			});
		}
		for (const rc of this.rects) if (rc.strip) for (let side = 0; side < 4; side++) for (let k = 0; k < 48; k++) {
			const { minX, maxX, minZ, maxZ } = rc;
			const t = (k + rand() * .8) / 48;
			const depth = 11 + rand() * 34;
			let wx;
			let wz;
			if (side === 0) {
				wx = minX - 24 + t * (maxX - minX + 48);
				wz = minZ - depth;
			} else if (side === 1) {
				wx = minX - 24 + t * (maxX - minX + 48);
				wz = maxZ + depth;
			} else if (side === 2) {
				wx = minX - depth;
				wz = minZ - 24 + t * (maxZ - minZ + 48);
			} else {
				wx = maxX + depth;
				wz = minZ - 24 + t * (maxZ - minZ + 48);
			}
			if (this._inRects(wx, wz, 6)) continue;
			const wy = this._terrainHeightAt(wx, wz, centerX, centerZ, minX, maxX, minZ, maxZ);
			if (wy < -6) continue;
			trees.push({
				x: wx,
				y: wy - .5,
				z: wz,
				h: 15 + rand() * 14,
				r: 2.8 + rand() * 2.1,
				rot: rand() * Math.PI * 2,
				tint: .78 + rand() * .44
			});
		}
		const count = trees.length;
		const trunkGeo = new CylinderGeometry(.24, .48, 1, 6);
		trunkGeo.translate(0, .5, 0);
		const trunkMat = new VertexLitMaterial({
			color: 2497557,
			roughness: .95,
			metalness: .02,
			flatShading: true
		});
		const tier1Geo = new ConeGeometry(1, .48, 7);
		tier1Geo.translate(0, .44, 0);
		const tier2Geo = new ConeGeometry(.78, .42, 7);
		tier2Geo.translate(0, .68, 0);
		const tier3Geo = new ConeGeometry(.52, .36, 7);
		tier3Geo.translate(0, .9, 0);
		const foliageMat = new VertexLitMaterial({
			color: 1782824,
			roughness: .92,
			metalness: .03,
			flatShading: true
		});
		const trunks = new InstancedMesh(trunkGeo, trunkMat, count);
		const tier1 = new InstancedMesh(tier1Geo, foliageMat, count);
		const tier2 = new InstancedMesh(tier2Geo, foliageMat, count);
		const tier3 = new InstancedMesh(tier3Geo, foliageMat, count);
		trunks.castShadow = false;
		trunks.receiveShadow = true;
		tier1.castShadow = false;
		tier1.receiveShadow = true;
		tier2.castShadow = false;
		tier2.receiveShadow = true;
		tier3.castShadow = false;
		tier3.receiveShadow = true;
		const dummy = new Object3D();
		const col = new Color();
		for (let i = 0; i < count; i++) {
			const tr = trees[i];
			dummy.position.set(tr.x, tr.y, tr.z);
			dummy.rotation.set(0, tr.rot, 0);
			dummy.scale.set(tr.r * .45, tr.h * .38, tr.r * .45);
			dummy.updateMatrix();
			trunks.setMatrixAt(i, dummy.matrix);
			dummy.position.set(tr.x, tr.y, tr.z);
			dummy.rotation.set(0, tr.rot, 0);
			dummy.scale.set(tr.r, tr.h, tr.r);
			dummy.updateMatrix();
			tier1.setMatrixAt(i, dummy.matrix);
			tier2.setMatrixAt(i, dummy.matrix);
			tier3.setMatrixAt(i, dummy.matrix);
			col.setRGB(.08 * tr.tint, .19 * tr.tint, .14 * tr.tint);
			tier1.setColorAt(i, col);
			col.setRGB(.1 * tr.tint, .23 * tr.tint, .18 * tr.tint);
			tier2.setColorAt(i, col);
			col.setRGB(.14 * tr.tint, .28 * tr.tint, .24 * tr.tint);
			tier3.setColorAt(i, col);
		}
		trunks.instanceMatrix.needsUpdate = true;
		tier1.instanceMatrix.needsUpdate = true;
		tier2.instanceMatrix.needsUpdate = true;
		tier3.instanceMatrix.needsUpdate = true;
		if (tier1.instanceColor) tier1.instanceColor.needsUpdate = true;
		if (tier2.instanceColor) tier2.instanceColor.needsUpdate = true;
		if (tier3.instanceColor) tier3.instanceColor.needsUpdate = true;
		trunks.frustumCulled = false;
		tier1.frustumCulled = false;
		tier2.frustumCulled = false;
		tier3.frustumCulled = false;
		this.group.add(trunks, tier1, tier2, tier3);
		this.disposables.push(trunkGeo, trunkMat, tier1Geo, tier2Geo, tier3Geo, foliageMat);
	}
	_buildMountainRing(centerX, centerZ) {
		const segAngle = 128;
		const segRadial = 14;
		// the ring follows the real shape of the (long) joined world: it starts ~170 m beyond the edge of the level
		// boxes in every direction (a round ring round the world centre stood right behind the castle walls and
		// filled the sky as a huge dark shape: Johnny's "large gray patches")
		const bb = this._worldBox();
		centerX = (bb.minX + bb.maxX) / 2; centerZ = (bb.minZ + bb.maxZ) / 2;
		const edgeAt = (ux, uz) => {
			const tx = ux > 1e-6 ? (bb.maxX - centerX) / ux : ux < -1e-6 ? (bb.minX - centerX) / ux : 1e9;
			const tz = uz > 1e-6 ? (bb.maxZ - centerZ) / uz : uz < -1e-6 ? (bb.minZ - centerZ) / uz : 1e9;
			return Math.min(tx, tz);
		};
		const verts = [];
		const colors = [];
		const indices = [];
		for (let ir = 0; ir <= segRadial; ir++) {
			const fr = ir / segRadial;
			const ridgeEnv = Math.sin(Math.pow(fr, .82) * Math.PI);
			for (let ia = 0; ia <= segAngle; ia++) {
				const ang = ia / segAngle * Math.PI * 2;
				const ux = Math.cos(ang);
				const uz = Math.sin(ang);
				const radius = edgeAt(ux, uz) + 170 + 290 * fr;
				const wx = centerX + ux * radius;
				const wz = centerZ + uz * radius;
				const macroPeak = .55 + .45 * Math.sin(ang * 5 + .8) * Math.cos(ang * 3 - .5);
				const crag = ridgeFbm(ux * 3.8 + fr * 2.1 + 11.3, uz * 3.8 + fr * 2.1 + 5.7, 4);
				const detail = ridgeFbm(ux * 9.5 + 2.4, uz * 9.5 + 8.1, 3);
				const wy = -4 + ridgeEnv * ((48 + macroPeak * 85) * crag + detail * 28);
				verts.push(wx, wy, wz);
				const snowLine = Math.max(0, Math.min(1, (wy - 78) / 42));
				const rockLine = Math.max(0, Math.min(1, (wy - 18) / 48));
				const moonFace = Math.max(0, -(ux * -.34 + uz * -.78)) * .25;
				const r = .06 + rockLine * .14 + snowLine * .42 + moonFace * (.1 + snowLine * .18);
				const g = .085 + rockLine * .17 + snowLine * .48 + moonFace * (.13 + snowLine * .2);
				const b = .13 + rockLine * .24 + snowLine * .58 + moonFace * (.18 + snowLine * .24);
				colors.push(Math.min(.92, r), Math.min(.95, g), Math.min(1, b));
			}
		}
		const row = 129;
		for (let ir = 0; ir < segRadial; ir++) for (let ia = 0; ia < segAngle; ia++) {
			const a = ir * row + ia;
			const b = a + 1;
			const c = a + row;
			const d = c + 1;
			indices.push(a, c, b, b, c, d);
		}
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(verts, 3));
		geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
		geo.setIndex(indices);
		geo.computeVertexNormals();
		const mat = new VertexLitMaterial({
			vertexColors: true,
			roughness: .92,
			metalness: .04,
			flatShading: true,
			emissive: new Color(791588),
			fog: false, // the far mountain ring stays a clear silhouette (FAR FADE skips it)
			emissiveIntensity: .65
		});
		const mesh = new Mesh(geo, mat);
		mesh.name = "distant_mountains";
		mesh.frustumCulled = false;
		this.group.add(mesh);
		this.disposables.push(geo, mat);
	}
	_buildOuterWatchtowers(minX, maxX, minZ, maxZ) {
		const towerMat = new VertexLitMaterial({
			color: 3685704,
			roughness: .9,
			metalness: .06,
			flatShading: true
		});
		const spireMat = new VertexLitMaterial({
			color: 1777968,
			roughness: .78,
			metalness: .18,
			flatShading: true
		});
		const towerGeo = new CylinderGeometry(5.5, 6.4, 30, 8);
		const crownGeo = new CylinderGeometry(6.6, 6.2, 3.2, 8);
		const spireGeo = new ConeGeometry(6.4, 15, 8);
		const corners = [
			[minX - 2, minZ - 2],
			[maxX + 2, minZ - 2],
			[minX - 2, maxZ + 2],
			[maxX + 2, maxZ + 2],
			[(minX + maxX) * .5, minZ - 4],
			[minX - 4, (minZ + maxZ) * .5],
			[maxX + 4, (minZ + maxZ) * .5]
		];
		for (const [tx, tz] of corners) {
			// never stand a watchtower on top of another level or a passage
			if (this.rects.some((r) => !(r.minX === minX && r.minZ === minZ) && tx > r.minX - 8 && tx < r.maxX + 8 && tz > r.minZ - 8 && tz < r.maxZ + 8)) continue;
			const body = new Mesh(towerGeo, towerMat);
			body.position.set(tx, 13, tz);
			const crown = new Mesh(crownGeo, towerMat);
			crown.position.set(tx, 29, tz);
			const spire = new Mesh(spireGeo, spireMat);
			spire.position.set(tx, 38, tz);
			this.group.add(body, crown, spire);
		}
		this.disposables.push(towerMat, spireMat, towerGeo, crownGeo, spireGeo);
	}
	dispose() {
		for (const d of this.disposables) d.dispose();
		this.disposables.length = 0;
	}
};


// ===== levelMesh =====
function cellEdgeHeights(level, cx, cz, dx, dz) {
	const i = level.idx(cx, cz);
	const s = level.slopeDir[i];
	if (s === 0) {
		const y = level.floorY[i];
		return [y, y];
	}
	const y0 = level.floorStartY[i];
	const y1 = level.floorEndY[i];
	const hAtCorner = (fx, fz) => {
		if (s === 1) return y0 + (y1 - y0) * (1 - fz);
		if (s === 2) return y0 + (y1 - y0) * fz;
		if (s === 3) return y0 + (y1 - y0) * fx;
		if (s === 4) return y0 + (y1 - y0) * (1 - fx);
		return level.floorY[i];
	};
	if (dx > 0) return [hAtCorner(1, 0), hAtCorner(1, 1)];
	if (dx < 0) return [hAtCorner(0, 1), hAtCorner(0, 0)];
	if (dz > 0) return [hAtCorner(1, 1), hAtCorner(0, 1)];
	return [hAtCorner(0, 0), hAtCorner(1, 0)];
}
/** In the connected world each level sits at its own offset; catwalk ids start with "L2:" / "L3:" for levels 2 and 3. */
function catwalkOffsetX(level, cw) {
	if (!level.subs) return 0;
	const m = /^L(\d+):/.exec(cw.id || "");
	const sub = level.subs[m ? +m[1] : 1];
	return sub ? sub.offset.dx : 0;
}
function buildLevelMesh(level, field) {
	const atlas = getTextures();
	// cloud regions have no visible walls: their edges are hidden by cloud banks (HeavenView)
	const cloudyIds = new Set(level.regions.filter((r) => r.cloudy).map((r) => r.id));
	const buckets = /* @__PURE__ */ new Map();
	const CHUNK = 24;
	const getBucket = (key, wx, wz) => {
		const ck = key + "|" + Math.floor(wx / CHUNK) + "," + Math.floor(wz / CHUNK);
		let b = buckets.get(ck);
		if (!b) {
			b = {
				matKey: key,
				pos: [],
				norm: [],
				uv: [],
				idx: []
			};
			buckets.set(ck, b);
		}
		return b;
	};
	const cs = CELL_SIZE;
	// vertices every 0.9 m: vertex lighting needs enough points to catch torchlight
	const LIT_SUBDIV = 2;
	const subStep = cs / LIT_SUBDIV;
	const uvScale = 3.2;
	const emitQuad = (bucketKey, x0, y0, z0, ux, uy, uz, vx, vy, vz, su, sv, normal, cellCx, cellCz, uvFn) => {
		const b = getBucket(bucketKey, x0 + (ux * su + vx * sv) * .5, z0 + (uz * su + vz * sv) * .5);
		const base = b.pos.length / 3;
		for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
			const px = x0 + ux * i + vx * j;
			const py = y0 + uy * i + vy * j;
			const pz = z0 + uz * i + vz * j;
			b.pos.push(px, py, pz);
			b.norm.push(normal[0], normal[1], normal[2]);
			const [u, v] = uvFn(px, py, pz);
			b.uv.push(u, v);
		}
		for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
			const a = base + j * (su + 1) + i;
			const c = a + 1;
			const d = a + (su + 1) + 1;
			const e = a + (su + 1);
			b.idx.push(a, c, d, a, d, e);
		}
	};
	// hell: a lumpy rock ceiling (same bulges as Level.hellCeilDrop, which the game uses for head room). Along an edge
	// shared with an open cell of another height the bulge fades to 0, so the ceiling still meets the step wall there.
	const emitHellCeil = (bucketKey, cx, cz, top) => {
		const n = 8, st = cs / n, x0 = cx * cs, z0 = cz * cs;
		const room = level.hellCeilRoom(cx, cz);
		const flatAt = (x, z) => {
			const e = .01;
			for (let ax = Math.floor((x - e) / cs); ax <= Math.floor((x + e) / cs); ax++) for (let az = Math.floor((z - e) / cs); az <= Math.floor((z + e) / cs); az++) {
				if (ax === cx && az === cz) continue;
				if (!level.inBounds(ax, az) || level.isSolid(ax, az)) continue;
				if (level.hellCeilRoom(ax, az) !== room || Math.abs(level.wallTopAt(ax, az) - top) > .01) return true;
			}
			return false;
		};
		const dropAt = (x, z) => level.hellCeilDrop(Math.min(Math.max(x, x0 + .001), x0 + cs - .001), Math.min(Math.max(z, z0 + .001), z0 + cs - .001));
		const Y = [];
		for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
			const x = x0 + i * st, z = z0 + j * st;
			const edge = i === 0 || j === 0 || i === n || j === n;
			Y.push(edge && flatAt(x, z) ? top : top - dropAt(x, z));
		}
		const b = getBucket(bucketKey, x0 + cs / 2, z0 + cs / 2);
		const base = b.pos.length / 3;
		const yAt = (i, j) => Y[Math.min(n, Math.max(0, j)) * (n + 1) + Math.min(n, Math.max(0, i))];
		for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
			const x = x0 + i * st, z = z0 + j * st, y = yAt(i, j);
			// facing down: (dy/dx, -1, dy/dz) normalised (central differences on the grid)
			const gx = (yAt(i + 1, j) - yAt(i - 1, j)) / ((Math.min(n, i + 1) - Math.max(0, i - 1)) * st);
			const gz = (yAt(i, j + 1) - yAt(i, j - 1)) / ((Math.min(n, j + 1) - Math.max(0, j - 1)) * st);
			const L = Math.hypot(gx, 1, gz);
			b.pos.push(x, y, z);
			b.norm.push(gx / L, -1 / L, gz / L);
			const [u, v] = uvFlat(x, y, z);
			b.uv.push(u, v);
		}
		for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
			const a = base + j * (n + 1) + i, c = a + 1, d = a + (n + 1) + 1, e = a + (n + 1);
			b.idx.push(a, c, d, a, d, e);
		}
	};
	// hell: lava pools with round, wobbly rock shores (same shape as Level.lavaAt, which the game uses for falling in).
	// Each lava cell is traced on a fine grid: rock shore at floor height, a rock rim dropping into the lava, and the
	// molten surface (collected here, drawn with LAVA_SURFACE_MAT at the end).
	const lavaTris = [];
	const LAVA_DROP = .3;
	const pushTri = (bucketKey, a, b2, c, nrm, uvFn) => {
		// wind it so it faces along nrm
		const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
		const cx2 = uy * vz - uz * vy, cy2 = uz * vx - ux * vz, cz2 = ux * vy - uy * vx;
		if (cx2 * nrm[0] + cy2 * nrm[1] + cz2 * nrm[2] < 0) [b2, c] = [c, b2];
		if (bucketKey === null) {
			lavaTris.push(...a, ...b2, ...c);
			return;
		}
		const b = getBucket(bucketKey, a[0], a[2]);
		const base = b.pos.length / 3;
		for (const pt of [a, b2, c]) {
			b.pos.push(pt[0], pt[1], pt[2]);
			b.norm.push(nrm[0], nrm[1], nrm[2]);
			const [u, v] = uvFn(pt[0], pt[1], pt[2]);
			b.uv.push(u, v);
		}
		b.idx.push(base, base + 1, base + 2);
	};
	const emitLavaCell = (cx, cz, theme) => {
		const n = 12, st = cs / n, x0 = cx * cs, z0 = cz * cs;
		const shore = level._lavaShoreY ? level._lavaShoreY[level.idx(cx, cz)] : 0, lavaY = shore - LAVA_DROP, rimBot = shore - 1.4;
		const floorKey = "floor_" + theme, rimKey = "wall_" + theme;
		const inset = (x, z) => [Math.min(Math.max(x, x0 + .001), x0 + cs - .001), Math.min(Math.max(z, z0 + .001), z0 + cs - .001)];
		const V = [];
		for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
			const [x, z] = inset(x0 + i * st, z0 + j * st);
			V.push(level.lavaField(x, z) - level.lavaEdge(x, z));
		}
		const up = [0, 1, 0];
		const wallUv = (x, y, z) => [(x + z) / uvScale, y / uvScale];
		const tri = (P) => {
			// P: 3 points [x, z, v]; split into lava part (v > 0) and rock part, plus a rim along the cut
			const lava = [], rock = [], cut = [];
			for (let k = 0; k < 3; k++) {
				const A = P[k], B = P[(k + 1) % 3];
				(A[2] > 0 ? lava : rock).push(A);
				if ((A[2] > 0) !== (B[2] > 0)) {
					const t = A[2] / (A[2] - B[2]);
					const X = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, 0];
					lava.push(X);
					rock.push(X);
					cut.push(X);
				}
			}
			for (let k = 1; k + 1 < lava.length; k++) pushTri(null, [lava[0][0], lavaY, lava[0][1]], [lava[k][0], lavaY, lava[k][1]], [lava[k + 1][0], lavaY, lava[k + 1][1]], up);
			for (let k = 1; k + 1 < rock.length; k++) pushTri(floorKey, [rock[0][0], shore, rock[0][1]], [rock[k][0], shore, rock[k][1]], [rock[k + 1][0], shore, rock[k + 1][1]], up, uvFlat);
			if (cut.length === 2) {
				// rim faces the lava side
				const [A, B] = cut;
				const lc = P.filter((q) => q[2] > 0);
				const mx = lc.reduce((s2, q) => s2 + q[0], 0) / lc.length - (A[0] + B[0]) / 2, mz = lc.reduce((s2, q) => s2 + q[1], 0) / lc.length - (A[1] + B[1]) / 2;
				let nx = -(B[1] - A[1]), nz = B[0] - A[0];
				const L = Math.hypot(nx, nz) || 1;
				nx /= L; nz /= L;
				if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
				const nrm = [nx, 0, nz];
				pushTri(rimKey, [A[0], shore, A[1]], [B[0], shore, B[1]], [B[0], rimBot, B[1]], nrm, wallUv);
				pushTri(rimKey, [A[0], shore, A[1]], [B[0], rimBot, B[1]], [A[0], rimBot, A[1]], nrm, wallUv);
			}
		};
		for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
			const p = (a, b2) => [x0 + (i + a) * st, z0 + (j + b2) * st, V[(j + b2) * (n + 1) + i + a]];
			tri([p(0, 0), p(1, 0), p(1, 1)]);
			tri([p(0, 0), p(1, 1), p(0, 1)]);
		}
		// safety lip: where this lava cell meets open ground that is not lava, a rock face runs down under the edge
		for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			const ax = cx + dx, az = cz + dz;
			if (!level.inBounds(ax, az) || level.isSolid(ax, az) || level.isLavaCell(ax, az)) continue;
			const ex = dx > 0 ? x0 + cs : dx < 0 ? x0 : null, ez = dz > 0 ? z0 + cs : dz < 0 ? z0 : null;
			const A = ex !== null ? [ex, z0] : [x0, ez], B = ex !== null ? [ex, z0 + cs] : [x0 + cs, ez];
			const nrm = [-dx, 0, -dz];
			pushTri(rimKey, [A[0], shore, A[1]], [B[0], shore, B[1]], [B[0], rimBot, B[1]], nrm, wallUv);
			pushTri(rimKey, [A[0], shore, A[1]], [B[0], rimBot, B[1]], [A[0], rimBot, A[1]], nrm, wallUv);
		}
	};
	const emitArbitraryQuad = (bucketKey, p0, p1, p2, p3, normal, cellCx, cellCz, uvFn) => {
		const b = getBucket(bucketKey, (p0[0] + p2[0]) * .5, (p0[2] + p2[2]) * .5);
		const base = b.pos.length / 3;
		const pts = [
			p0,
			p1,
			p2,
			p3
		];
		for (const pt of pts) {
			b.pos.push(pt[0], pt[1], pt[2]);
			b.norm.push(normal[0], normal[1], normal[2]);
			const [u, v] = uvFn(pt[0], pt[1], pt[2]);
			b.uv.push(u, v);
		}
		b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
	};
	const uvWall = (x, y, z) => [(x + z) / uvScale, y / uvScale];
	const uvFlat = (x, _y, z) => [x / uvScale, z / uvScale];
	const emitBoxBlock = (bucketKey, cx, cy, cz, w, h, d, sampleX, sampleZ, includeBottom = false) => {
		const x0 = cx - w * .5;
		const x1 = cx + w * .5;
		const y0 = cy;
		const y1 = cy + h;
		const z0 = cz - d * .5;
		const z1 = cz + d * .5;
		emitArbitraryQuad(bucketKey, [
			x0,
			y0,
			z1
		], [
			x1,
			y0,
			z1
		], [
			x1,
			y1,
			z1
		], [
			x0,
			y1,
			z1
		], [
			0,
			0,
			1
		], sampleX, sampleZ, uvWall);
		emitArbitraryQuad(bucketKey, [
			x1,
			y0,
			z0
		], [
			x0,
			y0,
			z0
		], [
			x0,
			y1,
			z0
		], [
			x1,
			y1,
			z0
		], [
			0,
			0,
			-1
		], sampleX, sampleZ, uvWall);
		emitArbitraryQuad(bucketKey, [
			x1,
			y0,
			z1
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y1,
			z0
		], [
			x1,
			y1,
			z1
		], [
			1,
			0,
			0
		], sampleX, sampleZ, uvWall);
		emitArbitraryQuad(bucketKey, [
			x0,
			y0,
			z0
		], [
			x0,
			y0,
			z1
		], [
			x0,
			y1,
			z1
		], [
			x0,
			y1,
			z0
		], [
			-1,
			0,
			0
		], sampleX, sampleZ, uvWall);
		emitArbitraryQuad(bucketKey, [
			x0,
			y1,
			z1
		], [
			x1,
			y1,
			z1
		], [
			x1,
			y1,
			z0
		], [
			x0,
			y1,
			z0
		], [
			0,
			1,
			0
		], sampleX, sampleZ, uvFlat);
		if (includeBottom) emitArbitraryQuad(bucketKey, [
			x0,
			y0,
			z0
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y0,
			z1
		], [
			x0,
			y0,
			z1
		], [
			0,
			-1,
			0
		], sampleX, sampleZ, uvFlat);
	};
	const emitCatwalk = (cw) => {
		const floorKey = "floor_" + cw.theme;
		const wallKey = "wall_" + cw.theme;
		const midX = (cw.x0 + cw.x1) * .5;
		const midZ = (cw.z0 + cw.z1) * .5;
		const thick = cw.thickness;
		// each walkway's surface sits a few mm higher than the last, so two that overlap at the same height never
		// fight over the same pixels (that flickered at the tower decks)
		const zLift = (level.catwalks.indexOf(cw) % 13 + 1) * .004;
		const topAt = (x, z) => (level.catwalkTopAt(cw, x, z, 0) ?? cw.y0) + zLift;
		if (cw.slope === 0) {
			const yTop = cw.y0 + zLift;
			const yBot = yTop - thick;
			const w = cw.x1 - cw.x0;
			const d = cw.z1 - cw.z0;
			const su = Math.max(1, Math.round(w / 3));
			const sv = Math.max(1, Math.round(d / 3));
			emitQuad(floorKey, cw.x0, yTop, cw.z1, w / su, 0, 0, 0, 0, -d / sv, su, sv, [
				0,
				1,
				0
			], midX, midZ, uvFlat);
			emitQuad(wallKey, cw.x0, yBot, cw.z0, w / su, 0, 0, 0, 0, d / sv, su, sv, [
				0,
				-1,
				0
			], midX, midZ, uvFlat);
			emitArbitraryQuad(wallKey, [
				cw.x0,
				yBot,
				cw.z1
			], [
				cw.x1,
				yBot,
				cw.z1
			], [
				cw.x1,
				yTop,
				cw.z1
			], [
				cw.x0,
				yTop,
				cw.z1
			], [
				0,
				0,
				1
			], midX, midZ, uvWall);
			emitArbitraryQuad(wallKey, [
				cw.x1,
				yBot,
				cw.z0
			], [
				cw.x0,
				yBot,
				cw.z0
			], [
				cw.x0,
				yTop,
				cw.z0
			], [
				cw.x1,
				yTop,
				cw.z0
			], [
				0,
				0,
				-1
			], midX, midZ, uvWall);
			emitArbitraryQuad(wallKey, [
				cw.x1,
				yBot,
				cw.z1
			], [
				cw.x1,
				yBot,
				cw.z0
			], [
				cw.x1,
				yTop,
				cw.z0
			], [
				cw.x1,
				yTop,
				cw.z1
			], [
				1,
				0,
				0
			], midX, midZ, uvWall);
			emitArbitraryQuad(wallKey, [
				cw.x0,
				yBot,
				cw.z0
			], [
				cw.x0,
				yBot,
				cw.z1
			], [
				cw.x0,
				yTop,
				cw.z1
			], [
				cw.x0,
				yTop,
				cw.z0
			], [
				-1,
				0,
				0
			], midX, midZ, uvWall);
			if (cw.railings) {
				const isEastWest = w >= d;
				const postH = .85;
				const curbH = .34;
				if (isEastWest) {
					const spans = Math.max(2, Math.floor(w / 6.5));
					for (let k = 0; k <= spans; k++) {
						const px = cw.x0 + .6 + (w - 1.2) * k / spans;
						if (Math.abs(px - (38 + catwalkOffsetX(level, cw)) * cs) < cs * 1.15) continue;
						emitBoxBlock(wallKey, px, yTop, cw.z0 + .16, .36, postH, .32, midX, midZ);
						emitBoxBlock(wallKey, px, yTop, cw.z1 - .16, .36, postH, .32, midX, midZ);
					}
					emitBoxBlock(wallKey, midX, yTop, cw.z0 + .14, Math.max(.2, w - .02), curbH, .24, midX, midZ);
					emitBoxBlock(wallKey, midX, yTop, cw.z1 - .14, Math.max(.2, w - .02), curbH, .24, midX, midZ);
				} else {
					const spans = Math.max(2, Math.floor(d / 6.5));
					for (let k = 0; k <= spans; k++) {
						const pz = cw.z0 + .6 + (d - 1.2) * k / spans;
						emitBoxBlock(wallKey, cw.x0 + .16, yTop, pz, .32, postH, .36, midX, midZ);
						emitBoxBlock(wallKey, cw.x1 - .16, yTop, pz, .32, postH, .36, midX, midZ);
					}
					emitBoxBlock(wallKey, cw.x0 + .14, yTop, midZ, .24, curbH, Math.max(.2, d - .02), midX, midZ);
					emitBoxBlock(wallKey, cw.x1 - .14, yTop, midZ, .24, curbH, Math.max(.2, d - .02), midX, midZ);
				}
			}
			if (cw.pillars) {
				const isEastWest = w >= d;
				const pts = [];
				if (isEastWest) {
					const count = Math.max(2, Math.round(w / 24) + 1);
					for (let k = 0; k < count; k++) {
						const px = cw.x0 + 1.1 + (w - 2.2) * k / Math.max(1, count - 1);
						pts.push([px, midZ]);
					}
				} else {
					const count = Math.max(2, Math.round(d / 24) + 1);
					for (let k = 0; k < count; k++) {
						const pz = cw.z0 + 1.1 + (d - 2.2) * k / Math.max(1, count - 1);
						pts.push([midX, pz]);
					}
				}
				for (const [px, pz] of pts) {
					const groundY = level.floorAt(px, pz);
					const colH = yBot - groundY;
					if (colH > .4) {
						const capH = Math.min(.64, Math.max(.12, colH - .02));
						const shaftH = colH - capH - .01;
						if (shaftH > .05) emitBoxBlock(wallKey, px, groundY, pz, .95, shaftH, .95, midX, midZ);
						emitBoxBlock(wallKey, px, yBot - .01 - capH, pz, 1.55, capH, 1.55, midX, midZ, true);
					}
				}
			}
			return;
		}
		const ySW = topAt(cw.x0, cw.z1);
		const ySE = topAt(cw.x1, cw.z1);
		const yNE = topAt(cw.x1, cw.z0);
		const yNW = topAt(cw.x0, cw.z0);
		const isCatwalkStairs = !!(cw.stairs && (cw.slope === 1 || cw.slope === 2));
		if (isCatwalkStairs) {
			const totalRise = Math.abs(cw.y1 - cw.y0);
			const steps = Math.max(8, Math.round(totalRise * 3.2));
			const dzStep = (cw.z1 - cw.z0) / steps;
			const dyStep = (cw.y1 - cw.y0) / steps;
			const rising = cw.y1 >= cw.y0;
			for (let st = 0; st < steps; st++) {
				const yA = cw.y0 + zLift + dyStep * st;
				const yB = cw.y0 + zLift + dyStep * (st + 1);
				const treadY = rising ? yB : yA;
				const riserBot = Math.min(yA, yB);
				const riserTop = Math.max(yA, yB);
				const zNear = cw.slope === 1 ? cw.z1 - st * dzStep : cw.z0 + st * dzStep;
				const zFar = cw.slope === 1 ? zNear - dzStep : zNear + dzStep;
				const zMin = Math.min(zNear, zFar);
				const zMax = Math.max(zNear, zFar);
				const yBotMin = topAt(midX, zMin) - thick;
				const yBotMax = topAt(midX, zMax) - thick;
				emitArbitraryQuad(floorKey, [
					cw.x0,
					treadY,
					zMax
				], [
					cw.x1,
					treadY,
					zMax
				], [
					cw.x1,
					treadY,
					zMin
				], [
					cw.x0,
					treadY,
					zMin
				], [
					0,
					1,
					0
				], midX, midZ, uvFlat);
				// wrapped side cheeks from sloped underside up to each step tread (closes sawtooth gaps)
				emitArbitraryQuad(wallKey, [
					cw.x0,
					yBotMin,
					zMin
				], [
					cw.x0,
					yBotMax,
					zMax
				], [
					cw.x0,
					treadY,
					zMax
				], [
					cw.x0,
					treadY,
					zMin
				], [
					-1,
					0,
					0
				], midX, midZ, uvWall);
				emitArbitraryQuad(wallKey, [
					cw.x1,
					yBotMax,
					zMax
				], [
					cw.x1,
					yBotMin,
					zMin
				], [
					cw.x1,
					treadY,
					zMin
				], [
					cw.x1,
					treadY,
					zMax
				], [
					1,
					0,
					0
				], midX, midZ, uvWall);
				if (cw.slope === 1) emitArbitraryQuad(wallKey, [
					cw.x0,
					riserBot,
					zMax
				], [
					cw.x1,
					riserBot,
					zMax
				], [
					cw.x1,
					riserTop,
					zMax
				], [
					cw.x0,
					riserTop,
					zMax
				], [
					0,
					0,
					1
				], midX, midZ, uvWall);
				else emitArbitraryQuad(wallKey, [
					cw.x1,
					riserBot,
					zMin
				], [
					cw.x0,
					riserBot,
					zMin
				], [
					cw.x0,
					riserTop,
					zMin
				], [
					cw.x1,
					riserTop,
					zMin
				], [
					0,
					0,
					-1
				], midX, midZ, uvWall);
			}
		} else {
			const dxSpan = cw.x1 - cw.x0;
			const dzSpan = cw.z1 - cw.z0;
			const dy = cw.y1 - cw.y0;
			let nTop = [
				0,
				1,
				0
			];
			if (cw.slope === 1) {
				const l = Math.hypot(dzSpan, dy);
				nTop = [
					0,
					dzSpan / l,
					dy / l
				];
			} else if (cw.slope === 2) {
				const l = Math.hypot(dzSpan, dy);
				nTop = [
					0,
					dzSpan / l,
					-dy / l
				];
			} else if (cw.slope === 3) {
				const l = Math.hypot(dxSpan, dy);
				nTop = [
					-dy / l,
					dxSpan / l,
					0
				];
			} else if (cw.slope === 4) {
				const l = Math.hypot(dxSpan, dy);
				nTop = [
					dy / l,
					dxSpan / l,
					0
				];
			}
			emitArbitraryQuad(floorKey, [
				cw.x0,
				ySW,
				cw.z1
			], [
				cw.x1,
				ySE,
				cw.z1
			], [
				cw.x1,
				yNE,
				cw.z0
			], [
				cw.x0,
				yNW,
				cw.z0
			], nTop, midX, midZ, uvFlat);
		}
		emitArbitraryQuad(wallKey, [
			cw.x0,
			yNW - thick,
			cw.z0
		], [
			cw.x1,
			yNE - thick,
			cw.z0
		], [
			cw.x1,
			ySE - thick,
			cw.z1
		], [
			cw.x0,
			ySW - thick,
			cw.z1
		], [
			0,
			-1,
			0
		], midX, midZ, uvFlat);
		if (!isCatwalkStairs) {
			emitArbitraryQuad(wallKey, [
				cw.x0,
				yNW - thick,
				cw.z0
			], [
				cw.x0,
				ySW - thick,
				cw.z1
			], [
				cw.x0,
				ySW,
				cw.z1
			], [
				cw.x0,
				yNW,
				cw.z0
			], [
				-1,
				0,
				0
			], midX, midZ, uvWall);
			emitArbitraryQuad(wallKey, [
				cw.x1,
				ySE - thick,
				cw.z1
			], [
				cw.x1,
				yNE - thick,
				cw.z0
			], [
				cw.x1,
				yNE,
				cw.z0
			], [
				cw.x1,
				ySE,
				cw.z1
			], [
				1,
				0,
				0
			], midX, midZ, uvWall);
		}
		emitArbitraryQuad(wallKey, [
			cw.x1,
			yNE - thick,
			cw.z0
		], [
			cw.x0,
			yNW - thick,
			cw.z0
		], [
			cw.x0,
			yNW,
			cw.z0
		], [
			cw.x1,
			yNE,
			cw.z0
		], [
			0,
			0,
			-1
		], midX, midZ, uvWall);
		emitArbitraryQuad(wallKey, [
			cw.x0,
			ySW - thick,
			cw.z1
		], [
			cw.x1,
			ySE - thick,
			cw.z1
		], [
			cw.x1,
			ySE,
			cw.z1
		], [
			cw.x0,
			ySW,
			cw.z1
		], [
			0,
			0,
			1
		], midX, midZ, uvWall);
		if (cw.pillars) {
			const highZ = cw.slope === 1 ? cw.z0 + 1 : cw.z1 - 1;
			const highY = topAt(midX, highZ) - thick;
			const gY = level.floorAt(midX, highZ);
			if (highY - gY > .5) emitBoxBlock(wallKey, midX, gY, highZ, 1.05, highY - gY - .01, 1.05, midX, midZ);
			const midY = topAt(midX, midZ) - thick;
			const gMid = level.floorAt(midX, midZ);
			if (midY - gMid > 1.2) emitBoxBlock(wallKey, midX, gMid, midZ, .85, midY - gMid - .01, .85, midX, midZ);
		}
	};
	const emitObstacle = (ob) => {
		const cx = (ob.x0 + ob.x1) * .5;
		const cz = (ob.z0 + ob.z1) * .5;
		const w = ob.x1 - ob.x0;
		const d = ob.z1 - ob.z0;
		const h = ob.maxY - ob.minY;
		if (ob.kind === "drawbridge_rail") {
			emitBoxBlock("wood", cx, ob.minY + h * .58, cz, w * .85, h * .36, d, cx, cz, true);
			emitBoxBlock("wood", cx, ob.minY, cz, w * .92, h * .28, d, cx, cz, false);
			const posts = Math.max(3, Math.floor(d / 3.8));
			for (let k = 0; k <= posts; k++) {
				const pz = ob.z0 + .35 + (d - .7) * k / posts;
				emitBoxBlock("iron", cx, ob.minY, pz, w * 1.05, h + .16, .34, cx, cz, false);
			}
			return;
		}
		// temple columns and roofs are drawn as round shapes by HeavenView (the boxes are only for collision)
		if (ob.kind === "temple_column") return;
		const wallKey = ob.kind === "iron_truss" ? "iron" : "wall_" + ob.theme;
		emitBoxBlock(wallKey, cx, ob.minY, cz, w, h, d, cx, cz, true);
		if (ob.kind === "arch_beam") {
			const haunchW = Math.min(w * .14, 4.2);
			const haunchH = 2.4;
			emitBoxBlock(wallKey, ob.x0 + haunchW * .5 - .02, ob.minY - haunchH, cz, haunchW + .04, haunchH + .04, d * 1.08, cx, cz, true);
			emitBoxBlock(wallKey, ob.x1 - haunchW * .5 + .02, ob.minY - haunchH, cz, haunchW + .04, haunchH + .04, d * 1.08, cx, cz, true);
			emitBoxBlock(wallKey, cx, ob.maxY - .02, cz, Math.min(3.2, w * .12), 1.42, d * 1.15, cx, cz, false);
		} else if (ob.kind === "stump") {
			emitBoxBlock(wallKey, cx, ob.minY, cz, w * 1.22, Math.min(1.1, Math.max(.2, h - .08)), d * 1.22, cx, cz, false);
			emitBoxBlock(wallKey, cx, ob.maxY - .15, cz, w * 1.06, .3, d * 1.06, cx, cz, false);
		} else if (ob.kind === "log") {
			emitBoxBlock(wallKey, cx, ob.minY, cz, w * 1.04, Math.min(.7, Math.max(.2, h - .08)), d * 1.18, cx, cz, false);
			emitBoxBlock(wallKey, cx, ob.maxY - .46, cz, w * .96, .52, d * 1.06, cx, cz, false);
		} else if (ob.kind === "rubble") {
			emitBoxBlock(wallKey, cx, ob.minY, cz, w * 1.1, Math.min(.9, Math.max(.2, h - .08)), d * 1.5, cx, cz, false);
			emitBoxBlock(wallKey, cx + w * .22, ob.maxY - .35, cz, w * .5, .7, d * 1.12, cx, cz, false);
		} else if (ob.kind === "monolith") {
			emitBoxBlock(wallKey, cx, ob.minY, cz, w * 1.25, Math.min(.9, Math.max(.2, h - .08)), d * 1.25, cx, cz, false);
			emitBoxBlock(wallKey, cx, ob.maxY - .02, cz, w * .62, 1.37, d * .62, cx, cz, false);
		} else if (ob.kind === "iron_truss") {
			const spikes = Math.max(3, Math.floor(w / 8));
			for (let k = 0; k < spikes; k++) {
				const px = ob.x0 + (k + .5) * w / spikes;
				emitBoxBlock("iron", px, ob.minY - 1.52, cz, .38, 1.56, .38, cx, cz, true);
				emitBoxBlock("iron", px, ob.minY - 1.78, cz, 1.35, .3, 1.35, cx, cz, true);
			}
		}
	};
	const dirs = [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	];
	const forest = prepareForestEdges(level);
	// SOLID MASS (Johnny: rooms seen from the air had missing walls, roofs and floors sticking out; yard pillars were
	// hollow on top). The grid's solid cells are drawn as real blocks: every solid cell beside an open cell gets a
	// stone top at the height of the tallest wall next to it (thin solid gaps between rooms are filled in too), and
	// a side face wherever the block stands higher than what is next to it (a lower roof, a yard wall top, a
	// shorter block) or runs down to open air. Forest edges, cloud regions and the round towers have their own scenery.
	{
		const N = level.size;
		level.ensureRoofGrid();
		const H = level._roofMassH;
		const base = level._roofMassBase;
		const keyOf = level._roofMassKey;
		const skip = level._roofMassSkip;
		level._bridgeIds ||= new Set(level.regions.filter((r) => r.bridge).map((r) => r.id));
		const towerOpen = (j, x, z) => {
			if (!level.towers || !level.towers.length) return false;
			const id = level.regionOf[j];
			if ((level._towerCellIds && level._towerCellIds.has(id)) || level._bridgeIds.has(id)) return true;
			return level.towers.some((T) => Math.hypot(x - T.cx, z - T.cz) < T.ROUT + 3);
		};
		// the Moon Throne room and its connecting exit corridor have their own grounded exterior (buildTowerExitHouse)
		const ownScenery = (j, x, z) => {
			const id = level.regionOf[j];
			return level.theme[j] === "forest" || cloudyIds.has(id) || id === "L3:exit_room" || id === "L3:tw_exit_corr" || id === "tw_exit_corr" || towerOpen(j, x, z);
		};
		const uvWallOf = (nx, nz) => (x, y, z) => [(x * Math.abs(nz) + z * Math.abs(nx)) / uvScale, y / uvScale];
		// a vertical face on the side of solid cell (cx, cz) that looks out in direction (dx, dz), from y0 up to y1
		const sideFace = (key, cx, cz, dx, dz, y0, y1) => {
			const h = y1 - y0;
			if (h < .05) return;
			const ox = cx + dx, oz = cz + dz, wx = ox * cs, wz = oz * cs;
			const nx = dx, nz = dz;
			const ex = -dx > 0 ? wx + cs : wx, ez = -dz > 0 ? wz + cs : wz;
			const tx = nz, tz = -nx;
			let sx, sz, ux, uz;
			if (dx !== 0) { sx = ex; sz = tz > 0 ? wz : wz + cs; ux = 0; uz = tz * cs; }
			else { sz = ez; sx = tx > 0 ? wx : wx + cs; ux = tx * cs; uz = 0; }
			const segY = Math.max(1, Math.ceil(h / 4));
			emitQuad(key, sx, y0, sz, ux, 0, uz, 0, h / segY, 0, 1, segY, [nx, 0, nz], wx + cs / 2, wz + cs / 2, uvWallOf(nx, nz));
		};
		for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
			const i = level.idx(cx, cz);
			if (Number.isNaN(H[i])) continue;
			const top = H[i], key = keyOf[i], wx = cx * cs, wz = cz * cs;
			const groundBottom = (key === "wall_gold" || key === "wall_cloud") ? base[i] - 4 : Math.min(-2, base[i] - 4);
			emitQuad(key, wx, top + .03, wz, 0, 0, cs, cs, 0, 0, 1, 1, [0, 1, 0], wx + cs / 2, wz + cs / 2, uvFlat);
			for (const [dx, dz] of dirs) {
				const nx = cx + dx, nz = cz + dz;
				if (!level.inBounds(nx, nz)) { sideFace(key, cx, cz, dx, dz, groundBottom, top + .03); continue; }
				const j = level.idx(nx, nz);
				if (level.isSolid(nx, nz)) {
					if (skip[j]) continue;
					// a lower block next door: face down to its top; nothing there: face all the way down to the ground
					if (!Number.isNaN(H[j])) sideFace(key, cx, cz, dx, dz, H[j] + .03, top + .03);
					else sideFace(key, cx, cz, dx, dz, groundBottom, top + .03);
				} else if (!ownScenery(j, (nx + .5) * cs, (nz + .5) * cs)) {
					// an open cell whose own wall stops lower: close the step above it
					const wt = level.wallTopAt(nx, nz);
					sideFace(key, cx, cz, dx, dz, wt, top + .03);
				}
			}
		}
	}
	for (let cz = 0; cz < level.size; cz++) for (let cx = 0; cx < level.size; cx++) {
		if (level.isSolid(cx, cz)) continue;
		const i = level.idx(cx, cz);
		const theme = level.theme[i];
		const wallTop = level.wallTopAt(cx, cz);
		const isOut = level.outdoor[i] === 1;
		const isPit = level.pit[i] === 1;
		const sDir = level.slopeDir[i];
		const isStairs = level.isStairsCell[i] === 1;
		const wx = cx * cs;
		const wz = cz * cs;
		const midX = wx + cs * .5;
		const midZ = wz + cs * .5;
		const floorKey = isPit ? level.regionOf[i] === "blood_chasm" ? "floor_blood" : "floor_crypt" : "floor_" + theme;
		const wallKey = "wall_" + theme;
		// level 3: square grid cells of a round tower that cross its wall ring stuck out through the OUTSIDE of the
		// wall (floor / ceiling tiles visible from the walkways and bridges). Draw them as small tiles and keep only
		// the ones fully inside the outer wall face (the part between the inner and outer face is hidden in the wall).
		const ringT = level._towerCellIds && level._towerCellIds.has(level.regionOf[i]) ? (level.towers || []).find((T) => Math.hypot(midX - T.cx, midZ - T.cz) < T.ROUT + cs) : null;
		const clipped = ringT && [[wx, wz], [wx + cs, wz], [wx, wz + cs], [wx + cs, wz + cs]].some(([x, z]) => Math.hypot(x - ringT.cx, z - ringT.cz) > ringT.ROUT - .1);
		const clipTiles = (key, y, ny) => {
			const n = 8, st = cs / n, lim = ringT.ROUT - .1;
			for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
				const x0 = wx + a * st, z0 = wz + b * st;
				// tiles in a doorway tunnel through the wall stay (its floor runs right out to the outer face)
				// tiles in a doorway (through the wall and out to the next room) stay, but only for a doorway at this
				// floor's own height (a high deck doorway must not leave a strip of floor jutting out at ground level)
				const inDoor = level.towerOpenAt(x0 + st / 2, z0 + st / 2, y + .4, ringT);
				if (!inDoor && [[x0, z0], [x0 + st, z0], [x0, z0 + st], [x0 + st, z0 + st]].some(([x, z]) => Math.hypot(x - ringT.cx, z - ringT.cz) > lim)) continue;
				if (ny > 0) emitQuad(key, x0, y, z0 + st, st, 0, 0, 0, 0, -st, 1, 1, [0, 1, 0], midX, midZ, uvFlat);
				else emitQuad(key, x0, y, z0, st, 0, 0, 0, 0, st, 1, 1, [0, -1, 0], midX, midZ, uvFlat);
			}
		};
		const lavaCell = isPit && level.isLavaCell && level.isLavaCell(cx, cz);
		if (lavaCell) emitLavaCell(cx, cz, theme);
		if (sDir === 0 && clipped) {
			clipTiles(floorKey, level.floorY[i], 1);
			if (!isOut) clipTiles("ceil_" + theme, wallTop, -1);
			continue;
		}
		if (lavaCell) {
			// drawn by emitLavaCell above (round shore + molten surface)
		} else if (sDir === 0) {
			const fy = level.floorY[i];
			emitQuad(floorKey, wx, fy, wz + cs, subStep, 0, 0, 0, 0, -subStep, LIT_SUBDIV, LIT_SUBDIV, [
				0,
				1,
				0
			], midX, midZ, uvFlat);
		} else if (isStairs) {
			const steps = 4;
			const y0 = level.floorStartY[i];
			const y1 = level.floorEndY[i];
			const dyStep = (y1 - y0) / steps;
			const stepLen = cs / steps;
			const rising = y1 >= y0;
			const emitCheekTri = (a, b, c, n, uvFn) => {
				const ux2 = b[0] - a[0], uy2 = b[1] - a[1], uz2 = b[2] - a[2];
				const vx2 = c[0] - a[0], vy2 = c[1] - a[1], vz2 = c[2] - a[2];
				const dot = (uy2 * vz2 - uz2 * vy2) * n[0] + (uz2 * vx2 - ux2 * vz2) * n[1] + (ux2 * vy2 - uy2 * vx2) * n[2];
				if (dot < 0) emitArbitraryQuad(wallKey, a, c, b, b, n, midX, midZ, uvFn);
				else emitArbitraryQuad(wallKey, a, b, c, c, n, midX, midZ, uvFn);
			};
			const needsStairCheek = (sdx, sdz) => {
				const nxC = cx + sdx, nzC = cz + sdz;
				if (!level.inBounds(nxC, nzC) || level.isSolid(nxC, nzC)) return false;
				const ni2 = level.idx(nxC, nzC);
				if (level.isStairsCell[ni2] === 1 && level.slopeDir[ni2] === sDir && Math.abs(level.floorStartY[ni2] - y0) < .02 && Math.abs(level.floorEndY[ni2] - y1) < .02) return false;
				const [eA, eB] = cellEdgeHeights(level, nxC, nzC, -sdx, -sdz);
				return Math.min(eA, eB) < Math.max(y0, y1) - .02;
			};
			const cheekLeft = sDir === 1 || sDir === 2 ? needsStairCheek(-1, 0) : needsStairCheek(0, -1);
			const cheekRight = sDir === 1 || sDir === 2 ? needsStairCheek(1, 0) : needsStairCheek(0, 1);
			const uvCheekZ = (_x, y, z) => [z / uvScale, y / uvScale];
			const uvCheekX = (x, y) => [x / uvScale, y / uvScale];
			for (let st = 0; st < steps; st++) {
				const yLow = y0 + dyStep * st;
				const yHigh = y0 + dyStep * (st + 1);
				const treadY = rising ? yHigh : yLow;
				const riserBot = Math.min(yLow, yHigh);
				const riserTop = Math.max(yLow, yHigh);
				if (sDir === 1) {
					const zNear = wz + cs - st * stepLen;
					const zFar = zNear - stepLen;
					emitArbitraryQuad(floorKey, [
						wx,
						treadY,
						zNear
					], [
						wx + cs,
						treadY,
						zNear
					], [
						wx + cs,
						treadY,
						zFar
					], [
						wx,
						treadY,
						zFar
					], [
						0,
						1,
						0
					], midX, midZ, uvFlat);
					const rz = rising ? zNear : zFar;
					if (rising) emitArbitraryQuad(wallKey, [
						wx,
						riserBot,
						rz
					], [
						wx + cs,
						riserBot,
						rz
					], [
						wx + cs,
						riserTop,
						rz
					], [
						wx,
						riserTop,
						rz
					], [
						0,
						0,
						1
					], midX, midZ, (x, y) => [x / uvScale, y / uvScale]);
					else emitArbitraryQuad(wallKey, [
						wx + cs,
						riserBot,
						rz
					], [
						wx,
						riserBot,
						rz
					], [
						wx,
						riserTop,
						rz
					], [
						wx + cs,
						riserTop,
						rz
					], [
						0,
						0,
						-1
					], midX, midZ, (x, y) => [x / uvScale, y / uvScale]);
					const zBot = rising ? zNear : zFar;
					const zTop = rising ? zFar : zNear;
					if (cheekLeft) emitCheekTri([wx, riserBot, zBot], [wx, riserTop, zBot], [wx, riserTop, zTop], [-1, 0, 0], uvCheekZ);
					if (cheekRight) emitCheekTri([wx + cs, riserBot, zBot], [wx + cs, riserTop, zBot], [wx + cs, riserTop, zTop], [1, 0, 0], uvCheekZ);
				} else if (sDir === 2) {
					const zNear = wz + st * stepLen;
					const zFar = zNear + stepLen;
					emitArbitraryQuad(floorKey, [
						wx,
						treadY,
						zFar
					], [
						wx + cs,
						treadY,
						zFar
					], [
						wx + cs,
						treadY,
						zNear
					], [
						wx,
						treadY,
						zNear
					], [
						0,
						1,
						0
					], midX, midZ, uvFlat);
					const rz = rising ? zNear : zFar;
					if (rising) emitArbitraryQuad(wallKey, [
						wx + cs,
						riserBot,
						rz
					], [
						wx,
						riserBot,
						rz
					], [
						wx,
						riserTop,
						rz
					], [
						wx + cs,
						riserTop,
						rz
					], [
						0,
						0,
						-1
					], midX, midZ, (x, y) => [x / uvScale, y / uvScale]);
					else emitArbitraryQuad(wallKey, [
						wx,
						riserBot,
						rz
					], [
						wx + cs,
						riserBot,
						rz
					], [
						wx + cs,
						riserTop,
						rz
					], [
						wx,
						riserTop,
						rz
					], [
						0,
						0,
						1
					], midX, midZ, (x, y) => [x / uvScale, y / uvScale]);
					const zBot = rising ? zNear : zFar;
					const zTop = rising ? zFar : zNear;
					if (cheekLeft) emitCheekTri([wx, riserBot, zBot], [wx, riserTop, zBot], [wx, riserTop, zTop], [-1, 0, 0], uvCheekZ);
					if (cheekRight) emitCheekTri([wx + cs, riserBot, zBot], [wx + cs, riserTop, zBot], [wx + cs, riserTop, zTop], [1, 0, 0], uvCheekZ);
				} else if (sDir === 3) {
					const xNear = wx + st * stepLen;
					const xFar = xNear + stepLen;
					emitArbitraryQuad(floorKey, [
						xNear,
						treadY,
						wz + cs
					], [
						xFar,
						treadY,
						wz + cs
					], [
						xFar,
						treadY,
						wz
					], [
						xNear,
						treadY,
						wz
					], [
						0,
						1,
						0
					], midX, midZ, uvFlat);
					const rx = rising ? xNear : xFar;
					if (rising) emitArbitraryQuad(wallKey, [
						rx,
						riserBot,
						wz
					], [
						rx,
						riserBot,
						wz + cs
					], [
						rx,
						riserTop,
						wz + cs
					], [
						rx,
						riserTop,
						wz
					], [
						-1,
						0,
						0
					], midX, midZ, (_x, y, z) => [z / uvScale, y / uvScale]);
					else emitArbitraryQuad(wallKey, [
						rx,
						riserBot,
						wz + cs
					], [
						rx,
						riserBot,
						wz
					], [
						rx,
						riserTop,
						wz
					], [
						rx,
						riserTop,
						wz + cs
					], [
						1,
						0,
						0
					], midX, midZ, (_x, y, z) => [z / uvScale, y / uvScale]);
					const xBot = rising ? xNear : xFar;
					const xTop = rising ? xFar : xNear;
					if (cheekLeft) emitCheekTri([xBot, riserBot, wz], [xBot, riserTop, wz], [xTop, riserTop, wz], [0, 0, -1], uvCheekX);
					if (cheekRight) emitCheekTri([xBot, riserBot, wz + cs], [xBot, riserTop, wz + cs], [xTop, riserTop, wz + cs], [0, 0, 1], uvCheekX);
				} else {
					const xNear = wx + cs - st * stepLen;
					const xFar = xNear - stepLen;
					emitArbitraryQuad(floorKey, [
						xFar,
						treadY,
						wz + cs
					], [
						xNear,
						treadY,
						wz + cs
					], [
						xNear,
						treadY,
						wz
					], [
						xFar,
						treadY,
						wz
					], [
						0,
						1,
						0
					], midX, midZ, uvFlat);
					const rx = rising ? xNear : xFar;
					if (rising) emitArbitraryQuad(wallKey, [
						rx,
						riserBot,
						wz + cs
					], [
						rx,
						riserBot,
						wz
					], [
						rx,
						riserTop,
						wz
					], [
						rx,
						riserTop,
						wz + cs
					], [
						1,
						0,
						0
					], midX, midZ, (_x, y, z) => [z / uvScale, y / uvScale]);
					else emitArbitraryQuad(wallKey, [
						rx,
						riserBot,
						wz
					], [
						rx,
						riserBot,
						wz + cs
					], [
						rx,
						riserTop,
						wz + cs
					], [
						rx,
						riserTop,
						wz
					], [
						-1,
						0,
						0
					], midX, midZ, (_x, y, z) => [z / uvScale, y / uvScale]);
					const xBot = rising ? xNear : xFar;
					const xTop = rising ? xFar : xNear;
					if (cheekLeft) emitCheekTri([xBot, riserBot, wz], [xBot, riserTop, wz], [xTop, riserTop, wz], [0, 0, -1], uvCheekX);
					if (cheekRight) emitCheekTri([xBot, riserBot, wz + cs], [xBot, riserTop, wz + cs], [xTop, riserTop, wz + cs], [0, 0, 1], uvCheekX);
				}
			}
		} else {
			const y0 = level.floorStartY[i];
			const y1 = level.floorEndY[i];
			const dy = y1 - y0;
			const slopeLen = Math.hypot(cs, dy);
			if (sDir === 1) {
				const n = [
					0,
					cs / slopeLen,
					dy / slopeLen
				];
				emitQuad(floorKey, wx, y0, wz + cs, subStep, 0, 0, 0, dy / LIT_SUBDIV, -subStep, LIT_SUBDIV, LIT_SUBDIV, n, midX, midZ, uvFlat);
			} else if (sDir === 2) {
				const n = [
					0,
					cs / slopeLen,
					-dy / slopeLen
				];
				emitQuad(floorKey, wx, y1, wz + cs, subStep, 0, 0, 0, -dy / LIT_SUBDIV, -subStep, LIT_SUBDIV, LIT_SUBDIV, n, midX, midZ, uvFlat);
			} else if (sDir === 3) {
				const n = [
					-dy / slopeLen,
					cs / slopeLen,
					0
				];
				emitQuad(floorKey, wx, y0, wz + cs, subStep, dy / LIT_SUBDIV, 0, 0, 0, -subStep, LIT_SUBDIV, LIT_SUBDIV, n, midX, midZ, uvFlat);
			} else {
				const n = [
					dy / slopeLen,
					cs / slopeLen,
					0
				];
				emitQuad(floorKey, wx, y1, wz + cs, subStep, -dy / LIT_SUBDIV, 0, 0, 0, -subStep, LIT_SUBDIV, LIT_SUBDIV, n, midX, midZ, uvFlat);
			}
		}
		if (!isOut && level.hellCeilRoom && level.hellCeilRoom(cx, cz)) emitHellCeil("ceil_" + theme, cx, cz, wallTop);
		else if (!isOut) emitQuad("ceil_" + theme, wx, wallTop, wz, subStep, 0, 0, 0, 0, subStep, LIT_SUBDIV, LIT_SUBDIV, [
			0,
			-1,
			0
		], midX, midZ, uvFlat);
		// ROOF (Johnny's "graphic cutoff"): the top side of an indoor ceiling, so a room seen from above (title camera,
		// tower tops, outdoor courtyards) is a solid stone roof instead of an open box with its top sliced off
		if (!isOut && theme !== "forest" && !(level._towerCellIds && level._towerCellIds.has(level.regionOf[i])) && level.regionOf[i] !== "L3:exit_room" && !(level.towers && level.towers.length && level.towers.some((T) => Math.hypot(midX - T.cx, midZ - T.cz) < T.ROUT + 1))) emitQuad("wall_" + theme, wx, wallTop + .03, wz, 0, 0, cs, cs, 0, 0, 1, 1, [0, 1, 0], midX, midZ, uvFlat);
		// level 3: the round tower wall replaces grid walls inside the wall ring
		// (sky-bridges too: their parapets are drawn as one clean piece by buildBridgeMesh)
		level._bridgeIds ||= new Set(level.regions.filter((r) => r.bridge).map((r) => r.id));
		const towerCell = (level._towerCellIds && level._towerCellIds.has(level.regionOf[i])) || level._bridgeIds.has(level.regionOf[i]);
		for (const [dx, dz] of dirs) {
			if (towerCell) continue;
			const nxCell = cx + dx;
			const nzCell = cz + dz;
			const nx = -dx;
			const nz = -dz;
			const edgeX = dx > 0 ? wx + cs : dx < 0 ? wx : 0;
			const edgeZ = dz > 0 ? wz + cs : dz < 0 ? wz : 0;
			const tx = nz;
			const tz = -nx;
			let sx;
			let sz;
			let ux;
			let uz;
			if (dx !== 0) {
				sx = edgeX;
				sz = tz > 0 ? wz : wz + cs;
				ux = 0;
				uz = tz * subStep;
			} else {
				sz = edgeZ;
				sx = tx > 0 ? wx : wx + cs;
				ux = tx * subStep;
				uz = 0;
			}
			const [curA, curB] = cellEdgeHeights(level, cx, cz, dx, dz);
			const curFloorMin = Math.min(curA, curB);
			if (level.isSolid(nxCell, nzCell) && theme === "forest") {
				// forest ravine pit: close the cliff wall from pit floor up to ground level (y = 0) so no gap shows under the forest band
				if (isPit && curFloorMin < -.05) {
					const cliffH = 0 - curFloorMin;
					const segY = Math.max(1, Math.ceil(cliffH / 1.4));
					emitQuad("wall_crypt", sx, curFloorMin, sz, ux, 0, uz, 0, cliffH / segY, 0, LIT_SUBDIV, segY, [
						nx,
						0,
						nz
					], midX, midZ, (x, y, z) => [(x * Math.abs(nz) + z * Math.abs(nx)) / uvScale, y / uvScale]);
				}
				// forest: no wall above ground here; a band of trees stands behind this edge instead
				if (!forest.islandOf.has(level.idx(nxCell, nzCell))) forest.edges.push({ x: sx, z: sz, tx: Math.sign(ux), tz: Math.sign(uz), nx: dx, nz: dz, y0: isPit ? 0 : curFloorMin, y1: wallTop });
				continue;
			}
			// cloud regions: no walls at all against solid cells (cloud banks hide the edge)
			if (level.isSolid(nxCell, nzCell) && cloudyIds.has(level.regionOf[i])) continue;
			if (level.isSolid(nxCell, nzCell)) {
				const yStart = curFloorMin;
				const h = wallTop - yStart;
				if (h > .05) {
					const segY = Math.max(1, Math.ceil(h / .9));
					emitQuad(wallKey, sx, yStart, sz, ux, 0, uz, 0, h / segY, 0, LIT_SUBDIV, segY, [
						nx,
						0,
						nz
					], midX, midZ, (x, y, z) => [(x * Math.abs(nz) + z * Math.abs(nx)) / uvScale, y / uvScale]);
				}
				// battlements on outdoor walls, skipping solid cells whose roof mass rises higher than this wall
				const solidMassH = level.inBounds(nxCell, nzCell) && level._roofMassH ? level._roofMassH[level.idx(nxCell, nzCell)] : NaN;
				if (isOut && !(level.regionOf[i] || "").includes("tw_bridge_") && theme !== "gold" && !(solidMassH > wallTop + .05)) {
					const merlonW = dx !== 0 ? .6 : 1.55;
					const merlonD = dz !== 0 ? .6 : 1.55;
					const mxBase = dx !== 0 ? edgeX + dx * .31 : wx + cs * .5;
					const mzBase = dz !== 0 ? edgeZ + dz * .31 : wz + cs * .5;
					const offset = cs * .26;
					const mY = wallTop + .03;
					if (dx !== 0) {
						emitBoxBlock(wallKey, mxBase, mY, mzBase - offset, merlonW, 1.32, merlonD, midX, midZ);
						emitBoxBlock(wallKey, mxBase, mY, mzBase + offset, merlonW, 1.32, merlonD, midX, midZ);
					} else {
						emitBoxBlock(wallKey, mxBase - offset, mY, mzBase, merlonW, 1.32, merlonD, midX, midZ);
						emitBoxBlock(wallKey, mxBase + offset, mY, mzBase, merlonW, 1.32, merlonD, midX, midZ);
					}
				}
				continue;
			}
			// cloud regions draw no step-up walls either (the cloud path used to raise a tall stone pillar above the
			// tower's golden gate, from the Moon Throne room's ceiling up to the cloud "sky" height)
			if (cloudyIds.has(level.regionOf[i])) continue;
			const ni = level.idx(nxCell, nzCell);
			// forest canopy height (~34 m) must not spawn a floating vertical bark billboard over stone tunnel mouths;
			// solid 3D stone gatehouse portals are emitted below via findForestPassageMouths(level).
			if (theme === "forest" && level.theme[ni] !== "forest") continue;
			const nbrOut = level.outdoor[ni] === 1;
			const nbrTop = level.wallTopAt(nxCell, nzCell);
			if (!nbrOut && nbrTop < wallTop - .05) {
				const yStart = nbrTop;
				const yTop = wallTop + .03;
				const hTop = yTop - yStart;
				const segY = Math.max(1, Math.ceil(hTop / .9));
				const uvWallStep = (x, y, z) => [(x * Math.abs(nz) + z * Math.abs(nx)) / uvScale, y / uvScale];
				const uvWallCap = (x, y, z) => [(x * Math.abs(nx) + z * Math.abs(nz)) / uvScale, y / uvScale];
				const isParapet = isOut && !(level.regionOf[i] || "").includes("tw_bridge_") && theme !== "gold";
				const thick = isParapet ? .62 : .32;
				const ex = sx + ux * LIT_SUBDIV;
				const ez = sz + uz * LIT_SUBDIV;
				// inward face (single face, never duplicated with a coplanar box)
				emitQuad(wallKey, sx, yStart, sz, ux, 0, uz, 0, hTop / segY, 0, LIT_SUBDIV, segY, [
					nx,
					0,
					nz
				], midX, midZ, uvWallStep);
				// outward face offset by full wall thickness
				emitQuad(wallKey, ex + dx * thick, yStart, ez + dz * thick, -ux, 0, -uz, 0, hTop / segY, 0, LIT_SUBDIV, segY, [
					dx,
					0,
					dz
				], midX + dx * cs * .5, midZ + dz * cs * .5, uvWallStep);
				// texture-wrapped top cap closing the thickness
				emitArbitraryQuad(wallKey, [
					sx,
					yTop,
					sz
				], [
					ex,
					yTop,
					ez
				], [
					ex + dx * thick,
					yTop,
					ez + dz * thick
				], [
					sx + dx * thick,
					yTop,
					sz + dz * thick
				], [
					0,
					1,
					0
				], midX, midZ, uvFlat);
				// texture-wrapped side end caps wherever this step-up wall ends in open air
				const hasNeighborWall = (acx, acz) => {
					if (!level.inBounds(acx, acz)) return true;
					const ai = level.idx(acx, acz);
					if (level.isSolid(acx, acz)) return level._roofMassH ? !Number.isNaN(level._roofMassH[ai]) && level._roofMassH[ai] >= wallTop - .05 : true;
					if (cloudyIds.has(level.regionOf[ai])) return false;
					const anx = acx + dx, anz = acz + dz;
					if (!level.inBounds(anx, anz) || level.isSolid(anx, anz)) return false;
					const ani = level.idx(anx, anz);
					return level.outdoor[ani] !== 1 && Math.abs(level.wallTopAt(acx, acz) - wallTop) < .05 && level.wallTopAt(anx, anz) < wallTop - .05;
				};
				if (!hasNeighborWall(cx - tx, cz - tz)) {
					emitArbitraryQuad(wallKey, [
						sx + dx * thick,
						yStart,
						sz + dz * thick
					], [
						sx,
						yStart,
						sz
					], [
						sx,
						yTop,
						sz
					], [
						sx + dx * thick,
						yTop,
						sz + dz * thick
					], [
						-tx,
						0,
						-tz
					], midX, midZ, uvWallCap);
				}
				if (!hasNeighborWall(cx + tx, cz + tz)) {
					emitArbitraryQuad(wallKey, [
						ex,
						yStart,
						ez
					], [
						ex + dx * thick,
						yStart,
						ez + dz * thick
					], [
						ex + dx * thick,
						yTop,
						ez + dz * thick
					], [
						ex,
						yTop,
						ez
					], [
						tx,
						0,
						tz
					], midX, midZ, uvWallCap);
				}
				if (isParapet) {
					const merlonW = dx !== 0 ? .6 : 1.55;
					const merlonD = dz !== 0 ? .6 : 1.55;
					const mxBase = dx !== 0 ? edgeX + dx * .31 : wx + cs * .5;
					const mzBase = dz !== 0 ? edgeZ + dz * .31 : wz + cs * .5;
					const offset = cs * .26;
					if (dx !== 0) {
						emitBoxBlock(wallKey, mxBase, yTop, mzBase - offset, merlonW, 1.32, merlonD, midX, midZ);
						emitBoxBlock(wallKey, mxBase, yTop, mzBase + offset, merlonW, 1.32, merlonD, midX, midZ);
					} else {
						emitBoxBlock(wallKey, mxBase - offset, yTop, mzBase, merlonW, 1.32, merlonD, midX, midZ);
						emitBoxBlock(wallKey, mxBase + offset, yTop, mzBase, merlonW, 1.32, merlonD, midX, midZ);
					}
				}
			}
			// lava cells: skip square pit walls below shore (the round rock rim replaces them),
			// but still draw step-up walls where a higher floor, terrace, or ramp borders the lava pit
			const baseA = lavaCell ? (level._lavaShoreY ? level._lavaShoreY[i] : 0) : curA;
			const baseB = lavaCell ? (level._lavaShoreY ? level._lavaShoreY[i] : 0) : curB;
			const [nbrB, nbrA] = cellEdgeHeights(level, nxCell, nzCell, -dx, -dz);
			const topA = Math.max(baseA, nbrA);
			const topB = Math.max(baseB, nbrB);
			if (nbrA > baseA + .04 || nbrB > baseB + .04) {
				const ex0 = sx;
				const ez0 = sz;
				const ex1 = sx + ux * LIT_SUBDIV;
				const ez1 = sz + uz * LIT_SUBDIV;
				emitArbitraryQuad("wall_" + level.theme[ni], [
					ex0,
					baseA,
					ez0
				], [
					ex1,
					baseB,
					ez1
				], [
					ex1,
					topB,
					ez1
				], [
					ex0,
					topA,
					ez0
				], [
					nx,
					0,
					nz
				], midX, midZ, (x, y, z) => [(x * Math.abs(nz) + z * Math.abs(nx)) / uvScale, y / uvScale]);
			}
		}
	}
	for (const cw of level.catwalks) emitCatwalk(cw);
	for (const ob of level.obstacles) emitObstacle(ob);
	// forest: ground and canopy carry on in among the trees, so the gaps between trunks show more forest
	const FS = 2, fStep = cs / FS;
	for (const [i, b] of forest.band) {
		const bx = i % level.size, bz = Math.floor(i / level.size), wx = bx * cs, wz = bz * cs;
		emitQuad("floor_forest", wx, b.floor, wz + cs, fStep, 0, 0, 0, 0, -fStep, FS, FS, [0, 1, 0], wx + cs / 2, wz + cs / 2, uvFlat);
		emitQuad("ceil_forest", wx, b.top, wz, fStep, 0, 0, 0, 0, fStep, FS, FS, [0, -1, 0], wx + cs / 2, wz + cs / 2, uvFlat);
	}
	for (const [bx, bz, fy] of forest.outerFloor) {
		const wx = bx * cs, wz = bz * cs;
		emitQuad("floor_forest", wx, fy, wz + cs, cs, 0, 0, 0, 0, -cs, 1, 1, [0, 1, 0], wx + cs / 2, wz + cs / 2, uvFlat);
	}
	// 3D texture-wrapped Gothic stone gatehouse portals & overhead canopy closure at forest entrance/exit mouths
	const emitPortalBox = (key, x0, y0, z0, x1, y1, z1, sx, sz) => {
		if (x1 - x0 <= .01 || y1 - y0 <= .01 || z1 - z0 <= .01) return;
		emitBoxBlock(key, (x0 + x1) * .5, y0, (z0 + z1) * .5, x1 - x0, y1 - y0, z1 - z0, sx, sz, true);
	};
	for (const m of findForestPassageMouths(level)) {
		// close the 1-cell skylight notch in the forest overhead canopy right above the passage mouth
		emitQuad("ceil_forest", m.wx, m.forestCeil, m.wz, fStep, 0, 0, 0, 0, fStep, FS, FS, [0, -1, 0], m.wx + cs * .5, m.wz + cs * .5, uvFlat);
		const wallKey = "wall_" + m.theme;
		const alongX = m.dx !== 0;
		const sgn = alongX ? m.dx : m.dz;
		const aCenter = alongX ? m.wx + cs * .5 : m.wz + cs * .5;
		const cCenter = alongX ? m.wz + cs * .5 : m.wx + cs * .5;
		const aMouth = aCenter + sgn * (cs * .5);
		const aBack = aCenter - sgn * (cs * .5 + .55);
		const aFront = aMouth + sgn * .58;
		const aLo = Math.min(aBack, aFront), aHi = Math.max(aBack, aFront);
		const c0 = cCenter - cs * .5, c1 = cCenter + cs * .5;
		const wingW = 3.3;
		const sx = m.wx + cs * .5 + m.dx * cs * .5;
		const sz = m.wz + cs * .5 + m.dz * cs * .5;
		const putA = (aa0, aa1, cc0, cc1, y0, y1) => (
			alongX
				? emitPortalBox(wallKey, aa0, y0, cc0, aa1, y1, cc1, sx, sz)
				: emitPortalBox(wallKey, cc0, y0, aa0, cc1, y1, aa1, sx, sz)
		);
		// left & right solid 3D stone wing piers (0.02 m clear of inner tunnel walls to avoid z-fighting)
		putA(aLo, aHi, c0 - wingW, c0 - .02, m.floorY - 1.2, m.portalTop);
		putA(aLo, aHi, c1 + .02, c1 + wingW, m.floorY - 1.2, m.portalTop);
		// solid 3D stone header/lintel above the tunnel roof (also completely conceals raised iron exit door)
		putA(aLo, aHi, c0 - wingW, c1 + wingW, m.wallTop + .05, m.portalTop);
		// front architrave lip closing the 5 cm ceiling-to-lintel seam strictly outside the tunnel cell
		const fLo = Math.min(aMouth + sgn * .02, aFront), fHi = Math.max(aMouth + sgn * .02, aFront);
		putA(fLo, fHi, c0 - .04, c1 + .04, m.wallTop - .02, m.wallTop + .06);
		// stepped Gothic stone cornice cap atop the gatehouse facade
		putA(aLo - .18, aHi + .18, c0 - wingW - .25, c1 + wingW + .25, m.portalTop, m.portalTop + .45);
		// foundation threshold apron beneath the mouth so no underside slit shows from the forest clearing
		putA(aLo, aHi, c0 - wingW, c1 + wingW, m.floorY - 1.2, m.floorY - .02);
	}
	const group = new Group();
	group.name = "level";
	const levelMats = /* @__PURE__ */ new Map();
	for (const [, b] of buckets) {
		const key = b.matKey;
		if (b.idx.length === 0) continue;
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(b.pos, 3));
		geo.setAttribute("normal", new Float32BufferAttribute(b.norm, 3));
		geo.setAttribute("uv", new Float32BufferAttribute(b.uv, 2));
		geo.setIndex(b.idx);
		geo.computeBoundingSphere();
		const tex = atlas[key];
		const isWall = key.startsWith("wall_");
		const isCeil = key.startsWith("ceil_");
		const isFloor = key.startsWith("floor_");
		const isIron = key === "iron";
		const isWood = key === "wood";
		let lmat = levelMats.get(key);
		if (!lmat) {
			lmat = createRetroMaterial({
				map: tex,
				emissive: /^floor_(hell|rock)$/.test(key) ? .45 : 0,
				roughness: isIron ? .42 : isWood ? .76 : isFloor ? .78 : isWall ? .86 : .9,
				metalness: isIron ? .72 : isWood ? .06 : isFloor ? .08 : .04,
				bumpScale: isWall ? .045 : isFloor || isWood ? .035 : .025,
				shadowSide: isWall || isCeil ? 2 : void 0
			});
			levelMats.set(key, lmat);
		}
		const mesh = new Mesh(geo, lmat);
		mesh.name = key;
		mesh.receiveShadow = false;
		mesh.castShadow = false;
		mesh.frustumCulled = true;
		group.add(mesh);
	}
	for (const T of level.towers || []) group.add(buildTowerMesh(level, T));
	if (level.towerBridges && level.towerBridges.length) group.add(buildBridgeMesh(level));
	if (lavaTris.length) {
		const lg = new BufferGeometry();
		lg.setAttribute("position", new Float32BufferAttribute(lavaTris, 3));
		lg.computeBoundingSphere();
		const lavaMesh = new Mesh(lg, getLavaSurfaceMat());
		lavaMesh.name = "lava_surface";
		group.add(lavaMesh);
	}
	const towerGround = buildTowerGround(level);
	if (towerGround) group.add(towerGround);
	const exitHouse = buildTowerExitHouse(level);
	if (exitHouse) group.add(exitHouse);
	if (forest.edges.length || forest.islands.length) group.add(buildForestTrees(level, forest));
	const debris = buildForestDebris(level);
	if (debris) group.add(debris);
	return group;
}
/**
 * Fallen branches lying on the forest floor (looks only: no collision, never in anyone's way).
 * A few branch shapes (crooked stick + side twigs), scattered over open forest ground cells,
 * kept off slopes, stairs, pits, cover obstacles and away from doorways.
 */
function buildForestDebris(level) {
	const cs = level.cell;
	let seed = (level.seed >>> 0) * 31 + 7 || 1;
	const rand = (a, b) => {
		seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 3266489917 >>> 0;
		seed ^= seed >>> 13;
		return a + (b - a) * ((seed >>> 0) / 4294967296);
	};
	const spots = [];
	for (let cz = 0; cz < level.size; cz++) for (let cx = 0; cx < level.size; cx++) {
		if (level.isSolid(cx, cz)) continue;
		const i = level.idx(cx, cz);
		if (level.theme[i] !== "forest" || level.pit[i] === 1 || level.slopeDir[i] !== 0 || level.isStairsCell[i] === 1) continue;
		const n = rand(0, 1) < .55 ? 1 : rand(0, 1) < .5 ? 2 : 0;
		for (let k = 0; k < n; k++) {
			const x = (cx + rand(.15, .85)) * cs, z = (cz + rand(.15, .85)) * cs;
			let blocked = false;
			for (const ob of level.obstacles) if (x > ob.x0 - 1.2 && x < ob.x1 + 1.2 && z > ob.z0 - 1.2 && z < ob.z1 + 1.2) {
				blocked = true;
				break;
			}
			if (blocked) continue;
			spots.push({ x, z, y: level.floorY[i], rot: rand(0, Math.PI * 2), s: rand(.6, 1.35), v: Math.floor(rand(0, 4)), tilt: rand(-.06, .06), shade: rand(.75, 1.15) });
		}
	}
	if (!spots.length) return null;
	// branch shapes: crooked tapered stick with side twigs, lying flat (built along +X)
	const makeBranch = (v) => {
		let s2 = 1000 + v * 77;
		const r = () => (s2 = s2 * 16807 % 2147483647) / 2147483647;
		const parts = [];
		const stick = (x0, z0, ang, len, rad, depth) => {
			const n = 3;
			let x = x0, z = z0, a = ang;
			for (let i = 0; i < n; i++) {
				const l = len / n;
				const r0 = rad * (1 - i / n * .55), r1 = rad * (1 - (i + 1) / n * .55);
				const geo = new CylinderGeometry(r1, r0, l, 5, 1);
				geo.rotateZ(-Math.PI / 2);
				geo.translate(l / 2, 0, 0);
				geo.rotateY(-a);
				geo.translate(x, r0 * .8, z);
				parts.push(geo);
				if (depth < 1 && r() < .6) {
					const side = r() < .5 ? -1 : 1;
					stick(x + Math.cos(a) * l * .5, z + Math.sin(a) * l * .5, a + side * (.5 + r() * .5), len * (.3 + r() * .25), r1 * .55, depth + 1);
				}
				x += Math.cos(a) * l;
				z += Math.sin(a) * l;
				a += (r() - .5) * .45;
			}
		};
		stick(-.6, 0, 0, 1.2 + r() * .6, .035 + r() * .025, 0);
		const geo = mergeGeometries(parts.map((p) => p.toNonIndexed()));
		parts.forEach((p) => p.dispose());
		// bark texture runs along the stick
		const pos = geo.attributes.position, uv = geo.attributes.uv;
		for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 1.5 + pos.getZ(i) * .3, pos.getY(i) * 6 + (i % 5) * .2);
		geo.computeVertexNormals();
		return geo;
	};
	const mat = createRetroMaterial({ map: getTextures().wall_forest, roughness: .92, metalness: .03, bumpScale: .03 });
	const group = new Group();
	group.name = "forest_debris";
	const dummy = new Object3D();
	for (let v = 0; v < 4; v++) {
		const list = spots.filter((p) => p.v === v);
		if (!list.length) continue;
		const mesh = new InstancedMesh(makeBranch(v), mat, list.length);
		const shade = new Float32Array(list.length * 3);
		list.forEach((p, i) => {
			dummy.position.set(p.x, p.y + .005, p.z);
			dummy.rotation.set(p.tilt, p.rot, 0);
			dummy.scale.setScalar(p.s);
			dummy.updateMatrix();
			mesh.setMatrixAt(i, dummy.matrix);
			shade[i * 3] = p.shade * .62;
			shade[i * 3 + 1] = p.shade * .54;
			shade[i * 3 + 2] = p.shade * .46;
		});
		mesh.instanceColor = new InstancedBufferAttribute(shade, 3);
		mesh.instanceMatrix.needsUpdate = true;
		mesh.computeBoundingSphere();
		group.add(mesh);
	}
	group.userData.count = spots.length;
	return group;
}
// ===== forest: round trees instead of walls =====
/**
* Solid cells next to forest clearings: small solid blocks inside a clearing become one giant round trunk
* ("islands"); everything else becomes a band of tightly packed trees along the clearing's edge.
* Collision is unchanged: the trees stand behind the line the player already can't cross.
*/
function prepareForestEdges(level) {
	const S = level.size, out = { edges: [], islands: [], islandOf: new Map(), band: new Map(), outerFloor: [] };
	const isForestOpen = (cx, cz) => level.inBounds(cx, cz) && !level.isSolid(cx, cz) && level.theme[level.idx(cx, cz)] === "forest";
	const checked = new Uint8Array(S * S);
	const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
	for (let cz = 0; cz < S; cz++) for (let cx = 0; cx < S; cx++) {
		if (!isForestOpen(cx, cz)) continue;
		for (const [dx, dz] of D4) {
			const sx = cx + dx, sz = cz + dz;
			if (!level.inBounds(sx, sz) || !level.isSolid(sx, sz) || checked[sz * S + sx]) continue;
			// flood the solid block; small ones that are walled in by open ground are tree trunks
			const cells = [[sx, sz]], seen = new Set([sz * S + sx]);
			let big = false;
			for (let k = 0; k < cells.length && !big; k++) {
				const [ax, az] = cells[k];
				for (const [ex, ez] of D4) {
					const bx = ax + ex, bz = az + ez;
					if (!level.inBounds(bx, bz)) {
						big = true;
						break;
					}
					if (!level.isSolid(bx, bz) || seen.has(bz * S + bx)) continue;
					seen.add(bz * S + bx);
					cells.push([bx, bz]);
					if (cells.length > 12) {
						big = true;
						break;
					}
				}
			}
			for (const k of seen) checked[k] = 1;
			if (big) continue;
			let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, floor = 1e9, top = -1e9;
			for (const [ax, az] of cells) {
				x0 = Math.min(x0, ax);
				x1 = Math.max(x1, ax + 1);
				z0 = Math.min(z0, az);
				z1 = Math.max(z1, az + 1);
				for (const [ex, ez] of D4) if (isForestOpen(ax + ex, az + ez)) {
					const ni = level.idx(ax + ex, az + ez);
					floor = Math.min(floor, level.pit[ni] === 1 ? 0 : level.floorAtCell(ax + ex, az + ez));
					top = Math.max(top, level.wallTopAt(ax + ex, az + ez));
				}
			}
			if (floor > 1e8) continue;
			const isl = { cx: (x0 + x1) / 2 * level.cell, cz: (z0 + z1) / 2 * level.cell, half: Math.max(x1 - x0, z1 - z0) / 2 * level.cell, floor, top };
			out.islands.push(isl);
			for (const k of seen) out.islandOf.set(k, isl);
		}
	}
	// the band: solid ground up to two cells deep around every clearing gets forest floor + canopy
	let minFx = S, maxFx = -1, minFz = S, maxFz = -1;
	for (let cz = 0; cz < S; cz++) for (let cx = 0; cx < S; cx++) {
		if (!isForestOpen(cx, cz)) continue;
		if (cx < minFx) minFx = cx;
		if (cx > maxFx) maxFx = cx;
		if (cz < minFz) minFz = cz;
		if (cz > maxFz) maxFz = cz;
		const fl = level.pit[level.idx(cx, cz)] === 1 ? 0 : level.floorAtCell(cx, cz), top = level.wallTopAt(cx, cz);
		for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
			const bx = cx + dx, bz = cz + dz;
			if (!level.inBounds(bx, bz) || !level.isSolid(bx, bz)) continue;
			const k = bz * S + bx;
			let b = out.band.get(k);
			if (!b) out.band.set(k, b = { floor: fl, top });
			b.floor = Math.min(b.floor, fl);
			b.top = Math.max(b.top, top);
		}
	}
	// Fill all remaining solid cells across the Forest footprint (plus a 6-cell collar around any forest pit)
	// with the exact same floor_forest texture so looking through the trees shows continuous ground out to valley_terrain.
	if (minFx <= maxFx) {
		const otherBoxes = [];
		if (level.subs) {
			for (const sub of level.subs) {
				if (!sub || sub.forest) continue;
				let ox0 = S, ox1 = -1, oz0 = S, oz1 = -1;
				for (const r of level.regions) {
					if (r.level !== sub.index || r.id.startsWith("passage")) continue;
					ox0 = Math.min(ox0, r.x); ox1 = Math.max(ox1, r.x + r.w);
					oz0 = Math.min(oz0, r.z); oz1 = Math.max(oz1, r.z + r.h);
				}
				if (ox0 <= ox1) otherBoxes.push({ x0: ox0 - 1, x1: ox1 + 1, z0: oz0 - 1, z1: oz1 + 1 });
			}
		}
		const nearOther = (bx, bz) => {
			for (const ob of otherBoxes) if (bx >= ob.x0 && bx < ob.x1 && bz >= ob.z0 && bz < ob.z1) return true;
			for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
				const nx = bx + dx, nz = bz + dz;
				if (!level.inBounds(nx, nz) || level.isSolid(nx, nz)) continue;
				if (level.theme[level.idx(nx, nz)] !== "forest") return true;
			}
			return false;
		};
		const outerSeen = new Set();
		const addOuter = (bx, bz) => {
			const key = bx + "," + bz;
			if (outerSeen.has(key)) return;
			if (level.inBounds(bx, bz) && (!level.isSolid(bx, bz) || out.band.has(bz * S + bx))) return;
			if (nearOther(bx, bz)) return;
			outerSeen.add(key);
			out.outerFloor.push([bx, bz, 0]);
		};
		for (let bz = minFz - 3; bz <= maxFz + 3; bz++) for (let bx = minFx - 3; bx <= maxFx + 3; bx++) addOuter(bx, bz);
		for (const r of level.regions) {
			if (!r.pit || r.theme !== "forest") continue;
			for (let bz = r.z - 6; bz <= r.z + r.h + 5; bz++) for (let bx = r.x - 6; bx <= r.x + r.w + 5; bx++) addOuter(bx, bz);
		}
	}
	return out;
}
function buildForestTrees(level, forest) {
	const cs = level.cell;
	let seed = level.seed >>> 0 || 1;
	const rand = (a, b) => {
		seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 3266489917 >>> 0;
		seed ^= seed >>> 13;
		return a + (b - a) * ((seed >>> 0) / 4294967296);
	};
	const solidAt = (x, z) => level.isSolid(Math.floor(x / cs), Math.floor(z / cs));
	// a tree must stand fully inside solid ground, so nothing you can walk into is ever bark
	const fits = (x, z, r) => {
		if (!solidAt(x, z)) return false;
		for (let k = 0; k < 8; k++) {
			const a = k * Math.PI / 4;
			if (!solidAt(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false;
		}
		return true;
	};
	const trees = [];
	const hash = new Map();
	const hk = (x, z) => Math.floor(x / 3) * 100003 + Math.floor(z / 3);
	const crowded = (x, z, r) => {
		for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of hash.get(hk(x + a * 3, z + b * 3)) || []) if (Math.hypot(t.x - x, t.z - z) < (t.r + r) * .62) return true;
		return false;
	};
	const add = (x, z, r, y0, y1, flare = 1) => {
		if (!fits(x, z, r * .97) || crowded(x, z, r)) return;
		const t = { x, z, r, y0: y0 - 1.5, h: y1 - y0 + 3, flare, rot: rand(0, 6.28), lean: [rand(-.035, .035), rand(-.035, .035)], shade: rand(.62, 1.12) };
		trees.push(t);
		const k = hk(x, z);
		(hash.get(k) || hash.set(k, []).get(k)).push(t);
	};
	// trunks the torches hang on
	for (const t of level.torches) {
		if (t.brazier || t.lantern || !(t.nx || t.nz)) continue;
		const ocx = Math.floor((t.x + t.nx * .5) / cs), ocz = Math.floor((t.z + t.nz * .5) / cs);
		if (!level.inBounds(ocx, ocz) || level.theme[level.idx(ocx, ocz)] !== "forest") continue;
		const r = .85, line = cs * .06;
		add(t.x - t.nx * (line + r + .02), t.z - t.nz * (line + r + .02), r, t.y - 2.9, t.y + 30);
	}
	for (const e of forest.edges) {
		const along = (t, depth) => [e.x + e.tx * t + e.nx * depth, e.z + e.tz * t + e.nz * depth];
		// front row: shoulder to shoulder, right behind the edge (too tight to slip between)
		for (let t = rand(0, .5); t < cs; ) {
			const r = rand(.5, 1.05);
			const [x, z] = along(t, r + rand(.02, .45));
			add(x, z, r, e.y0, e.y1);
			t += r * rand(1.9, 2.25) + rand(.05, .3);
		}
		// rows behind, bigger and further apart, to hide what's beyond
		for (let t = rand(0, 1.5); t < cs; t += rand(1.7, 2.8)) {
			const r = rand(.65, 1.35);
			const [x, z] = along(t, rand(2, 3.4) + r * .3);
			add(x, z, r, e.y0, e.y1);
		}
		for (let t = rand(0, 2); t < cs; t += rand(2.4, 3.8)) {
			const r = rand(.8, 1.6);
			const [x, z] = along(t, rand(4.2, 6.5));
			add(x, z, r, e.y0, e.y1);
		}
	}
	// giant trunks: one round tree per solid block; roots spread out over its corners
	const giants = forest.islands.map((g) => ({ x: g.cx, z: g.cz, r: g.half, y0: g.floor - 1.5, h: g.top - g.floor + 3, flare: 1.12, rot: rand(0, 6.28), lean: [0, 0], shade: rand(.85, 1.05) }));
	// low bushes along the foot of the tree line, so the edge of the clearing isn't a straight line
	const bushes = [];
	for (const e of forest.edges) for (let t = rand(0, 1); t < cs; t += rand(1.1, 2.4)) {
		const sz = rand(.55, 1.1), depth = sz * rand(.35, .7);
		const x = e.x + e.tx * t + e.nx * depth, z = e.z + e.tz * t + e.nz * depth;
		if (!solidAt(x, z)) continue;
		bushes.push({ x, z, y: e.y0 - .1, sx: sz * rand(1, 1.6), sy: sz * rand(.55, .9), sz: sz * rand(1, 1.6), rot: rand(0, 6.28), shade: rand(.7, 1.15) });
	}
	// unit trunk: wide rooty foot, gentle taper; rings packed low where the torchlight lands
	const prof = [[0, 1.5], [.012, 1.32], [.03, 1.17], [.055, 1.08], [.09, 1.02], [.14, .98], [.22, .95], [.34, .92], [.5, .88], [.7, .84], [1, .8]];
	const makeGeo = (flareBoost) => {
		const pts = prof.map(([y, k]) => new Vector2(k > 1 ? 1 + (k - 1) * flareBoost : k, y));
		const geo = new LatheGeometry(pts, 11);
		const uv = geo.attributes.uv;
		for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 11);
		geo.computeVertexNormals();
		return geo;
	};
	const mat = createRetroMaterial({ map: getTextures().wall_forest, roughness: .92, metalness: .03, bumpScale: .045 });
	const group = new Group();
	group.name = "forest_trees";
	const dummy = new Object3D();
	const emit = (list, geo) => {
		// chunks of ~40 m so trees out of view are skipped
		const chunks = new Map();
		for (const t of list) {
			const k = Math.floor(t.x / 40) + "," + Math.floor(t.z / 40);
			(chunks.get(k) || chunks.set(k, []).get(k)).push(t);
		}
		for (const ts of chunks.values()) {
			const mesh = new InstancedMesh(geo, mat, ts.length);
			const shade = new Float32Array(ts.length * 3);
			ts.forEach((t, i) => {
				dummy.position.set(t.x, t.y0, t.z);
				dummy.rotation.set(t.lean[0], t.rot, t.lean[1]);
				dummy.scale.set(t.r, t.h, t.r);
				dummy.updateMatrix();
				mesh.setMatrixAt(i, dummy.matrix);
				// each tree's bark a slightly different shade, so neighbouring trunks stand apart
				shade[i * 3] = t.shade;
				shade[i * 3 + 1] = t.shade * .97;
				shade[i * 3 + 2] = t.shade * .94;
			});
			mesh.instanceColor = new InstancedBufferAttribute(shade, 3);
			mesh.instanceMatrix.needsUpdate = true;
			mesh.computeBoundingSphere();
			group.add(mesh);
		}
	};
	emit(trees, makeGeo(1));
	if (giants.length) emit(giants, makeGeo(1.25));
	if (bushes.length) {
		const bgeo = new IcosahedronGeometry(1, 1);
		const bmat = createRetroMaterial({ map: getTextures().ceil_forest, roughness: .95, metalness: .02, bumpScale: .03 });
		const mesh = new InstancedMesh(bgeo, bmat, bushes.length);
		const shade = new Float32Array(bushes.length * 3);
		bushes.forEach((b, i) => {
			dummy.position.set(b.x, b.y, b.z);
			dummy.rotation.set(0, b.rot, 0);
			dummy.scale.set(b.sx, b.sy, b.sz);
			dummy.updateMatrix();
			mesh.setMatrixAt(i, dummy.matrix);
			shade[i * 3] = b.shade * .85;
			shade[i * 3 + 1] = b.shade;
			shade[i * 3 + 2] = b.shade * .85;
		});
		mesh.instanceColor = new InstancedBufferAttribute(shade, 3);
		mesh.instanceMatrix.needsUpdate = true;
		mesh.computeBoundingSphere();
		group.add(mesh);
	}
	group.userData.treeCount = trees.length + giants.length;
	return group;
}

// ===== level 3: stone sky-bridges between the towers =====
/**
 * The bridges are raised grid corridors (floor + parapets come from the normal level mesh). This adds what the grid
 * does not draw: the outer faces of the parapets, the bridge's stone sides and underside, and arched piers down to the ground.
 */
function buildBridgeMesh(level) {
	const atlas = getTextures();
	const group = new Group();
	group.name = "tower_bridges";
	const parts = [];
	const box = (x0, y0, z0, x1, y1, z1) => {
		const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
		g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		// world-scale texture coordinates so the stone blocks keep their size
		const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
		for (let i = 0; i < uv.count; i++) {
			const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
			const u = ax > .5 ? pos.getZ(i) : pos.getX(i), v = ay > .5 ? pos.getZ(i) : pos.getY(i);
			uv.setXY(i, u / 3.2, v / 3.2);
		}
		parts.push(g.toNonIndexed());
	};
	for (const b of level.towerBridges) {
		const alongX = b.x1 - b.x0 > b.z1 - b.z0;
		const t = .45; // edge thickness (stands just outside the walkable strip)
		// NO stone parapet any more (Johnny): only the deck's edge, the iron bars run from the floor up so you can see out
		const top = b.y;
		// bridge edge curbs run strictly across the bridge's own grid span; curved-tower tie-ins are built below per doorway
		if (alongX) {
			box(b.x0, b.y - 1.2, b.z0 - t, b.x1, top, b.z0);
			box(b.x0, b.y - 1.2, b.z1, b.x1, top, b.z1 + t);
		} else {
			box(b.x0 - t, b.y - 1.2, b.z0, b.x0, top, b.z1);
			box(b.x1, b.y - 1.2, b.z0, b.x1 + t, top, b.z1);
		}
		// the deck's underside slab (fits strictly between side edge walls so no outer/bottom faces overlap)
		box(b.x0, b.y - 1.2, b.z0, b.x1, b.y - .05, b.z1);
		// piers every ~9 m down to the ground (embed 6 cm into deck underside to prevent coplanar z-fighting)
		const len = alongX ? b.x1 - b.x0 : b.z1 - b.z0;
		const n = Math.max(1, Math.round(len / 9));
		for (let k = 1; k < n + 1; k++) {
			const f = k / (n + 1);
			const px = alongX ? b.x0 + (b.x1 - b.x0) * f : (b.x0 + b.x1) / 2;
			const pz = alongX ? (b.z0 + b.z1) / 2 : b.z0 + (b.z1 - b.z0) * f;
			const hw = 1.1;
			box(px - hw, -2, pz - hw, px + hw, b.y - 1.14, pz + hw);
		}
	}
	// Solid 3D texture-wrapped stone doorway archway casings & bridge/tunnel tie-ins for EVERY round-tower doorway
	const stubs = level.towerStubs ? level.towerStubs() : [];
	const stubByDoor = new Map();
	for (const st of stubs) stubByDoor.set(st.d, st);
	for (const T of level.towers) for (const d of T.doors) {
		const st = stubByDoor.get(d);
		const c = computeTowerDoorwayCasing(T, d, st, CELL_SIZE);
		const B = (a0, a1, c0, c1, y0, y1) => {
			if (a1 - a0 <= .01 || c1 - c0 <= .01 || y1 - y0 <= .01) return;
			if (c.ax === "x") box(a0, y0, c0, a1, y1, c1);
			else box(c0, y0, a0, c1, y1, a1);
		};
		const kind = st?.kind || "none";
		let brEdge = null;
		if (kind === "bridge" && st.next && st.next.bridge) {
			const r = st.next;
			brEdge = c.ax === "x"
				? (c.sgn > 0 ? r.x * CELL_SIZE : (r.x + r.w) * CELL_SIZE)
				: (c.sgn > 0 ? r.z * CELL_SIZE : (r.z + r.h) * CELL_SIZE);
		}
		// Keep outer face of the 3D stone doorway frame proud of the curved wall, without intruding onto the bridge deck
		let sOut = c.sOutFace;
		if (brEdge !== null && (brEdge - sOut) * c.sgn < 0) sOut = brEdge;
		if (kind === "tunnel" && st && st.a1 !== st.a0 && (st.a1 - sOut) * c.sgn < 0) sOut = st.a1;
		const cLo = Math.min(c.sIn, sOut), cHi = Math.max(c.sIn, sOut);
		// 1. Solid 3D stone plinth/threshold slab (fills curved-wall floor sawtooth & sits 1.5 cm under floor tiles)
		const plinthBot = kind === "tunnel" ? Math.min(-2, c.y - 1.2) : c.y - 1.2;
		B(cLo, cHi, c.W0 - c.jambThick, c.W1 + c.jambThick, plinthBot, c.y - .015);
		// 2. Solid 3D left & right stone doorway jambs (axis-aligned, cleanly enclosing the cut cylinder walls)
		B(cLo, cHi, c.W0 - c.jambThick, c.W0, c.y - .015, c.top);
		B(cLo, cHi, c.W1, c.W1 + c.jambThick, c.y - .015, c.top);
		// 3. Solid 3D stone lintel/header spanning both jambs
		B(cLo, cHi, c.W0 - c.jambThick, c.W1 + c.jambThick, c.top, c.top + c.lintelThick);
		if (kind === "bridge" && brEdge !== null) {
			// Continuous stone bridge deck + matching flush side curbs from the doorway frame straight to the bridge edge
			const eSpan = (brEdge - sOut) * c.sgn;
			if (eSpan > .01) {
				const sLo = Math.min(sOut, brEdge), sHi = Math.max(sOut, brEdge);
				B(sLo, sHi, c.bW0, c.bW1, c.y - 1.2, c.y - .015);
				B(sLo, sHi, c.bW0 - c.curbT, c.bW0, c.y - 1.2, c.y);
				B(sLo, sHi, c.bW1, c.bW1 + c.curbT, c.y - 1.2, c.y);
			}
		} else if (kind === "tunnel" && st) {
			// Close any width step between the doorway opening [W0, W1] and narrower adjacent grid corridor [w0, w1]
			const stepA0 = Math.min(sOut - c.sgn * .45, sOut), stepA1 = Math.max(sOut - c.sgn * .45, sOut);
			if (c.w0 > c.W0 + .02) B(stepA0, stepA1, c.W0, c.w0, c.y - .015, c.top);
			if (c.w1 < c.W1 - .02) B(stepA0, stepA1, c.w1, c.W1, c.y - .015, c.top);
			// Enclosed 3D stone tunnel stub from the doorway frame out to the adjacent room (grounded to y = -2)
			if ((st.a1 - sOut) * c.sgn > .01) {
				const tLo = Math.min(sOut, st.a1), tHi = Math.max(sOut, st.a1);
				B(tLo, tHi, c.w0 - .6, c.w1 + .6, Math.min(-2, c.y - .8), c.y - .02);
				B(tLo, tHi, c.w0 - .6, c.w0, c.y - .02, c.top);
				B(tLo, tHi, c.w1, c.w1 + .6, c.y - .02, c.top);
				B(tLo, tHi, c.w0 - .6, c.w1 + .6, c.top, c.top + .5);
			}
			// Close the adjacent room's wall around the passage mouth
			const r = st.next;
			if (r) {
				const cs = CELL_SIZE, a = st.a1 - c.sgn * .04, ceil = r.ceil ?? c.top + 2;
				const rc0 = (c.ax === "x" ? r.z : r.x) * cs, rc1 = rc0 + (c.ax === "x" ? r.h : r.w) * cs;
				const face = (q0, q1, y0, y1) => B(Math.min(a, a - c.sgn * .3), Math.max(a, a - c.sgn * .3), q0, q1, y0, y1);
				face(rc0, c.w0 - .6, c.y - .02, ceil);
				face(c.w1 + .6, rc1, c.y - .02, ceil);
				face(c.w0 - .6, c.w1 + .6, c.top + .5, ceil);
			}
		}
	}
	if (!parts.length) return group;
	const geo = mergeGeometries(parts);
	parts.forEach((g) => g.dispose());
	geo.computeBoundingSphere();
	const mesh = new Mesh(geo, createRetroMaterial({ map: atlas.wall_stone, roughness: .9, metalness: .04, bumpScale: .04 }));
	group.add(mesh);
	// WROUGHT-IRON cages (the same boxes the physics uses): black hand-forged iron, twisted square uprights with
	// collars, double rails, C-scrolls along the top band, rivets where bars cross, and a barred roof
	const bars = [];
	const put = (g, x, y, z, ry = 0, rx = 0, rz = 0) => {
		g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry);
		g.translate(x, y, z);
		bars.push(g.index ? g.toNonIndexed() : g);
	};
	const twisted = (len, w, turns) => {
		const g = new BoxGeometry(w, len, w, 1, Math.max(4, Math.round(len * 6)), 1);
		const pos = g.attributes.position;
		for (let i = 0; i < pos.count; i++) {
			const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
			const a = (y / len + .5) * turns * Math.PI * 2, c = Math.cos(a), s2 = Math.sin(a);
			pos.setXYZ(i, x * c - z * s2, y, x * s2 + z * c);
		}
		g.computeVertexNormals();
		return g;
	};
	const rod = (x0, y0, z0, x1, y1, z1, w = .05, h = .04) => {
		const g = new BoxGeometry(Math.max(w, x1 - x0), Math.max(h, y1 - y0), Math.max(w, z1 - z0));
		put(g, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
	};
	const W = .034, GAP = .42;
	for (const c of level.cageBoxes()) {
		const alongX = c.maxX - c.minX >= c.maxZ - c.minZ;
		const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2;
		if (c.roof) {
			const y = c.minY + .05;
			if (alongX) {
				for (let x = c.minX + .1; x <= c.maxX; x += GAP) put(twisted(c.maxZ - c.minZ, W, 2), x, y, mz, 0, Math.PI / 2);
				for (const z of [c.minZ + .05, mz, c.maxZ - .05]) rod(c.minX, y - .03, z - .035, c.maxX, y + .03, z + .035);
			} else {
				for (let z = c.minZ + .1; z <= c.maxZ; z += GAP) put(twisted(c.maxX - c.minX, W, 2), mx, y, z, 0, 0, Math.PI / 2);
				for (const x of [c.minX + .05, mx, c.maxX - .05]) rod(x - .035, y - .03, c.minZ, x + .035, y + .03, c.maxZ);
			}
			continue;
		}
		// side wall: twisted uprights along the centre line, a double top rail, a bottom rail, scrolls in the top band
		const y0 = c.minY + .1, y1 = c.maxY, H = y1 - y0;
		const a0 = alongX ? c.minX : c.minZ, a1 = alongX ? c.maxX : c.maxZ, m = alongX ? mz : mx;
		const P = (a, y, g) => (alongX ? put(g, a, y, m) : put(g, m, y, a, Math.PI / 2));
		const rail = (y, h = .045) => (alongX ? rod(a0, y - h / 2, m - .03, a1, y + h / 2, m + .03) : rod(m - .03, y - h / 2, a0, m + .03, y + h / 2, a1));
		const bandLo = y1 - .45;
		for (let a = a0 + .1; a <= a1; a += GAP) {
			P(a, y0 + H / 2, twisted(H, W, Math.max(2, Math.round(H * 1.5))));
			// forged collars on each upright, rivet knobs at the rails
			for (const yy of [y0 + .25, bandLo - .08]) P(a, yy, new BoxGeometry(.062, .05, .062));
			for (const yy of [y0 + .04, bandLo, y1 - .04]) P(a, yy, new SphereGeometry(.024, 5, 4));
		}
		rail(y0 + .04);
		rail(bandLo);
		rail(y1 - .04);
		// C-scrolls back to back between each pair of uprights, in the band under the top rail
		for (let a = a0 + .1; a + GAP <= a1 + .01; a += GAP) {
			const r = GAP / 4, cy = (bandLo + y1 - .04) / 2;
			for (const side of [-1, 1]) {
				const g = new TorusGeometry(r * .92, .011, 4, 10, Math.PI * 1.5);
				g.rotateZ(side > 0 ? -Math.PI * .25 : Math.PI * .75);
				P(a + GAP / 2 + side * r, cy, g);
			}
		}
	}
	if (bars.length) {
		const bg = mergeGeometries(bars);
		bars.forEach((g) => g.dispose());
		bg.computeBoundingSphere();
		group.add(new Mesh(bg, createRetroMaterial({ map: atlas.iron, tint: [.3, .29, .3], roughness: .5, metalness: .6, bumpScale: .03 })));
	}
	return group;
}

// ===== level 3: the ground round and between the towers =====
/**
 * The tower level's area is cut out of the outside valley, and the space between the towers is solid grid cells that
 * draw nothing, so from the bridges (now open bars) you looked down into an empty sky-coloured void. This lays earthy
 * ground at y 0 under every cell there that has no floor of its own at ground level (solid cells, raised bridge/tower
 * cells, the tower cells outside the round walls). Visual only.
 */
function buildTowerGround(level) {
	if (!level.towers || !level.towers.length) return null;
	const cs = CELL_SIZE, L3 = level.regions.filter((r) => r.level === 3 || (!level.subs && r.noWalls));
	if (!L3.length) return null;
	let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
	for (const r of L3) { x0 = Math.min(x0, r.x); z0 = Math.min(z0, r.z); x1 = Math.max(x1, r.x + r.w); z1 = Math.max(z1, r.z + r.h); }
	x0 -= 3; z0 -= 3; x1 += 3; z1 += 3;
	const pos = [], col = [], uv = [];
	for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
		if (!level.inBounds(cx, cz)) continue;
		const mx = (cx + .5) * cs, mz = (cz + .5) * cs;
		// inside a tower's ring: its own floor / walls cover it
		if (level.towers.some((T) => Math.hypot(mx - T.cx, mz - T.cz) < T.R - 1)) continue;
		const i = level.idx(cx, cz), solid = level.isSolid(cx, cz);
		if (!solid) {
			const r = level.regionObjAt(cx, cz);
			// another level's room, or a real floor near the ground already here: leave it
			if (r && r.level !== undefined && r.level !== 3) continue;
			const towerCell = r && level._towerCellIds && level._towerCellIds.has(r.id);
			if (!towerCell && level.floorY[i] < 1) continue;
		}
		const wx = cx * cs, wz = cz * cs, y = -.03;
		const P = [[wx, wz], [wx, wz + cs], [wx + cs, wz + cs], [wx, wz], [wx + cs, wz + cs], [wx + cs, wz]];
		for (const [px, pz] of P) {
			pos.push(px, y, pz);
			uv.push(px / 3.2, pz / 3.2);
			const n = (Math.sin(px * .11 + pz * .07) + Math.sin(px * .031 - pz * .053)) * .25 + .5;
			col.push(.55 + n * .2, .62 + n * .2, .5 + n * .15);
		}
	}
	if (!pos.length) return null;
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
	geo.setAttribute("color", new Float32BufferAttribute(col, 3));
	geo.computeVertexNormals();
	geo.computeBoundingSphere();
	const mat = createRetroMaterial({ map: getTextures().floor_forest, roughness: .95, metalness: 0, tint: [.55, .7, .5] });
	mat.vertexColors = true;
	const mesh = new Mesh(geo, mat);
	mesh.name = "tower_ground";
	return mesh;
}

// ===== level 3: the outside of the Moon Throne room (seen when looking back from Heaven) =====
/**
 * The tower's exit room is surrounded by solid cells that draw nothing outward, so from Heaven you looked into a dark
 * gap and an open roofless box. This adds a stone front around the golden gate (with a doorway for the cloud path),
 * stone side walls and a pitched wooden roof. Outward-facing only, so nothing shows from inside the room. Visual only.
 */
function buildTowerExitHouse(level) {
	const bounds = computeTowerExitGroundBounds(level);
	const gate = (level.gates || []).find((g) => g.level === 3);
	if (!bounds || !gate) return null;
	const { room, fy, xW, xE, zN, zS, yB, yT, corridor } = bounds;
	const cs = CELL_SIZE, atlas = getTextures();
	const stone = [], wood = [];
	const stoneBox = (x0, y0, z0, x1, y1, z1) => {
		if (x1 - x0 <= .01 || y1 - y0 <= .01 || z1 - z0 <= .01) return;
		const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
		g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
		for (let i = 0; i < uv.count; i++) {
			const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
			uv.setXY(i, (ax > .5 ? pos.getZ(i) : pos.getX(i)) / 3.2, (ay > .5 ? pos.getZ(i) : pos.getY(i)) / 3.2);
		}
		stone.push(g.toNonIndexed());
	};
	// one flat quad a-b-c-d (counter-clockwise seen from the side it faces), texture coords from world position
	const quad = (out, pts, uvOf) => {
		const [a, b, c, d] = pts, pos = [], uv = [];
		for (const p of [a, b, c, a, c, d]) {
			pos.push(p[0], p[1], p[2]);
			uv.push(...uvOf(p));
		}
		const g = new BufferGeometry();
		g.setAttribute("position", new Float32BufferAttribute(pos, 3));
		g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
		g.computeVertexNormals();
		out.push(g);
	};
	const tri = (out, a, b, c, uvOf) => quad(out, [a, b, c, c], uvOf);
	const uvX = (p) => [p[0] / 3.2, p[1] / 3.2], uvZ = (p) => [p[2] / 3.2, p[1] / 3.2];
	// front wall (faces north, toward Heaven), split around the doorway the cloud path runs through
	const gx0 = gate.x - cs / 2, gx1 = gate.x + cs / 2, doorTop = fy + 5.2;
	const front = (x0, x1, y0, y1) => quad(stone, [[x1, y0, zN], [x0, y0, zN], [x0, y1, zN], [x1, y1, zN]], uvX);
	front(xW, gx0, yB, yT);
	front(gx1, xE, yB, yT);
	front(gx0, gx1, doorTop, yT);
	front(gx0, gx1, yB, fy - .02);
	// side walls (west faces -x, east faces +x) grounded all the way down to yB = -2
	quad(stone, [[xW, yB, zN], [xW, yB, zS], [xW, yT, zS], [xW, yT, zN]], uvZ);
	quad(stone, [[xE, yB, zS], [xE, yB, zN], [xE, yT, zN], [xE, yT, zS]], uvZ);
	// south wall (faces +z, toward the towers), split around tw_exit_corr opening so the corridor opens cleanly into the Moon Throne
	const south = (x0, x1, y0, y1) => { if (x1 - x0 > .01 && y1 - y0 > .01) quad(stone, [[x0, y0, zS], [x1, y0, zS], [x1, y1, zS], [x0, y1, zS]], uvX); };
	if (corridor) {
		const { cx0, cx1, cz0, cz1, floor, ceil, wallThick } = corridor;
		south(xW, cx0, yB, yT);
		south(cx1, xE, yB, yT);
		south(cx0, cx1, ceil, yT);
		south(cx0, cx1, yB, floor - .02);
		// Grounded 3D stone foundation + enclosed side walls + roof slab for tw_exit_corr (no floating room or open side gap)
		stoneBox(cx0 - wallThick, yB, cz0, cx1 + wallThick, floor - .02, cz1);
		stoneBox(cx0 - wallThick, floor - .02, cz0, cx0 - .02, ceil + .5, cz1);
		stoneBox(cx1 + .02, floor - .02, cz0, cx1 + wallThick, ceil + .5, cz1);
		stoneBox(cx0 - wallThick, ceil + .04, cz0, cx1 + wallThick, ceil + .5, cz1);
	} else {
		south(xW, xE, yB, yT);
	}
	// inside the room: close the opening above the golden gate and wrap the doorway jambs, lintel soffit, and threshold
	const inner = [];
	const zi = room.z * cs + .02;
	quad(inner, [[gx0, doorTop, zi], [gx1, doorTop, zi], [gx1, room.ceil, zi], [gx0, room.ceil, zi]], uvX);
	const uvFlatStone = (p) => [p[0] / 3.2, p[2] / 3.2];
	quad(stone, [[gx0, fy - .02, zi], [gx0, fy - .02, zN], [gx0, doorTop, zN], [gx0, doorTop, zi]], uvZ);
	quad(stone, [[gx1, fy - .02, zN], [gx1, fy - .02, zi], [gx1, doorTop, zi], [gx1, doorTop, zN]], uvZ);
	quad(stone, [[gx0, doorTop, zN], [gx1, doorTop, zN], [gx1, doorTop, zi], [gx0, doorTop, zi]], uvFlatStone);
	quad(stone, [[gx0, fy - .02, zi], [gx1, fy - .02, zi], [gx1, fy - .02, zN], [gx0, fy - .02, zN]], uvFlatStone);
	// pitched wooden roof: solid 3D roof slabs (top, soffit, fascia eaves, north & south rake bargeboards)
	const o = .9, xM = (xW + xE) / 2, H = Math.min(9, (xE - xW) * .22);
	const run = xM - xW, eave = yT - o * H / run, ridge = yT + H;
	const rt = .34, eaveB = eave - rt, ridgeB = ridge - rt;
	const rx0 = xW - o, rx1 = xE + o, rN = zN - o, rS = zS + o;
	const slopeLen = Math.hypot(run + o, H + o * H / run);
	const uvRoofW = (p) => [p[2] / 2.2, (p[0] - rx0) / (xM - rx0) * slopeLen / 2.2];
	const uvRoofE = (p) => [p[2] / 2.2, (rx1 - p[0]) / (rx1 - xM) * slopeLen / 2.2];
	const uvEdgeZ = (p) => [p[2] / 2.2, p[1] / 2.2];
	const uvGable = (p) => [p[0] / 2.2, p[1] / 2.2];
	// west slab: top, soffit, fascia, north/south rakes
	quad(wood, [[rx0, eave, rN], [rx0, eave, rS], [xM, ridge, rS], [xM, ridge, rN]], uvRoofW);
	quad(wood, [[rx0, eaveB, rS], [rx0, eaveB, rN], [xM, ridgeB, rN], [xM, ridgeB, rS]], uvRoofW);
	quad(wood, [[rx0, eaveB, rN], [rx0, eaveB, rS], [rx0, eave, rS], [rx0, eave, rN]], uvEdgeZ);
	quad(wood, [[xM, ridgeB, rN], [rx0, eaveB, rN], [rx0, eave, rN], [xM, ridge, rN]], uvGable);
	quad(wood, [[rx0, eaveB, rS], [xM, ridgeB, rS], [xM, ridge, rS], [rx0, eave, rS]], uvGable);
	// east slab: top, soffit, fascia, north/south rakes
	quad(wood, [[rx1, eave, rS], [rx1, eave, rN], [xM, ridge, rN], [xM, ridge, rS]], uvRoofE);
	quad(wood, [[rx1, eaveB, rN], [rx1, eaveB, rS], [xM, ridgeB, rS], [xM, ridgeB, rN]], uvRoofE);
	quad(wood, [[rx1, eaveB, rS], [rx1, eaveB, rN], [rx1, eave, rN], [rx1, eave, rS]], uvEdgeZ);
	quad(wood, [[rx1, eaveB, rN], [xM, ridgeB, rN], [xM, ridge, rN], [rx1, eave, rN]], uvGable);
	quad(wood, [[xM, ridgeB, rS], [rx1, eaveB, rS], [rx1, eave, rS], [xM, ridge, rS]], uvGable);
	// gable ends: wooden boards closing the roof at the north (toward Heaven) and south
	tri(wood, [xE, yT, zN], [xW, yT, zN], [xM, ridgeB + .04, zN], uvGable);
	tri(wood, [xW, yT, zS], [xE, yT, zS], [xM, ridgeB + .04, zS], uvGable);
	// a dark beam along the bottom of each gable (offset 1 cm off stone wall so back face never fights it)
	const beam = (x0, y0, z0, x1, y1, z1) => {
		const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
		g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
		for (let i = 0; i < uv.count; i++) {
			const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
			uv.setXY(i, (ax > .5 ? pos.getZ(i) : pos.getX(i)) / 2.2, (ay > .5 ? pos.getZ(i) : pos.getY(i)) / 2.2);
		}
		wood.push(g.toNonIndexed());
	};
	beam(xW, yT - .35, zN - .36, xE, yT, zN - .01);
	beam(xW, yT - .35, zS + .01, xE, yT, zS + .36);
	const group = new Group();
	group.name = "tower_exit_house";
	const add = (parts, mat) => {
		const geo = mergeGeometries(parts);
		parts.forEach((g) => g.dispose());
		geo.computeBoundingSphere();
		group.add(new Mesh(geo, mat));
	};
	add(stone, createRetroMaterial({ map: atlas.wall_stone, roughness: .9, metalness: .04, bumpScale: .04 }));
	add(inner, createRetroMaterial({ map: atlas["wall_" + room.theme] || atlas.wall_stone, roughness: .9, metalness: .04, bumpScale: .04 }));
	add(wood, createRetroMaterial({ map: atlas.wall_wood || atlas.wood, roughness: .9, metalness: 0, tint: [1.35, 1.2, 1.05] }));
	return group;
}

// ===== level 3: the round tower wall (smooth cylinder with deep window slots and doorway tunnels) =====
function buildTowerMesh(level, T) {
	const atlas = getTextures();
	const group = new Group();
	group.name = "tower";
	const SEG = 128;
	const uvS = 3.2;
	const ROWH = 1.6; // vertex spacing up the wall so torch/moon light shades smoothly
	const stone = { pos: [], norm: [], uv: [], idx: [] };
	const quad = (m, a, b, c, d, na, nb, nc, nd, ua, ub, uc, ud) => {
		const base = m.pos.length / 3;
		for (const [p, n, u] of [[a, na, ua], [b, nb, ub], [c, nc, uc], [d, nd, ud]]) {
			m.pos.push(p[0], p[1], p[2]);
			m.norm.push(n[0], n[1], n[2]);
			m.uv.push(u[0], u[1]);
		}
		m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
	};
	const ang = (j) => j / SEG * Math.PI * 2;
	const P = (a, r, y) => [T.cx + Math.cos(a) * r, y, T.cz + Math.sin(a) * r];
	// which heights are open at angle a on cylinder `radius` (windows are radial; doorways are evaluated at the
	// actual inner/outer cylinder radius so off-center doorways never let the outer curved wall slice the walkway)
	const opensAt = (a, radius) => {
		const out = [];
		for (const w of T.windows) {
			const da = Math.abs(Math.atan2(Math.sin(a - w.a), Math.cos(a - w.a)));
			if (da * T.R < w.half) out.push([w.y0, w.y1, "w"]);
		}
		for (const d of T.doors) {
			const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
			const rel = d.ax === "x" ? z : x;
			const side = (d.ax === "x" ? x : z) * d.sgn;
			if (side > 0 && Math.abs(rel - d.t) < d.half + .46) out.push([Math.max(0, d.y0 + .35), d.y1 + .15, "d"]);
		}
		return out.sort((p, q) => p[0] - q[0]);
	};
	const colsIn = [], colsOut = [];
	for (let j = 0; j < SEG; j++) {
		const mid = ang(j + .5);
		colsIn.push(opensAt(mid, T.R));
		colsOut.push(opensAt(mid, T.ROUT));
	}
	const solidSpans = (opens, yStart = 0) => {
		const spans = [];
		let y = yStart;
		for (const o of opens) {
			if (o[0] > y) spans.push([y, o[0]]);
			y = Math.max(y, o[1]);
		}
		if (y < T.ceil) spans.push([y, T.ceil]);
		return spans;
	};
	const sameWin = (o, list) => list.some((q) => q[2] === "w" && Math.abs(q[0] - o[0]) < .01 && Math.abs(q[1] - o[1]) < .01);
	for (let j = 0; j < SEG; j++) {
		const a0 = ang(j), a1 = ang(j + 1);
		const nIn0 = [-Math.cos(a0), 0, -Math.sin(a0)], nIn1 = [-Math.cos(a1), 0, -Math.sin(a1)];
		const nOut0 = [Math.cos(a0), 0, Math.sin(a0)], nOut1 = [Math.cos(a1), 0, Math.sin(a1)];
		const u0 = a0 * T.R / uvS, u1 = a1 * T.R / uvS;
		const uo0 = a0 * T.ROUT / uvS, uo1 = a1 * T.ROUT / uvS;
		// inner face (seen from inside the tower)
		for (const [s0, s1] of solidSpans(colsIn[j], 0)) {
			const rows = Math.max(1, Math.round((s1 - s0) / ROWH));
			for (let r = 0; r < rows; r++) {
				const ya = s0 + (s1 - s0) * r / rows, yb = s0 + (s1 - s0) * (r + 1) / rows;
				quad(stone, P(a0, T.R, ya), P(a1, T.R, ya), P(a1, T.R, yb), P(a0, T.R, yb), nIn0, nIn1, nIn1, nIn0, [u0, ya / uvS], [u1, ya / uvS], [u1, yb / uvS], [u0, yb / uvS]);
			}
		}
		// outer face (seen from bridges and through windows; embedded down to y = -2 so tower bases never float)
		for (const [s0, s1] of solidSpans(colsOut[j], -2)) {
			const rows = Math.max(1, Math.round((s1 - s0) / ROWH));
			for (let r = 0; r < rows; r++) {
				const ya = s0 + (s1 - s0) * r / rows, yb = s0 + (s1 - s0) * (r + 1) / rows;
				quad(stone, P(a1, T.ROUT, ya), P(a0, T.ROUT, ya), P(a0, T.ROUT, yb), P(a1, T.ROUT, yb), nOut1, nOut0, nOut0, nOut1, [uo1, ya / uvS], [uo0, ya / uvS], [uo0, yb / uvS], [uo1, yb / uvS]);
			}
		}
		// radial reveals for windows only (all doorways use solid 3D axis-aligned stone casings in buildBridgeMesh)
		for (const o of colsIn[j]) {
			if (o[2] !== "w") continue;
			const [y0, y1] = o;
			const up = [0, 1, 0], dn = [0, -1, 0];
			const ru0 = T.R / uvS, ru1 = T.ROUT / uvS;
			quad(stone, P(a0, T.R, y0), P(a0, T.ROUT, y0), P(a1, T.ROUT, y0), P(a1, T.R, y0), up, up, up, up, [u0, ru0], [u0, ru1], [u1, ru1], [u1, ru0]);
			quad(stone, P(a1, T.R, y1), P(a1, T.ROUT, y1), P(a0, T.ROUT, y1), P(a0, T.R, y1), dn, dn, dn, dn, [u1, ru0], [u1, ru1], [u0, ru1], [u0, ru0]);
			const prev = colsIn[(j - 1 + SEG) % SEG], next = colsIn[(j + 1) % SEG];
			if (!sameWin(o, prev)) {
				const t = [-Math.sin(a0), 0, Math.cos(a0)];
				quad(stone, P(a0, T.R, y0), P(a0, T.R, y1), P(a0, T.ROUT, y1), P(a0, T.ROUT, y0), t, t, t, t, [ru0, y0 / uvS], [ru0, y1 / uvS], [ru1, y1 / uvS], [ru1, y0 / uvS]);
			}
			if (!sameWin(o, next)) {
				const t = [Math.sin(a1), 0, -Math.cos(a1)];
				quad(stone, P(a1, T.ROUT, y0), P(a1, T.ROUT, y1), P(a1, T.R, y1), P(a1, T.R, y0), t, t, t, t, [ru1, y0 / uvS], [ru1, y1 / uvS], [ru0, y1 / uvS], [ru0, y0 / uvS]);
			}
		}
	}
	const mk = (m, mat) => {
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(m.pos, 3));
		geo.setAttribute("normal", new Float32BufferAttribute(m.norm, 3));
		geo.setAttribute("uv", new Float32BufferAttribute(m.uv, 2));
		geo.setIndex(m.idx);
		geo.computeBoundingSphere();
		const mesh = new Mesh(geo, mat);
		mesh.frustumCulled = false;
		group.add(mesh);
	};
	mk(stone, createRetroMaterial({ map: atlas.wall_stone, side: 2 }));
	// ROOF: steep pointed roof with wrapped wooden fascia rim and downward soffit ring (no paper-thin 2D eaves)
	{
		const roofR = T.ROUT + .9, roofH = T.ROUT * .75, fasciaH = .38;
		const roofMat = createRetroMaterial({ map: atlas.wall_wood, tint: [.62, .5, .46] });
		const coneGeo = new ConeGeometry(roofR, roofH, 32, 3, true);
		const cuv = coneGeo.attributes.uv;
		const roofCircum = Math.max(1, Math.round(Math.PI * 2 * roofR / 2.6));
		const roofSlant = Math.hypot(roofR, roofH) / 2.6;
		for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * roofCircum, cuv.getY(i) * roofSlant);
		const roof = new Mesh(coneGeo, roofMat);
		roof.position.set(T.cx, T.ceil + roofH / 2 - .05, T.cz);
		group.add(roof);
		const fasciaGeo = new CylinderGeometry(roofR, roofR, fasciaH, 32, 1, true);
		const fuv = fasciaGeo.attributes.uv;
		for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * roofCircum, fuv.getY(i) * (fasciaH / 2.6));
		const fascia = new Mesh(fasciaGeo, roofMat);
		fascia.position.set(T.cx, T.ceil - fasciaH / 2 - .05, T.cz);
		group.add(fascia);
		const soffitGeo = new RingGeometry(T.ROUT - .05, roofR, 32);
		const suv = soffitGeo.attributes.uv;
		const spos = soffitGeo.attributes.position;
		for (let i = 0; i < suv.count; i++) suv.setXY(i, spos.getX(i) / 2.6, spos.getY(i) / 2.6);
		const soffit = new Mesh(soffitGeo, roofMat);
		soffit.rotation.x = Math.PI / 2;
		soffit.position.set(T.cx, T.ceil - fasciaH - .05, T.cz);
		group.add(soffit);
		const capGeo = new CircleGeometry(T.ROUT, 32);
		const capUv = capGeo.attributes.uv, capPos = capGeo.attributes.position;
		for (let i = 0; i < capUv.count; i++) capUv.setXY(i, capPos.getX(i) / 3.2, capPos.getY(i) / 3.2);
		const capMat = createRetroMaterial({ map: atlas.wall_stone });
		const cap = new Mesh(capGeo, capMat);
		cap.rotation.x = -Math.PI / 2;
		cap.position.set(T.cx, T.ceil + .02, T.cz);
		group.add(cap);
	}
	// iron bars across each window, and a pale shaft of moonlight falling in through it
	const ironMat = createRetroMaterial({ map: atlas.iron });
	const barGeo = new BoxGeometry(.09, 1, .09);
	const shaftMat = new MeshBasicMaterial({ color: new Color(.42, .52, .85), transparent: true, opacity: .022, blending: 2, depthWrite: false, side: 2, fog: true });
	for (const w of T.windows) {
		const c = Math.cos(w.a), s = Math.sin(w.a), tx = -s, tz = c;
		const mid = (T.R + T.ROUT) / 2;
		for (const off of [-.45, 0, .45]) {
			const bar = new Mesh(barGeo, ironMat);
			bar.scale.y = w.y1 - w.y0 + .04;
			bar.position.set(T.cx + c * mid + tx * off, (w.y0 + w.y1) / 2, T.cz + s * mid + tz * off);
			group.add(bar);
		}
		// light shaft: a tapered beam from the window, angled down into the tower
		const len = Math.min(22, T.R * .85), drop = len * .55;
		const wx = T.cx + c * T.R, wz = T.cz + s * T.R, wy = (w.y0 + w.y1) / 2;
		const ex = wx - c * len, ez = wz - s * len, ey = wy - drop;
		const hw0 = w.half * .9, hh0 = (w.y1 - w.y0) * .45, hw1 = hw0 * 2.3, hh1 = hh0 * 2.3;
		const v = [];
		for (const [px, py, pz, hw, hh] of [[wx, wy, wz, hw0, hh0], [ex, ey, ez, hw1, hh1]]) {
			v.push([px - tx * hw, py - hh, pz - tz * hw], [px + tx * hw, py - hh, pz + tz * hw], [px + tx * hw, py + hh, pz + tz * hw], [px - tx * hw, py + hh, pz - tz * hw]);
		}
		const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
		const pos = [];
		for (const f of faces) for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...v[f[k]]);
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
		const shaft = new Mesh(geo, shaftMat);
		shaft.frustumCulled = false;
		group.add(shaft);
	}
	// chains holding the hanging platforms, up to the summit deck
	const chainGeo = new CylinderGeometry(.07, .07, 1, 6);
	for (const h of T.hangers) {
		const topY = T.top - .85;
		for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
			const ch = new Mesh(chainGeo, ironMat);
			ch.scale.y = topY - h.y;
			ch.position.set(h.x + sx * (h.half - .3), (topY + h.y) / 2, h.z + sz * (h.half - .3));
			group.add(ch);
		}
	}
	return group;
}


// ===== lighting =====

// src/render/lighting.ts
var LightField = class {
	/** Reads the live real-time lights (see LightRig.sample). Nothing is baked any more. */
	constructor(level, rig) {
		this.level = level;
		this.rig = rig;
	}
	sample(x, y, z, nx, ny, nz, out = [
		0,
		0,
		0
	]) {
		return this.rig.sample(x, y, z, nx, ny, nz, out);
	}
};


// ===== props =====
function surfaceForTex(texKey) {
	if (texKey === "iron" || texKey === "knight_metal" || texKey === "jugg_iron") return {
		roughness: .36,
		metalness: .78,
		bumpScale: .03
	};
	if (texKey === "wood" || texKey === "door") return {
		roughness: .74,
		metalness: .08,
		bumpScale: .035
	};
	if (texKey === "bone") return {
		roughness: .6,
		metalness: .06,
		bumpScale: .02
	};
	if (texKey === "carpet_cloth") return {
		roughness: .92,
		metalness: .01,
		bumpScale: .006
	};
	if (texKey === "knight_cloth" || texKey === "banner") return {
		roughness: .9,
		metalness: .02,
		bumpScale: .015
	};
	if (texKey === "flesh") return {
		roughness: .45,
		metalness: .04,
		bumpScale: .02
	};
	return {
		roughness: .86,
		metalness: .05,
		bumpScale: .04
	};
}
var PropsView = class {
	constructor(level, field) {
		this.group = new Group();
		this.flames = [];
		this.matCache = /* @__PURE__ */ new Map();
		this.door = null;
		this.lamp = null;
		this.doors = [];
		this.doorBaseY = 2;
		this.doorOpen = 0;
		this.unlocked = false;
		this.level = level;
		this.field = field;
		this.group.name = "props";
		this._build();
		this._mergeStatic();
	}
	/** Collapse the hundreds of small static meshes into a few chunked meshes per material so they cull and draw cheaply. */
	_mergeStatic() {
		const CHUNK = 18;
		const buckets = /* @__PURE__ */ new Map();
		const keep = [];
		for (const o of this.group.children) {
			if (!o.isMesh || this.doors.some((d) => d.mesh === o) || !o.geometry.index) {
				keep.push(o);
				continue;
			}
			o.updateMatrix();
			const geo = o.geometry.clone();
			geo.applyMatrix4(o.matrix);
			const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}|${Math.floor(o.position.x / CHUNK)}|${Math.floor(o.position.z / CHUNK)}`;
			let b = buckets.get(key);
			if (!b) buckets.set(key, b = {
				material: o.material,
				cast: o.castShadow,
				geos: []
			});
			b.geos.push(geo);
			o.geometry.dispose();
		}
		this.group.clear();
		for (const o of keep) this.group.add(o);
		for (const b of buckets.values()) {
			const merged = mergeGeometries(b.geos, false);
			for (const g of b.geos) g.dispose();
			if (!merged) continue;
			merged.computeBoundingSphere();
			const mm = new Mesh(merged, b.material);
			mm.castShadow = b.cast;
			mm.receiveShadow = true;
			this.group.add(mm);
		}
	}
	mat(texKey, samplePos, opts = {}) {
		const s = this.field.sample(samplePos[0], samplePos[1], samplePos[2], 0, 0, 0);
		const surf = surfaceForTex(texKey);
		const roughness = opts.roughness ?? surf.roughness;
		const metalness = opts.metalness ?? surf.metalness;
		const bumpScale = opts.bumpScale ?? surf.bumpScale;
		const cacheKey = `${String(texKey)}|${s.map((v) => v.toFixed(1)).join(",")}|${opts.tint || ""}|${opts.side || ""}|${opts.alphaTest || ""}|${roughness}|${metalness}|${opts.decal ? "decal" : ""}`;
		let m = this.matCache.get(cacheKey);
		if (!m) {
			m = createRetroMaterial({
				map: getTextures()[texKey],
				tint: opts.tint,
				side: opts.side,
				alphaTest: opts.alphaTest,
				roughness,
				metalness,
				bumpScale
			});
			m.retroUniforms.uLight.value.setRGB(s[0], s[1], s[2]);
			if (opts.decal) {
				// lies flat on the floor (carpet, bridge deck): always drawn on top of it, never fights it (no flicker)
				m.polygonOffset = true;
				m.polygonOffsetFactor = -1;
				m.polygonOffsetUnits = -4;
			}
			this.matCache.set(cacheKey, m);
		}
		return m;
	}
	box(w, h, d, texKey, x, y, z, samplePos, opts) {
		const mesh = new Mesh(new BoxGeometry(w, h, d), this.mat(texKey, samplePos || [
			x,
			y + .8,
			z
		], opts));
		mesh.position.set(x, y, z);
		// SHADOW_EXTRA (more-shadows test build): bones, chains, cage rails, straps cast too; only the iron
		// round a flame (torch/lantern/brazier) never does, since the light sits inside it
		mesh.castShadow = opts?.lightFixture ? false : SHADOW_EXTRA ? true : opts?.castShadow ?? true;
		mesh.receiveShadow = opts?.receiveShadow ?? true;
		this.group.add(mesh);
		return mesh;
	}
	_build() {
		this._torches();
		this._drawbridge();
		this._bloodPits();
		this._gate();
		this._banners();
		this._carpets();
		this._furniture();
		this._bones();
		this._chains();
	}
	_torches() {
		const atlas = getTextures();
		this.level.torches.forEach((t, idx) => {
			if (t.glow) return;
			const maxC = Math.max(.01, ...t.color);
			const tcol = torchColorOf(t);
			const col = new Color(tcol[0], tcol[1], tcol[2]);
			const sample = [
				t.x + t.nx * .6,
				t.y,
				t.z + t.nz * .6
			];
			let fx = t.x;
			let fy = t.y;
			let fz = t.z;
			if (t.lantern) {
				// iron lantern hanging on a chain
				this.box(.36, .46, .36, "iron", t.x, t.y, t.z, sample, { castShadow: false, lightFixture: true });
				this.box(.44, .06, .44, "iron", t.x, t.y + .26, t.z, sample, { castShadow: false, lightFixture: true });
				this.box(.05, 3, .05, "iron", t.x, t.y + 1.75, t.z, sample, { castShadow: false });
				fy = t.y - .02;
			} else if (t.brazier) {
				const floorY = t.baseY ?? this.level.floorAt(t.x, t.z);
				this.box(.82, .24, .82, "wall_courtyard", t.x, floorY + .12, t.z, sample, { tint: [
					.85,
					.88,
					.92
				] });
				this.box(.32, .9, .32, "iron", t.x, floorY + .68, t.z, sample, { castShadow: false, lightFixture: true });
				this.box(.76, .28, .76, "iron", t.x, floorY + 1.24, t.z, sample, { castShadow: false, lightFixture: true });
				this.box(.82, .08, .1, "iron", t.x, floorY + 1.4, t.z - .36, sample, { castShadow: false, lightFixture: true });
				this.box(.82, .08, .1, "iron", t.x, floorY + 1.4, t.z + .36, sample, { castShadow: false, lightFixture: true });
				this.box(.1, .08, .62, "iron", t.x - .36, floorY + 1.4, t.z, sample, { castShadow: false, lightFixture: true });
				this.box(.1, .08, .62, "iron", t.x + .36, floorY + 1.4, t.z, sample, { castShadow: false, lightFixture: true });
				fy = floorY + 1.56;
			} else {
				const bx = t.x + t.nx * .12;
				const bz = t.z + t.nz * .12;
				this.box(.12, .5, .12, "iron", bx, t.y - .25, bz, sample, { castShadow: false, lightFixture: true });
				this.box(.32, .1, .32, "iron", bx + t.nx * .1, t.y - .02, bz + t.nz * .1, sample, { castShadow: false, lightFixture: true });
				fx = bx + t.nx * .12;
				fz = bz + t.nz * .12;
				fy = t.y + .3;
			}
			const flame = new Sprite(new SpriteMaterial({
				map: atlas.flame,
				// brighter than white (x1.8) so the glow pass picks the flame up
				color: col.clone().multiplyScalar(1.8),
				blending: 2,
				depthWrite: false,
				fog: false,
				transparent: true
			}));
			flame.position.set(fx, fy, fz);
			flame.scale.set(t.brazier ? 1.15 : .75, t.brazier ? 1.45 : .95, 1);
			const glow = new Sprite(new SpriteMaterial({
				map: atlas.glow,
				color: col,
				blending: 2,
				depthWrite: false,
				fog: false,
				transparent: true,
				opacity: t.brazier ? .62 : .5
			}));
			glow.position.set(fx, fy + .1, fz);
			glow.scale.set(t.brazier ? 4.4 : 3.2, t.brazier ? 4.4 : 3.2, 1);
			this.group.add(glow, flame);
			this.flames.push({
				flame,
				glow,
				y: fy,
				seed: idx * 17.31 + 1.7,
				s: t.intensity,
				brazier: !!t.brazier
			});
		});
	}
	_drawbridge() {
		const cs = CELL_SIZE;
		const db = this.level.regions.find((r) => r.id === "drawbridge");
		if (!db) return;
		const deckX = (db.x + db.w * .5) * cs;
		const deckW = 2 * cs - .14;
		const zNorth = db.z * cs;
		const zSouth = (db.z + db.h) * cs;
		const deckLen = zSouth - zNorth;
		const midZ = (zNorth + zSouth) * .5;
		const sample = [
			deckX,
			1.4,
			midZ
		];
		const deckGeo = new BoxGeometry(deckW, .06, deckLen, Math.ceil(deckW / .9), 1, Math.ceil(deckLen / .9));
		const pos = deckGeo.attributes.position, nrm = deckGeo.attributes.normal, uv = deckGeo.attributes.uv;
		for (let i = 0; i < uv.count; i++) {
			const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
			const u = ax > .5 ? pos.getZ(i) / 2.2 : pos.getX(i) / 3.2;
			const v = ay > .5 ? pos.getZ(i) / 2.2 : pos.getY(i) / 2.2;
			uv.setXY(i, u, v);
		}
		const deckMesh = new Mesh(deckGeo, this.mat("wood", sample, {
			tint: [
				.92,
				.84,
				.78
			],
			roughness: .78,
			metalness: .06
		}));
		// solid 6 cm thick timber deck resting directly on y = 0 with wrapped edges (zero floating gap or flicker)
		deckMesh.position.set(deckX, .03, midZ);
		deckMesh.receiveShadow = true;
		this.group.add(deckMesh);
		for (let k = 0; k <= 6; k++) {
			const sz = zNorth + .5 + (deckLen - 1) * k / 6;
			this.box(deckW + .06, .05, .24, "iron", deckX, .085, sz, sample, { castShadow: false });
		}
		const moatMesh = new Mesh(new PlaneGeometry(db.w * cs - .1, db.h * cs - .1), new VertexLitMaterial({
			color: 463390,
			roughness: .14,
			metalness: .58
		}));
		moatMesh.rotation.x = -Math.PI / 2;
		moatMesh.position.set(deckX, -6.2, midZ);
		moatMesh.receiveShadow = true;
		this.group.add(moatMesh);
		const chainMat = this.mat("iron", [
			deckX,
			5.5,
			zNorth + 6
		], {
			roughness: .34,
			metalness: .85
		});
		const startY = 1.05;
		const startZ = zSouth - 1.65 * cs;
		const endY = 11.4;
		const endZ = zNorth + .22;
		const dy = 10.35;
		const dz = endZ - startZ;
		const chainLen = Math.hypot(dy, dz);
		const pitch = Math.atan2(dy, -dz);
		for (const side of [-1, 1]) {
			const cx = deckX + side * (cs - .16);
			const chain = new Mesh(new BoxGeometry(.14, .14, chainLen), chainMat);
			chain.position.set(cx, 6.2250000000000005, (startZ + endZ) * .5);
			chain.rotation.x = pitch;
			chain.castShadow = true;
			this.group.add(chain);
			this.box(.42, .42, .42, "iron", cx, startY, startZ, sample);
			this.box(.68, .68, .55, "iron", cx, endY, endZ, [
				cx,
				endY,
				endZ + 2
			]);
		}
		const portZ = zNorth + .16;
		const portSample = [
			deckX,
			5.5,
			portZ + 2
		];
		const portW = 2 * cs;
		const barH = 2.9000000000000004;
		const bars = 11;
		for (let i = 0; i < bars; i++) {
			const bx = deckX - portW * .46 + portW * .92 * i / 10;
			this.box(.14, barH, .14, "iron", bx, 6.6000000000000005, portZ, portSample);
			const spike = new Mesh(new ConeGeometry(.11, .52, 4), chainMat);
			spike.rotation.x = Math.PI;
			spike.position.set(bx, 4.91, portZ);
			this.group.add(spike);
		}
		this.box(portW * .96, .18, .2, "iron", deckX, 5.5, portZ, portSample);
		this.box(portW * .96, .18, .2, "iron", deckX, 6.65, portZ, portSample);
		this.box(portW * .96, .22, .22, "iron", deckX, 7.9, portZ, portSample);
	}
	/** One exit door per level (the connected world has a door between each pair of levels). */
	_gate() {
		const gates = this.level.gates || [{ ...this.level.exit, final: true, unlocked: false, open: 0, standalone: true }];
		for (const g of gates) this._door(g);
	}
	/** Golden double gate (tower exit) or the huge golden gate of Heaven: two ornate leaves that swing inward. */
	_goldGate(g) {
		const cs = CELL_SIZE, huge = g.style === "goldHuge";
		if (huge && !this.heavenGroup) {
			this.heavenGroup = new Group();
			this.heavenGroup.name = "heaven_props";
			this.group.add(this.heavenGroup);
		}
		const target = huge ? this.heavenGroup : this.group;
		const ex = g.x, ez = g.z - .15 * cs + .14, baseY = g.y;
		const rotY = Math.atan2(g.nx, g.nz), tx = g.nz, tz = -g.nx;
		const gold = createRetroMaterial({ map: getTextures().wall_gold, roughness: .25, metalness: .9, bumpScale: .02, tint: [.9, .78, .6] });
		const LH = huge ? 11 : 4.5, LW = cs / 2 - .06;
		const leaves = [];
		// glowing heavenly jewels set into the ironwork (bright enough for the bloom to catch)
		const gemMat = new MeshBasicMaterial({ color: new Color(.75, .95, 1.9) });
		const rubyMat = new MeshBasicMaterial({ color: new Color(1.8, .45, .35) });
		// every piece of a leaf is merged into one mesh per material (dozens of ornaments, few draw calls)
		const _m = new Matrix4(), _e = new Euler();
		let bin = null;
		const put = (list, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
			_e.set(rx, ry, rz);
			_m.makeRotationFromEuler(_e).setPosition(x, y, z);
			const gg = geo.index ? geo.toNonIndexed() : geo;
			if (gg !== geo) geo.dispose();
			gg.applyMatrix4(_m);
			for (const k of Object.keys(gg.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") gg.deleteAttribute(k);
			list.push(gg);
		};
		const part = (grp, geo, x, y, z, rx, ry, rz) => put(bin.gold, geo, x, y, z, rx, ry, rz);
		const gem = (geo, x, y, z, mat = "gem") => put(bin[mat], geo, x, y, z);
		const flush = (pivot) => {
			for (const [k, mat] of [["gold", gold], ["gem", gemMat], ["ruby", rubyMat]]) {
				if (!bin[k].length) continue;
				const mesh = new Mesh(mergeGeometries(bin[k], false), mat);
				for (const g2 of bin[k]) g2.dispose();
				pivot.add(mesh);
			}
		};
		for (const side of [-1, 1]) {
			const pivot = new Group();
			pivot.position.set(ex + tx * side * cs / 2, baseY, ez + tz * side * cs / 2);
			pivot.rotation.y = rotY;
			bin = { gold: [], gem: [], ruby: [] };
			const s = -side; // the leaf reaches from its hinge toward the middle
			const bar = huge ? .14 : .08;
			const lowY = LH * .2, midY = LH * .55;
			// the huge gate's top rail sweeps up in a curve toward the middle where the two leaves meet
			const crest = huge ? 1.6 : 0;
			const topAt = (x) => LH + crest * Math.sin(Math.min(1, Math.abs(x) / LW) * Math.PI / 2);
			// rails + stiles (staggered depths so rails never z-fight meeting stiles)
			part(pivot, new BoxGeometry(LW, bar * 2, bar * 1.65), s * LW / 2, .15, 0);
			part(pivot, new BoxGeometry(LW, bar * 2, bar * 1.65), s * LW / 2, LH, 0);
			part(pivot, new BoxGeometry(LW, bar * 1.6, bar * 1.45), s * LW / 2, midY, 0);
			part(pivot, new BoxGeometry(LW, bar * 1.6, bar * 1.45), s * LW / 2, lowY, 0);
			part(pivot, new BoxGeometry(bar * 2.4, LH, bar * 2.4), 0, LH / 2, 0);
			part(pivot, new BoxGeometry(bar * 2, LH + crest, bar * 2.1), s * LW, (LH + crest) / 2, 0);
			if (crest) {
				// curved crest rail: short straight segments following topAt
				const n = 10;
				for (let k = 0; k < n; k++) {
					const xa = LW * k / n, xb = LW * (k + 1) / n, ya = topAt(xa), yb = topAt(xb);
					const len = Math.hypot(xb - xa, yb - ya) + bar;
					part(pivot, new BoxGeometry(len, bar * 1.8, bar * 1.8), s * (xa + xb) / 2, (ya + yb) / 2, 0, 0, 0, s * Math.atan2(yb - ya, xb - xa));
				}
			}
			// knobs where the rails meet the stiles
			for (const y of [.15, lowY, midY, LH]) for (const x of [0, s * LW]) part(pivot, new SphereGeometry(bar * 1.7, 10, 8), x, y, 0);
			const nb = huge ? 7 : 6, bay = LW / nb;
			for (let k = 1; k < nb; k++) {
				const x = s * LW * k / nb, top = topAt(LW * k / nb);
				// pickets with a collar near the bottom and a fleur-de-lis finial on top
				part(pivot, new CylinderGeometry(bar * .55, bar * .55, top, 6), x, top / 2, 0);
				part(pivot, new TorusGeometry(bar * .9, bar * .3, 6, 10), x, LH * .38, 0, Math.PI / 2);
				part(pivot, new SphereGeometry(bar * 1.1, 8, 6), x, top + bar * 1.1, 0);
				part(pivot, new ConeGeometry(bar * 1.3, bar * 6, 6), x, top + bar * 4.5, 0);
				for (const c of [-1, 1]) part(pivot, new TorusGeometry(bar * 1.3, bar * .38, 6, 10, Math.PI), x + c * bar * 1.3, top + bar * 2, 0);
			}
			for (let k = 0; k < nb; k++) {
				const cx = s * bay * (k + .5);
				// bottom band: a ring with a gold boss in every bay
				const rr = Math.min(bay, lowY - .15) * .36;
				part(pivot, new TorusGeometry(rr, bar * .35, 6, 14), cx, (.15 + lowY) / 2, 0);
				part(pivot, new SphereGeometry(rr * .35, 8, 6), cx, (.15 + lowY) / 2, 0);
				// top band: back-to-back C-scrolls in every bay
				const cr = bay * .26, cy = midY + (LH - midY) * .22;
				for (const c of [-1, 1]) part(pivot, new TorusGeometry(cr, bar * .35, 6, 12, Math.PI), cx, cy + c * cr * 1.05, 0, 0, 0, c > 0 ? 0 : Math.PI);
			}
			// sunburst medallion with a glowing jewel (the huge gate gets a second one lower down)
			const sun = (cy, R) => {
				const cx = s * LW / 2;
				part(pivot, new TorusGeometry(R, bar * .55, 8, 24), cx, cy, 0);
				part(pivot, new TorusGeometry(R * .55, bar * .4, 8, 18), cx, cy, 0);
				for (let k = 0; k < 16; k++) {
					const a = k / 16 * Math.PI * 2, long = k % 2 ? .35 : .6;
					const r0 = R * .55, r1 = R * (1 + long);
					part(pivot, new BoxGeometry(bar * .55, r1 - r0, bar * .55), cx + Math.sin(a) * (r0 + r1) / 2, cy + Math.cos(a) * (r0 + r1) / 2, 0, 0, 0, -a);
				}
				gem(new IcosahedronGeometry(R * .32, 1), cx, cy, 0);
				for (let k = 0; k < 4; k++) {
					const a = k / 4 * Math.PI * 2 + Math.PI / 4;
					gem(new IcosahedronGeometry(R * .1, 0), cx + Math.sin(a) * R, cy + Math.cos(a) * R, 0, "ruby");
				}
			};
			sun(midY + (LH - midY) * .62, Math.min(LW * .2, (LH - midY) * .2));
			if (huge) sun(LH * .37, LW * .22);
			flush(pivot);
			target.add(pivot);
			leaves.push({ pivot, side, rotY });
		}
		// frame: golden pillars stop cleanly under the lintel (no coplanar top/side overlap)
		const P = huge ? 1.3 : .55, PH = huge ? 15 : 5.2, lintelH = huge ? 1.4 : .6;
		const pillarH = PH - lintelH;
		for (const side of [-1, 1]) {
			const m = new Mesh(new BoxGeometry(P, pillarH, P * 1.4), gold);
			m.position.set(ex + tx * side * (cs / 2 + P / 2), baseY + pillarH / 2, ez + tz * side * (cs / 2 + P / 2));
			m.rotation.y = rotY;
			target.add(m);
		}
		const lin = new Mesh(new BoxGeometry(cs + P * 2, lintelH, P * 1.46), gold);
		lin.position.set(ex, baseY + PH - lintelH / 2, ez);
		lin.rotation.y = rotY;
		target.add(lin);
		if (huge) {
			for (const side of [-1, 1]) {
				const wl = new Mesh(new BoxGeometry(9.5, 13, 1.2), gold);
				wl.position.set(ex + tx * side * (cs / 2 + P + 4.75), baseY + 6.5, ez + tz * side * (cs / 2 + P + 4.75));
				wl.rotation.y = rotY;
				target.add(wl);
			}
			const arch = new Mesh(new TorusGeometry(cs / 2 + P, .7, 8, 24, Math.PI), gold);
			arch.position.set(ex, baseY + PH, ez);
			arch.rotation.y = rotY;
			target.add(arch);
			for (let k = 0; k < 11; k++) {
				const a = (k / 10 - .5) * Math.PI * .9;
				const ray = new Mesh(new ConeGeometry(.3, 4, 6), gold);
				ray.position.set(ex + tx * Math.sin(a) * (cs / 2 + P + 2.2), baseY + PH + Math.cos(a) * (cs / 2 + P + 2.2), ez + tz * Math.sin(a) * (cs / 2 + P + 2.2));
				ray.rotation.set(0, rotY, 0);
				ray.rotateZ(-a);
				target.add(ray);
			}
			const glow = new Sprite(new SpriteMaterial({ map: getTextures().glow, color: new Color(1, .85, .4), blending: 2, depthWrite: false, transparent: true, opacity: .3 }));
			glow.scale.set(10, 10, 1);
			glow.position.set(ex, baseY + PH, ez);
			target.add(glow);
		}
		this.doors.push({ gate: g, leaves, lamp: null });
	}
	_door(g) {
		if (g.style === "gold" || g.style === "goldHuge") return this._goldGate(g);
		const cs = CELL_SIZE;
		// doors into a passage stand right in the wall opening and fill its whole width
		const passage = !g.final;
		const exit = passage ? { x: g.x, z: g.z - .15 * cs + .14, nx: g.nx, nz: g.nz } : g;
		const baseY = g.y;
		const sample = [
			exit.x + exit.nx * 1.8,
			baseY + 2,
			exit.z + exit.nz * 1.8
		];
		const flesh = g.style === "flesh";
		const doorMat = createRetroMaterial({
			map: flesh ? getTextures().flesh_door : getTextures().door,
			roughness: .62,
			metalness: .32,
			bumpScale: .04
		});
		const l = this.field.sample(sample[0], sample[1], sample[2], exit.nx, 0, exit.nz);
		doorMat.retroUniforms.uLight.value.setRGB(l[0], l[1], l[2]);
		const rotY = Math.atan2(exit.nx, exit.nz);
		const door = new Mesh(new BoxGeometry(3, 4.2, .32), doorMat);
		door.rotation.y = rotY;
		const doorBaseY = baseY + 2.1;
		door.position.set(exit.x + exit.nx * .16, doorBaseY, exit.z + exit.nz * .16);
		door.castShadow = true;
		door.receiveShadow = true;
		this.group.add(door);
		const tx = exit.nz;
		const tz = -exit.nx;
		const fOff = passage ? .06 : .22;
		const fx = exit.x + exit.nx * fOff;
		const fz = exit.z + exit.nz * fOff;
		const jw = passage ? .8 : .55, jo = passage ? 1.85 : 1.72;
		const jd = passage ? .92 : .55, ld = passage ? .96 : .6;
		const tint = { tint: [
			.75,
			.72,
			.72
		] };
		const frameTex = flesh ? "bone" : "wall_blood";
		const jambL = this.box(jw, 4.8, jd, frameTex, fx - tx * jo, baseY + 2.4, fz - tz * jo, sample, tint);
		const jambR = this.box(jw, 4.8, jd, frameTex, fx + tx * jo, baseY + 2.4, fz + tz * jo, sample, tint);
		const lintel = this.box(passage ? cs : 4, passage ? .8 : .65, ld, frameTex, fx, baseY + (passage ? 4.6 : 4.7), fz, sample, tint);
		if (flesh) {
			// a frame of ribs and skulls around the flesh door
			for (let k = 0; k < 6; k++) {
				const y = baseY + .5 + k * .75;
				for (const side of [-1, 1]) {
					const rib = new Mesh(new TorusGeometry(.42, .06, 5, 10, Math.PI), this.mat("bone", sample, {}));
					rib.position.set(fx + tx * side * (jo + .35), y, fz + tz * side * (jo + .35));
					rib.rotation.set(0, rotY + Math.PI / 2, side * Math.PI / 2);
					this.group.add(rib);
				}
			}
			for (const side of [-1, 0, 1]) {
				const sk = new Mesh(new SphereGeometry(.32, 10, 8), this.mat("bone", sample, {}));
				sk.position.set(fx + tx * side * 1.4, baseY + 5.25, fz + tz * side * 1.4);
				this.group.add(sk);
			}
		}
		jambL.rotation.y = rotY;
		jambR.rotation.y = rotY;
		lintel.rotation.y = rotY;
		const lamp = new Sprite(new SpriteMaterial({
			map: getTextures().glow,
			color: new Color(1, .1, .05),
			blending: 2,
			depthWrite: false,
			fog: false,
			transparent: true,
			opacity: .75
		}));
		lamp.scale.set(2, 2, 1);
		lamp.position.set(exit.x + exit.nx * .55, baseY + 4.4, exit.z + exit.nz * .55);
		this.group.add(lamp);
		this.doors.push({ mesh: door, baseY: doorBaseY, lamp, gate: g });
		// old single-door fields (the last level's door)
		if (g.final) {
			this.door = door;
			this.lamp = lamp;
			this.doorBaseY = doorBaseY;
		}
	}
	setUnlocked(unlocked) {
		this.unlocked = unlocked;
		for (const d of this.doors) if (d.gate.standalone) d.gate.unlocked = unlocked;
	}
	_banners() {
		const cs = CELL_SIZE;
		for (const r of this.level.regions) {
			if (!r.banner) continue;
			const baseY = r.floor ?? 0;
			const z0 = (r.z + 2) * cs;
			const z1 = (r.z + r.h - 2) * cs;
			const xLeft = r.x * cs + .08;
			const xRight = (r.x + r.w) * cs - .08;
			const spots = [
				[
					xLeft,
					z0,
					1,
					0
				],
				[
					xLeft,
					z1,
					1,
					0
				],
				[
					xRight,
					z0,
					-1,
					0
				],
				[
					xRight,
					z1,
					-1,
					0
				]
			];
			for (const [x, z, nx, nz] of spots) {
				const sample = [
					x + nx * 1.5,
					baseY + 2.5,
					z + nz * 1.5
				];
				const m = this.mat("banner", sample, { alphaTest: true });
				// solid 5 cm thick tapestry with wrapped gold trim edges + mounting rod and brackets (no 0mm 2D card)
				const bGeo = new BoxGeometry(1.6, 3.2, .05);
				const bUv = bGeo.attributes.uv;
				for (let i = 0; i < 4; i++) bUv.setX(i, .955 + bUv.getX(i) * .045); // +X right gold edge
				for (let i = 4; i < 8; i++) bUv.setX(i, bUv.getX(i) * .045); // -X left gold edge
				for (let i = 8; i < 12; i++) bUv.setY(i, .975 + bUv.getY(i) * .025); // +Y top gold edge
				for (let i = 12; i < 16; i++) bUv.setXY(i, 0, 0); // -Y bottom clipped by alphaTest under tatters
				const rotY = Math.atan2(nx, nz);
				const mesh = new Mesh(bGeo, m);
				mesh.position.set(x + nx * .03, baseY + 4.2, z + nz * .03);
				mesh.rotation.y = rotY;
				mesh.castShadow = true;
				mesh.receiveShadow = true;
				this.group.add(mesh);
				const rod = this.box(1.86, .08, .08, "iron", x + nx * .04, baseY + 5.83, z + nz * .04, sample, { castShadow: false });
				rod.rotation.y = rotY;
				const txB = nz, tzB = -nx;
				for (const s of [-.78, .78]) {
					const br = this.box(.08, .08, .18, "iron", x + txB * s - nx * .01, baseY + 5.83, z + tzB * s - nz * .01, sample, { castShadow: false });
					br.rotation.y = rotY;
				}
			}
		}
	}
	/** Castle pits: a pool of blood, rusty spikes sticking out of it, and the odd skeleton impaled on one. */
	_bloodPits() {
		const L = this.level;
		if (!L.bloodPits || !L.bloodPits.length) return;
		const tex = getTextures();
		const smearMat = createRetroMaterial({ map: tex.flesh, tint: [.45, .03, .03], roughness: .2, metalness: .2 });
		for (const b of L.bloodPits) {
			const w = b.x1 - b.x0, d = b.z1 - b.z0;
			const geo = new PlaneGeometry(w, d, Math.max(1, Math.ceil(w / .9)), Math.max(1, Math.ceil(d / .9)));
			const uv = geo.attributes.uv;
			for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2.5, uv.getY(i) * d / 2.5);
			if (b.lava) {
				// the molten surface itself (round shores, flowing shader) is part of the level mesh; here only the
				// area for bubbles + splashes, at the same surface height
				geo.dispose();
				(this.lavaRects ||= []).push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: b.y + 1.6 - .3 });
				continue;
			}
			// liquid blood or forest acid: finer grid so the rolling waves animate smoothly
			geo.dispose();
			const liquidGeo = new PlaneGeometry(w, d, Math.max(2, Math.ceil(w / .45)), Math.max(2, Math.ceil(d / .45)));
			const s0 = this.field.sample((b.x0 + b.x1) / 2, b.y + 1, (b.z0 + b.z1) / 2, 0, 0, 0);
			const pool = new Mesh(liquidGeo, b.acid ? makeAcidLiquidMat(s0) : makeBloodLiquidMat(s0));
			pool.rotation.x = -Math.PI / 2;
			pool.position.set((b.x0 + b.x1) / 2, b.y, (b.z0 + b.z1) / 2);
			pool.receiveShadow = true;
			this.group.add(pool);
			if (b.acid) (this.acidRects ||= []).push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: b.y });
		}
		const up = new Vector3(0, 1, 0), dir = new Vector3();
		const impaledAt = new Set(L.impaled.map((k) => `${k.x.toFixed(2)},${k.z.toFixed(2)}`));
		for (const sp of L.pitSpikes) {
			const sample = [sp.x, sp.level + 1, sp.z];
			const spikeMat = this.mat("iron", sample, { tint: [1.35, 1.05, .9] });
			dir.set(sp.tx, 1, sp.tz).normalize();
			const cone = new Mesh(new ConeGeometry(sp.r, sp.h, 6), spikeMat);
			cone.quaternion.setFromUnitVectors(up, dir);
			cone.position.set(sp.x + dir.x * sp.h / 2, sp.y0 + dir.y * sp.h / 2, sp.z + dir.z * sp.h / 2);
			cone.castShadow = SHADOW_EXTRA;
			this.group.add(cone);
			// blood running down the spikes that have someone on them
			if (impaledAt.has(`${sp.x.toFixed(2)},${sp.z.toFixed(2)}`)) {
				const sleeve = new Mesh(new ConeGeometry(sp.r * .62, sp.h * .52, 5), smearMat);
				sleeve.position.set(sp.x, sp.y0 + sp.h * .74 + .01, sp.z);
				this.group.add(sleeve);
			}
		}
		for (const k of L.impaled) this._skeleton(k);
	}
	/** A skeleton lying back across a spike: it goes in through the back and out through the ribs. */
	_skeleton(k) {
		const bone = getBoneMat();
		const dark = this.mat("knight_dark", [k.x, k.y + 1, k.z]);
		const g = new Group();
		const a = new Vector3(), b = new Vector3(), up = new Vector3(0, 1, 0);
		const limb = (p0, p1, r, mat = bone) => {
			a.set(...p0);
			b.set(...p1);
			const len = a.distanceTo(b);
			const m = new Mesh(new CylinderGeometry(r * .85, r, len, 6), mat);
			m.position.copy(a).add(b).multiplyScalar(.5);
			m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
			g.add(m);
			const knob = new Mesh(new SphereGeometry(r * 1.35, 6, 4), mat);
			knob.position.copy(b);
			g.add(knob);
		};
		const ball = (c, rx, ry, rz, mat = bone) => {
			const m = new Mesh(new SphereGeometry(1, 9, 7), mat);
			m.scale.set(rx, ry, rz);
			m.position.set(...c);
			g.add(m);
			return m;
		};
		// body lies along x (skull at +x), sagging at both ends over the spike at x = 0
		const sag = .3 + k.slump * .2;
		const chest = [0, 0, 0], neck = [.36, -.1 * sag * 3, 0], hip = [-.42, -.16 * sag * 3, 0];
		limb(hip, chest, .03);
		limb(chest, neck, .028);
		// ribs: half rings round the spine, opening downward
		for (let i = 0; i < 5; i++) {
			const x = -.08 + i * .075;
			const rib = new Mesh(new TorusGeometry(.15 - Math.abs(i - 2) * .012, .014, 4, 9, Math.PI * 1.15), bone);
			rib.rotation.set(0, Math.PI / 2, -Math.PI * .075);
			rib.position.set(x, -.03, 0);
			g.add(rib);
		}
		ball([.02, -.05, 0], .05, .02, .14); // sternum
		ball([hip[0] - .03, hip[1] - .02, 0], .1, .06, .16); // pelvis
		// skull drooping back off the neck, with dark sockets and a hanging jaw
		const skull = [neck[0] + .14, neck[1] - .09, 0];
		ball(skull, .1, .1, .085);
		ball([skull[0] + .03, skull[1] + .045, .035], .025, .022, .02, dark);
		ball([skull[0] + .03, skull[1] + .045, -.035], .025, .022, .02, dark);
		limb([skull[0] + .02, skull[1] - .05, 0], [skull[0] + .1, skull[1] - .12, 0], .03);
		// arms and legs hanging down into the blood
		for (const s of [-1, 1]) {
			const sh = [neck[0] - .04, neck[1] - .02, s * .17];
			const el = [sh[0] + .05 * s * k.slump, sh[1] - .3, s * .23];
			limb(sh, el, .022);
			limb(el, [el[0] - .06, el[1] - .28, s * (.2 + .05 * s * k.slump)], .018);
			const hp = [hip[0] - .04, hip[1] - .03, s * .1];
			const kn = [hp[0] - .2, hp[1] - .35, s * .14];
			limb(hp, kn, .028);
			limb(kn, [kn[0] - .05, kn[1] - .42, s * .15], .022);
		}
		g.rotation.set(k.slump * .25, k.yaw, 0);
		g.position.set(k.x, k.y, k.z);
		this.group.add(g);
		// merge-friendly: hand the pieces to the props group directly
		g.updateMatrixWorld(true);
		for (const m of [...g.children]) {
			m.applyMatrix4(g.matrix);
			this.group.add(m);
		}
		this.group.remove(g);
	}
	_carpets() {
		const cs = CELL_SIZE;
		const addCarpet = (r, width) => {
			const x = (r.x + r.w * .5) * cs;
			const z0 = (r.z + .5) * cs;
			const z1 = (r.z + r.h - .5) * cs;
			const baseY = r.floor ?? 0;
			const len = Math.abs(z1 - z0);
			// Raised 5-face runner (top at +10 mm, skirt down to +2 mm, no coplanar bottom face at y = baseY)
			// plus polygonOffset decal mode + smooth anisotropic texture so the castle floor carpet never flickers.
			const topY = .01, botY = .002;
			const raw = new BoxGeometry(width, topY - botY, len, Math.max(1, Math.ceil(width / 1.6)), 1, Math.max(1, Math.ceil(len / 1.6)));
			const pos = raw.attributes.position, nrm = raw.attributes.normal, uv = raw.attributes.uv;
			for (let i = 0; i < uv.count; i++) {
				const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
				uv.setXY(i, (ax > .5 ? pos.getZ(i) : pos.getX(i)) / 3, (ay > .5 ? pos.getZ(i) : pos.getY(i)) / 3);
			}
			// Strip out the coplanar bottom (-Y) triangles so no carpet face sits underneath against the stone floor.
			const srcIdx = raw.index.array;
			const keptIdx = [];
			for (let i = 0; i < srcIdx.length; i += 3) {
				const a = srcIdx[i], b = srcIdx[i + 1], c = srcIdx[i + 2];
				if (nrm.getY(a) < -.5 && nrm.getY(b) < -.5 && nrm.getY(c) < -.5) continue;
				keptIdx.push(a, b, c);
			}
			raw.setIndex(keptIdx);
			raw.clearGroups();
			const mesh = new Mesh(raw, this.mat("carpet_cloth", [
				x,
				baseY + 1.5,
				(z0 + z1) / 2
			], {
				tint: [
					.92,
					.55,
					.55
				],
				decal: true
			}));
			mesh.position.set(x, baseY + (topY + botY) * .5, (z0 + z1) / 2);
			mesh.castShadow = false;
			mesh.receiveShadow = true;
			this.group.add(mesh);
		};
		for (const r of this.level.regions) if (r.carpet) addCarpet(r, r.carpet);
	}
	_furniture() {
		for (const p of this.level.props) {
			const fy = p.y;
			if (p.kind === "fountain") {
				const sample = [
					p.x,
					fy + 1.8,
					p.z
				];
				this.box(4.4, .32, 4.4, "wall_courtyard", p.x, fy + .16, p.z, sample, { tint: [
					.85,
					.9,
					.98
				] });
				this.box(3.79, .72, .35, "wall_courtyard", p.x, fy + .62, p.z - 1.72, sample);
				this.box(3.79, .72, .35, "wall_courtyard", p.x, fy + .62, p.z + 1.72, sample);
				this.box(.35, .72, 3.09, "wall_courtyard", p.x - 1.72, fy + .62, p.z, sample);
				this.box(.35, .72, 3.09, "wall_courtyard", p.x + 1.72, fy + .62, p.z, sample);
				const water = new Mesh(new BoxGeometry(3.2, .14, 3.2), new VertexLitMaterial({
					color: 726562,
					roughness: .16,
					metalness: .45
				}));
				water.position.set(p.x, fy + .78, p.z);
				water.receiveShadow = true;
				this.group.add(water);
				this.box(1.1, 1.5, 1.1, "wall_courtyard", p.x, fy + 1.1, p.z, sample);
				this.box(1.9, .34, 1.9, "wall_courtyard", p.x, fy + 1.95, p.z, sample, { tint: [
					.88,
					.92,
					1
				] });
				this.box(.65, 1.4, .65, "wall_courtyard", p.x, fy + 2.7, p.z, sample);
				this.box(.35, .7, .35, "iron", p.x, fy + 3.6, p.z, sample);
			} else if (p.kind === "sarcophagus") {
				const w = p.w ?? 2;
				const d = p.d ?? 3.6;
				const sample = [
					p.x,
					fy + 1.2,
					p.z
				];
				this.box(w, .75, d, "wall_crypt", p.x, fy + .38, p.z, sample);
				const lid = this.box(w + .18, .28, d + .18, "wall_crypt", p.x + .14, fy + .88, p.z, sample, { tint: [
					.85,
					.85,
					.85
				] });
				lid.rotation.y = p.x * 7 % 5 * .03 - .06;
				this.box(.48, .12, 1.1, "flesh", p.x, fy + 1.04, p.z + .25, sample, { tint: [
					.55,
					.55,
					.55
				] });
			} else if (p.kind === "throne") {
				const sample = [
					p.x,
					fy + 1.6,
					p.z + 2
				];
				this.box(2.2, .38, 1.8, "wall_blood", p.x, fy + .19, p.z + .05, sample);
				this.box(1.4, .58, 1.25, "iron", p.x, fy + .65, p.z + .1, sample);
				this.box(1.6, 3.2, .32, "iron", p.x, fy + 1.8, p.z - .65, sample);
				this.box(.28, 1.15, 1.25, "iron", p.x - .85, fy + 1.05, p.z + .05, sample);
				this.box(.28, 1.15, 1.25, "iron", p.x + .85, fy + 1.05, p.z + .05, sample);
				for (let i = -2; i <= 2; i++) this.box(.18, .5 + (2 - Math.abs(i)) * .35, .18, "bone", p.x + i * .32, fy + 3.6 + (2 - Math.abs(i)) * .18, p.z - .65, sample);
				this.box(.34, .3, .3, "bone", p.x, fy + 3.15, p.z - .45, sample);
			} else if (p.kind === "altar") {
				const w = p.w ?? 2.8;
				const d = p.d ?? 1.4;
				const sample = [
					p.x,
					fy + 1.3,
					p.z
				];
				this.box(w + .6, .28, d + .6, "wall_blood", p.x, fy + .14, p.z, sample);
				this.box(w * .85, .82, d * .82, "wall_stone", p.x, fy + .66, p.z, sample);
				this.box(w, .2, d, "wall_blood", p.x, fy + 1.15, p.z, sample, { tint: [
					.95,
					.72,
					.72
				] });
				this.box(w * .5, .05, d * .5, "flesh", p.x, fy + 1.27, p.z, sample, { tint: [
					.6,
					.2,
					.2
				] });
			} else if (p.kind === "rack") {
				const w = p.w ?? 1.8;
				const d = p.d ?? 2.8;
				const sample = [
					p.x - 1.5,
					fy + 1.2,
					p.z
				];
				this.box(w, .18, d, "wood", p.x, fy + .8, p.z, sample);
				for (const dz of [-1.1, 1.1]) for (const dx of [-.7, .7]) this.box(.18, .8, .18, "wood", p.x + dx, fy + .4, p.z + dz, sample);
				this.box(.18, .18, d + .35, "iron", p.x - .85, fy + 1.05, p.z, sample);
				this.box(.18, .18, d + .35, "iron", p.x + .85, fy + 1.05, p.z, sample);
				this.box(.85, .06, 1.5, "flesh", p.x, fy + .928, p.z, sample, { tint: [
					.6,
					.6,
					.6
				] });
			} else if (p.kind === "crate") {
				const w = p.w ?? 1.2;
				const h = p.h ?? 1.2;
				const d = p.d ?? 1.2;
				const sample = [
					p.x,
					fy + h * .6,
					p.z
				];
				this.box(w, h, d, "wood", p.x, fy + h * .5, p.z, sample);
				this.box(w + .04, .1, d + .04, "iron", p.x, fy + h * .2, p.z, sample, { castShadow: false });
				this.box(w + .04, .1, d + .04, "iron", p.x, fy + h * .8, p.z, sample, { castShadow: false });
			}
		}
	}
	_bones() {
		const spots = this.level.boneSpots.map((b) => [b.x, b.z]);
		let s = 5;
		const rand = () => {
			s = s * 16807 % 2147483647;
			return s / 2147483647;
		};
		for (const [px, pz] of spots) {
			if (this.level.isSolidAt(px, pz) || this.level.isPitAt(px, pz)) continue;
			const fy = this.level.floorAt(px, pz);
			const sample = [
				px,
				fy + 1,
				pz
			];
			for (let i = 0; i < 6; i++) {
				const sx = px + (rand() - .5) * 1.4;
				const sz = pz + (rand() - .5) * 1.4;
				const sy = fy + .11 + (i > 3 ? .18 : 0);
				this.box(.22, .22, .24, "bone", sx, sy, sz, sample, { castShadow: false }).rotation.set(rand() - .5, rand() * 6, rand() - .5);
			}
			for (let i = 0; i < 4; i++) {
				const bone = this.box(.07, .07, .58, "bone", px + (rand() - .5) * 1.8, fy + .05, pz + (rand() - .5) * 1.8, sample, { castShadow: false });
				bone.rotation.y = rand() * 6;
			}
		}
	}
	_chains() {
		const cs = CELL_SIZE;
		let s = 99;
		const rand = () => {
			s = s * 16807 % 2147483647;
			return s / 2147483647;
		};
		for (const r of this.level.regions) {
			if (!r.chains) continue;
			if (r.outdoor) continue;
			const sample = [
				(r.x + r.w * .5) * cs,
				(r.floor ?? 0) + 2.5,
				(r.z + r.h * .5) * cs
			];
			for (let i = 0; i < 7; i++) {
				const cx = (r.x + 1 + rand() * (r.w - 2)) * cs;
				const cz = (r.z + 1 + rand() * (r.h - 2)) * cs;
				const len = 1.8 + rand() * 2;
				const ceilY = r.ceil;
				this.box(.05, len, .05, "iron", cx, ceilY - len / 2, cz, sample, { castShadow: false });
				this.box(.22, .05, .22, "iron", cx, ceilY - len, cz, sample, { castShadow: false });
			}
		}
	}
	/** Bubbling, splashing lava: bubbles swell up out of the surface and pop, throwing glowing droplets. */
	_lavaFX(time, px, pz) {
		if (!this.lavaRects || !this.lavaRects.length) return;
		const dt = Math.min(.05, Math.max(0, time - (this._lavaT ?? time)));
		this._lavaT = time;
		if (!this.bubbles) {
			const NB = 48, ND = 220;
			const bubMat = new MeshBasicMaterial({ color: new Color(1.7, .7, .18) });
			this.bubbles = new InstancedMesh(new SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), bubMat, NB);
			this.drops = new InstancedMesh(new SphereGeometry(1, 5, 4), new MeshBasicMaterial({ color: new Color(1.8, .8, .2) }), ND);
			for (const m of [this.bubbles, this.drops]) { m.frustumCulled = false; m.count = 0; this.group.add(m); }
			this.bubList = []; this.dropList = [];
			this._dummy = new Object3D();
		}
		// new bubbles on lava near the player
		const near = this.lavaRects.filter((r) => Math.hypot((r.x0 + r.x1) / 2 - px, (r.z0 + r.z1) / 2 - pz) < 55);
		if (near.length) for (let k = 0; k < 3; k++) if (Math.random() < dt * 7 && this.bubList.length < 48) {
			const r = near[Math.floor(Math.random() * near.length)];
			const bx = r.x0 + .5 + Math.random() * (r.x1 - r.x0 - 1), bz = r.z0 + .5 + Math.random() * (r.z1 - r.z0 - 1);
			// only on the molten part (not on the rock shore)
			if (this.level.lavaAt && (!this.level.lavaAt(bx, bz) || !this.level.lavaAt(bx + .8, bz) || !this.level.lavaAt(bx - .8, bz) || !this.level.lavaAt(bx, bz + .8) || !this.level.lavaAt(bx, bz - .8))) continue;
			this.bubList.push({ x: bx, z: bz, y: r.y, t: 0, dur: .8 + Math.random() * 1.4, R: .25 + Math.random() * .6 });
		}
		const d = this._dummy;
		let nb = 0;
		for (let i = this.bubList.length - 1; i >= 0; i--) {
			const b = this.bubList[i];
			b.t += dt;
			const k = b.t / b.dur;
			if (k >= 1) {
				// pop: a splash of glowing droplets
				const n = 5 + Math.floor(b.R * 12);
				for (let j = 0; j < n && this.dropList.length < 220; j++) {
					const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3 * (.5 + b.R);
					this.dropList.push({ x: b.x, y: b.y + b.R * .3, z: b.z, vx: Math.cos(a) * sp * .45, vy: 2 + Math.random() * 3.5 * (.4 + b.R), vz: Math.sin(a) * sp * .45, s: .05 + Math.random() * .09 * (.5 + b.R), floor: b.y });
				}
				this.bubList.splice(i, 1);
				continue;
			}
			const grow = Math.sin(Math.min(1, k * 1.15) * Math.PI * .5);
			d.position.set(b.x, b.y - .02, b.z);
			d.rotation.set(0, 0, 0);
			d.scale.set(b.R * grow, b.R * grow * (.7 + .3 * Math.sin(time * 9 + i)), b.R * grow);
			d.updateMatrix();
			this.bubbles.setMatrixAt(nb++, d.matrix);
		}
		this.bubbles.count = nb;
		this.bubbles.instanceMatrix.needsUpdate = true;
		let nd = 0;
		for (let i = this.dropList.length - 1; i >= 0; i--) {
			const p = this.dropList[i];
			p.vy -= 14 * dt;
			p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
			if (p.y < p.floor) { this.dropList.splice(i, 1); continue; }
			d.position.set(p.x, p.y, p.z);
			d.scale.setScalar(p.s);
			d.updateMatrix();
			this.drops.setMatrixAt(nd++, d.matrix);
		}
		this.drops.count = nd;
		this.drops.instanceMatrix.needsUpdate = true;
	}
	/** Forest Black Ravine bubbling green acid: toxic bubbles swell, wobble, and burst into glowing acid droplets. */
	_acidFX(time, px, pz) {
		if (!this.acidRects || !this.acidRects.length) return;
		const dt = Math.min(.05, Math.max(0, time - (this._acidT ?? time)));
		this._acidT = time;
		if (!this.acidBubbles) {
			const NB = 64, ND = 240;
			const bubMat = new MeshBasicMaterial({ color: new Color(.48, 1.45, .18) });
			this.acidBubbles = new InstancedMesh(new SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), bubMat, NB);
			this.acidDrops = new InstancedMesh(new SphereGeometry(1, 5, 4), new MeshBasicMaterial({ color: new Color(.55, 1.6, .22) }), ND);
			for (const m of [this.acidBubbles, this.acidDrops]) { m.frustumCulled = false; m.count = 0; this.group.add(m); }
			this.acidBubList = [];
			this.acidDropList = [];
			this._dummy ||= new Object3D();
		}
		const near = this.acidRects.filter((r) => Math.hypot((r.x0 + r.x1) / 2 - px, (r.z0 + r.z1) / 2 - pz) < 75);
		if (near.length) for (let k = 0; k < 4; k++) if (Math.random() < dt * 11 && this.acidBubList.length < 64) {
			const r = near[Math.floor(Math.random() * near.length)];
			const bx = r.x0 + .45 + Math.random() * (r.x1 - r.x0 - .9);
			const bz = r.z0 + .45 + Math.random() * (r.z1 - r.z0 - .9);
			// only in open acid pit cells (never on top of stepping-stone platforms or walls)
			if (!this.level.isPitAt(bx, bz) || !this.level.isPitAt(bx + .5, bz) || !this.level.isPitAt(bx - .5, bz) || !this.level.isPitAt(bx, bz + .5) || !this.level.isPitAt(bx, bz - .5)) continue;
			this.acidBubList.push({ x: bx, z: bz, y: r.y, t: 0, dur: .55 + Math.random() * 1.15, R: .18 + Math.random() * .42 });
		}
		const d = this._dummy;
		let nb = 0;
		for (let i = this.acidBubList.length - 1; i >= 0; i--) {
			const b = this.acidBubList[i];
			b.t += dt;
			const k = b.t / b.dur;
			if (k >= 1) {
				const n = 4 + Math.floor(b.R * 12);
				for (let j = 0; j < n && this.acidDropList.length < 240; j++) {
					const a = Math.random() * Math.PI * 2, sp = .9 + Math.random() * 2.6 * (.5 + b.R);
					this.acidDropList.push({ x: b.x, y: b.y + b.R * .3, z: b.z, vx: Math.cos(a) * sp * .45, vy: 1.8 + Math.random() * 3.1 * (.4 + b.R), vz: Math.sin(a) * sp * .45, s: .045 + Math.random() * .075 * (.5 + b.R), floor: b.y });
				}
				this.acidBubList.splice(i, 1);
				continue;
			}
			const grow = Math.sin(Math.min(1, k * 1.15) * Math.PI * .5);
			d.position.set(b.x, b.y - .02, b.z);
			d.rotation.set(0, 0, 0);
			d.scale.set(b.R * grow, b.R * grow * (.72 + .28 * Math.sin(time * 12 + i)), b.R * grow);
			d.updateMatrix();
			this.acidBubbles.setMatrixAt(nb++, d.matrix);
		}
		this.acidBubbles.count = nb;
		this.acidBubbles.instanceMatrix.needsUpdate = true;
		let nd = 0;
		for (let i = this.acidDropList.length - 1; i >= 0; i--) {
			const p = this.acidDropList[i];
			p.vy -= 13.5 * dt;
			p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
			if (p.y < p.floor) { this.acidDropList.splice(i, 1); continue; }
			d.position.set(p.x, p.y, p.z);
			d.scale.setScalar(p.s);
			d.updateMatrix();
			this.acidDrops.setMatrixAt(nd++, d.matrix);
		}
		this.acidDrops.count = nd;
		this.acidDrops.instanceMatrix.needsUpdate = true;
	}
	update(time, px, pz, range) {
		if (this.lavaTex) this.lavaTex.offset.set(time * .012, time * .007);
		this._lavaFX(time, px, pz);
		this._acidFX(time, px, pz);
		for (const f of this.flames) {
			const near = Math.hypot(f.flame.position.x - px, f.flame.position.z - pz) < range;
			f.flame.visible = near;
			f.glow.visible = near;
			if (!near) continue;
			const t = time * 9 + f.seed;
			const flicker = torchFlicker(time, f.seed);
			const mult = f.brazier ? 1.45 : 1;
			f.flame.scale.set(.7 * mult * (.92 + .12 * Math.sin(t * 1.7)), .95 * mult * flicker, 1);
			f.flame.position.y = f.y + (flicker - .85) * .12;
			f.glow.material.opacity = (f.brazier ? .5 : .42) + .18 * flicker;
			f.glow.scale.setScalar((f.brazier ? 4 : 2.9) + .45 * flicker);
		}
		for (const d of this.doors) {
			if (d.leaves) {
				// golden gates swing inward on their hinges
				const o = Math.min(1, Math.max(0, d.gate.open || 0));
				const e = o * o * (3 - 2 * o);
				for (const l of d.leaves) l.pivot.rotation.y = l.rotY + l.side * e * 1.45;
				continue;
			}
			const g = d.gate, un = g.unlocked;
			d.lamp.material.color.setRGB(un ? .2 : 1, un ? 1 : .1, un ? .3 : .05);
			d.lamp.material.opacity = (un ? .9 : .45) + .25 * Math.sin(time * (un ? 6 : 2));
			const open = Math.min(1, Math.max(g.open || 0, g.final ? this.doorOpen : 0));
			d.mesh.position.y = d.baseY + open * 4.2;
		}
	}
	open(dt) {
		this.doorOpen += dt * .5;
	}
};


// ===== viewmodel =====
/** forward z offset of the camera while a finisher pushes it in */
function sz0(player, push) {
	return -Math.cos(player.yaw) * Math.cos(player.pitch) * push;
}
// ===== finisher choreography: keyframes [progress, x, y, z, rotX, rotY, rotZ], blended with a Catmull-Rom spline =====
function kfSpline(keys, p) {
	const n = keys.length;
	if (p <= keys[0][0]) return keys[0].slice(1);
	if (p >= keys[n - 1][0]) return keys[n - 1].slice(1);
	let i = 0;
	while (i < n - 2 && p >= keys[i + 1][0]) i++;
	const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
	const u = (p - k1[0]) / Math.max(1e-6, k2[0] - k1[0]);
	const u2 = u * u, u3 = u2 * u;
	const out = [];
	for (let c = 1; c < k1.length; c++) {
		const P0 = k0[c], P1 = k1[c], P2 = k2[c], P3 = k3[c];
		out.push(.5 * (2 * P1 + (-P0 + P2) * u + (2 * P0 - 5 * P1 + 4 * P2 - P3) * u2 + (-P0 + 3 * P1 - 3 * P2 + P3) * u3));
	}
	return out;
}
// a stab: wind back just before the hit, drive in on the hit
function stabKeys(hits, wind, strike, alt = .12) {
	const keys = [];
	hits.forEach((h, i) => {
		const s = i % 2 ? -1 : 1;
		keys.push([h - .075, wind[0] + s * .03, wind[1], wind[2], wind[3], wind[4] + s * alt, wind[5]]);
		keys.push([h, strike[0], strike[1], strike[2], strike[3], strike[4] - s * alt * .4, strike[5]]);
		keys.push([h + .03, strike[0], strike[1] - .01, strike[2] - .015, strike[3] - .05, strike[4], strike[5]]);
	});
	return keys;
}
var FINISHER_TRACKS = {
	// SWORD FRENZY: rapid alternating stabs down into the back; free hand clamps the shoulder
	stab: {
		sword: [[0, .14, -.45, -.36, -.7, -.1, -.05], [.09, .13, -.09, -.38, -.55, -.12, -.05],
			...stabKeys([.18, .34, .5, .66, .82], [.12, -.08, -.38, -.6, -.12, -.05], [.07, -.25, -.6, -1.32, -.08, -.04]),
			[.93, .08, -.27, -.57, -1.32, -.1, -.04], [1, .15, -.12, -.36, -.78, -.12, -.05]],
		hand: [[0, -.22, -.45, -.38, -.3, .3, 0], [.12, -.16, -.17, -.52, -.25, .32, 0], [.18, -.15, -.19, -.5, -.3, .3, 0], [.5, -.15, -.2, -.49, -.32, .3, 0], [.82, -.15, -.21, -.48, -.34, .3, 0], [1, -.2, -.3, -.42, -.3, .3, 0]]
	},
	// DECAPITATE: grab the head, coil the blade far right, one wide sweep through the neck and on past
	decap: {
		sword: [[0, .32, -.5, -.4, -.15, -.5, -.1], [.2, .42, -.12, -.38, -.05, -.9, -.35], [.42, .47, -.07, -.38, .02, -1.08, -.48], [.5, .46, -.08, -.38, .02, -1.12, -.5],
			[.56, -.04, -.12, -.5, -.08, .35, .1], [.64, -.4, -.2, -.43, -.14, 1.18, .3], [.8, -.38, -.3, -.4, -.28, 1.1, .26], [1, -.22, -.48, -.4, -.3, .9, .2]],
		hand: [[0, -.2, -.45, -.42, .2, .1, 0], [.18, -.1, -.13, -.5, .25, .1, 0], [.45, -.09, -.1, -.44, .35, .12, 0], [.58, -.1, -.08, -.44, .4, .12, 0],
			[.7, -.13, -.07, -.45, .1, .1, 0], [.85, -.17, -.2, -.44, .1, .1, 0], [1, -.22, -.45, -.42, .1, .1, 0]]
	},
	// SPINE REND: raise, plunge into the back, twist, then rip the blade up through the spine
	spine_rip: {
		sword: [[0, .12, -.5, -.42, -.9, -.15, 0], [.17, .14, -.08, -.38, -.5, -.15, 0], [.28, .1, -.3, -.57, -1.36, -.15, 0], [.42, .1, -.32, -.58, -1.36, -.15, .4],
			[.6, .1, -.37, -.56, -1.3, -.15, .3], [.68, .08, -.12, -.5, -1.12, -.15, .05], [.78, .07, -.02, -.46, -.92, -.15, -.1], [1, .12, -.22, -.42, -.6, -.15, 0]],
		hand: [[0, -.2, -.5, -.42, -.4, .25, 0], [.2, -.13, -.22, -.5, -.4, .25, 0], [.3, -.12, -.3, -.52, -.45, .25, 0], [.6, -.12, -.33, -.52, -.5, .25, 0],
			[.7, -.11, -.12, -.46, .45, .25, -.2], [.82, -.11, -.1, -.45, .5, .25, -.2], [1, -.18, -.35, -.44, -.2, .25, 0]]
	},
	// THROAT CLEAVE: backhand bash with the free hand, then raise and cleave down across the throat
	throat_cleave: {
		hand: [[0, -.3, -.55, -.36, -.15, .45, 0], [.14, -.28, -.18, -.4, -.15, .5, 0], [.24, -.1, -.16, -.6, -.1, .2, .15], [.34, -.18, -.2, -.46, -.15, .35, .05], [1, -.3, -.55, -.38, -.15, .45, 0]],
		sword: [[0, .38, -.6, -.42, -.35, -.6, -.45], [.3, .38, -.28, -.42, -.35, -.6, -.45], [.48, .43, -.05, -.4, -.18, -.78, -.62], [.53, .43, -.04, -.4, -.16, -.8, -.64],
			[.58, -.1, -.22, -.5, .05, .9, .4], [.7, -.38, -.4, -.44, .1, 1.4, .5], [1, -.22, -.58, -.4, .05, 1.2, .4]]
	},
	// GUT RIP: three twisting thrusts into the belly, pull free, then a boot to the chest that sends them flying
	gut_impale: {
		sword: [[0, .16, -.5, -.36, -.3, .18, .35], ...stabKeys([.2, .42, .64], [.18, -.22, -.3, -.15, .25, .2], [.12, -.16, -.6, -.32, .1, .55], .08),
			[.74, .16, -.2, -.36, -.25, .2, .3], [.86, .2, -.42, -.3, -.3, .2, .3], [1, .18, -.55, -.32, -.3, .2, .3]],
		hand: [[0, -.22, -.5, -.4, -.2, .35, 0], [.15, -.18, -.18, -.5, -.2, .35, 0], [.64, -.17, -.2, -.5, -.2, .35, 0], [.76, -.2, -.3, -.42, -.2, .35, 0], [1, -.24, -.55, -.4, -.2, .35, 0]],
		boot: [[.66, .04, -.95, -.6, .9, 0, 0], [.78, .04, -.5, -.62, .95, 0, 0], [.86, .04, -.3, -1.0, .25, 0, 0], [.9, .04, -.31, -.96, .28, 0, 0], [1, .04, -.85, -.65, .7, 0, 0]]
	},
	// POINT-BLANK BLAST: jab the barrel into them, settle the aim, fire, ride the recoil
	point_blank: {
		gun: [[0, .2, -.2, -.38, 0, -.04, -.02], [.14, .08, -.14, -.36, .02, .06, 0], [.24, .02, -.12, -.54, .04, .1, 0], [.4, .03, -.11, -.4, .03, .06, 0],
			[.6, .03, -.1, -.4, .02, .04, 0], [.62, .03, -.1, -.41, .02, .04, 0], [.67, .03, -.04, -.21, .46, .04, -.06], [.82, .04, -.1, -.33, .12, .02, -.02], [1, .2, -.2, -.37, 0, -.04, -.02]]
	},
	// BOOT STOMP: lift, stamp, lift higher, stamp and grind
	stomp: {
		// looking down at your own raised boot: sole down, toe forward, the top of the boot always below the screen
		boot: [[0, .08, -.62, -.5, 1.35, .55, 0], [.12, .08, -.33, -.5, 1.42, .55, 0], [.24, .08, -.06, -.52, 1.48, .55, 0], [.34, .08, -.13, -.64, 1.48, .55, 0], [.4, .08, -.13, -.64, 1.48, .55, 0],
			[.6, .08, -.06, -.52, 1.48, .55, .05], [.72, .08, -.13, -.64, 1.48, .55, -.1], [.8, .08, -.13, -.64, 1.48, .55, .08], [.88, .08, -.13, -.64, 1.48, .55, -.08], [1, .08, -.62, -.5, 1.35, .55, 0]]
	},
	// HEART RIP (fiend): thrust into the chest, twist the blade open, the free hand plunges in and rips the heart out
	g_heart: {
		sword: [[0, .16, -.5, -.36, -.3, .18, .35], [.13, .2, -.2, -.3, -.15, .25, .2], [.22, .1, -.15, -.63, -.3, .1, .55], [.27, .1, -.16, -.64, -.32, .1, .6],
			[.42, .1, -.16, -.64, -.3, .1, 1.25], [.5, .12, -.2, -.62, -.42, .12, 1.65], [.58, .13, -.2, -.6, -.42, .12, 1.6],
			[.68, .3, -.36, -.42, -.3, .4, .5], [1, .26, -.56, -.36, -.3, .3, .3]],
		hand: [[0, -.22, -.5, -.4, -.2, .35, 0], [.45, -.21, -.3, -.44, -.2, .35, 0], [.6, -.1, -.15, -.64, -.4, .2, 0], [.72, -.08, -.16, -.68, -.45, .2, 0],
			[.8, -.09, -.15, -.66, -.4, .2, 0], [.86, -.16, -.06, -.4, .3, .3, .1], [.95, -.15, -.05, -.37, .35, .3, .1], [1, -.17, -.09, -.37, .3, .3, .1]]
	},
	// HELM BREAKER (juggernaut): grip the helm, two hammering blows down onto it, raise high, plunge down through the visor
	g_helm: {
		hand: [[0, -.22, -.45, -.42, .2, .1, 0], [.12, -.11, -.1, -.5, .42, .1, 0], [.7, -.1, -.11, -.5, .45, .1, 0], [.8, -.12, -.16, -.5, .3, .1, 0], [1, -.22, -.45, -.42, .1, .1, 0]],
		sword: [[0, .14, -.45, -.36, -.7, -.1, -.05], [.1, .12, .02, -.4, -1.0, -.1, 0],
			...stabKeys([.2, .4], [.1, .08, -.4, -1.0, -.1, 0], [.04, -.13, -.6, -1.45, -.05, 0], .06),
			[.5, .08, -.04, -.48, -1.2, -.05, 0], [.66, .04, .14, -.42, -1.55, 0, 0], [.72, .04, .16, -.43, -1.57, 0, 0],
			[.78, .01, -.24, -.62, -1.57, 0, 0], [.84, .01, -.26, -.63, -1.57, 0, .35], [.92, .01, -.26, -.63, -1.57, 0, .6], [1, .1, -.4, -.45, -.9, -.05, .2]]
	},
	// JAW BREAKER (sasquatch): grab the jaw and haul the face up, blade up under the chin, drive deeper, rip the head off upward
	g_jaw: {
		hand: [[0, -.2, -.45, -.42, .2, .1, 0], [.16, -.1, -.1, -.52, -.6, .1, 0], [.7, -.1, -.08, -.52, -.65, .1, 0], [.8, -.08, .06, -.48, -.85, .1, 0], [.9, -.1, .02, -.44, -.6, .1, 0], [1, -.2, -.4, -.42, .1, .1, 0]],
		sword: [[0, .16, -.48, -.38, .2, -.15, 0], [.22, .18, -.45, -.38, .6, -.15, 0], [.3, .06, -.18, -.6, 1.05, -.1, 0], [.36, .06, -.19, -.6, 1.05, -.1, .1],
			[.44, .07, -.22, -.56, .95, -.1, .1], [.5, .05, -.1, -.64, 1.15, -.1, .3], [.6, .05, -.11, -.64, 1.15, -.1, .5], [.72, .06, -.14, -.6, 1.1, -.1, .5],
			[.8, .05, .08, -.5, 1.3, -.1, .3], [.88, .1, .04, -.44, 1.0, -.12, .2], [1, .16, -.32, -.38, .4, -.15, 0]]
	},
	// DEVIL'S END (Satan): seize a horn, three stabs into the eye, wrench his head down, drive the blade through his skull
	g_devil: {
		hand: [[0, -.22, -.45, -.42, .2, .1, 0], [.12, -.14, -.03, -.52, .45, .1, 0], [.64, -.13, -.03, -.52, .48, .1, 0], [.74, -.12, -.2, -.5, .2, .1, 0], [.9, -.12, -.21, -.5, .2, .1, 0], [1, -.22, -.45, -.42, .1, .1, 0]],
		sword: [[0, .16, -.5, -.36, -.3, .18, .35], [.1, .2, -.14, -.32, -.1, -.2, 0],
			...stabKeys([.2, .36, .52], [.2, -.01, -.32, .05, -.2, 0], [.07, .04, -.62, .1, -.08, 0], .1),
			[.62, .14, -.08, -.38, -.4, -.1, 0], [.74, .06, .15, -.42, -1.5, 0, 0], [.78, .05, .17, -.43, -1.55, 0, 0],
			[.84, .02, -.22, -.66, -1.55, 0, 0], [.9, .02, -.24, -.67, -1.55, 0, .4], [.96, .02, -.24, -.67, -1.55, 0, .7], [1, .1, -.4, -.42, -.7, 0, .2]]
	},
	// CLAWED STOMP: raise high, slam, grind the heel in
	curbstomp: {
		boot: [[0, .08, -.62, -.5, 1.35, .55, 0], [.3, .08, -.06, -.52, 1.48, .55, 0], [.4, .08, -.05, -.51, 1.48, .55, 0], [.46, .08, -.13, -.64, 1.48, .55, .05],
			[.56, .08, -.13, -.64, 1.48, .55, -.12], [.66, .08, -.13, -.64, 1.48, .55, .12], [.76, .08, -.13, -.64, 1.48, .55, -.08], [1, .08, -.62, -.5, 1.35, .55, 0]]
	}
};
// Shared builders for the player character's signature look (used by both first-person Viewmodel and 3D PlayerAvatarView):
// black Doc Martens boots, human-like gray hands with pointy black nails + black hoodie sleeves, and black bat-like wings.
function buildDocMartenBoot(mats, opts = {}) {
	const { withJeansLeg = true } = opts;
	const B = new Group();
	const laceMat = mats.dmLace || mats.dmSole;
	const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
		const m = new Mesh(geo, mat);
		m.position.set(x, y, z);
		m.rotation.set(rx, ry, rz);
		B.add(m);
		return m;
	};
	const box = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => mesh(new BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
	// footprint outline (x across, s = forward toward the toe), toe at s .292, heel at s -.118
	const foot = (k) => {
		const sh = new Shape();
		const P = [[0, -.118], [.056, -.112], [.068, -.07], [.061, -.01], [.066, .06], [.081, .14], [.083, .2], [.072, .258], [.042, .288], [0, .295]];
		const pts = [...P, ...P.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
		const sc = ([x, y]) => [x * k, (y - .088) * k + .088];
		sh.moveTo(...sc(pts[0]));
		for (let i = 1; i < pts.length; i++) {
			const [x0, y0] = sc(pts[i - 1]), [x1, y1] = sc(pts[i]);
			sh.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
		}
		sh.closePath();
		return { sh, pts: pts.map(sc) };
	};
	const slab = (k, h, bevel) => {
		const g = new ExtrudeGeometry(foot(k).sh, { depth: h, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
		g.rotateX(-Math.PI / 2);
		g.computeVertexNormals();
		return g;
	};
	// chunky AirWair grooved rubber sole + defined heel block + bottom tread lugs
	mesh(slab(1.08, .042, .011), mats.dmSole, 0, -.106, 0);
	box(.128, .022, .112, mats.dmSole, 0, -.108, .062);
	for (let i = 0; i < 6; i++) {
		box(.138, .012, .022, mats.dmSole, 0, -.116, -.25 + i * .044);
	}
	// perimeter grooves around the chunky Doc Martens sole edge
	for (const y of [-.098, -.086, -.074]) {
		const ring = mesh(new TorusGeometry(.5, .0045, 5, 32), mats.dmSole, 0, y, -.086, Math.PI / 2);
		ring.scale.set(.186, .436, 1);
	}
	// signature bright yellow Doc Martens welt stitching wrapping all the way around the sole seam
	{
		const out = foot(1.02).pts;
		const dashGeo = new BoxGeometry(.017, .008, .009);
		for (let i = 0; i < out.length; i++) {
			const [x0, y0] = out[i], [x1, y1] = out[(i + 1) % out.length];
			const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / .021));
			for (let k = 0; k < n; k++) {
				const t = (k + .5) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
				mesh(dashGeo, mats.dmYellow, x, -.055, -y, 0, -Math.atan2(y1 - y0, x1 - x0), 0);
			}
		}
	}
	// smooth glossy black leather 1460 upper: vamp + signature bulbous rounded toe cap + structured heel counter
	mesh(slab(.78, .054, .022), mats.dmLeather, 0, -.054, 0);
	const toe = mesh(new SphereGeometry(.5, 18, 12), mats.dmLeather, 0, -.01, -.205);
	toe.scale.set(.132, .092, .178);
	const instep = mesh(new SphereGeometry(.5, 16, 10), mats.dmLeather, 0, .024, -.035);
	instep.scale.set(.118, .122, .195);
	const heelCounter = mesh(new CylinderGeometry(.069, .076, .14, 16), mats.dmLeather, 0, .025, .062);
	heelCounter.scale.set(.96, 1, 1.05);
	// tall 8-eyelet tapered leather shaft + padded top collar
	const shaft = mesh(new CylinderGeometry(.067, .075, .44, 22, 4, true), mats.dmLeather, 0, .25, .055);
	shaft.scale.set(.96, 1, 1.08);
	const collar = mesh(new TorusGeometry(.067, .016, 8, 22), mats.dmLeather, 0, .468, .055, Math.PI / 2);
	collar.scale.set(.96, 1.08, 1);
	mesh(new CircleGeometry(.066, 20), mats.dmSole, 0, .466, .055, -Math.PI / 2).scale.set(.96, 1.08, 1);
	// front leather tongue + side quarter panels framing the lace placket
	mesh(new BoxGeometry(.052, .37, .014), mats.dmLeather, 0, .26, -.017, -.04);
	for (const sx of [-1, 1]) {
		box(.018, .38, .016, mats.dmLeather, sx * .034, .245, -.022, -.03, sx * .14, 0);
	}
	// draped black cloak lower hem / dark legging tucked in at the collar (for first-person stomp)
	if (withJeansLeg && (mats.hoodie || mats.jeans)) {
		mesh(new CylinderGeometry(.115, .078, .9, 14, 1, true), mats.hoodie || mats.jeans, 0, .9, .07, .03);
	}
	// 8 pairs of metallic eyelets with crisp black criss-cross laces + top knot bow
	const eyeGeo = new TorusGeometry(.0075, .0026, 6, 10);
	for (let i = 0; i < 8; i++) {
		const y = .042 + i * .05, z = i < 2 ? -.088 + i * .038 : -.026;
		for (const sx of [-1, 1]) {
			const e = new Mesh(eyeGeo, mats.dmEyelet);
			e.position.set(sx * .033, y, z - .003);
			B.add(e);
		}
		if (i < 7) {
			const lz = (i < 1 ? z + .019 : i < 2 ? (z - .026) / 2 + .002 : z) - .009;
			box(.076, .0095, .0095, laceMat, 0, y + .025, lz, 0, 0, .52);
			box(.076, .0095, .0095, laceMat, 0, y + .025, lz - .002, 0, 0, -.52);
		}
	}
	// neat black lace bow loops at top of boot
	for (const sx of [-1, 1]) {
		const bow = mesh(new TorusGeometry(.021, .005, 6, 12), laceMat, sx * .022, .412, -.036, .18, sx * .35, sx * .22);
		bow.scale.set(1.25, .65, 1);
		box(.008, .052, .008, laceMat, sx * .014, .372, -.04, .22, 0, sx * .28);
	}
	// iconic black-and-yellow AirWair heel pull-tab loop up the back of the collar
	const loop = new Mesh(new TorusGeometry(.034, .01, 6, 12, Math.PI), mats.dmSole);
	loop.rotation.set(0, Math.PI / 2, 0);
	loop.position.set(0, .488, .134);
	B.add(loop);
	const loopYellow = new Mesh(new TorusGeometry(.034, .0065, 5, 12, Math.PI * .78), mats.dmYellow);
	loopYellow.rotation.set(0, Math.PI / 2, .32);
	loopYellow.position.set(0, .49, .134);
	B.add(loopYellow);
	box(.029, .096, .009, mats.dmSole, 0, .43, .136);
	for (const yy of [.405, .428, .45]) box(.024, .007, .011, mats.dmYellow, 0, yy, .136);
	return B;
}
function buildHumanGrayHand(mats, opts = {}) {
	// Sculpted dark-grey human hand with 4 articulated fingers + opposable thumb and razor-sharp glossy jet-black pointy nails.
	// Local space: palm centered near origin, fingers extend toward -Z (curling toward -Y), forearm extends toward +Z.
	// side = 1 (right hand, thumb on -X), side = -1 (left hand, thumb on +X).
	const { side = 1, pose = "open", withSleeve = true, clawScale = 1 } = opts;
	const g = new Group();
	const skin = mats.graySkin;
	const nail = mats.blackNail;
	const hoodie = mats.hoodie;
	const cuffMat = mats.hoodieCuff || mats.hoodie;
	const addSeg = (p0, p1, r0, r1, mat, parent = g) => {
		const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
		const len = Math.hypot(dx, dy, dz);
		if (len < 1e-4) return null;
		const m = new Mesh(new CylinderGeometry(r1, r0, len, 8), mat);
		m.position.set((p0[0] + p1[0]) * .5, (p0[1] + p1[1]) * .5, (p0[2] + p1[2]) * .5);
		m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(dx / len, dy / len, dz / len));
		parent.add(m);
		return m;
	};
	const addPointyNail = (tip, dir, r, len, parent = g) => {
		// Sleek curved stiletto-pointy glossy black nail rooted cleanly on the dorsal fingertip
		const d = new Vector3(dir[0], dir[1], dir[2]).normalize();
		const down = new Vector3(0, -1, 0);
		const dCurve = d.clone().addScaledVector(down, .28).normalize();
		const midLen = len * .48;
		const tipLen = len * .66;
		const basePos = new Vector3(tip[0], tip[1], tip[2]);
		const midPos = basePos.clone().addScaledVector(d, midLen);
		// Root nailbed plate
		const bed = new Mesh(new CylinderGeometry(r * .84, r * .94, midLen, 7), nail);
		bed.scale.set(1.05, 1, .62);
		bed.position.copy(basePos).addScaledVector(d, midLen * .38);
		bed.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d);
		parent.add(bed);
		// Sharp tapered pointy tip curving subtly downward like a gothic claw-nail
		const cone = new Mesh(new ConeGeometry(r * .84, tipLen, 7), nail);
		cone.scale.set(1.0, 1, .64);
		cone.position.copy(midPos).addScaledVector(dCurve, tipLen * .44);
		cone.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dCurve);
		parent.add(cone);
	};
	// Sculpted dark-grey palm: anatomical metacarpal bridge + wrist taper + subtle dorsal knuckle ridge
	const palm = new Mesh(new SphereGeometry(.045, 12, 9), skin);
	palm.scale.set(.95, .42, 1.08);
	palm.position.set(0, 0, .003);
	g.add(palm);
	const dorsalBridge = new Mesh(new BoxGeometry(.066, .016, .052), skin);
	dorsalBridge.position.set(0, .006, -.008);
	g.add(dorsalBridge);
	const wrist = new Mesh(new CylinderGeometry(.027, .032, .056, 9), skin);
	wrist.rotation.x = Math.PI / 2;
	wrist.position.set(0, -.002, .058);
	g.add(wrist);
	// Sculpted thenar thumb pad & hypothenar outer palm pad
	const pad = new Mesh(new SphereGeometry(.024, 9, 7), skin);
	pad.scale.set(.92, .72, 1.15);
	pad.position.set(-side * .027, -.008, .012);
	g.add(pad);
	const outerPad = new Mesh(new SphereGeometry(.021, 8, 6), skin);
	outerPad.scale.set(.78, .66, 1.35);
	outerPad.position.set(side * .029, -.005, .004);
	g.add(outerPad);
	// Curl angles per pose
	const cfg = pose === "grip"
		? { c0: .72, c1: 1.05, c2: .72, spread: .05, tOut: .35, tFwd: .55, tUp: .48 }
		: pose === "sword"
			? { c0: .92, c1: 1.25, c2: .85, spread: .03, tOut: .28, tFwd: .68, tUp: .35 }
			: pose === "pump"
				? { c0: .48, c1: .82, c2: .62, spread: .07, tOut: .45, tFwd: .52, tUp: .36 }
				: pose === "claw"
					? { c0: .16, c1: .46, c2: .42, spread: .18, tOut: .62, tFwd: .46, tUp: .08 }
					: { c0: .18, c1: .44, c2: .36, spread: .13, tOut: .52, tFwd: .42, tUp: .06 };
	// 4 slender human fingers: index, middle, ring, pinky
	const fingers = [
		{ x: -side * .029, len1: .036, len2: .025, len3: .019, r: .009, spr: -side * 1.12, curlAdd: pose === "grip" ? -.35 : -.04 },
		{ x: -side * .0095, len1: .041, len2: .029, len3: .02, r: .0094, spr: -side * .25, curlAdd: 0 },
		{ x: side * .0105, len1: .037, len2: .026, len3: .019, r: .0088, spr: side * .45, curlAdd: .06 },
		{ x: side * .0285, len1: .03, len2: .021, len3: .016, r: .0076, spr: side * 1.18, curlAdd: .13 }
	];
	for (const f of fingers) {
		const k0 = [f.x, .0035, -.037];
		const knuckle = new Mesh(new SphereGeometry(f.r * 1.18, 8, 6), skin);
		knuckle.position.set(...k0);
		g.add(knuckle);
		const a0 = cfg.c0 + f.curlAdd;
		const a1 = a0 + cfg.c1 + f.curlAdd * .4;
		const a2 = a1 + cfg.c2;
		const sx = f.spr * cfg.spread;
		const step = (p, len, ang) => [p[0] + sx * len, p[1] - Math.sin(ang) * len, p[2] - Math.cos(ang) * len];
		const k1 = step(k0, f.len1, a0);
		const k2 = step(k1, f.len2, a1);
		const k3 = step(k2, f.len3, a2);
		addSeg(k0, k1, f.r, f.r * .88, skin);
		const j1 = new Mesh(new SphereGeometry(f.r * .9, 7, 5), skin);
		j1.position.set(...k1);
		g.add(j1);
		addSeg(k1, k2, f.r * .86, f.r * .76, skin);
		const j2 = new Mesh(new SphereGeometry(f.r * .76, 7, 5), skin);
		j2.position.set(...k2);
		g.add(j2);
		addSeg(k2, k3, f.r * .74, f.r * .6, skin);
		// Sleek curved glossy jet-black pointy nail extending cleanly past each fingertip
		const nailDir = [sx * .45, -Math.sin(a2 + .15), -Math.cos(a2 + .15)];
		addPointyNail(k3, nailDir, f.r * .68 * (1 + (clawScale - 1) * .22), .028 * clawScale, g);
	}
	// Opposable thumb on inner (-side) edge with matching glossy jet-black pointy nail
	{
		const t0 = [-side * .035, -.005, -.004];
		const t1 = [t0[0] - side * .027 * cfg.tOut, t0[1] + .02 * cfg.tUp - .006, t0[2] - .031 * cfg.tFwd];
		const t2 = [t1[0] - side * .015 * (cfg.tOut - .22), t1[1] + .014 * cfg.tUp - .012, t1[2] - .026 * cfg.tFwd];
		addSeg(t0, t1, .0115, .0098, skin);
		const tj = new Mesh(new SphereGeometry(.01, 7, 5), skin);
		tj.position.set(...t1);
		g.add(tj);
		addSeg(t1, t2, .0096, .0078, skin);
		const tDir = [t2[0] - t1[0], t2[1] - t1[1] - .004, t2[2] - t1[2]];
		addPointyNail(t2, tDir, .0082 * (1 + (clawScale - 1) * .22), .028 * clawScale, g);
	}
	// Draped black cloak flared sleeve cuff + forearm sleeve
	if (withSleeve && hoodie) {
		const cuffFlare = new Mesh(new CylinderGeometry(.054, .042, .075, 12, 1, true), cuffMat);
		cuffFlare.rotation.x = Math.PI / 2;
		cuffFlare.position.set(0, -.004, .095);
		g.add(cuffFlare);
		const sleeve = new Mesh(new CylinderGeometry(.054, .072, .25, 12), hoodie);
		sleeve.rotation.x = Math.PI / 2;
		sleeve.position.set(0, -.005, .245);
		g.add(sleeve);
	}
	return g;
}
function buildBlackBatWing(mats, side, scale = 1) {
	// Articulated black bat-like wing: dark wing arm + forearm + sharp black thumb claw + 4 radiating bat finger spars + scalloped black membrane
	const root = new Group();
	const s = side;
	const boneMat = mats.wingBone;
	const memMat = mats.wingMembrane;
	const clawMat = mats.blackNail || mats.wingBone;
	const addBone = (a, b, r0, r1) => {
		const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
		const len = Math.hypot(dx, dy, dz);
		if (len < 1e-4) return;
		const m = new Mesh(new CylinderGeometry(r1, r0, len, 7), boneMat);
		m.position.set((a[0] + b[0]) * .5, (a[1] + b[1]) * .5, (a[2] + b[2]) * .5);
		m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(dx / len, dy / len, dz / len));
		root.add(m);
	};
	const addJoint = (p, r) => {
		const j = new Mesh(new SphereGeometry(r, 7, 5), boneMat);
		j.position.set(...p);
		root.add(j);
	};
	// Key bat wing skeleton landmarks
	const P0 = [0, 0, 0];
	const Pelb = [s * .16, -.03, -.02];
	const Pwr = [s * .34, .18, -.07];
	const M1 = [s * .6, .22, -.13];
	const T1 = [s * .84, .19, -.19];
	const T2 = [s * .72, -.09, -.21];
	const T3 = [s * .48, -.24, -.16];
	const T4 = [s * .26, -.28, -.1];
	const Pflank = [s * .03, -.24, .01];
	// Wing arm bones (humerus + radius/ulna)
	addBone(P0, Pelb, .022, .019);
	addJoint(Pelb, .021);
	addBone(Pelb, Pwr, .019, .017);
	addJoint(Pwr, .022);
	// Sharp curved black bat thumb claw at the wing wrist
	{
		const claw = new Mesh(new ConeGeometry(.012, .078, 6), clawMat);
		claw.position.set(Pwr[0] - s * .01, Pwr[1] + .038, Pwr[2] - .015);
		claw.rotation.set(-.42, 0, s * .24);
		root.add(claw);
	}
	// 4 radiating bat finger spars (longest leading finger bends gently at M1)
	addBone(Pwr, M1, .015, .011);
	addJoint(M1, .012);
	addBone(M1, T1, .011, .005);
	addBone(Pwr, T2, .012, .0045);
	addBone(Pwr, T3, .011, .0045);
	addBone(Pwr, T4, .01, .0045);
	// Scalloped bat membrane panels (classic arched inward curve between adjacent finger tips)
	const addScallopPanel = (apex, a, b, arch = .24) => {
		// 2-segment concave scallop edge from tip a -> arch mid -> tip b
		const mid = [
			(a[0] + b[0]) * .5 + (apex[0] - (a[0] + b[0]) * .5) * arch,
			(a[1] + b[1]) * .5 + (apex[1] - (a[1] + b[1]) * .5) * arch,
			(a[2] + b[2]) * .5 + (apex[2] - (a[2] + b[2]) * .5) * arch
		];
		const verts = [
			...apex, ...a, ...mid,
			...apex, ...mid, ...b
		];
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(verts, 3));
		geo.setAttribute("uv", new Float32BufferAttribute([
			0, 0, 1, 0, .5, .8,
			0, 0, .5, .8, 0, 1
		], 2));
		geo.computeVertexNormals();
		root.add(new Mesh(geo, memMat));
	};
	// Outer leading panel split via M1 for smooth curve
	addScallopPanel(Pwr, M1, T2, .06);
	addScallopPanel(M1, T1, T2, .22);
	addScallopPanel(Pwr, T2, T3, .26);
	addScallopPanel(Pwr, T3, T4, .28);
	// Inner wing web from elbow/wrist down to flank
	addScallopPanel(Pelb, Pwr, T4, .05);
	addScallopPanel(P0, Pelb, T4, .08);
	addScallopPanel(P0, T4, Pflank, .25);
	if (scale !== 1) root.scale.setScalar(scale);
	return root;
}
var Viewmodel = class {
	constructor() {
		this.root = new Group();
		this.root.name = "viewmodel_root";
		this.root.visible = false;
		this.scene = this.root;
		this.camera = new PerspectiveCamera(58, 1, .01, 10);
		this.camera.layers.set(VM_LAYER);
		this.gun = new Group();
		this.pump = new Group();
		this.wingLeft = new Group();
		this.wingRight = new Group();
		this.rig = new Group();
		this.ex = 0;
		this.harpoonAim = 0;
		this.lastKind = null;
		this.swayX = 0;
		this.swayY = 0;
		this.restPos = new Vector3(.21, -.2, -.37);
		const atlas = getTextures();
		const makeMat = (texKey, tint, roughness, metalness, bumpScale = .015) => {
			return createRetroMaterial({
				map: atlas[texKey],
				tint,
				noFog: true,
				rim: .13,
				roughness,
				metalness,
				bumpScale
			});
		};
		this.mats = {
			iron: makeMat("iron", [
				.85,
				.87,
				.94
			], .32, .85, .018),
			// sword guard + pommel: duller so no pale flecks catch the light
			darkIron: makeMat("knight_metal", [
				.42,
				.44,
				.48
			], .62, .55, .006),
			wood: makeMat("wood", [
				1.1,
				.88,
				.74
			], .68, .06, .02),
			// Human-like pale gray skin for the player's hands
			graySkin: makeMat("player_gray_skin", [
				1.05,
				1.05,
				1.08
			], .72, .03, .008),
			// Glossy jet-black pointy nails
			blackNail: makeMat("knight_dark", [
				.18,
				.18,
				.2
			], .18, .25, .004),
			// Matte black hoodie cotton fabric + ribbed cuff
			hoodie: makeMat("bat_membrane", [
				.34,
				.34,
				.36
			], .92, .02, .016),
			hoodieCuff: makeMat("bat_membrane", [
				.24,
				.24,
				.26
			], .94, .02, .018),
			// Matte black denim jeans
			jeans: makeMat("bat_membrane", [
				.28,
				.29,
				.32
			], .92, .02, .012),
			glove: makeMat("bat_membrane", [
				.32,
				.32,
				.34
			], .86, .04, .015),
			skin: makeMat("player_gray_skin", [
				1.05,
				1.05,
				1.08
			], .72, .04, .01),
			steel: makeMat("iron", [
				2.05,
				2.08,
				2.3
			], .24, .92, .014),
			crimson: makeMat("knight_cloth", [
				1.15,
				.35,
				.32
			], .62, .08, .016),
			blood: makeMat("iron", [
				1.4,
				.08,
				.06
			], .24, .1, .01),
			leather: makeMat("wood", [
				1.9,
				1.25,
				.88
			], .66, .08, .018),
			brass: makeMat("warlock_gold", [
				1.15,
				.96,
				.62
			], .26, .88, .015),
			// shotgun steel: duller so no pale flecks catch the light
			blued: makeMat("knight_metal", [
				.32,
				.34,
				.4
			], .52, .6, .006),
			black: makeMat("knight_dark", [
				.42,
				.4,
				.4
			], .7, .1, .012),
			rust: makeMat("iron", [
				1.2,
				.52,
				.26
			], .8, .4, .03),
			rustDark: makeMat("knight_metal", [
				.95,
				.5,
				.32
			], .78, .5, .03),
			// Black bat-like wings (dark charcoal leather bone + deep black double-sided membrane)
			wingBone: makeMat("bat_membrane", [
				.48,
				.48,
				.52
			], .46, .14, .018),
			wingMembrane: createRetroMaterial({
				map: atlas.bat_membrane,
				tint: [
					.26,
					.26,
					.29
				],
				noFog: true,
				rim: 0,
				roughness: .66,
				metalness: .06,
				bumpScale: .018,
				side: 2
			})
		};
		// Remove cool-blue rim tint from black materials so hoodie, jeans, nails, and bat wings read pure black
		for (const m of [this.mats.blackNail, this.mats.hoodie, this.mats.hoodieCuff, this.mats.jeans, this.mats.wingBone, this.mats.wingMembrane]) {
			if (m.retroUniforms && m.retroUniforms.uRim) m.retroUniforms.uRim.value = 0;
		}
		const box = (w, h, d, slot, x, y, z, rx = 0, ry = 0, rz = 0) => {
			const m = new Mesh(new BoxGeometry(w, h, d), this.mats[slot]);
			m.position.set(x, y, z);
			m.rotation.set(rx, ry, rz);
			return m;
		};
		const cyl = (r0, r1, len, slot, x, y, z, seg = 12) => {
			const m = new Mesh(new CylinderGeometry(r0, r1, len, seg), this.mats[slot]);
			m.rotation.x = Math.PI / 2;
			m.position.set(x, y, z);
			return m;
		};
		// pump-action shotgun: round blued barrel with a vent rib and bead, tube magazine, machined receiver, wood furniture
		this.gun.add(
			cyl(.021, .021, .74, "blued", 0, .035, -.41),
			cyl(.025, .025, .03, "blued", 0, .035, -.765),
			box(.012, .006, .7, "steel", 0, .058, -.41),
			new Mesh(new SphereGeometry(.006, 6, 5), this.mats.brass),
			cyl(.017, .017, .56, "blued", 0, -.012, -.33),
			cyl(.02, .02, .03, "steel", 0, -.012, -.61),
			box(.05, .08, .022, "blued", 0, .012, -.58),
			box(.062, .096, .27, "blued", 0, .006, .04),
			box(.05, .02, .25, "blued", 0, .056, .04),
			box(.004, .032, .085, "black", .032, .022, .02),
			box(.006, .03, .008, "steel", 0, -.06, .085),
			box(.05, .088, .12, "wood", 0, -.062, .19, -.5),
			box(.056, .1, .34, "wood", 0, -.066, .38, -.1),
			box(.05, .03, .27, "wood", 0, -.01, .36, -.08),
			box(.062, .13, .03, "black", 0, -.088, .56, -.1)
		);
		// Right human gray hand with pointy black nails & black hoodie sleeve gripping shotgun stock
		const rightGunHand = buildHumanGrayHand(this.mats, { side: 1, pose: "grip", withSleeve: true });
		rightGunHand.position.set(.024, -.072, .165);
		rightGunHand.rotation.set(.18, .12, -1.25);
		rightGunHand.scale.setScalar(1.08);
		this.gun.add(rightGunHand);
		this.gun.children[3].position.set(0, .064, -.75);
		const guard = new Mesh(new TorusGeometry(.032, .006, 6, 14, Math.PI), this.mats.steel);
		guard.rotation.set(0, Math.PI / 2, Math.PI);
		guard.position.set(0, -.045, .09);
		this.gun.add(guard);
		// ribbed wooden pump with the action bars that slide it + left gray clawed hand cupping the forend
		this.pump.add(box(.064, .056, .24, "wood", 0, -.02, -.2), box(.004, .008, .2, "steel", .028, -.008, -.07), box(.004, .008, .2, "steel", -.028, -.008, -.07));
		for (let i = 0; i < 6; i++) this.pump.add(box(.066, .058, .008, "black", 0, -.02, -.29 + i * .036));
		this.leftPumpHand = buildHumanGrayHand(this.mats, { side: -1, pose: "pump", withSleeve: true });
		this.leftPumpHand.position.set(-.018, -.068, -.18);
		this.leftPumpHand.rotation.set(-.18, -.42, 2.72);
		this.leftPumpHand.scale.setScalar(1.06);
		this.pump.add(this.leftPumpHand);
		this.gun.add(this.pump);
		this.flash = new Sprite(new SpriteMaterial({
			map: atlas.flash,
			blending: 2,
			depthWrite: false,
			depthTest: false,
			transparent: true,
			fog: false
		}));
		this.flash.position.set(0, .04, -.78);
		this.flash.scale.set(.9, .9, 1);
		this.flash.visible = false;
		this.gun.add(this.flash);
		const hiddenGroup = (...children) => {
			const g = new Group();
			g.add(...children);
			g.visible = false;
			return g;
		};
		this.bloodBlade = box(.026, .056, .13, "blood", 0, 0, -.2);
		this.bloodBlade.visible = false;
		// polished blade: brighter steel with real-time specular glints from the lights
		const blade = createRetroMaterial({ tint: [.9, .92, .98], noFog: true });
		blade.roughness = .45; // the sword blade keeps a little steel sheen
		const swordMats = { steel: this.mats.steel, blade, darkIron: this.mats.darkIron, leather: this.mats.leather, black: this.mats.black };
		const daggerSword = makeSteelSword(swordMats);
		const daggerHand = buildHumanGrayHand(this.mats, { side: 1, pose: "sword", withSleeve: true });
		daggerHand.position.set(.024, -.016, .115);
		daggerHand.rotation.set(.12, .18, -1.48);
		daggerHand.scale.setScalar(.96);
		daggerSword.add(daggerHand);
		this.dagger = hiddenGroup(daggerSword);
		this.dagger.scale.setScalar(.85);
		this.swordIdle = makeSteelSword(swordMats);
		const idleSwordHand = buildHumanGrayHand(this.mats, { side: -1, pose: "sword", withSleeve: true });
		idleSwordHand.position.set(-.024, -.016, .115);
		idleSwordHand.rotation.set(.12, -.18, 1.48);
		idleSwordHand.scale.setScalar(.96);
		this.swordIdle.add(idleSwordHand);
		this.swordIdle.visible = false;
		this.root.add(this.swordIdle);
		// Free left hand for finishers: sculpted gray human hand with pointy black nails + black hoodie sleeve
		this.leftHand = hiddenGroup(buildHumanGrayHand(this.mats, { side: -1, pose: "open", withSleeve: true }));
		this.leftHand.scale.setScalar(1.25);
		// a torn-out heart for the fiend's HEART RIP finisher (held in front of the clawed gray hand)
		{
			const hg = new IcosahedronGeometry(.052, 1);
			const hp = hg.attributes.position;
			for (let i = 0; i < hp.count; i++) {
				const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
				// fat at the top, tapering to a point at the bottom, a little lumpy
				const t = y / .052;
				const w = 1 + .25 * t - .15 * Math.max(0, -t) + .08 * Math.sin(x * 90 + z * 70);
				hp.setXYZ(i, x * w, y * 1.25, z * w * .85);
			}
			hg.computeVertexNormals();
			this.heart = new Mesh(hg, this.mats.blood);
			const vessel = new Mesh(new CylinderGeometry(.012, .016, .05, 6), this.mats.crimson);
			vessel.position.set(.015, .07, 0);
			vessel.rotation.z = -.3;
			this.heart.add(vessel);
			this.heart.position.set(0, .02, -.075);
			this.heart.visible = false;
			this.leftHand.add(this.heart);
		}
		// Doc Martens-style boot: polished black leather, chunky sole with yellow welt stitching, laces, heel loop + black jeans
		const dmLeather = makeMat("knight_dark", [.14, .13, .13], .3, .1, .01);
		const dmSole = makeMat("knight_dark", [.045, .04, .04], .85, .05, .02);
		const dmYellow = makeMat("warlock_gold", [1.5, 1.25, .25], .6, .1, .01);
		const dmEyelet = makeMat("iron", [1.3, 1.3, 1.35], .3, .9, .01);
		for (const m of [dmLeather, dmSole]) if (m.retroUniforms && m.retroUniforms.uRim) m.retroUniforms.uRim.value = 0;
		this.mats.dmLeather = dmLeather;
		this.mats.dmSole = dmSole;
		this.mats.dmYellow = dmYellow;
		this.mats.dmEyelet = dmEyelet;
		this.boot = buildDocMartenBoot(this.mats, { withJeansLeg: true });
		this.boot.visible = false;
		this.stompBlood = box(.17, .02, .3, "blood", 0, -.1, -.1);
		this.stompBlood.visible = false;
		this.boot.add(this.stompBlood);
		this._buildHarpoon(box);
		this._buildGothicWings();
		this.wingLeft.visible = false;
		this.wingRight.visible = false;
		this.root.add(this.dagger, this.leftHand, this.boot, this.wingLeft, this.wingRight);
		this.rig.add(this.gun);
		this.root.add(this.rig);
		this._prepareTree(this.root);
	}
	_prepareTree(obj) {
		obj.traverse((o) => {
			o.layers.set(VM_LAYER);
			if (o.isMesh && o.material?.isMeshStandardMaterial) {
				o.receiveShadow = true;
				o.castShadow = false;
			}
		});
	}
	_buildGothicWings() {
		this.wingLeft.add(buildBlackBatWing(this.mats, -1, .84));
		this.wingRight.add(buildBlackBatWing(this.mats, 1, .84));
	}
	_buildHarpoon(box) {
		// The harpoon: a rusty launcher tube slung under the shotgun barrel, with an air tank, a rope reel and a barbed spear.
		const sg = this.gun;
		const cyl = (r0, r1, len, slot, x, y, z, seg = 10) => {
			const m = new Mesh(new CylinderGeometry(r0, r1, len, seg), this.mats[slot]);
			m.rotation.x = Math.PI / 2;
			m.position.set(x, y, z);
			return m;
		};
		const Y = -.082;
		sg.add(
			cyl(.022, .022, .6, "rustDark", 0, Y, -.34),
			cyl(.03, .024, .045, "rust", 0, Y, -.655),
			cyl(.026, .026, .022, "rust", 0, Y, -.12),
			cyl(.026, .026, .022, "rust", 0, Y, -.3),
			cyl(.026, .026, .022, "rust", 0, Y, -.5),
			box(.012, .05, .028, "rustDark", 0, -.048, -.15),
			box(.012, .05, .028, "rustDark", 0, -.048, -.52),
			// air tank with a pressure gauge
			cyl(.03, .03, .15, "rust", 0, Y - .006, -.01),
			cyl(.034, .034, .012, "rustDark", 0, Y - .006, -.085),
			cyl(.034, .034, .012, "rustDark", 0, Y - .006, .065)
		);
		for (const z of [-.12, -.3, -.5]) for (const s2 of [-1, 1]) {
			const rv = new Mesh(new SphereGeometry(.005, 5, 4), this.mats.steel);
			rv.position.set(s2 * .026, Y, z);
			sg.add(rv);
		}
		const gauge = new Mesh(new CylinderGeometry(.014, .014, .008, 12), this.mats.brass);
		gauge.position.set(0, Y - .04, -.01);
		const face = new Mesh(new CylinderGeometry(.011, .011, .009, 12), this.mats.steel);
		face.position.set(0, Y - .041, -.01);
		sg.add(gauge, face);
		// rope reel on the side; spins as the line pays out / reels in
		this.cableReel = new Group();
		const drum = new Mesh(new CylinderGeometry(.03, .03, .03, 12), this.mats.rust);
		drum.rotation.z = Math.PI / 2;
		const rope = new Mesh(new TorusGeometry(.03, .008, 6, 16), this.mats.leather);
		rope.rotation.y = Math.PI / 2;
		const fl1 = new Mesh(new CylinderGeometry(.04, .04, .006, 12), this.mats.rustDark);
		fl1.rotation.z = Math.PI / 2;
		fl1.position.x = -.018;
		const fl2 = fl1.clone();
		fl2.position.x = .018;
		this.cableReel.add(drum, rope, fl1, fl2, box(.07, .01, .012, "rustDark", 0, 0, 0));
		this.cableReel.position.set(.05, Y + .005, -.2);
		sg.add(this.cableReel);
		// the loaded spear: steel shaft streaked with rust, barbed head
		this.underSpear = new Group();
		this.underSpear.add(cyl(.008, .008, .5, "steel", 0, Y, -.5, 8));
		for (const z of [-.36, -.47, -.62]) this.underSpear.add(cyl(.0095, .0095, .03, "rust", 0, Y, z, 8));
		const head = new Mesh(new ConeGeometry(.024, .13, 4), this.mats.steel);
		head.rotation.x = -Math.PI / 2;
		head.position.set(0, Y, -.82);
		this.underSpear.add(head, cyl(.014, .011, .04, "rust", 0, Y, -.745), box(.05, .008, .085, "rustDark", -.022, Y, -.74, 0, -.5, 0), box(.05, .008, .085, "rustDark", .022, Y, -.74, 0, .5, 0), box(.008, .05, .07, "rustDark", 0, Y - .02, -.73, .5, 0, 0));
		sg.add(this.underSpear);
		// A limb / head that has been reeled in and is held on the spear, ready to be thrown.
		this.carryHolder = new Group();
		this.carryHolder.position.set(-.07, -.13, -.74);
		this.carryHolder.scale.setScalar(.8);
		this.carryHolder.visible = false;
		this.carryKey = null;
		sg.add(this.carryHolder);
	}
	_showCarry(carry) {
		showCarryLimb(this, carry);
	}
	resize(aspect) {
		this.camera.aspect = aspect;
		this.camera.updateProjectionMatrix();
	}
	setLight(rgb) {
		// World lights & real-time shadows illuminate the viewmodel directly; keep carryLight synced for carried parts
		this.carryLight = rgb;
		for (const mt of this.carryMats || []) mt.retroUniforms?.uLight.value.setRGB(rgb[0], rgb[1], rgb[2]);
	}
	update(dt, weapon, player, time, lookYaw, lookPitch, exec = null, harpoon = null, sword = null) {
		const k = Math.min(1, 9 * dt);
		this.swayX += (-lookYaw * 1.6 - this.swayX) * k;
		this.swayY += (lookPitch * 1.6 - this.swayY) * k;
		const sx = Math.max(-.05, Math.min(.05, this.swayX));
		const sy = Math.max(-.04, Math.min(.04, this.swayY));
		const bobP = player.bobPhase;
		const bobA = player.bobAmp;
		const isTpExec = !!(exec && exec.active && exec.active.isThirdPerson);
		const inExec = !!(exec && exec.active && !exec.active.isThirdPerson);
		const execKind = inExec ? exec.active.kind : this.lastKind;
		const gunExec = inExec && execKind === "point_blank";
		this.ex += ((inExec ? 1 : 0) - this.ex) * Math.min(1, 14 * dt);
		if (this.ex < .01) this.ex = 0;
		this.tpEx = (this.tpEx || 0) + ((isTpExec ? 1 : 0) - (this.tpEx || 0)) * Math.min(1, 18 * dt);
		if (this.tpEx < .01) this.tpEx = 0;
		const deathDrop = player.alive ? 0 : Math.min(.6, player.deathT * .5);
		let gx = this.restPos.x + Math.sin(bobP) * .012 * bobA + sx;
		let gy = this.restPos.y - Math.abs(Math.cos(bobP)) * .014 * bobA + sy + Math.sin(time * 1.4) * .0015 - deathDrop;
		let gz = this.restPos.z;
		let rx = 0;
		let ry = -.04;
		let rz = -.02;
		let pumpZ = 0;
		const prog = weapon.progress;
		if (weapon.phase === "fire") {
			const rem = 1 - prog;
			gz += .13 * rem;
			gy += .035 * rem;
			rx += .28 * rem;
			this.flash.visible = prog < .55;
			this.flash.material.rotation = time * 13;
			const fs = .8 + (1 - prog) * .7;
			this.flash.scale.set(fs, fs, 1);
		} else {
			this.flash.visible = false;
			if (weapon.phase === "pump") {
				gy -= .05 * Math.sin(prog * Math.PI);
				rx += .12 * Math.sin(prog * Math.PI);
				ry -= .1 * Math.sin(prog * Math.PI);
				pumpZ = prog < .35 ? prog / .35 * .15 : prog < .6 ? .15 : (1 - (prog - .6) / .4) * .15;
			}
		}
		if (harpoon && !gunExec) {
			const gunAim = 1 - Math.pow(1 - this.harpoonAim, 2.4);
			gy += .018 * gunAim;
			rx += .06 * gunAim + .2 * harpoon.recoil;
			gz += .07 * harpoon.recoil;
		}
		const hasArmL = player.hasArmL !== false;
		const hasArmR = player.hasArmR !== false;
		const crawlAmt = player.crawlBlend || 0;
		if (crawlAmt > .01) {
			gy -= .025 * crawlAmt;
			rz += Math.sin(bobP * 1.3) * .055 * bobA * crawlAmt;
		}
		const swingingSword = !!(hasArmL && sword && sword.t >= 0 && !isTpExec && this.ex < .5 && player.alive);
		if (!hasArmL) {
			this.leftPumpHand.visible = false;
		} else if (swingingSword) {
			const sp = Math.min(1, sword.t / Math.max(.01, sword.dur));
			// Slightly steady/cant the shotgun one-handed while the front left hand moves off the pump to swing the sword
			const oneHand = swordKeys(sp, [0, 0, .1, 1, .89, 1, 1, 0]);
			gx += .024 * oneHand;
			gy -= .028 * oneHand;
			rz -= .12 * oneHand;
			if (sp < .1) {
				const u = sp / .1;
				const e = u * u * (3 - 2 * u);
				this.leftPumpHand.visible = true;
				this.leftPumpHand.position.set(-.018 - .36 * e, -.068 + .26 * e, -.18 + .24 * e);
				this.leftPumpHand.rotation.set(-.18 + .55 * e, -.42 + .75 * e, 2.72 - .65 * e);
			} else if (sp > .89) {
				const u = (sp - .89) / .11;
				const e = 1 - u * u * (3 - 2 * u);
				this.leftPumpHand.visible = true;
				this.leftPumpHand.position.set(-.018 - .36 * e, -.068 + .26 * e, -.18 + .24 * e);
				this.leftPumpHand.rotation.set(-.18 + .55 * e, -.42 + .75 * e, 2.72 - .65 * e);
			} else {
				this.leftPumpHand.visible = false;
			}
		} else {
			this.leftPumpHand.visible = !inExec;
			this.leftPumpHand.position.set(-.018, -.068, -.18);
			this.leftPumpHand.rotation.set(-.18, -.42, 2.72);
		}
		if (!gunExec) gy -= .55 * Math.max(this.ex, this.tpEx);
		this.gun.visible = hasArmR && !isTpExec && (gunExec || this.ex < .98);
		this.gun.position.set(gx, gy, gz);
		this.gun.rotation.set(rx + sy * 2, ry - sx * 2, rz);
		this.pump.position.z = pumpZ;
		const isAiming = hasArmR && harpoon?.phase === "aiming";
		this.harpoonAim += ((isAiming ? 1 : 0) - this.harpoonAim) * Math.min(1, 14 * dt);
		const aimEase = 1 - Math.pow(1 - this.harpoonAim, 2.4);
		if (harpoon) {
			const cdFrac = harpoon.cooldown / Math.max(.1, harpoon.cooldownMax);
			const spearLoaded = harpoon.phase === "aiming" || harpoon.phase === "idle" && cdFrac < .3;
			this.underSpear.visible = hasArmR && (spearLoaded || !!harpoon.carry && (harpoon.phase === "idle" || harpoon.phase === "aiming"));
			if (spearLoaded && harpoon.phase === "idle" && harpoon.cooldown > 0) this.underSpear.position.z = cdFrac / .3 * .24;
			else if (harpoon.phase === "aiming") this.underSpear.position.z = .045 * aimEase;
			else this.underSpear.position.z = 0;
			this.cableReel.rotation.x = -harpoon.reelSpin;
		}
		poseSword(this.swordIdle, sword, hasArmL && !isTpExec && this.ex < .5 && player.alive, sx, sy, time, bobP, bobA);
		const holdingLimb = !!(hasArmR && harpoon && harpoon.carry && (harpoon.phase === "idle" || harpoon.phase === "aiming") && !gunExec && !isTpExec);
		this._showCarry(holdingLimb ? harpoon.carry : null);
		const uf = player.wingUnfurl;
		const showWings = uf > .015 && player.alive && this.ex < .5 && !isTpExec;
		this.wingLeft.visible = showWings;
		this.wingRight.visible = showWings;
		if (showWings) {
			const ease = 1 - Math.pow(1 - uf, 2.6);
			const flap = Math.sin(player.wingFlapPhase);
			const flapBack = Math.cos(player.wingFlapPhase);
			const foldSweep = 1 - ease;
			const bank = Math.max(-.18, Math.min(.18, sx * 2.4));
			const wx = .56 - .14 * ease;
			const wy = -.04 + .12 * ease + flap * .14 * ease + sy * .6;
			const wz = -.14 - .26 * ease - flapBack * .05 * ease;
			const rotX = -.12 + flap * .18 * ease;
			const rotY = .85 * foldSweep + .34 * ease - flapBack * .18 * ease;
			const rotZ = -.58 * foldSweep + flap * .42 * ease;
			this.wingLeft.position.set(-wx, wy, wz);
			this.wingLeft.rotation.set(rotX, -rotY, -rotZ + bank);
			this.wingRight.position.set(wx, wy, wz);
			this.wingRight.rotation.set(rotX, rotY, rotZ + bank);
		}
		this._finisher(inExec ? exec : null, time);
	}
	_finisher(exec, time) {
		const active = exec?.active ?? null;
		const kind = active ? active.kind : this.lastKind;
		if (active) this.lastKind = active.kind;
		const visible = this.ex > .01;
		const giantKind = kind === "g_heart" || kind === "g_helm" || kind === "g_jaw" || kind === "g_devil";
		const usesDagger = kind === "stab" || kind === "decap" || kind === "spine_rip" || kind === "throat_cleave" || kind === "gut_impale" || giantKind;
		const usesLeftHand = usesDagger;
		const usesBoot = kind === "stomp" || kind === "curbstomp" || kind === "gut_impale";
		this.dagger.visible = visible && usesDagger;
		this.leftHand.visible = visible && usesLeftHand;
		this.boot.visible = visible && usesBoot;
		if (!visible) {
			this.bloodBlade.visible = false;
			this.stompBlood.visible = false;
			return 0;
		}
		// normalised progress through the finisher; when it ends, hold the last pose while the hands drop away
		const p = active ? Math.min(1, active.t / active.dur) : 1;
		const hitCount = active ? active.hitIdx : 99;
		const drop = (1 - this.ex) * .55;
		const tracks = FINISHER_TRACKS[kind];
		if (!tracks) return 0;
		const place = (obj, track, extra = 0) => {
			const v = kfSpline(track, p);
			obj.position.set(v[0], v[1] - drop + extra, v[2]);
			obj.rotation.set(v[3], v[4], v[5]);
		};
		// a little life: tiny tremble while straining, so held poses never freeze dead still
		const strain = Math.sin(time * 31) * .0025;
		if (tracks.sword) place(this.dagger, tracks.sword, strain);
		if (tracks.hand) place(this.leftHand, tracks.hand, -strain);
		if (tracks.boot) {
			const showBoot = kind !== "gut_impale" || p > .66;
			this.boot.visible = showBoot;
			if (showBoot) place(this.boot, tracks.boot);
		}
		this.bloodBlade.visible = usesDagger && hitCount > 0;
		// HEART RIP: the torn-out heart sits in the gloved hand, still twitching
		if (this.heart) {
			this.heart.visible = kind === "g_heart" && hitCount >= 3;
			if (this.heart.visible) this.heart.scale.setScalar(1 + .12 * Math.max(0, Math.sin(time * 9)));
		}
		this.stompBlood.visible = usesBoot && (kind === "gut_impale" ? hitCount >= 4 : hitCount > 0);
		if (kind === "point_blank") {
			this.gun.visible = true;
			place(this.gun, tracks.gun);
			const sinceBlast = p - .62;
			const showFlash = active && sinceBlast >= 0 && sinceBlast < .1;
			this.flash.visible = !!showFlash;
			if (showFlash) {
				this.flash.material.rotation = time * 21;
				this.flash.scale.set(1.4, 1.4, 1);
				return 22 * (1 - sinceBlast / .1);
			}
		}
		return 0;
	}
};



// =====================================================================================
// ===== GREYBOX MODE (flat-coloured primitives, no textures) ==========================
// Everything below only runs when GREYBOX_MODE is true (see config.js).
// Each Grey* class has the SAME public methods as the detailed class it replaces,
// so GameRenderer can swap them without the gameplay code knowing.
// =====================================================================================
var GREY_ENEMY_COLORS = {
	ghoul: 0x8fa36b,
	knight: 0x8a93a6,
	fiend: 0xc0553a,
	stalker: 0x6f5aa8,
	warlock: 0xb04f9a,
	juggernaut: 0xa8742e,
	gargoyle: 0x6a7480,
	wolf: 0x5a5e6e,
	owl: 0xa8845a,
	sasquatch: 0x7a4e2a,
	angel: 0xeeeef6,
	satan: 0x8c1c14,
	cherub: 0xf4c4ac,
	husk: 0xc89a84,
	brute: 0xb07c68,
	crawler: 0xd0a08a,
	archer: 0xb03a3a
};
var GreyEnemyView = class {
	/** One flat box per hitbox part (head, torso, arms, legs). Position/rotation/state come straight from `enemy`. */
	constructor(enemy, field, world) {
		this.e = enemy;
		this.world = world;
		this.root = new Group();
		this.pivot = new Group();
		this.inner = new Group();
		this.parts = {};
		this.mats = [];
		const type = enemy.type;
		const scaleCfg = ENEMY_SCALE[type];
		this.root.scale.setScalar(scaleCfg.scale);
		this.pivot.position.y = PIVOT_Y;
		this.inner.position.y = -PIVOT_Y;
		this.root.add(this.pivot);
		this.pivot.add(this.inner);
		const base = new Color(GREY_ENEMY_COLORS[type] ?? 11555904);
		const sk = getSkeleton(type);
		for (const part of PART_NAMES) {
			const box = sk[part];
			const shade = part === "head" ? 1.2 : part === "torso" ? 1 : .82;
			const mat = new VertexLitMaterial({ color: base.clone().multiplyScalar(shade), emissive: new Color(0, 0, 0) });
			this.mats.push(mat);
			// Each box is padded a little so neighbouring parts overlap and no seams or gaps show between them.
			const padX = part.startsWith("arm") ? .05 : .04;
			const padY = part === "head" ? .03 : .06;
			const mesh = new Mesh(new BoxGeometry(box.h[0] * 2 + padX * 2, box.h[1] * 2 + padY, box.h[2] * 2 + .04), mat);
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			mesh.position.set(box.c[0], box.c[1], box.c[2]);
			this.inner.add(mesh);
			this.parts[part] = mesh;
		}
		// A small "nose" so you can see which way the enemy is facing.
		const nose = new Mesh(new BoxGeometry(.1, .1, .22), new VertexLitMaterial({ color: 16777215 }));
		nose.castShadow = true;
		nose.receiveShadow = true;
		nose.position.set(0, sk.head.c[1], sk.head.h[2] + .08);
		this.inner.add(nose);
		this.mats.push(nose.material);
		this.nose = nose;
		this.armorBroken = {};
	}
	addWound() {}
	breakArmor(part) {
		this.armorBroken[part] = true;
	}
	severPart(part) {
		const m = this.parts[part];
		if (m) m.visible = false;
		if (part === "head") this.nose.visible = false;
	}
	update(time, dt) {
		const e = this.e;
		this.root.visible = !e.removed;
		if (e.removed) return;
		this.root.position.set(e.x, e.y + (e.leapY || 0), e.z);
		this.root.rotation.y = e.yaw;
		this.pivot.position.y = groundedPivotY(e.pitch);
		this.pivot.rotation.x = e.pitch;
		const hurt = Math.min(1, (e.hurtFlash || 0) * 3);
		const dead = !e.alive;
		for (const part of PART_NAMES) {
			const mat = this.parts[part].material;
			mat.emissive.setRGB(hurt * .8, hurt * .1, hurt * .1);
			if (e.parts[part].severed) this.parts[part].visible = false;
			mat.opacity = 1;
		}
		this.inner.scale.y = dead ? .9 : 1;
	}
	dispose() {
		this.root.removeFromParent();
		for (const part of PART_NAMES) this.parts[part].geometry.dispose();
		this.nose.geometry.dispose();
		for (const m of this.mats) m.dispose();
	}
};
var GreyGibView = class {
	/** Gibs and armor chunks become small flat boxes. */
	constructor(field) {
		this.group = new Group();
		this.meshes = /* @__PURE__ */ new Map();
		this.field = field;
		this.geo = new BoxGeometry(1, 1, 1);
		this.fleshMat = new VertexLitMaterial({ color: 10037802 });
		this.boneMat = new VertexLitMaterial({ color: 13616324 });
		this.armorMat = new VertexLitMaterial({ color: 8099494 });
	}
	add(body) {
		const mat = body.kind === "armor" ? this.armorMat : body.part === "chunk" ? this.fleshMat : this.boneMat;
		const mesh = new Mesh(this.geo, mat);
		const s = Math.max(.12, (body.radius || .15) * 2);
		mesh.scale.set(s, s * .8, s);
		this.group.add(mesh);
		this.meshes.set(body.id, mesh);
	}
	remove(id) {
		const g = this.meshes.get(id);
		if (g) {
			g.removeFromParent();
			this.meshes.delete(id);
		}
	}
	update(bodies) {
		for (const b of bodies) {
			const g = this.meshes.get(b.id);
			if (g) {
				g.position.set(b.x, b.y, b.z);
				g.rotation.set(b.rx, b.ry, b.rz);
			}
		}
	}
	clear() {
		for (const g of this.meshes.values()) g.removeFromParent();
		this.meshes.clear();
	}
};
var GreyParticleView = class {
	/** Particles become plain coloured points (no textures, no custom shaders). */
	constructor(sim) {
		this.group = new Group();
		this.sim = sim;
		const colors = [9109512, 10066329, 16757248, 6684672, 4456448, 4517410, 2271768];
		this.kinds = colors.map((c) => {
			const geo = new BufferGeometry();
			geo.setAttribute("position", new BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
			geo.setDrawRange(0, 0);
			const pts = new Points(geo, new PointsMaterial({ color: c, size: .14, sizeAttenuation: true }));
			pts.frustumCulled = false;
			this.group.add(pts);
			return { pts, geo, n: 0 };
		});
	}
	setScale() {}
	setLight() {}
	update() {
		const sim = this.sim;
		for (const k of this.kinds) k.n = 0;
		for (let i = 0; i < sim.count; i++) {
			const bucket = this.kinds[sim.kind[i]];
			if (!bucket) continue;
			const n = bucket.n++;
			const arr = bucket.geo.attributes.position.array;
			arr[n * 3] = sim.x[i];
			arr[n * 3 + 1] = sim.y[i];
			arr[n * 3 + 2] = sim.z[i];
		}
		for (const k of this.kinds) {
			k.geo.setDrawRange(0, k.n);
			k.geo.attributes.position.needsUpdate = true;
		}
	}
};
var GreyDecalView = class {
	/** Blood splats, bullet holes and footprints are skipped in greybox. */
	constructor() {
		this.group = new Group();
	}
	pool() {}
	floor() {}
	wall() {}
	hole() {}
	footprint() {}
	disturbPoolsNear() {}
	update() {}
	clear() {}
};
var GreyExterior = class {
	/** No mountains, trees or terrain outside the level in greybox. */
	constructor() {
		this.group = new Group();
	}
	dispose() {}
};
var GreySkybox = class {
	/** No sky texture: the flat clear/fog colour is the sky. */
	constructor() {
		this.mesh = new Group();
	}
	follow() {}
	dispose() {}
};
/**
 * The EXACT limb/head torn off by the harpoon: the enemy's own model for that part (same type,
 * texture seed and wear) plus a bloody stump. fit > 0 shrinks it so its longest side is `fit` m
 * (held on the gun); otherwise it keeps its real size (riding on the flying spear).
 * Returns { group, mats } — only `mats` are owned here (geometries + stump pieces are shared caches).
 */
function buildCarriedPart(carry, fit = 0, boost = 1) {
	const { type, part } = carry;
	if (part === "stalactite") {
		// a broken-off stalactite on the harpoon: lying along the spear, tip forward
		const mat = stalactiteMaterial().clone();
		const m = new Mesh(stalactiteGeometry(), mat);
		m.scale.set(carry.r, carry.len, carry.r);
		m.rotation.x = Math.PI / 2;
		m.position.z = carry.len * .5;
		const outer = new Group();
		outer.add(m);
		const k = fit > 0 ? Math.min(1, fit * 1.6 / carry.len) : 1;
		outer.scale.setScalar(k * (fit > 0 ? 1 : boost / 1.5));
		return { group: outer, mats: [mat] };
	}
	if (type === "player") {
		const geos = buildCarriedPart._playerLimbGeos || (buildCarriedPart._playerLimbGeos = {
			thigh: new CylinderGeometry(.082, .068, .36, 8),
			shin: new CylinderGeometry(.068, .06, .24, 8),
			boot: new BoxGeometry(.12, .14, .24),
			welt: new BoxGeometry(.126, .016, .246),
			legStump: new SphereGeometry(.085, 7, 6),
			legBone: new CylinderGeometry(.022, .026, .13, 6),
			sleeve: new CylinderGeometry(.078, .112, .4, 10, 1, true),
			hand: new BoxGeometry(.075, .1, .05),
			armStump: new SphereGeometry(.082, 7, 6),
			armBone: new CylinderGeometry(.018, .022, .11, 6)
		});
		const cloakM = new MeshStandardMaterial({ color: 0x0d0d12, roughness: .92, metalness: .04, side: 2 });
		const darkM = new MeshStandardMaterial({ color: 0x08080b, roughness: .9, metalness: .08 });
		const skinM = new MeshStandardMaterial({ color: 0x8b9099, roughness: .7, metalness: .04 });
		const fleshM = new MeshStandardMaterial({ color: 0x7d0909, emissive: 0x240202, roughness: .22, metalness: .08 });
		const boneM = new MeshStandardMaterial({ color: 0xd9cdb8, roughness: .52, metalness: .04 });
		const yellowM = new MeshStandardMaterial({ color: 0xe6be26, roughness: .55, metalness: .12 });
		const pMats = [cloakM, darkM, skinM, fleshM, boneM, yellowM];
		const inner = new Group();
		const isLeg = part === "legL" || part === "legR";
		if (isLeg) {
			const thigh = new Mesh(geos.thigh, darkM);
			thigh.position.set(0, .12, 0);
			const shin = new Mesh(geos.shin, darkM);
			shin.position.set(0, -.14, 0);
			const boot = new Mesh(geos.boot, darkM);
			boot.position.set(0, -.3, -.04);
			const welt = new Mesh(geos.welt, yellowM);
			welt.position.set(0, -.355, -.04);
			const stump = new Mesh(geos.legStump, fleshM);
			stump.position.set(0, .3, 0);
			stump.scale.set(1, .65, 1);
			const bone = new Mesh(geos.legBone, boneM);
			bone.position.set(0, .37, 0);
			inner.add(thigh, shin, boot, welt, stump, bone);
		} else {
			const sleeve = new Mesh(geos.sleeve, cloakM);
			sleeve.position.set(0, .02, 0);
			const hand = new Mesh(geos.hand, skinM);
			hand.position.set(0, -.22, 0);
			const stump = new Mesh(geos.armStump, fleshM);
			stump.position.set(0, .22, 0);
			stump.scale.set(1, .65, 1);
			const bone = new Mesh(geos.armBone, boneM);
			bone.position.set(0, .28, 0);
			inner.add(sleeve, hand, stump, bone);
		}
		inner.rotation.x = Math.PI / 2;
		const outer = new Group();
		outer.add(inner);
		const bb = new Box3().setFromObject(outer);
		const ctr = bb.getCenter(new Vector3());
		inner.position.sub(ctr);
		const size = bb.getSize(new Vector3());
		const longest = Math.max(size.x, size.y, size.z, .01);
		outer.scale.setScalar((fit > 0 ? fit / longest : 1.18) * boost);
		return { group: outer, mats: pMats };
	}
	const mats = [];
	const inner = new Group();
	const box = getSkeleton(type)[part];
	if (GREYBOX_MODE) {
		// greybox enemies are flat boxes, so the carried part is that same box with a red torn end
		const flesh = new MeshBasicMaterial({ color: 0x8a6a5c });
		const raw = new MeshBasicMaterial({ color: 0x8a1212 });
		mats.push(flesh, raw);
		inner.add(new Mesh(new BoxGeometry(box.h[0] * 2, box.h[1] * 2, box.h[2] * 2), flesh));
		const cap = new Mesh(new BoxGeometry(box.h[0] * 2.1, .04, box.h[2] * 2.1), raw);
		cap.position.set(box.j[0] - box.c[0], box.j[1] - box.c[1], box.j[2] - box.c[2]);
		inner.add(cap);
	} else {
		const slotMats = {};
		for (const slot of Object.keys(getPartGeometries(type, part))) {
			const mat = createPartMaterial(type, slot, carry.seed ?? 0);
			mat.retroUniforms.uDmg.value = carry.dmg ?? .55;
			slotMats[slot] = mat;
			mats.push(mat);
		}
		inner.add(buildPartGroup(type, part, slotMats));
		// the model is drawn around rc (not the hitbox centre c), so the stump goes at joint - rc
		const cap = buildSeverCap(box.rh[0] * 2 * 1.05, box.rh[2] * 2 * 1.05, box.j[1] < box.rc[1]);
		cap.position.set(box.j[0] - box.rc[0], box.j[1] - box.rc[1], box.j[2] - box.rc[2]);
		inner.add(cap);
	}
	// arms/legs lie along the spear with the torn end toward the gun; a head stays upright, face toward the player
	if (part !== "head") inner.rotation.x = Math.PI / 2;
	const outer = new Group();
	outer.add(inner);
	const bb = new Box3().setFromObject(outer);
	const ctr = bb.getCenter(new Vector3());
	inner.position.sub(ctr);
	const size = bb.getSize(new Vector3());
	const longest = Math.max(size.x, size.y, size.z, .01);
	outer.scale.setScalar((fit > 0 ? fit / longest : ENEMY_SCALE[type].scale) * boost);
	return { group: outer, mats };
}
function carryKeyOf(carry) {
	return carry ? `${carry.type}|${carry.part}|${carry.seed ?? 0}` : null;
}
/** Shows the exact limb or head held on the harpoon gun (shared by both viewmodels). */
function showCarryLimb(vm, carry) {
	const key = carryKeyOf(carry);
	if (key === vm.carryKey) return;
	vm.carryKey = key;
	const h = vm.carryHolder;
	if (GREYBOX_MODE) for (const c of h.children) c.traverse((o) => o.geometry?.dispose());
	for (const c of [...h.children]) h.remove(c);
	for (const m of vm.carryMats || []) m.dispose();
	vm.carryMats = [];
	h.visible = !!carry;
	if (!carry) return;
	const fit = carry.part === "head" ? .4 : carry.part.startsWith("leg") ? .66 : .55;
	const built = buildCarriedPart(carry, fit);
	vm.carryMats = built.mats;
	h.add(built.group);
	vm._prepareTree?.(built.group);
	if (vm.carryLight) for (const m of built.mats) m.retroUniforms?.uLight.value.setRGB(vm.carryLight[0], vm.carryLight[1], vm.carryLight[2]);
}
var GreyViewmodel = class {
	/** A plain box "shotgun" and box "harpoon launcher" with simple bob and recoil. */
	constructor() {
		this.root = new Group();
		this.root.name = "viewmodel_root";
		this.root.visible = false;
		this.scene = this.root;
		this.camera = new PerspectiveCamera(58, 1, .01, 10);
		this.camera.layers.set(VM_LAYER);
		this.gun = new Group();
		const bodyMat = new VertexLitMaterial({ color: 5921370 });
		const woodMat = new VertexLitMaterial({ color: 7351338 });
		const barrel = new Mesh(new BoxGeometry(.03, .03, .4), bodyMat);
		barrel.position.set(0, .02, -.1);
		const stock = new Mesh(new BoxGeometry(.04, .05, .16), woodMat);
		stock.position.set(0, -.02, .16);
		this.pump = new Mesh(new BoxGeometry(.045, .035, .1), woodMat);
		this.pump.position.set(0, -.02, -.12);
		this.gun.add(barrel, stock, this.pump);
		// The harpoon is slung under the shotgun barrel.
		const hm = new VertexLitMaterial({ color: 9143875 });
		const tube = new Mesh(new BoxGeometry(.022, .022, .34), hm);
		tube.position.set(0, -.048, -.13);
		this.underSpear = new Mesh(new BoxGeometry(.012, .012, .22), new VertexLitMaterial({ color: 13685980 }));
		this.underSpear.position.set(0, -.048, -.36);
		this.gun.add(tube, this.underSpear);
		this.carryHolder = new Group();
		this.carryHolder.position.set(0, -.048, -.5);
		this.carryHolder.scale.setScalar(.55);
		this.carryHolder.visible = false;
		this.carryKey = null;
		this.gun.add(this.carryHolder);
		this.restPos = new Vector3(.21, -.2, -.37);
		this.swayX = 0;
		this.swayY = 0;
		this.swordIdle = makeSteelSword();
		this.swordIdle.visible = false;
		this.root.add(this.gun, this.swordIdle);
		this._prepareTree(this.root);
	}
	_prepareTree(obj) {
		obj.traverse((o) => {
			o.layers.set(VM_LAYER);
			if (o.isMesh && o.material?.isMeshStandardMaterial) {
				o.receiveShadow = true;
				o.castShadow = false;
			}
		});
	}
	resize(aspect) {
		this.camera.aspect = aspect;
		this.camera.updateProjectionMatrix();
	}
	setLight(rgb) {
		this.carryLight = rgb;
	}
	update(dt, weapon, player, time, lookYaw, lookPitch, exec, harpoon, sword = null) {
		const k = Math.min(1, 9 * dt);
		this.swayX += (-lookYaw * 1.6 - this.swayX) * k;
		this.swayY += (lookPitch * 1.6 - this.swayY) * k;
		const sx = Math.max(-.05, Math.min(.05, this.swayX));
		const sy = Math.max(-.04, Math.min(.04, this.swayY));
		const drop = player.alive ? 0 : Math.min(.6, player.deathT * .5);
		let kick = 0;
		if (weapon.phase === "fire") kick = .06;
		else if (weapon.phase === "pump") kick = .02;
		const hasArmL = player.hasArmL !== false;
		const hasArmR = player.hasArmR !== false;
		this.gun.visible = hasArmR;
		this.gun.position.set(this.restPos.x + Math.sin(player.bobPhase) * .012 * player.bobAmp + sx, this.restPos.y - Math.abs(Math.cos(player.bobPhase)) * .014 * player.bobAmp + sy - drop, this.restPos.z + kick);
		this.gun.rotation.x = kick * 2;
		this.pump.position.z = weapon.phase === "pump" ? -.12 + .06 * Math.sin(Math.min(1, weapon.t / .42) * Math.PI) : -.12;
		const out = harpoon && harpoon.phase !== "idle" && harpoon.phase !== "aiming";
		poseSword(this.swordIdle, sword, hasArmL && player.alive, sx, sy, time, player.bobPhase, player.bobAmp);
		this.underSpear.visible = hasArmR && !out;
		showCarryLimb(this, hasArmR && harpoon && harpoon.carry && (harpoon.phase === "idle" || harpoon.phase === "aiming") ? harpoon.carry : null);
	}
};

// ===== GameRenderer =====
var BASE_FOV = 68;
// the whole game is drawn this much brighter than before (the Settings slider multiplies on top)
var BASE_BRIGHTNESS = 1.3;
var GREY_SKY_COLOR = 3092271;
function detectSoftwareWebGL(renderer) {
	try {
		const gl = renderer.getContext();
		const ext = gl.getExtension("WEBGL_debug_renderer_info");
		const info = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
		return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(info);
	} catch {
		return false;
	}
}
var _cachedEyeGlowTex = null;
function getRedEyeGlowTexture() {
	if (_cachedEyeGlowTex) return _cachedEyeGlowTex;
	if (typeof document === "undefined") return null;
	const c = document.createElement("canvas");
	c.width = 64;
	c.height = 64;
	const ctx = c.getContext("2d");
	const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
	g.addColorStop(0, "rgba(255, 130, 50, 1)");
	g.addColorStop(.24, "rgba(255, 22, 10, 0.92)");
	g.addColorStop(.55, "rgba(180, 4, 4, 0.36)");
	g.addColorStop(1, "rgba(50, 0, 0, 0)");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, 64, 64);
	const tex = new CanvasTexture(c);
	tex.colorSpace = SRGBColorSpace;
	_cachedEyeGlowTex = tex;
	return tex;
}
var _cachedCloakTex = null;
var _cachedCloakBumpTex = null;
function getWeatheredCloakTexture() {
	if (_cachedCloakTex) return _cachedCloakTex;
	if (typeof document === "undefined") return null;
	const c = document.createElement("canvas");
	c.width = 256;
	c.height = 256;
	const ctx = c.getContext("2d");
	// Heavy woven dark wool cloth albedo (neutral brightness modulated by cloak material color)
	ctx.fillStyle = "#b0b2ba";
	ctx.fillRect(0, 0, 256, 256);
	// Fine diagonal wool twill weave
	for (let y = 0; y < 256; y += 2) {
		const s = 148 + ((y * 19) % 34);
		ctx.fillStyle = `rgb(${s},${s},${s + 6})`;
		ctx.fillRect(0, y, 256, 1);
	}
	for (let x = 0; x < 256; x += 2) {
		const s = 136 + ((x * 29) % 38);
		ctx.fillStyle = `rgba(${s},${s},${s + 8},0.42)`;
		ctx.fillRect(x, 0, 1, 256);
	}
	// Vertical draped fold shadowing & weathered ash/soot wear
	for (let i = 0; i < 18; i++) {
		const x = (i / 18) * 256;
		const w = 10 + (i % 5) * 4;
		const g = ctx.createLinearGradient(x, 0, x + w, 0);
		g.addColorStop(0, "rgba(60,60,72,0)");
		g.addColorStop(.5, i % 2 === 0 ? "rgba(42,42,54,0.34)" : "rgba(218,220,234,0.16)");
		g.addColorStop(1, "rgba(60,60,72,0)");
		ctx.fillStyle = g;
		ctx.fillRect(x, 0, w, 256);
	}
	for (let i = 0; i < 64; i++) {
		const px = (i * 53 + 17) % 256;
		const py = (i * 97 + 23) % 256;
		const r = 10 + (i % 20);
		const gr = ctx.createRadialGradient(px, py, 1, px, py, r);
		gr.addColorStop(0, i % 3 === 0 ? "rgba(225,225,240,0.18)" : "rgba(38,38,48,0.38)");
		gr.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = gr;
		ctx.fillRect(px - r, py - r, r * 2, r * 2);
	}
	const tex = new CanvasTexture(c);
	tex.colorSpace = SRGBColorSpace;
	tex.wrapS = RepeatWrapping;
	tex.wrapT = RepeatWrapping;
	tex.repeat.set(3, 3);
	_cachedCloakTex = tex;
	return tex;
}
function getCloakBumpTexture() {
	if (_cachedCloakBumpTex) return _cachedCloakBumpTex;
	if (typeof document === "undefined") return null;
	const c = document.createElement("canvas");
	c.width = 256;
	c.height = 256;
	const ctx = c.getContext("2d");
	ctx.fillStyle = "#808080";
	ctx.fillRect(0, 0, 256, 256);
	for (let y = 0; y < 256; y += 2) {
		for (let x = 0; x < 256; x += 2) {
			const v = ((x + y) % 4 === 0 ? 156 : 102) + (((x * 13 ^ y * 29) & 15) - 7);
			ctx.fillStyle = `rgb(${v},${v},${v})`;
			ctx.fillRect(x, y, 2, 2);
		}
	}
	const tex = new CanvasTexture(c);
	tex.wrapS = RepeatWrapping;
	tex.wrapT = RepeatWrapping;
	tex.repeat.set(4, 4);
	_cachedCloakBumpTex = tex;
	return tex;
}
var _cachedDarkSkinTex = null;
function getDarkGraySkinTexture() {
	if (_cachedDarkSkinTex) return _cachedDarkSkinTex;
	if (typeof document === "undefined") return null;
	const c = document.createElement("canvas");
	c.width = 128;
	c.height = 128;
	const ctx = c.getContext("2d");
	ctx.fillStyle = "#525761";
	ctx.fillRect(0, 0, 128, 128);
	// Subtle ash-slate skin pores & faint knuckle crease variation
	for (let i = 0; i < 160; i++) {
		const px = (i * 37 + 13) % 128;
		const py = (i * 71 + 7) % 128;
		const r = 3 + (i % 9);
		const gr = ctx.createRadialGradient(px, py, .5, px, py, r);
		gr.addColorStop(0, i % 2 === 0 ? "rgba(112,118,132,0.18)" : "rgba(32,35,42,0.28)");
		gr.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = gr;
		ctx.fillRect(px - r, py - r, r * 2, r * 2);
	}
	const tex = new CanvasTexture(c);
	tex.colorSpace = SRGBColorSpace;
	tex.wrapS = RepeatWrapping;
	tex.wrapT = RepeatWrapping;
	_cachedDarkSkinTex = tex;
	return tex;
}
var _cachedWingMemTex = null;
function getDemonWingMembraneTexture() {
	if (_cachedWingMemTex) return _cachedWingMemTex;
	if (typeof document === "undefined") return null;
	const c = document.createElement("canvas");
	c.width = 256;
	c.height = 256;
	const ctx = c.getContext("2d");
	// Matte obsidian-black stretched leathery bat membrane with subtle charcoal tension fibers & dark vascular lines
	const bg = ctx.createLinearGradient(0, 0, 256, 256);
	bg.addColorStop(0, "#1d1b22");
	bg.addColorStop(.32, "#121116");
	bg.addColorStop(.72, "#0b0a0e");
	bg.addColorStop(1, "#070709");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, 256, 256);
	// Stretched leathery tension ripples across the wing bay
	for (let i = 0; i < 36; i++) {
		ctx.strokeStyle = i % 2 === 0 ? "rgba(56, 54, 68, 0.24)" : "rgba(22, 20, 28, 0.34)";
		ctx.lineWidth = 1.2;
		ctx.beginPath();
		ctx.moveTo(0, i * 7.5 + ((i * 11) % 5));
		ctx.quadraticCurveTo(128, i * 7.5 + ((i * 17) % 15) - 7, 256, i * 7 + 12);
		ctx.stroke();
	}
	// Fine anatomical dark-charcoal wing veins radiating from the spar root
	for (let v = 0; v < 12; v++) {
		ctx.strokeStyle = v % 3 === 0 ? "rgba(72, 66, 82, 0.36)" : "rgba(46, 36, 44, 0.32)";
		ctx.lineWidth = v < 4 ? 2.2 : 1.1;
		ctx.beginPath();
		ctx.moveTo(0, v * 8);
		const mx = 75 + (v * 19) % 72;
		const my = 24 + v * 17;
		ctx.quadraticCurveTo(mx, my, 190 + (v * 13) % 62, 18 + v * 20);
		ctx.stroke();
	}
	const tex = new CanvasTexture(c);
	tex.colorSpace = SRGBColorSpace;
	_cachedWingMemTex = tex;
	return tex;
}
function createFlameEyeOrbMaterial(seed = 0) {
	return new ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uSeed: { value: seed }
		},
		toneMapped: false,
		vertexShader: `
			uniform float uTime;
			uniform float uSeed;
			varying vec3 vNormal;
			varying vec3 vViewDir;
			varying vec3 vLocal;
			void main() {
				vec3 p = position;
				float pulse = sin(uTime * 13.0 + p.y * 92.0 + uSeed) * 0.042
					+ cos(uTime * 21.0 + p.x * 108.0 - uSeed * 1.4) * 0.024;
				p += normal * (pulse * length(position));
				vLocal = position;
				vNormal = normalize(normalMatrix * normal);
				vec4 mv = modelViewMatrix * vec4(p, 1.0);
				vViewDir = normalize(-mv.xyz);
				gl_Position = projectionMatrix * mv;
			}
		`,
		fragmentShader: `
			uniform float uTime;
			uniform float uSeed;
			varying vec3 vNormal;
			varying vec3 vViewDir;
			varying vec3 vLocal;
			float hash(vec2 p) {
				return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
			}
			float noise(vec2 p) {
				vec2 i = floor(p);
				vec2 f = fract(p);
				vec2 u = f * f * (3.0 - 2.0 * f);
				return mix(
					mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
					mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
					u.y
				);
			}
			float fbm(vec2 p) {
				float v = 0.0;
				float a = 0.52;
				for (int i = 0; i < 4; i++) {
					v += a * noise(p);
					p = p * 2.05 + vec2(1.7, 3.1);
					a *= 0.5;
				}
				return v;
			}
			void main() {
				vec3 n = normalize(vNormal);
				vec3 v = normalize(vViewDir);
				float ndv = clamp(dot(n, v), 0.0, 1.0);
				float rim = pow(1.0 - ndv, 1.75);
				float ang = atan(vLocal.x, -vLocal.z);
				vec2 q = vec2(ang * 2.4 + uSeed, vLocal.y * 46.0 - uTime * 7.8);
				float n1 = fbm(q);
				float n2 = fbm(q * 1.8 + vec2(n1 * 1.65, -uTime * 5.0));
				float heat = clamp(n2 * 1.18 + ndv * 0.45 - 0.14, 0.0, 1.0);
				vec3 deepRed = vec3(0.55, 0.0, 0.0);
				vec3 crimson = vec3(1.0, 0.04, 0.01);
				vec3 hotFlame = vec3(1.0, 0.34, 0.02);
				vec3 emberCore = vec3(1.0, 0.84, 0.32);
				vec3 col = mix(deepRed, crimson, smoothstep(0.06, 0.44, heat));
				col = mix(col, hotFlame, smoothstep(0.48, 0.80, heat));
				col = mix(col, emberCore, smoothstep(0.82, 1.0, heat) * ndv);
				col += vec3(1.0, 0.10, 0.02) * rim * (0.72 + 0.52 * n1);
				gl_FragColor = vec4(col, 1.0);
			}
		`
	});
}
function createFlameEyePlumeMaterial(seed = 0) {
	return new ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uSeed: { value: seed }
		},
		transparent: true,
		depthWrite: false,
		blending: 2,
		side: 2,
		toneMapped: false,
		vertexShader: `
			varying vec2 vUv;
			void main() {
				vUv = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
		fragmentShader: `
			uniform float uTime;
			uniform float uSeed;
			varying vec2 vUv;
			float hash(vec2 p) {
				return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
			}
			float noise(vec2 p) {
				vec2 i = floor(p);
				vec2 f = fract(p);
				vec2 u = f * f * (3.0 - 2.0 * f);
				return mix(
					mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
					mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
					u.y
				);
			}
			float fbm(vec2 p) {
				float v = 0.0;
				float a = 0.54;
				for (int i = 0; i < 4; i++) {
					v += a * noise(p);
					p = p * 2.1 + vec2(2.3, 1.7);
					a *= 0.48;
				}
				return v;
			}
			void main() {
				vec2 p = vec2((vUv.x - 0.5) * 2.3, (vUv.y - 0.30) * 2.25);
				float r = length(p);
				float sway = sin(uTime * 9.0 + p.y * 4.8 + uSeed) * 0.16 * max(0.0, p.y + 0.12);
				vec2 fp = vec2(p.x - sway, p.y);
				float turb = fbm(vec2(fp.x * 3.6 + uSeed, fp.y * 3.2 - uTime * 7.4));
				float turb2 = fbm(vec2(fp.x * 6.5 - uSeed, fp.y * 5.6 - uTime * 11.2));
				float orbGlow = exp(-r * r * 4.2) * (0.68 + 0.48 * turb);
				float yRise = clamp((fp.y + 0.08) / 1.18, 0.0, 1.0);
				float taper = mix(0.58, 0.03, pow(yRise, 0.82));
				float tongueMask = smoothstep(taper, taper * 0.1, abs(fp.x) + (0.5 - turb) * 0.34)
					* smoothstep(-0.18, 0.10, fp.y)
					* (1.0 - smoothstep(0.42, 1.02, yRise));
				float flames = tongueMask * smoothstep(0.30, 0.82, turb * 0.72 + turb2 * 0.48);
				// Tiny rising red sparks
				float spark = smoothstep(0.76, 0.94, noise(vec2(fp.x * 16.0 + uSeed, fp.y * 12.0 - uTime * 14.0)))
					* smoothstep(0.05, 0.45, yRise) * (1.0 - yRise) * smoothstep(0.55, 0.1, abs(fp.x));
				float intensity = clamp(orbGlow + flames * 1.25 + spark * 0.9, 0.0, 1.35);
				float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x)
					* smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
				float alpha = clamp(intensity * edge, 0.0, 1.0);
				if (alpha < 0.015) discard;
				vec3 col = mix(vec3(0.72, 0.0, 0.0), vec3(1.0, 0.06, 0.01), smoothstep(0.08, 0.52, intensity));
				col = mix(col, vec3(1.0, 0.45, 0.04), smoothstep(0.66, 1.22, intensity));
				gl_FragColor = vec4(col, alpha * 0.92);
			}
		`
	});
}
function buildDemonicPlayerWing(mats, side, scale = 1) {
	// Sculpted anatomical gothic bat wing: curved muscular wing-arm & forearm (TubeGeometry), hooked obsidian bat thumb claw,
	// 5 gracefully arched tapered bat finger spars, and deeply scalloped 3D-cambered matte-black leathery membrane panels.
	const root = new Group();
	const s = side;
	const boneMat = mats.wingBone;
	const memMat = mats.wingMembrane;
	const clawMat = mats.blackNail || mats.wingBone;
	const v3 = (p) => new Vector3(p[0], p[1], p[2]);
	const addCurvedBone = (pts, rStart, rEnd, segs = 10) => {
		const curve = new CatmullRomCurve3(pts.map(v3));
		const samples = curve.getPoints(segs);
		for (let i = 0; i < segs; i++) {
			const a = samples[i], b = samples[i + 1];
			const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
			const len = Math.hypot(dx, dy, dz);
			if (len < 1e-4) continue;
			const t0 = i / segs, t1 = (i + 1) / segs;
			const r0 = rStart + (rEnd - rStart) * t0;
			const r1 = rStart + (rEnd - rStart) * t1;
			const m = new Mesh(new CylinderGeometry(r1, r0, len * 1.03, 8), boneMat);
			m.position.set((a.x + b.x) * .5, (a.y + b.y) * .5, (a.z + b.z) * .5);
			m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(dx / len, dy / len, dz / len));
			root.add(m);
		}
		return samples;
	};
	const addJoint = (p, r) => {
		const j = new Mesh(new SphereGeometry(r, 9, 7), boneMat);
		j.position.set(...p);
		root.add(j);
	};
	const addCurvedClaw = (base, mid, tip, rBase) => {
		const pts = [v3(base), v3(mid), v3(tip)];
		const curve = new CatmullRomCurve3(pts);
		const samples = curve.getPoints(6);
		for (let i = 0; i < 6; i++) {
			const a = samples[i], b = samples[i + 1];
			const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
			const len = Math.hypot(dx, dy, dz);
			if (len < 1e-4) continue;
			const r0 = rBase * (1 - i / 6);
			const r1 = rBase * (1 - (i + 1) / 6);
			const m = new Mesh(new CylinderGeometry(Math.max(.001, r1), r0, len * 1.04, 7), clawMat);
			m.position.set((a.x + b.x) * .5, (a.y + b.y) * .5, (a.z + b.z) * .5);
			m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(dx / len, dy / len, dz / len));
			root.add(m);
		}
	};
	// Organic bat-wing skeletal landmarks (sweeping natural bat silhouette framing the hooded figure)
	const P0 = [0, 0, 0];
	const PshMid = [s * .11, -.02, .035];
	const Pelb = [s * .22, .02, .055];
	const PfMid = [s * .34, .24, .01];
	const Pwr = [s * .46, .42, -.05];
	// 5 gracefully arched bat finger paths radiating from the wing wrist
	const F1 = [Pwr, [s * .84, .52, -.12], [s * 1.24, .34, -.24]];
	const F2 = [Pwr, [s * .78, .22, -.15], [s * 1.08, -.06, -.25]];
	const F3 = [Pwr, [s * .64, .02, -.12], [s * .82, -.36, -.20]];
	const F4 = [Pwr, [s * .48, -.10, -.08], [s * .54, -.52, -.13]];
	const F5 = [Pwr, [s * .34, -.16, -.03], [s * .28, -.52, -.05]];
	const Pflank = [s * .02, -.42, .03];
	// Curved muscular upper arm & forearm
	addCurvedBone([P0, PshMid, Pelb], .032, .025, 6);
	addJoint(Pelb, .028);
	addCurvedBone([Pelb, PfMid, Pwr], .026, .022, 8);
	addJoint(Pwr, .03);
	// Curved glossy black bat thumb claw at the wing wrist apex
	addCurvedClaw(Pwr, [Pwr[0] + s * .02, Pwr[1] + .085, Pwr[2] - .035], [Pwr[0] - s * .035, Pwr[1] + .145, Pwr[2] - .11], .017);
	// 5 arched tapered bat wing fingers
	const S1 = addCurvedBone(F1, .02, .005, 8);
	const S2 = addCurvedBone(F2, .017, .0045, 8);
	const S3 = addCurvedBone(F3, .015, .0042, 8);
	const S4 = addCurvedBone(F4, .013, .004, 7);
	const S5 = addCurvedBone(F5, .011, .0038, 7);
	// Subtle sharp obsidian tip points on the outer fingers
	for (const S of [S1, S2, S3, S4]) {
		const prev = S[S.length - 2], end = S[S.length - 1];
		const d = new Vector3().subVectors(end, prev).normalize();
		const sp = new Mesh(new ConeGeometry(.0065, .052, 6), clawMat);
		sp.position.copy(end).addScaledVector(d, .022);
		sp.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d);
		root.add(sp);
	}
	// Smooth sculpted 3D-cambered membrane stretched tightly between two curved finger chains with deep scalloped trailing edge
	const addWebBetween = (chainA, chainB, arch = .34, camber = .048) => {
		const nU = 6;
		const nV = 6;
		const cA = new CatmullRomCurve3(chainA);
		const cB = new CatmullRomCurve3(chainB);
		const pos = [];
		const uvs = [];
		const idx = [];
		for (let iv = 0; iv <= nV; iv++) {
			const v = iv / nV; // 0 = wrist apex -> 1 = scalloped trailing edge
			const pA = cA.getPoint(v);
			const pB = cB.getPoint(v);
			for (let iu = 0; iu <= nU; iu++) {
				const u = iu / nU; // 0 = finger A -> 1 = finger B
				const arc = Math.sin(u * Math.PI);
				// Pull the trailing edge gracefully inward toward the wrist (classic scalloped bat membrane!)
				const pull = Math.pow(v, 1.55) * arc * arch;
				const lx = pA.x + (pB.x - pA.x) * u;
				const ly = pA.y + (pB.y - pA.y) * u;
				const lz = pA.z + (pB.z - pA.z) * u;
				const wx = lx + (chainA[0].x - lx) * pull;
				const wy = ly + (chainA[0].y - ly) * pull;
				const wz = lz + (chainA[0].z - lz) * pull + Math.sin(v * Math.PI) * arc * camber;
				pos.push(wx, wy, wz);
				uvs.push(v, u);
			}
		}
		const stride = nU + 1;
		for (let iv = 0; iv < nV; iv++) {
			for (let iu = 0; iu < nU; iu++) {
				const a = iv * stride + iu;
				const b = a + 1;
				const c = (iv + 1) * stride + iu;
				const d = c + 1;
				idx.push(a, b, c, b, d, c);
			}
		}
		const geo = new BufferGeometry();
		geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
		geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
		geo.setIndex(idx);
		geo.computeVertexNormals();
		root.add(new Mesh(geo, memMat));
	};
	// 4 sculpted primary bat-wing bays between the 5 arched fingers
	addWebBetween(S1, S2, .26, .048);
	addWebBetween(S2, S3, .33, .054);
	addWebBetween(S3, S4, .35, .050);
	addWebBetween(S4, S5, .36, .044);
	// Inner wing membrane sweeping from elbow/shoulder down to the flank
	const armChain = [v3(Pwr), v3(PfMid), v3(Pelb), v3(PshMid), v3(P0)];
	const innerEdge = [v3(Pwr), new Vector3(s * .34, -.16, -.03), v3(F5[2]), new Vector3(s * .14, -.44, -.01), v3(Pflank)];
	addWebBetween(armChain, innerEdge, .22, .032);
	if (scale !== 1) root.scale.setScalar(scale);
	return root;
}
function buildDeepCowlGeo(inset = 0, startRing = 0) {
	// Continuous sculpted gothic black hood pulled FAR forward in front of the face, with a heavy rolled rim,
	// natural draped cloth folds, pointed trailing cowl back, and seamless sweep down onto the shoulders/chest.
	const rings = [
		{ rx: .012, ry: .014, cy: .048, z: .34, brow: 0, chinBack: 0, droop: 0, flareBot: 0 },
		{ rx: .088, ry: .108, cy: .064, z: .27, brow: 0, chinBack: 0, droop: 0, flareBot: 0 },
		{ rx: .176, ry: .208, cy: .068, z: .16, brow: .006, chinBack: .004, droop: 0, flareBot: .01 },
		{ rx: .228, ry: .254, cy: .052, z: .04, brow: .022, chinBack: .012, droop: .004, flareBot: .025 },
		{ rx: .242, ry: .264, cy: .034, z: -.08, brow: .052, chinBack: .024, droop: .014, flareBot: .042 },
		{ rx: .236, ry: .262, cy: .014, z: -.19, brow: .088, chinBack: .038, droop: .028, flareBot: .055 },
		{ rx: .220, ry: .252, cy: -.008, z: -.275, brow: .118, chinBack: .050, droop: .046, flareBot: .064 },
		{ rx: .204, ry: .238, cy: -.022, z: -.315, brow: .136, chinBack: .058, droop: .062, flareBot: .068 },
		// Soft folded cloth hem rolling slightly inward at the very front rim so the hood has real fabric thickness
		{ rx: .192, ry: .224, cy: -.024, z: -.295, brow: .124, chinBack: .052, droop: .058, flareBot: .058 }
	];
	const R = inset > 0 ? rings.length - 1 : rings.length;
	const S = 32;
	const pos = [];
	const uvs = [];
	const idx = [];
	for (let r = startRing; r < R; r++) {
		const spec = rings[r];
		const t = r / (rings.length - 1);
		const rx = Math.max(.005, spec.rx - inset);
		const ry = Math.max(.005, spec.ry - inset);
		for (let s = 0; s <= S; s++) {
			const th = s / S * Math.PI * 2;
			const sn = Math.sin(th);
			const cs = Math.cos(th); // +1 = top brow, -1 = bottom chin/collar
			const topMask = Math.max(0, cs);
			const botMask = Math.max(0, -cs);
			const sideMask = Math.pow(Math.abs(sn), 1.6);
			// Sharp draped gothic peak at the overhanging front brow
			const peak = Math.pow(topMask, 2.8) * .068 * t;
			const crownRidge = Math.pow(topMask, 4.0) * .034 * Math.sin(t * Math.PI);
			// Natural cloth folds rippling along the hood sides and brow
			const fold = inset > 0 ? 0 : (Math.sin(th * 6) * .007 + Math.cos(th * 4 + .4) * .005) * t;
			// Lower sides flare subtly outward to drape smoothly over the cloak collar
			const botFlareX = botMask * spec.flareBot * sn * .55;
			const botDropY = botMask * spec.flareBot * .85;
			const x = (rx + fold + sideMask * .012 * t) * sn + botFlareX;
			const y = spec.cy + (ry + fold) * cs + crownRidge - spec.droop * Math.pow(topMask, 2.0) - botDropY;
			const z = spec.z - spec.brow * topMask - peak + spec.chinBack * botMask + (inset > 0 ? .015 : 0);
			pos.push(x, y, z);
			uvs.push(s / S, t);
		}
	}
	const ringCount = R - startRing;
	const stride = S + 1;
	for (let r = 0; r < ringCount - 1; r++) {
		for (let s = 0; s < S; s++) {
			const a = r * stride + s;
			const b = a + 1;
			const c = (r + 1) * stride + s;
			const d = c + 1;
			idx.push(a, c, b, b, c, d);
		}
	}
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(idx);
	geo.computeVertexNormals();
	return geo;
}
function buildCloakTorsoGeo() {
	// Draped gothic black cloak upper robe with subtle sculpted cloth folds tapering smoothly to the waist
	const levels = [
		{ y: .37, rx: .185, rz: .165 },
		{ y: .22, rx: .275, rz: .202 },
		{ y: .04, rx: .258, rz: .192 },
		{ y: -.14, rx: .238, rz: .182 },
		{ y: -.31, rx: .228, rz: .176 }
	];
	const R = levels.length;
	const S = 32;
	const pos = [];
	const uvs = [];
	const idx = [];
	for (let r = 0; r < R; r++) {
		const lv = levels[r];
		const v = r / (R - 1);
		for (let s = 0; s <= S; s++) {
			const th = s / S * Math.PI * 2;
			const sn = Math.sin(th);
			const cs = Math.cos(th);
			const pleat = (Math.sin(th * 8) * .009 + Math.cos(th * 5 - .3) * .006) * Math.sin(v * Math.PI);
			pos.push((lv.rx + pleat) * sn, lv.y, (lv.rz + pleat * .8) * cs);
			uvs.push(s / S, v);
		}
	}
	const stride = S + 1;
	for (let r = 0; r < R - 1; r++) {
		for (let s = 0; s < S; s++) {
			const a = r * stride + s, b = a + 1, c = (r + 1) * stride + s, d = c + 1;
			idx.push(a, b, c, b, d, c);
		}
	}
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(idx);
	geo.computeVertexNormals();
	return geo;
}
function buildCloakSleeveGeo(len = .46, rTop = .088, rBot = .142) {
	// Sculpted flowing draped bell cloak sleeve with organic vertical cloth folds
	const rings = 6;
	const S = 20;
	const pos = [];
	const uvs = [];
	const idx = [];
	for (let r = 0; r < rings; r++) {
		const v = r / (rings - 1);
		const y = (.5 - v) * len;
		const rad = rTop + (rBot - rTop) * Math.pow(v, 1.25);
		for (let s = 0; s <= S; s++) {
			const th = s / S * Math.PI * 2;
			const sn = Math.sin(th);
			const cs = Math.cos(th);
			const fold = (Math.sin(th * 5) * .008 + Math.cos(th * 3) * .005) * v;
			// Soft draped point hanging slightly lower on the underside of the bell cuff
			const hang = Math.max(0, -cs) * .045 * Math.pow(v, 2.0);
			pos.push((rad + fold) * sn, y - hang, (rad + fold) * cs);
			uvs.push(s / S, v);
		}
	}
	const stride = S + 1;
	for (let r = 0; r < rings - 1; r++) {
		for (let s = 0; s < S; s++) {
			const a = r * stride + s, b = a + 1, c = (r + 1) * stride + s, d = c + 1;
			idx.push(a, b, c, b, d, c);
		}
	}
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(idx);
	geo.computeVertexNormals();
	return geo;
}
function buildCloakSkirtGeo(inset = 0) {
	// Full-length deeply pleated heavy black gothic cloak flowing smoothly down to the ankles
	// with natural vertical cloth folds and a clean front parting revealing both Doc Martens boots.
	const levels = [
		{ y: .04, rx: .228, rz: .178, backSweep: 0 },
		{ y: -.12, rx: .268, rz: .215, backSweep: .022 },
		{ y: -.34, rx: .326, rz: .266, backSweep: .056 },
		{ y: -.56, rx: .386, rz: .320, backSweep: .094 },
		{ y: -.76, rx: .446, rz: .372, backSweep: .136 }
	];
	const R = levels.length;
	const S = 40;
	const pos = [];
	const uvs = [];
	const idx = [];
	for (let r = 0; r < R; r++) {
		const lv = levels[r];
		const v = r / (R - 1);
		const pleatAmp = Math.pow(v, .85) * (inset > 0 ? .012 : .034);
		const rxBase = lv.rx - inset;
		const rzBase = lv.rz - inset;
		for (let s = 0; s <= S; s++) {
			const th = s / S * Math.PI * 2;
			const sn = Math.sin(th);
			const cs = Math.cos(th); // +1 = back (+Z), -1 = front (-Z)
			const backMask = Math.max(0, cs);
			const frontCenter = Math.pow(Math.max(0, -cs), 3.4);
			const pleat = (Math.sin(th * 8) * .62 + Math.cos(th * 12 + .5) * .38) * pleatAmp;
			const x = (rxBase + pleat) * sn;
			const z = (rzBase + pleat * .85) * cs + lv.backSweep * Math.pow(backMask, 1.35);
			// Organic subtle weathered hem wave + tall clean front arch parting so Doc Martens boots shine clearly
			const hemWave = Math.pow(v, 2.0) * (Math.sin(th * 7 + .4) * .026 + Math.cos(th * 11 - .3) * .016);
			const frontPart = Math.pow(v, 1.85) * frontCenter * .235;
			const y = lv.y + hemWave + frontPart;
			pos.push(x, y, z);
			uvs.push(s / S, v);
		}
	}
	const stride = S + 1;
	for (let r = 0; r < R - 1; r++) {
		for (let s = 0; s < S; s++) {
			const a = r * stride + s;
			const b = a + 1;
			const c = (r + 1) * stride + s;
			const d = c + 1;
			idx.push(a, b, c, b, d, c);
		}
	}
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(idx);
	geo.computeVertexNormals();
	return geo;
}
function buildCloakMantleGeo() {
	// Sleek, heavily draped gothic black shoulder mantle / capelet sweeping smoothly from under the hood
	// over the shoulders and chest, with deep cloth pleats and sculpted back contour so bat wings emerge cleanly.
	const levels = [
		{ y: .37, rx: .185, rz: .175 },
		{ y: .29, rx: .34, rz: .225 },
		{ y: .15, rx: .405, rz: .245 },
		{ y: -.02, rx: .418, rz: .252 },
		{ y: -.14, rx: .395, rz: .246 }
	];
	const R = levels.length;
	const S = 36;
	const pos = [];
	const uvs = [];
	const idx = [];
	for (let r = 0; r < R; r++) {
		const lv = levels[r];
		const v = r / (R - 1);
		for (let s = 0; s <= S; s++) {
			const th = s / S * Math.PI * 2;
			const sn = Math.sin(th);
			const cs = Math.cos(th); // +1 = back (+Z), -1 = front (-Z)
			const backCenter = Math.pow(Math.max(0, cs), 2.0);
			const frontCenter = Math.pow(Math.max(0, -cs), 3.0);
			const fold = (Math.sin(th * 8) * .014 + Math.cos(th * 5 + .3) * .008) * v;
			// Keep upper back close-fitting so the bat wing roots & back sword emerge naturally
			const backTighten = 1 - backCenter * .28 * v;
			const frontV = frontCenter * .075 * Math.pow(v, 1.5);
			const hemWave = Math.pow(v, 1.8) * (Math.sin(th * 6) * .022 - Math.abs(Math.cos(th * 4)) * .016);
			const x = (lv.rx + fold) * sn;
			const z = (lv.rz + fold * .7) * cs * backTighten;
			const y = lv.y + backCenter * .18 * v + frontV + hemWave;
			pos.push(x, y, z);
			uvs.push(s / S, v);
		}
	}
	const stride = S + 1;
	for (let r = 0; r < R - 1; r++) {
		for (let s = 0; s < S; s++) {
			const a = r * stride + s;
			const b = a + 1;
			const c = (r + 1) * stride + s;
			const d = c + 1;
			idx.push(a, b, c, b, d, c);
		}
	}
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(idx);
	geo.computeVertexNormals();
	return geo;
}
// Reusable math helpers for zero-GC two-handed shotgun IK on PlayerAvatarView
var _avLocalArmDir = new Vector3(0, -.42, -.24).normalize();
var _avForendPos = new Vector3();
var _avDelta = new Vector3();
var _avQuat = new Quaternion();
var _avEuler = new Euler(0, 0, 0, "XYZ");
var PlayerAvatarView = class {
	constructor(playerIndex = 0) {
		this.playerIndex = playerIndex;
		this.root = new Group();
		this.root.visible = false;
		// Scaled 1.18x so the cloaked player matches humanoid enemy proportions (~2.12m hood top) and fiery red eyes
		// sit at 1.576 * 1.18 = 1.86m, aligning eye-to-eye with PLAYER_CFG.eye (1.86m) in co-op.
		this.body = new Group();
		this.body.scale.setScalar(1.18);
		this.root.add(this.body);
		// Waist pivot (y = 0.84) so torso, head, arms, and wings can twist, lean, and arch fluidly
		this.upper = new Group();
		this.upper.position.y = .84;
		this.body.add(this.upper);
		// Remade gothic aesthetic:
		// Heavy flowing black wool cloak with deep hood pulled far forward past the face (pure hollow blackness inside,
		// zero face visible), intense fiery red eyes blazing inside the dark cavern, sculpted anatomical black bat wings,
		// classic black Doc Martens boots with yellow welt stitching, and dark grey hands with long glossy pointy black nails.
		const cloakTex = getWeatheredCloakTexture();
		const cloakBump = getCloakBumpTexture();
		const skinTex = getDarkGraySkinTexture();
		const wingMemTex = getDemonWingMembraneTexture();
		const cloakMat = new MeshStandardMaterial({ color: 0x131318, map: cloakTex || null, bumpMap: cloakBump || null, bumpScale: .008, roughness: .91, metalness: .03, side: 2 });
		const cloakDarkMat = new MeshStandardMaterial({ color: 0x0a0a0e, map: cloakTex || null, bumpMap: cloakBump || null, bumpScale: .006, roughness: .95, metalness: .02, side: 2 });
		const cloakTrimMat = new MeshStandardMaterial({ color: 0x191920, map: cloakTex || null, bumpMap: cloakBump || null, bumpScale: .007, roughness: .86, metalness: .05, side: 2 });
		const claspMat = new MeshStandardMaterial({ color: 0x2a2c35, roughness: .32, metalness: .86 });
		// Pure unlit abyssal black void for hollow interior of hood & sleeve cuffs (zero reflection under any light)
		const voidMat = new MeshBasicMaterial({ color: 0x000000, side: 2, toneMapped: false });
		// Classic Doc Martens materials: smooth glossy black leather, chunky dark rubber sole, black laces, signature yellow welt stitch
		const dmLeather = new MeshStandardMaterial({ color: 0x16161a, roughness: .25, metalness: .10 });
		const dmSole = new MeshStandardMaterial({ color: 0x0d0d10, roughness: .82, metalness: .04 });
		const dmLace = new MeshStandardMaterial({ color: 0x09090b, roughness: .78, metalness: .02 });
		const dmYellow = new MeshStandardMaterial({ color: 0xefc626, roughness: .48, metalness: .10 });
		const dmEyelet = new MeshStandardMaterial({ color: 0x9aa2b0, roughness: .28, metalness: .88 });
		// Dark grey skin on hands + glossy jet-black pointy nails
		const graySkin = new MeshStandardMaterial({ color: skinTex ? 0xb4bac4 : 0x4d525c, map: skinTex || null, roughness: .74, metalness: .03 });
		const blackNail = new MeshStandardMaterial({ color: 0x050507, roughness: .12, metalness: .28 });
		// Matte-leathery obsidian black bat wings
		const wingBone = new MeshStandardMaterial({ color: 0x16151c, roughness: .44, metalness: .14 });
		const wingMembrane = new MeshStandardMaterial({ color: wingMemTex ? 0xc8c8d4 : 0x0d0c11, map: wingMemTex || null, roughness: .62, metalness: .06, side: 2 });
		const gunMat = new MeshStandardMaterial({ color: 0x26282e, roughness: .45, metalness: .72 });
		const steelMat = new MeshStandardMaterial({ color: 0xd4dae6, emissive: 0x141822, roughness: .24, metalness: .88 });
		const darkIronMat = new MeshStandardMaterial({ color: 0x2a2c33, roughness: .48, metalness: .72 });
		const woodMat = new MeshStandardMaterial({ color: 0x5c3620, roughness: .75, metalness: .05 });
		const leatherMat = new MeshStandardMaterial({ color: 0x261a14, roughness: .72, metalness: .06 });
		const bloodBladeMat = new MeshStandardMaterial({ color: 0x720404, emissive: 0x260000, roughness: .18, metalness: .12, transparent: true, opacity: .92 });
		const heartMat = new MeshStandardMaterial({ color: 0x8e0808, emissive: 0x380202, roughness: .24, metalness: .08 });
		const flashOuterMat = new MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: .9, blending: 2, side: 2, depthWrite: false, toneMapped: false });
		const flashCoreMat = new MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 1, blending: 2, side: 2, depthWrite: false, toneMapped: false });
		this.slashArcMat = new MeshBasicMaterial({ color: 0xff1e18, transparent: true, opacity: 0, blending: 2, side: 2, depthWrite: false, toneMapped: false });
		this.cloakFlashMat = cloakMat;
		this.stumpFleshMat = new MeshStandardMaterial({ color: 0x7c0808, emissive: 0x2c0202, roughness: .2, metalness: .08 });
		this.stumpBoneMat = new MeshStandardMaterial({ color: 0xdccfb8, roughness: .52, metalness: .04 });
		this.mats = [cloakMat, cloakDarkMat, cloakTrimMat, claspMat, voidMat, dmLeather, dmSole, dmLace, dmYellow, dmEyelet, graySkin, blackNail, wingBone, wingMembrane, gunMat, steelMat, darkIronMat, woodMat, leatherMat, bloodBladeMat, heartMat, flashOuterMat, flashCoreMat, this.slashArcMat, this.stumpFleshMat, this.stumpBoneMat];
		const sharedMats = {
			hoodie: cloakMat,
			hoodieCuff: cloakDarkMat,
			jeans: cloakDarkMat,
			dmLeather,
			dmSole,
			dmLace,
			dmYellow,
			dmEyelet,
			graySkin,
			blackNail,
			wingBone,
			wingMembrane
		};
		// --- TORSO: Clean, heavy, flowing gothic black cloak with sculpted shoulder mantle & minimal dark clasp ---
		const torso = new Group();
		torso.position.y = .24;
		// Sculpted pleated black inner cloak body
		const chest = new Mesh(buildCloakTorsoGeo(), cloakMat);
		torso.add(chest);
		// Heavy draped black shoulder mantle flowing seamlessly out from the hood base
		const mantle = new Mesh(buildCloakMantleGeo(), cloakMat);
		torso.add(mantle);
		// Draped layered cloth cowl fold around the neck + understated blackened-iron cloak clasp
		const neckDrape = new Mesh(new TorusGeometry(.168, .048, 10, 24), cloakTrimMat);
		neckDrape.rotation.x = Math.PI / 2 + .14;
		neckDrape.scale.set(1.06, 1.15, .82);
		neckDrape.position.set(0, .34, -.025);
		torso.add(neckDrape);
		// Minimal twin darkened-iron cloak fastener rings & short chain at the throat
		for (const sx of [-1, 1]) {
			const pin = new Mesh(new CylinderGeometry(.018, .02, .012, 10), claspMat);
			pin.rotation.x = Math.PI / 2;
			pin.position.set(sx * .062, .275, -.198);
			torso.add(pin);
		}
		for (let i = -2; i <= 2; i++) {
			const link = new Mesh(new TorusGeometry(.009, .003, 5, 8), claspMat);
			link.position.set(i * .022, .266 - (4 - i * i) * .0038, -.203);
			link.rotation.y = i % 2 === 0 ? 0 : Math.PI / 2;
			torso.add(link);
		}
		// Draped dark woven cloth waist sash cinching the flowing black cloak cleanly
		const sash = new Mesh(new CylinderGeometry(.234, .238, .095, 20), cloakDarkMat);
		sash.scale.set(1.02, 1, .8);
		sash.position.set(0, -.29, 0);
		torso.add(sash);
		// --- BACK SWORD: Centered cleanly on the cloak back between the left and right bat wings ---
		const backMount = new Group();
		backMount.position.set(0, .30, .225);
		backMount.rotation.set(-.14, 0, 0);
		this.backSword = makeSteelSword({ steel: steelMat, blade: steelMat, darkIron: darkIronMat, leather: leatherMat, black: cloakDarkMat });
		this.backSword.rotation.set(-Math.PI / 2, 0, 0);
		this.backSword.scale.setScalar(.96);
		const sheathLoop = new Mesh(new BoxGeometry(.078, .11, .042), cloakDarkMat);
		sheathLoop.position.set(0, -.14, -.01);
		const sheathBuckle = new Mesh(new BoxGeometry(.084, .026, .046), claspMat);
		sheathBuckle.position.set(0, -.14, -.01);
		this.backSheath = new Group();
		this.backSheath.add(sheathLoop, sheathBuckle);
		backMount.add(this.backSword, this.backSheath);
		torso.add(backMount);
		this.torso = torso;
		// --- HEAD: Pulled-forward black gothic hood with PURE HOLLOW BLACKNESS inside (zero face visible) + fiery red eyes ---
		const head = new Group();
		head.position.set(0, .71, -.015);
		// Continuous sculpted outer black hood pulled far past the face (-Z)
		const hoodOuter = new Mesh(buildDeepCowlGeo(0, 0), cloakMat);
		head.add(hoodOuter);
		// Pure unlit pitch-black inner hood cavern lining (0x000000, toneMapped: false)
		const hoodInnerVoid = new Mesh(buildDeepCowlGeo(.014, 1), voidMat);
		head.add(hoodInnerVoid);
		// Deeply recessed concave black abyssal back-wall (no face contours or protruding shapes — pure hollow emptiness)
		const abyssBack = new Mesh(new SphereGeometry(.17, 14, 10, 0, Math.PI * 2, 0, Math.PI), voidMat);
		abyssBack.scale.set(.95, 1.08, .55);
		abyssBack.position.set(0, -.01, .04);
		head.add(abyssBack);
		const throatVoid = new Mesh(new CylinderGeometry(.145, .165, .24, 14), voidMat);
		throatVoid.position.set(0, -.145, -.025);
		head.add(throatVoid);
		// Pure hollow pitch-black void inside the hood (no eyes or face)
		this.eyeHalos = [];
		this.eyePlumes = [];
		this.head = head;
		// --- LOWER CLOAK SKIRT + SHADOW LEGS & CLASSIC DOC MARTENS BOOTS ---
		this.cloakSkirt = new Group();
		this.cloakSkirt.position.set(0, .86, 0);
		const skirtOuter = new Mesh(buildCloakSkirtGeo(0), cloakMat);
		const skirtInner = new Mesh(buildCloakSkirtGeo(.018), voidMat);
		this.cloakSkirt.add(skirtOuter, skirtInner);
		this.body.add(this.cloakSkirt);
		const makeLeg = (sx) => {
			const g = new Group();
			g.position.set(sx, .74, 0);
			// Slim dark under-cloak legs supporting the Doc Martens boots cleanly
			const thigh = new Mesh(new CylinderGeometry(.086, .072, .42, 10), cloakDarkMat);
			thigh.position.set(0, -.2, 0);
			const shin = new Mesh(new CylinderGeometry(.07, .062, .24, 10), cloakDarkMat);
			shin.position.set(0, -.47, .005);
			// Iconic black Doc Martens boot peeking clearly out from beneath the parted black cloak hem
			const boot = buildDocMartenBoot(sharedMats, { withJeansLeg: false });
			boot.scale.setScalar(.62);
			boot.position.set(0, -.666, -.03);
			g.add(thigh, shin, boot);
			return g;
		};
		this.legL = makeLeg(-.128);
		this.legR = makeLeg(.128);
		// --- RIGHT ARM: Flowing draped bell cloak sleeve + dark grey hand with glossy pointy black nails ---
		this.armR = new Group();
		this.armR.position.set(.30, .44, -.02);
		const rSleeve = new Mesh(buildCloakSleeveGeo(.46, .086, .138), cloakMat);
		rSleeve.position.set(0, -.12, -.16);
		rSleeve.rotation.x = 1.18;
		const rSleeveVoid = new Mesh(new CircleGeometry(.13, 14), voidMat);
		rSleeveVoid.position.set(0, -.215, -.365);
		rSleeveVoid.rotation.x = 1.18 - Math.PI / 2;
		const rHand = buildHumanGrayHand(sharedMats, { side: 1, pose: "grip", withSleeve: false, clawScale: 1.5 });
		rHand.position.set(0, -.22, -.42);
		rHand.rotation.set(.18, .1, -1.35);
		rHand.scale.setScalar(1.16);
		// Unarmed gothic open clawed hand (shown in preview stance so fingers & pointy black nails read clearly!)
		const rHandOpen = buildHumanGrayHand(sharedMats, { side: 1, pose: "claw", withSleeve: false, clawScale: 1.55 });
		rHandOpen.position.set(.01, -.22, -.41);
		rHandOpen.rotation.set(.25, -.15, -1.18);
		rHandOpen.scale.setScalar(1.18);
		rHandOpen.visible = false;
		this.rSleeve = rSleeve;
		this.rSleeveVoid = rSleeveVoid;
		this.rHand = rHand;
		this.rHandOpen = rHandOpen;
		// Pump-action shotgun held in right hand (hidden during unarmed preview & sword executions)
		this.gunGroup = new Group();
		const barrel = new Mesh(new CylinderGeometry(.024, .024, .74, 8), gunMat);
		barrel.rotation.x = Math.PI / 2;
		barrel.position.set(0, -.13, -.64);
		const magTube = new Mesh(new CylinderGeometry(.018, .018, .54, 8), gunMat);
		magTube.rotation.x = Math.PI / 2;
		magTube.position.set(0, -.175, -.56);
		const receiver = new Mesh(new BoxGeometry(.062, .09, .24), gunMat);
		receiver.position.set(0, -.16, -.26);
		const forend = new Mesh(new BoxGeometry(.06, .052, .22), woodMat);
		forend.position.set(0, -.185, -.47);
		this.gunForend = forend;
		const stock = new Mesh(new BoxGeometry(.055, .095, .28), woodMat);
		stock.position.set(0, -.21, -.04);
		stock.rotation.x = -.15;
		// 3D muzzle flash star for point-blank blast execution
		this.execFlash = new Group();
		this.execFlash.position.set(0, -.13, -1.04);
		this.execFlash.visible = false;
		for (let i = 0; i < 3; i++) {
			const spike = new Mesh(new ConeGeometry(.16, .62, 5), flashOuterMat);
			spike.rotation.set(-Math.PI / 2, 0, i * Math.PI / 3);
			spike.position.z = -.24;
			const flare = new Mesh(new PlaneGeometry(.54, .18), flashOuterMat);
			flare.rotation.z = i * Math.PI / 3;
			this.execFlash.add(spike, flare);
		}
		const flashCore = new Mesh(new SphereGeometry(.13, 8, 6), flashCoreMat);
		this.execFlash.add(flashCore);
		this.gunGroup.add(barrel, magTube, receiver, forend, stock, this.execFlash);
		// World-space steel execution sword locked firmly in the right hand palm for 3rd-person finishers
		this.rHandPivot = new Group();
		this.rHandPivot.position.set(0, -.22, -.42);
		this.execSword = makeSteelSword({ steel: steelMat, blade: steelMat, darkIron: darkIronMat, leather: leatherMat, black: cloakDarkMat });
		this.execSword.position.set(0, 0, .08);
		this.execSword.scale.setScalar(1.25);
		this.execSword.visible = false;
		this.execBloodBlade = new Mesh(new BoxGeometry(.072, .022, .68), bloodBladeMat);
		this.execBloodBlade.position.set(0, 0, -.58);
		this.execBloodBlade.visible = false;
		this.execSword.add(this.execBloodBlade);
		this.rHandPivot.add(this.execSword);
		this.armR.add(rSleeve, rSleeveVoid, rHand, rHandOpen, this.gunGroup, this.rHandPivot);
		// --- LEFT ARM: Flowing draped bell cloak sleeve + dark grey hand with glossy pointy black nails ---
		this.armL = new Group();
		this.armL.position.set(-.30, .43, -.02);
		const lSleeve = new Mesh(buildCloakSleeveGeo(.48, .086, .138), cloakMat);
		lSleeve.position.set(0, -.19, -.09);
		lSleeve.rotation.x = .48;
		const lSleeveVoid = new Mesh(new CircleGeometry(.13, 14), voidMat);
		lSleeveVoid.position.set(0, -.39, -.195);
		lSleeveVoid.rotation.x = .48 - Math.PI / 2;
		const lHand = buildHumanGrayHand(sharedMats, { side: -1, pose: "sword", withSleeve: false, clawScale: 1.5 });
		lHand.position.set(0, -.42, -.24);
		lHand.rotation.set(.45, -.15, 1.45);
		lHand.scale.setScalar(1.16);
		const lHandOpen = buildHumanGrayHand(sharedMats, { side: -1, pose: "claw", withSleeve: false, clawScale: 1.55 });
		lHandOpen.position.set(-.01, -.42, -.24);
		lHandOpen.rotation.set(.52, .12, 1.18);
		lHandOpen.scale.setScalar(1.18);
		lHandOpen.visible = false;
		this.lHand = lHand;
		this.lHandOpen = lHandOpen;
		this.handSword = makeSteelSword({ steel: steelMat, blade: steelMat, darkIron: darkIronMat, leather: leatherMat, black: cloakDarkMat });
		this.handSword.position.set(.02, -.43, -.3);
		this.handSword.rotation.set(-.58, .08, .12);
		this.handSword.scale.setScalar(.92);
		this.handSword.visible = false;
		// Sculpted pulsing crimson 3D heart gripped in left hand for Fiend Heart Rip
		this.execHeart = new Group();
		this.execHeart.position.set(0, -.43, -.26);
		this.execHeart.visible = false;
		const hLobeL = new Mesh(new SphereGeometry(.075, 9, 8), heartMat);
		hLobeL.position.set(-.036, .03, 0);
		hLobeL.scale.set(1, 1.15, .9);
		const hLobeR = new Mesh(new SphereGeometry(.072, 9, 8), heartMat);
		hLobeR.position.set(.038, .02, .01);
		hLobeR.scale.set(.95, 1.1, .9);
		const hApex = new Mesh(new ConeGeometry(.082, .16, 9), heartMat);
		hApex.rotation.x = Math.PI;
		hApex.position.set(0, -.065, 0);
		const hAorta = new Mesh(new CylinderGeometry(.024, .028, .09, 7), heartMat);
		hAorta.position.set(.01, .1, -.01);
		hAorta.rotation.z = -.25;
		this.execHeart.add(hLobeL, hLobeR, hApex, hAorta);
		this.armL.add(lSleeve, lSleeveVoid, lHand, lHandOpen, this.handSword, this.execHeart);
		// --- SCULPTED GOTHIC BAT WINGS: Curved anatomical bat wings framing the hooded black cloak ---
		this.wingL = buildDemonicPlayerWing(sharedMats, -1, 1.06);
		this.wingL.position.set(-.155, .49, .155);
		this.wingR = buildDemonicPlayerWing(sharedMats, 1, 1.06);
		this.wingR.position.set(.155, .49, .155);
		// Glowing crimson slash ribbon for cinematic cleaves & rips
		this.execSlashArc = new Mesh(new RingGeometry(.46, .96, 24, 1, -1.05, 2.1), this.slashArcMat);
		this.execSlashArc.visible = false;
		this.root.add(this.execSlashArc);
		// Lava fire aura when burning
		this.fireMat = new MeshBasicMaterial({ color: 0xff6a18, transparent: true, opacity: 0, blending: 2, depthWrite: false, toneMapped: false });
		this.fireAura = new Mesh(new CylinderGeometry(.38, .48, 1.55, 8, 1, true), this.fireMat);
		this.fireAura.position.y = .92;
		this.fireAura.visible = false;
		// --- SEVERED LIMB DAMAGE STUMPS (revealed whenever armL / armR / legL / legR is dismembered) ---
		const makeLimbStump = (scale = 1, rotZ = 0) => {
			const sg = new Group();
			const rawCap = new Mesh(new SphereGeometry(.088 * scale, 9, 7), this.stumpFleshMat);
			rawCap.scale.set(1, .72, 1);
			const tornRing = new Mesh(new CylinderGeometry(.095 * scale, .072 * scale, .09 * scale, 8), cloakDarkMat);
			tornRing.position.y = .045 * scale;
			const boneStub = new Mesh(new CylinderGeometry(.02 * scale, .026 * scale, .12 * scale, 6), this.stumpBoneMat);
			boneStub.position.set(.008 * scale, -.065 * scale, 0);
			boneStub.rotation.z = .12;
			const clot1 = new Mesh(new SphereGeometry(.024 * scale, 6, 5), this.stumpFleshMat);
			clot1.position.set(-.038 * scale, -.045 * scale, .025 * scale);
			const clot2 = new Mesh(new SphereGeometry(.02 * scale, 6, 5), this.stumpFleshMat);
			clot2.position.set(.034 * scale, -.052 * scale, -.022 * scale);
			sg.add(tornRing, rawCap, boneStub, clot1, clot2);
			sg.rotation.z = rotZ;
			sg.visible = false;
			return sg;
		};
		this.stumpArmL = makeLimbStump(.95, -.55);
		this.stumpArmL.position.set(-.3, .44, -.02);
		this.stumpArmR = makeLimbStump(.95, .55);
		this.stumpArmR.position.set(.3, .45, -.02);
		this.stumpLegL = makeLimbStump(1.08, 0);
		this.stumpLegL.position.set(-.128, .74, 0);
		this.stumpLegR = makeLimbStump(1.08, 0);
		this.stumpLegR.position.set(.128, .74, 0);
		this.upper.add(torso, head, this.armR, this.armL, this.stumpArmL, this.stumpArmR, this.wingL, this.wingR);
		this.body.add(this.legL, this.legR, this.stumpLegL, this.stumpLegR, this.fireAura);
		// Restrict castShadow to major body silhouette meshes (~12 per avatar instead of ~180 tiny sub-meshes)
		// and collect sub-pixel close-up details (eyelets, laces, yellow stitches, nails, throat clasps) for distance LOD.
		const silhouetteCasters = new Set([chest, mantle, hoodOuter, skirtOuter, rSleeve, lSleeve]);
		for (const leg of [this.legL, this.legR]) {
			if (leg.children[0]) silhouetteCasters.add(leg.children[0]);
			if (leg.children[1]) silhouetteCasters.add(leg.children[1]);
		}
		const microDetailMats = new Set([dmEyelet, dmLace, dmYellow, blackNail, claspMat]);
		this.microMeshes = [];
		this._microVisible = true;
		this.root.traverse((o) => {
			if (!o.isMesh) return;
			if (o.material?.isMeshStandardMaterial) {
				o.receiveShadow = true;
				o.castShadow = silhouetteCasters.has(o) || o.material === wingMembrane;
			}
			if (microDetailMats.has(o.material)) {
				this.microMeshes.push(o);
			}
		});
	}
	setDetailLod(dist) {
		const showMicro = dist < 16;
		if (showMicro === this._microVisible) return;
		this._microVisible = showMicro;
		for (let i = 0; i < this.microMeshes.length; i++) {
			this.microMeshes[i].visible = showMicro;
		}
	}
	_animateFlameEyes() {}
	update(player, sword, elapsed, inExec = false, weapon = null) {
		this.root.position.set(player.x, player.y, player.z);
		this.root.rotation.y = player.yaw;
		this.body.position.set(0, 0, 0);
		this.body.rotation.set(0, 0, 0);
		this.upper.position.set(0, .84, 0);
		this.upper.rotation.set(0, 0, 0);
		this.cloakSkirt.position.set(0, .86, 0);
		this.cloakSkirt.scale.set(1, 1, 1);
		this.stumpLegL.position.set(-.125, .74, 0);
		this.stumpLegL.rotation.set(0, 0, 0);
		this.stumpLegR.position.set(.125, .74, 0);
		this.stumpLegR.rotation.set(0, 0, 0);

		const hasArmL = player.hasArmL !== false;
		const hasArmR = player.hasArmR !== false;
		const hasLegL = player.hasLegL !== false;
		const hasLegR = player.hasLegR !== false;
		const missingLegs = (hasLegL ? 0 : 1) + (hasLegR ? 0 : 1);
		const crawl = Math.max(0, Math.min(1, player.crawlBlend || 0));

		this.armL.visible = hasArmL;
		this.stumpArmL.visible = !hasArmL;
		this.armR.visible = hasArmR;
		this.stumpArmR.visible = !hasArmR;
		this.rHand.visible = true;
		if (this.rHandOpen) this.rHandOpen.visible = false;
		this.lHand.visible = true;
		if (this.lHandOpen) this.lHandOpen.visible = false;
		if (this.backSheath) this.backSheath.visible = true;
		this.legL.visible = hasLegL;
		this.stumpLegL.visible = !hasLegL;
		this.legR.visible = hasLegR;
		this.stumpLegR.visible = !hasLegR;

		if (this.cloakFlashMat) {
			const hf = Math.max(0, Math.min(1, (player.hurtFlash || 0) / .24));
			this.cloakFlashMat.emissive.setRGB(hf * .38, hf * .02, hf * .02);
		}

		const pitchR = Math.max(-.8, Math.min(.8, player.pitch * .75));
		this.head.rotation.set(Math.max(-.65, Math.min(.65, player.pitch * .7)) + crawl * .68, 0, 0);
		// Tactical two-handed shotgun hold when right arm is intact
		this.armR.position.set(.27, .45, -.02);
		let recoilPitch = 0;
		let pumpSlide = 0;
		if (weapon && weapon.phase === "fire") {
			recoilPitch = (1 - (weapon.progress || 0)) * .22;
		} else if (weapon && weapon.phase === "pump") {
			const wp = weapon.progress || 0;
			pumpSlide = wp < .35 ? wp / .35 * .09 : wp < .6 ? .09 : (1 - (wp - .6) / .4) * .09;
		}
		const armRPitch = pitchR + recoilPitch + crawl * .45;
		this.armR.rotation.set(armRPitch, .24, 0);
		this.rHand.position.set(-.01, -.19, -.14);
		this.rSleeve.position.set(0, -.11, -.08);
		this.rSleeve.scale.set(1, .72, 1);
		this.rSleeveVoid.position.set(0, -.185, -.15);
		this.gunGroup.position.set(0, .01, .06);
		this.gunGroup.rotation.set(0, .06, 0);
		this.gunForend.position.z = -.48 + pumpSlide;
		this.gunGroup.visible = hasArmR;
		this.execSword.visible = false;
		this.execBloodBlade.visible = false;
		this.execFlash.visible = false;
		this.execHeart.visible = false;
		this.execSlashArc.visible = false;
		const spd = Math.hypot(player.vx, player.vz);
		const stride = Math.min(1, spd / 5.5);
		const swing = Math.sin(player.bobPhase) * .62 * stride;
		this.legL.rotation.set(swing, 0, 0);
		this.legR.rotation.set(-swing, 0, 0);
		// Limp lean when missing 1 leg
		if (missingLegs === 1 && player.alive) {
			const limpSign = hasLegL ? -1 : 1;
			const limpDip = Math.abs(Math.sin(player.bobPhase)) * stride;
			this.body.rotation.z = limpSign * (.14 + limpDip * .12);
			this.body.position.y = -.07 - limpDip * .06;
		}
		// Floor-level crawl pose when both legs are severed
		const cloakBillow = player.wingFlying ? .26 + Math.sin(elapsed * 10) * .06 : stride * .16 + Math.sin(player.bobPhase * 2) * .03 * stride;
		if (crawl > .01) {
			const heave = Math.sin(player.bobPhase * 1.4) * stride * crawl;
			this.upper.position.y = .84 * (1 - crawl) + .24 * crawl + Math.abs(heave) * .04;
			this.upper.rotation.x = -.76 * crawl;
			this.upper.rotation.z = heave * .18;
			this.cloakSkirt.position.y = .86 * (1 - crawl) + .22 * crawl;
			this.cloakSkirt.rotation.set(cloakBillow * (1 - crawl) + 1.32 * crawl, 0, heave * .08);
			this.cloakSkirt.scale.set(1 + crawl * .12, 1 - crawl * .36, 1);
			this.stumpLegL.position.y = .74 * (1 - crawl) + .18 * crawl;
			this.stumpLegR.position.y = .74 * (1 - crawl) + .18 * crawl;
			this.stumpLegL.position.z = .22 * crawl;
			this.stumpLegR.position.z = .22 * crawl;
			this.stumpLegL.rotation.x = 1.35 * crawl;
			this.stumpLegR.rotation.x = 1.35 * crawl;
		} else {
			this.cloakSkirt.rotation.set(cloakBillow, 0, Math.sin(player.bobPhase) * .04 * stride);
		}
		// Compute exact upper-space forend underside position (matching armR's XYZ Euler rotation + gunGroup)
		const fzLocal = -.48 + pumpSlide;
		const sinG = Math.sin(.06), cosG = Math.cos(.06);
		const lx = fzLocal * sinG;
		const ly = .01 - .21;
		const lz = .06 + fzLocal * cosG;
		const sinRY = Math.sin(.24), cosRY = Math.cos(.24);
		const rx1 = lx * cosRY + lz * sinRY;
		const ry1 = ly;
		const rz1 = -lx * sinRY + lz * cosRY;
		const sinRX = Math.sin(armRPitch), cosRX = Math.cos(armRPitch);
		const fUpperX = .27 + rx1;
		const fUpperY = .45 + ry1 * cosRX - rz1 * sinRX;
		const fUpperZ = -.02 + ry1 * sinRX + rz1 * cosRX;
		const shLX = -.24, shLY = .44, shLZ = -.06;
		_avForendPos.set(fUpperX - shLX, fUpperY - shLY, fUpperZ - shLZ);
		const forendDist = _avForendPos.length();
		_avDelta.copy(_avForendPos).multiplyScalar(1 / Math.max(1e-4, forendDist));
		_avQuat.setFromUnitVectors(_avLocalArmDir, _avDelta);
		_avEuler.setFromQuaternion(_avQuat, "XYZ");
		const holdRx = _avEuler.x, holdRy = _avEuler.y, holdRz = _avEuler.z;
		const holdArmScale = Math.max(1, Math.min(1.24, forendDist / .4837));
		if (!hasArmL) {
			this.backSword.visible = false;
			this.handSword.visible = false;
		} else if (sword && sword.t >= 0) {
			const p = Math.min(1, sword.t / Math.max(.01, sword.dur));
			const drawn = p >= .12 && p <= .88;
			this.backSword.visible = !drawn;
			this.handSword.visible = drawn;
			const startRx = hasArmR ? holdRx : .22;
			const startRy = hasArmR ? holdRy : 0;
			const startRz = hasArmR ? holdRz : .08;
			const offGun = swordKeys(p, [0, 0, .1, 1, .9, 1, 1, 0]);
			this.armL.position.set(hasArmR ? shLX - .07 * offGun : -.31, .44, hasArmR ? shLZ + .04 * offGun : -.02);
			this.armL.scale.setScalar(hasArmR ? holdArmScale + (1 - holdArmScale) * offGun : 1);
			this.armL.rotation.x = swordKeys(p, [0, startRx, .14, -2.45, .26, -1.75, .44, .75, .58, .35, .86, -2.4, 1, startRx]);
			this.armL.rotation.y = swordKeys(p, [0, startRy, .14, -.35, .26, -.55, .44, .65, .58, .85, .86, -.3, 1, startRy]);
			this.armL.rotation.z = swordKeys(p, [0, startRz, .14, .45, .26, .65, .44, -.35, .58, -.25, .86, .42, 1, startRz]);
			this.lHand.rotation.set(
				-.32 + (.45 + .32) * offGun,
				.18 + (-.15 - .18) * offGun,
				2.42 + (1.45 - 2.42) * offGun
			);
		} else {
			this.backSword.visible = !inExec;
			this.handSword.visible = false;
			if (hasArmR) {
				// Both hands firmly on the shotgun (right hand on stock grip, left hand cupping front wooden forend)
				this.armL.position.set(shLX, shLY, shLZ);
				this.armL.scale.setScalar(holdArmScale);
				this.armL.rotation.set(holdRx, holdRy, holdRz);
				this.lHand.rotation.set(-.32, .18, 2.42);
			} else {
				// Right arm severed: left arm hangs ready at side or claws forward when crawling
				this.armL.position.set(-.31, .44, -.02);
				this.armL.scale.setScalar(1);
				this.armL.rotation.set(.25 + crawl * .75 + Math.sin(player.bobPhase * (crawl > .3 ? 1.4 : 1)) * (.28 + crawl * .35) * stride, 0, .08);
				this.lHand.rotation.set(.45, -.15, 1.45);
			}
		}
		if (player.wingFlying && player.alive && crawl < .4) {
			const flap = Math.sin(player.wingFlapPhase || elapsed * 14) * .54;
			this.wingL.visible = this.wingR.visible = true;
			this.wingL.rotation.set(-.14, .18 + flap, flap * .26);
			this.wingR.rotation.set(-.14, -.18 - flap, -flap * .26);
		} else {
			const sway = Math.sin(elapsed * 1.9 + this.playerIndex) * .045 * (player.alive ? 1 : 0);
			this.wingL.visible = this.wingR.visible = true;
			this.wingL.rotation.set(.06, .88 + sway, -.1);
			this.wingR.rotation.set(.06, -.88 - sway, .1);
		}
		// Corpse collapse on death (remains visible on the arena floor in Deathmatch)
		if (!player.alive) {
			const deadDrop = Math.min(1, (player.deathT || .4) * 2.4);
			this.body.position.y = this.body.position.y * (1 - deadDrop) + .16 * deadDrop;
			this.body.rotation.x = -Math.PI * .47 * deadDrop;
			this._animateFlameEyes(elapsed, Math.max(.06, 1 - deadDrop * .94));
		} else {
			this._animateFlameEyes(elapsed, 1);
		}
		const burning = player.burnT > 0 && player.alive;
		this.fireAura.visible = burning;
		if (burning) {
			const flick = .65 + .35 * Math.sin(elapsed * 29 + this.playerIndex * 2.1);
			this.fireMat.opacity = Math.min(.7, (.35 + Math.min(1, player.burnT / 1.5) * .35) * flick);
			this.fireAura.scale.set(.92 + .12 * flick, .95 + .15 * Math.cos(elapsed * 23), .92 + .12 * flick);
			this.fireAura.rotation.y = elapsed * 4.5;
		}
	}
	/** Fluid 3rd-person full-body choreography for all 10 redone assassinations (with true world-space penetration). */
	updateExec(player, ex, elapsed) {
		this.armR.position.set(.31, .45, -.02);
		this.rHand.position.set(0, -.22, -.42);
		this.rSleeve.position.set(0, -.12, -.16);
		this.rSleeve.scale.set(1, 1, 1);
		this.rSleeveVoid.position.set(0, -.215, -.365);
		this.armL.position.set(-.31, .44, -.02);
		this.armL.scale.setScalar(1);
		this.lHand.rotation.set(.45, -.15, 1.45);
		this.gunGroup.position.set(0, 0, 0);
		this.gunGroup.rotation.set(0, 0, 0);
		this.gunForend.position.z = -.52;
		this.root.position.set(player.x, player.y, player.z);
		this.root.rotation.y = player.yaw;
		const p = Math.min(1, ex.t / Math.max(.01, ex.dur));
		const kind = ex.kind;
		const hits = ex.hitIdx || 0;
		const standD = ex.standD || 1.15;
		const lungeExtra = Math.max(0, standD - 1.08) * .72;
		const sk = (a) => swordKeys(p, a);
		const isGun = kind === "point_blank";
		// Default pose variables
		let bx = 0, by = 0, bz = 0, brx = 0, bry = 0, brz = 0;
		let ux = 0, uy = 0, uz = 0;
		let hx = 0, hy = 0;
		let arx = .35, ary = 0, arz = 0;
		let alx = .15, aly = 0, alz = 0;
		let llx = 0, lrx = 0, llz = 0, lrz = 0;
		let srx = -.35, sry = 0, srz = 0;
		let wingSpread = .15; // 0 = folded, 1 = wide dramatic flare
		let wingFlap = 0;
		// Prop visibility defaults
		this.handSword.visible = false;
		this.backSword.visible = isGun;
		this.gunGroup.visible = isGun;
		this.execSword.visible = !isGun;
		this.execBloodBlade.visible = !isGun && hits >= 1;
		this.execFlash.visible = false;
		this.execHeart.visible = false;
		this.execSlashArc.visible = false;
		const showSlash = (alpha, x, y, z, rx, ry, rz, sc = 1) => {
			if (alpha <= .02) return;
			this.execSlashArc.visible = true;
			this.slashArcMat.opacity = Math.min(.95, alpha);
			this.execSlashArc.position.set(x, y, z);
			this.execSlashArc.rotation.set(rx, ry, rz);
			this.execSlashArc.scale.setScalar(sc);
		};
		if (kind === "stab") {
			// SWORD IMPALE (Backstab): grab shoulder, lunge driving full blade through back out chest, twist hilt, yank free
			const L = .38 + lungeExtra;
			bz = sk([0, 0, .2, .06, .34, -L, .66, -L - .03, .81, .16, 1, 0]);
			by = sk([0, 0, .2, -.04, .34, -.1, .66, -.1, .81, .02, 1, 0]);
			ux = sk([0, 0, .2, -.12, .34, -.3, .66, -.28, .81, .18, 1, 0]);
			uy = sk([0, 0, .22, -.62, .35, .14, .58, .14, .65, .28, .81, -.45, 1, 0]);
			arx = sk([0, .2, .22, .18, .35, .39, .68, .39, .81, -.12, 1, .15]);
			ary = sk([0, 0, .22, -.48, .35, .16, .68, .18, .81, -.65, 1, 0]);
			srx = sk([0, -.2, .22, -.18, .35, -.39, .68, -.39, .81, -.15, 1, -.25]);
			const twist = sk([0, 0, .54, 0, .62, 1.55, .69, .35, .8, 0, 1, 0]);
			srz = twist + (p > .35 && p < .78 ? Math.sin(elapsed * 34) * .04 : 0);
			alx = sk([0, .2, .18, 1.18, .72, 1.15, .84, .18, 1, .1]);
			aly = sk([0, 0, .18, -.26, .72, -.24, .84, .1, 1, 0]);
			llx = sk([0, 0, .22, .36, .35, .58, .68, .54, .82, -.22, 1, 0]);
			lrx = sk([0, 0, .22, -.32, .35, -.52, .68, -.48, .82, .28, 1, 0]);
			wingSpread = sk([0, .15, .22, .45, .36, .95, .66, .72, .81, .85, 1, .18]);
		} else if (kind === "decap") {
			// DECAPITATE (Backstab): grip left shoulder, coil wide right with wings flared, explosive horizontal neck cleave
			bz = sk([0, 0, .28, -.24 - lungeExtra * .5, .52, -.32 - lungeExtra * .6, .76, -.18, 1, 0]);
			by = sk([0, 0, .32, -.08, .52, -.12, .76, -.04, 1, 0]);
			ux = sk([0, 0, .34, -.16, .52, -.24, .74, -.14, 1, 0]);
			uy = sk([0, 0, .38, -1.02, .53, 1.02, .72, .85, 1, 0]);
			arx = sk([0, .3, .38, .58, .53, .56, .74, .22, 1, .2]);
			ary = sk([0, 0, .38, -1.18, .53, 1.12, .74, .88, 1, 0]);
			arz = sk([0, 0, .38, .35, .53, -.2, 1, 0]);
			srx = sk([0, -.3, .38, -.55, .53, -.52, .74, -.25, 1, -.2]);
			srz = sk([0, 0, .25, Math.PI * .5, .68, Math.PI * .5, 1, 0]);
			alx = sk([0, .2, .22, 1.38, .48, 1.32, .65, .25, 1, .1]);
			aly = sk([0, 0, .22, -.28, .48, -.24, .65, .15, 1, 0]);
			llx = sk([0, 0, .36, .48, .53, .62, .78, .3, 1, 0]);
			lrx = sk([0, 0, .36, -.44, .53, -.56, .78, -.25, 1, 0]);
			wingSpread = sk([0, .18, .38, .85, .53, 1.0, .74, .55, 1, .15]);
			const arc = Math.sin(Math.max(0, Math.min(1, (p - .46) / .16)) * Math.PI);
			showSlash(arc, 0, 1.44, -standD + .16, Math.PI / 2, 0, .2 + (p - .46) * 5.2, 1.08);
		} else if (kind === "spine_rip") {
			// SPINE REND (Backstab): wings flare high, raise sword overhead, plunge straight into lower back, rip violently upward
			const L = .34 + lungeExtra;
			bz = sk([0, 0, .22, -.12, .34, -L, .56, -L, .69, -.18, 1, 0]);
			by = sk([0, 0, .22, .06, .34, -.16, .56, -.16, .69, .1, 1, 0]);
			ux = sk([0, 0, .22, .24, .34, -.42, .56, -.38, .69, .28, 1, 0]);
			uy = sk([0, 0, .22, -.24, .34, .18, .56, .18, .69, -.22, 1, 0]);
			arx = sk([0, .4, .22, 1.72, .34, .12, .56, .08, .69, 1.65, .86, 1.25, 1, .25]);
			ary = sk([0, 0, .22, .12, .34, .16, .56, .16, .69, -.2, 1, 0]);
			srx = sk([0, -.3, .22, -1.95, .34, -.32, .56, -.28, .69, -.55, 1, -.25]);
			alx = sk([0, .2, .22, 1.45, .34, .95, .56, 1.0, .69, 1.55, 1, .15]);
			aly = sk([0, 0, .22, -.25, .34, -.28, .56, -.28, .69, .25, 1, 0]);
			llx = sk([0, 0, .22, .28, .34, .6, .56, .56, .69, .15, 1, 0]);
			lrx = sk([0, 0, .22, -.28, .34, -.56, .56, -.52, .69, -.22, 1, 0]);
			wingSpread = sk([0, .25, .22, 1.0, .34, .88, .69, 1.0, 1, .18]);
			const arc = Math.sin(Math.max(0, Math.min(1, (p - .61) / .17)) * Math.PI);
			showSlash(arc, .04, 1.18, -standD + .22, 0, Math.PI / 2, -.45 + (p - .61) * 4.5, 1.05);
		} else if (kind === "throat_cleave") {
			// THROAT CLEAVE (Front): left clawed palm strike staggers head back, drop into low lunge, wide horizontal throat cleave
			bz = sk([0, 0, .25, -.28 - lungeExtra * .5, .44, -.26, .58, -.34 - lungeExtra * .6, .8, -.12, 1, 0]);
			by = sk([0, 0, .25, -.05, .44, -.22, .58, -.08, .82, -.02, 1, 0]);
			ux = sk([0, 0, .25, -.18, .44, -.32, .58, -.16, 1, 0]);
			uy = sk([0, 0, .25, .48, .44, -.98, .58, 1.04, .78, .82, 1, 0]);
			alx = sk([0, .2, .16, .6, .26, 1.54, .42, .45, .58, -.18, 1, .1]);
			aly = sk([0, 0, .26, -.22, .44, .35, .58, .52, 1, 0]);
			arx = sk([0, .2, .26, .25, .44, .46, .58, .54, .8, .18, 1, .2]);
			ary = sk([0, 0, .26, -.55, .44, -1.16, .58, 1.1, .8, .8, 1, 0]);
			srx = sk([0, -.2, .44, -.44, .58, -.5, .8, -.2, 1, -.2]);
			srz = sk([0, 0, .32, Math.PI * .5, .74, Math.PI * .5, 1, 0]);
			llx = sk([0, 0, .26, .42, .44, .72, .58, .6, 1, 0]);
			lrx = sk([0, 0, .26, -.38, .44, -.64, .58, -.55, 1, 0]);
			wingSpread = sk([0, .15, .26, .55, .44, .85, .58, 1.0, 1, .18]);
			const arc = Math.sin(Math.max(0, Math.min(1, (p - .51) / .16)) * Math.PI);
			showSlash(arc, 0, 1.36, -standD + .16, Math.PI / 2, 0, .15 + (p - .51) * 5.2, 1.08);
		} else if (kind === "gut_impale") {
			// GUT RIP (Front): impale straight through gut out back, wrench steeply upward, Doc Martens boot kick into chest
			const L = .38 + lungeExtra;
			bz = sk([0, 0, .14, .06, .28, -L, .54, -L, .67, -.12, .78, -.28 - lungeExtra * .4, .9, -.05, 1, 0]);
			by = sk([0, 0, .28, -.12, .54, -.04, .67, -.02, .78, .02, 1, 0]);
			ux = sk([0, 0, .28, -.32, .54, .1, .67, .12, .78, .36, .92, .05, 1, 0]);
			uy = sk([0, 0, .14, -.52, .28, .18, .54, .12, .67, -.42, .78, -.22, 1, 0]);
			arx = sk([0, .15, .14, .1, .28, .22, .54, .82, .67, .05, .78, .02, 1, .2]);
			ary = sk([0, 0, .14, -.45, .28, .18, .54, .15, .67, -.78, .78, -.82, 1, 0]);
			srx = sk([0, -.2, .28, -.22, .54, -.48, .67, -.25, 1, -.25]);
			alx = sk([0, .15, .28, .92, .54, 1.15, .78, .55, 1, .1]);
			aly = sk([0, 0, .28, -.2, .54, -.2, .78, .48, 1, 0]);
			// Right Doc Martens boot chambered at .68 and driven squarely into enemy chest at .78!
			llx = sk([0, 0, .28, .55, .54, .48, .68, -.12, .78, -.22, 1, 0]);
			lrx = sk([0, 0, .28, -.52, .54, -.44, .68, .62, .78, 1.48, .88, .45, 1, 0]);
			wingSpread = sk([0, .15, .28, .8, .54, .9, .78, 1.0, 1, .18]);
		} else if (kind === "point_blank") {
			// POINT-BLANK BLAST (Front): sword stays on back, left hand grabs shoulder, jam shotgun barrel into chest, blazing blast + recoil
			bz = sk([0, 0, .24, -.26 - lungeExtra * .5, .58, -.28 - lungeExtra * .5, .65, .12, .84, .06, 1, 0]);
			by = sk([0, 0, .26, -.05, .58, -.06, .66, -.02, 1, 0]);
			ux = sk([0, 0, .26, -.16, .58, -.18, .65, .34, .82, .12, 1, 0]);
			uy = sk([0, 0, .26, -.22, .58, -.22, .66, -.42, 1, 0]);
			arx = sk([0, .25, .26, .38, .58, .38, .65, .98, .82, .45, 1, .25]);
			ary = sk([0, 0, .26, .16, .58, .16, .66, .04, 1, 0]);
			alx = sk([0, .2, .24, 1.32, .58, 1.32, .68, .42, 1, .1]);
			aly = sk([0, 0, .24, -.26, .58, -.26, .68, .35, 1, 0]);
			llx = sk([0, 0, .26, .45, .58, .45, .66, -.18, 1, 0]);
			lrx = sk([0, 0, .26, -.42, .58, -.42, .66, .24, 1, 0]);
			wingSpread = sk([0, .15, .26, .4, .58, .65, .64, 1.0, .82, .55, 1, .15]);
			if (p >= .6 && p <= .72) {
				const f = 1 - (p - .6) / .12;
				this.execFlash.visible = true;
				this.execFlash.rotation.z = elapsed * 24;
				this.execFlash.scale.setScalar(.7 + f * 1.1);
			}
		} else if (kind === "g_heart") {
			// HEART RIP (Fiend): vault onto knee, plunge sword deep into chest, pry open & rip out pulsing 3D heart, winged backflip holding heart aloft
			bz = sk([0, 0, .18, -.55, .26, -.78, .66, -.74, .78, -.22, .9, .52, 1, 0]);
			by = sk([0, 0, .18, .72, .26, .64, .66, .62, .81, 1.38, .92, 0, 1, 0]);
			brx = sk([0, 0, .72, 0, .92, Math.PI * 2, 1, Math.PI * 2]);
			ux = sk([0, 0, .26, -.34, .54, -.26, .74, .22, .94, -.12, 1, 0]);
			uy = sk([0, 0, .26, .18, .52, -.24, .74, .32, 1, 0]);
			arx = sk([0, .3, .16, 1.25, .26, .32, .54, .36, .76, -.15, .94, .15, 1, .2]);
			ary = sk([0, 0, .26, .15, .54, .22, .76, -.7, 1, 0]);
			srx = sk([0, -.3, .16, -1.1, .26, -.36, .54, -.38, .76, -.2, 1, -.25]);
			srz = sk([0, 0, .44, 0, .52, 1.5, .66, .5, .78, 0, 1, 0]);
			alx = sk([0, .2, .34, .6, .52, 1.38, .68, 1.34, .78, 1.92, .94, 2.08, 1, .3]);
			aly = sk([0, 0, .52, -.28, .78, .18, .94, .22, 1, 0]);
			llx = sk([0, 0, .22, .78, .66, .74, .82, .95, .93, .42, 1, 0]);
			lrx = sk([0, 0, .22, -.48, .66, -.45, .82, .85, .93, -.38, 1, 0]);
			wingSpread = sk([0, .3, .18, .95, .36, .65, .74, 1.0, .92, .9, 1, .2]);
			wingFlap = (p < .24 || (p > .7 && p < .94)) ? Math.sin(elapsed * 22) * .45 : 0;
			if (p >= .72 && p <= .99) {
				this.execHeart.visible = true;
				const beat = 1 + .16 * Math.sin(elapsed * 20);
				this.execHeart.scale.setScalar(beat);
			}
		} else if (kind === "g_helm") {
			// HELM BREAKER (Juggernaut): two heavy overhead strikes cracking visor, soaring winged leap directly overhead, vertical meteor drop through visor
			bz = sk([0, 0, .22, -.38, .42, -.42, .64, -.72, .78, -.78, .92, -.2, 1, 0]);
			by = sk([0, 0, .22, .08, .42, .05, .64, 1.72, .78, .44, .92, 0, 1, 0]);
			ux = sk([0, 0, .14, .22, .22, -.36, .34, .2, .42, -.34, .64, -.22, .78, -.42, 1, 0]);
			uy = sk([0, 0, .14, -.55, .22, .52, .34, .62, .42, -.56, .64, 0, .78, 0, 1, 0]);
			arx = sk([0, .5, .14, 1.65, .22, .18, .34, 1.55, .42, .22, .64, 1.05, .78, .35, 1, .2]);
			ary = sk([0, 0, .14, -.45, .22, .58, .34, .58, .42, -.55, .64, .34, .78, .34, 1, 0]);
			srx = sk([0, -.4, .14, -1.2, .22, -.45, .34, -1.1, .42, -.45, .64, -2.58, .78, -1.92, .9, -.4, 1, -.25]);
			alx = sk([0, .3, .22, .6, .42, .6, .64, 1.68, .78, .98, 1, .15]);
			aly = sk([0, 0, .64, -.34, .78, -.34, 1, 0]);
			llx = sk([0, 0, .22, .42, .64, .72, .78, .58, 1, 0]);
			lrx = sk([0, 0, .22, -.38, .64, .56, .78, -.45, 1, 0]);
			wingSpread = sk([0, .3, .22, .7, .42, .75, .62, 1.0, .78, .95, 1, .2]);
			wingFlap = p > .45 && p < .72 ? Math.sin(elapsed * 24) * .5 : 0;
			const a1 = Math.sin(Math.max(0, Math.min(1, (p - .18) / .1)) * Math.PI);
			const a2 = Math.sin(Math.max(0, Math.min(1, (p - .38) / .1)) * Math.PI);
			const a3 = Math.sin(Math.max(0, Math.min(1, (p - .74) / .12)) * Math.PI);
			if (a1 > .02) showSlash(a1, 0, 1.55, -standD + .25, .2, Math.PI / 2, -.5, 1.25);
			else if (a2 > .02) showSlash(a2, 0, 1.52, -standD + .25, -.2, Math.PI / 2, .5, 1.25);
			else if (a3 > .02) showSlash(a3, 0, 1.48, -standD + .18, 0, Math.PI / 2, 0, 1.45);
		} else if (kind === "g_jaw") {
			// JAW BREAKER (Sasquatch): duck low under slumped jaw, grip chin, thrust sword straight UP through jaw out top of skull, rip upward
			bz = sk([0, 0, .2, -.52, .3, -.62, .56, -.66, .78, -.48, 1, 0]);
			by = sk([0, 0, .2, -.28, .3, .16, .56, .28, .78, .36, .92, 0, 1, 0]);
			ux = sk([0, 0, .2, -.28, .3, .14, .56, .24, .78, .32, 1, 0]);
			uy = sk([0, 0, .2, -.35, .3, .18, .56, .16, .78, -.72, 1, 0]);
			arx = sk([0, .1, .2, -.15, .3, 1.18, .56, 1.52, .78, 1.88, 1, .2]);
			ary = sk([0, 0, .2, .12, .3, .22, .56, .22, .78, -.88, 1, 0]);
			srx = sk([0, .4, .2, 1.48, .3, .38, .56, .18, .78, -.35, 1, -.25]);
			alx = sk([0, .3, .18, 1.95, .64, 2.02, .78, .65, 1, .15]);
			aly = sk([0, 0, .18, -.28, .64, -.26, .78, .35, 1, 0]);
			llx = sk([0, 0, .2, .68, .3, .32, .56, .25, .78, .18, 1, 0]);
			lrx = sk([0, 0, .2, -.62, .3, -.38, .56, -.3, .78, -.22, 1, 0]);
			wingSpread = sk([0, .2, .2, .55, .3, .88, .56, .95, .78, 1.0, 1, .18]);
			const arc = Math.sin(Math.max(0, Math.min(1, (p - .72) / .14)) * Math.PI);
			showSlash(arc, .06, 2.05, -standD + .22, 0, Math.PI / 2, -.6 + (p - .72) * 4.2, 1.35);
		} else if (kind === "g_devil") {
			// DEVIL'S END (Satan): winged leap onto Satan's shoulders, grip horn, 3 rapid furious slashes, rise & plunge vertically straight down through skull
			bz = sk([0, 0, .16, -.92, .58, -.96, .72, -1.02, .83, -1.04, .95, -.18, 1, 0]);
			by = sk([0, 0, .16, 1.56, .58, 1.52, .72, 2.22, .83, 1.24, .95, 0, 1, 0]);
			ux = sk([0, 0, .16, -.28, .58, -.22, .72, .16, .83, -.44, 1, 0]);
			uy = sk([0, 0, .18, -.78, .25, .82, .32, -.82, .39, .85, .46, -.86, .53, .88, .72, 0, .83, 0, 1, 0]);
			arx = sk([0, .4, .18, .65, .25, .58, .32, .72, .39, .55, .46, .78, .53, .48, .72, 1.08, .83, .32, 1, .2]);
			ary = sk([0, 0, .18, -1.02, .25, .98, .32, -1.02, .39, 1.02, .46, -1.04, .53, 1.04, .72, .35, .83, .35, 1, 0]);
			srx = sk([0, -.3, .18, -.5, .53, -.5, .72, -2.62, .83, -1.9, .94, -.4, 1, -.25]);
			srz = sk([0, 0, .18, Math.PI * .35, .25, -Math.PI * .35, .32, Math.PI * .35, .39, -Math.PI * .35, .46, Math.PI * .35, .53, -Math.PI * .35, .68, 0, 1, 0]);
			alx = sk([0, .3, .16, 1.65, .58, 1.62, .72, 1.72, .83, 1.02, 1, .15]);
			aly = sk([0, 0, .16, -.32, .58, -.32, .72, -.35, .83, -.35, 1, 0]);
			llx = sk([0, 0, .16, .74, .62, .72, .72, .52, .83, .64, 1, 0]);
			lrx = sk([0, 0, .16, .66, .62, .64, .72, .46, .83, .56, 1, 0]);
			wingSpread = sk([0, .4, .16, 1.0, .58, .85, .72, 1.0, .86, .95, 1, .2]);
			wingFlap = (p < .18 || (p > .6 && p < .76) || p > .86) ? Math.sin(elapsed * 22) * .48 : 0;
			const s1 = Math.sin(Math.max(0, Math.min(1, (p - .21) / .08)) * Math.PI);
			const s2 = Math.sin(Math.max(0, Math.min(1, (p - .35) / .08)) * Math.PI);
			const s3 = Math.sin(Math.max(0, Math.min(1, (p - .49) / .08)) * Math.PI);
			const s4 = Math.sin(Math.max(0, Math.min(1, (p - .78) / .1)) * Math.PI);
			if (s1 > .02) showSlash(s1, 0, 2.38, -standD + .25, .45, .1, -.55, 1.55);
			else if (s2 > .02) showSlash(s2, 0, 2.34, -standD + .25, .45, -.1, .55, 1.55);
			else if (s3 > .02) showSlash(s3, 0, 2.3, -standD + .25, .35, .15, -.4, 1.62);
			else if (s4 > .02) showSlash(s4, 0, 2.25, -standD + .16, 0, Math.PI / 2, 0, 1.75);
		}
		this.body.position.set(bx, by, bz);
		this.body.rotation.set(brx, bry, brz);
		this.upper.rotation.set(ux, uy, uz);
		this.head.rotation.set(hx - ux * .35, hy - uy * .25, 0);
		this.armR.rotation.set(arx, ary, arz);
		this.armL.rotation.set(alx, aly, alz);
		this.legL.rotation.set(llx, 0, llz);
		this.legR.rotation.set(lrx, 0, lrz);
		this.cloakSkirt.rotation.set(Math.max(-.12, Math.min(.32, -ux * .35 + (by > .15 ? .22 : 0))), uy * .38, -uz * .25);
		this._animateFlameEyes(elapsed, 1.15);
		this.execSword.rotation.set(srx, sry, srz);
		// Massive demonic bat wings flaring dramatically on strikes and leaps
		const wYaw = .88 * (1 - wingSpread) + .12 * wingSpread + wingFlap;
		const wPitch = .06 * (1 - wingSpread) - .18 * wingSpread;
		const wRoll = -.10 * (1 - wingSpread) + .26 * wingSpread + wingFlap * .3;
		this.wingL.visible = this.wingR.visible = true;
		this.wingL.rotation.set(wPitch, wYaw, wRoll);
		this.wingR.rotation.set(wPitch, -wYaw, -wRoll);
		const burning = player.burnT > 0 && player.alive;
		this.fireAura.visible = burning;
		if (burning) {
			const flick = .65 + .35 * Math.sin(elapsed * 29 + this.playerIndex * 2.1);
			this.fireMat.opacity = Math.min(.7, (.35 + Math.min(1, player.burnT / 1.5) * .35) * flick);
			this.fireAura.rotation.y = elapsed * 4.5;
		}
	}
	/** Showcase pose driver for the interactive 3D Player Model Preview ("stance" | "wings" | "armed" | "walk"). */
	updatePreview(pose = "stance", elapsed = 0) {
		this.root.visible = true;
		this.root.position.set(0, 0, 0);
		this.root.rotation.set(0, Math.PI, 0); // face +Z toward the showcase camera
		this.body.position.set(0, 0, 0);
		this.body.rotation.set(0, 0, 0);
		this.upper.position.set(0, .84, 0);
		this.upper.rotation.set(0, 0, 0);
		this.cloakSkirt.position.set(0, .86, 0);
		this.cloakSkirt.scale.set(1, 1, 1);
		this.armL.visible = this.armR.visible = this.legL.visible = this.legR.visible = true;
		this.stumpArmL.visible = this.stumpArmR.visible = this.stumpLegL.visible = this.stumpLegR.visible = false;
		this.execSword.visible = this.execBloodBlade.visible = this.execFlash.visible = this.execHeart.visible = this.execSlashArc.visible = false;
		this.handSword.visible = false;
		this.fireAura.visible = false;
		if (this.cloakFlashMat) this.cloakFlashMat.emissive.setRGB(0, 0, 0);
		const breathe = Math.sin(elapsed * 1.9);
		if (pose === "armed") {
			this.update(
				{ x: 0, y: 0, z: 0, yaw: Math.PI, pitch: .02, vx: 0, vz: 0, bobPhase: elapsed * 1.8, alive: true, wingFlying: false, burnT: 0, hurtFlash: 0 },
				null,
				elapsed,
				false,
				null
			);
			return;
		}
		if (pose === "walk") {
			this.update(
				{ x: 0, y: 0, z: 0, yaw: Math.PI, pitch: .02, vx: 0, vz: 4.8, bobPhase: elapsed * 7.2, alive: true, wingFlying: false, burnT: 0, hurtFlash: 0 },
				null,
				elapsed,
				false,
				null
			);
			// Keep walk showcase unarmed with open clawed dark-grey hands so all body details stay clearly visible
			this.gunGroup.visible = false;
			this.rHand.visible = false;
			this.lHand.visible = false;
			if (this.rHandOpen) this.rHandOpen.visible = true;
			if (this.lHandOpen) this.lHandOpen.visible = true;
			if (this.backSword) this.backSword.visible = false;
			if (this.backSheath) this.backSheath.visible = false;
			const sw = Math.sin(elapsed * 7.2) * .35;
			this.armR.position.set(.30, .44, -.02);
			this.armR.scale.setScalar(1);
			this.rSleeve.position.set(0, -.12, -.16);
			this.rSleeve.scale.set(1, 1, 1);
			this.rSleeveVoid.position.set(0, -.215, -.365);
			this.armR.rotation.set(-.58 - sw, -.12, -.08);
			this.armL.position.set(-.30, .43, -.02);
			this.armL.scale.setScalar(1);
			this.armL.rotation.set(.18 + sw, .12, .08);
			return;
		}
		// Unarmed gothic showcase ("stance" or "wings"): unobstructed cloak, pulled-forward hood, hollow blackness, fiery red eyes,
		// dark grey open hands with pointy black nails, Doc Martens boots, and sculpted bat wings.
		this.gunGroup.visible = false;
		if (this.backSword) this.backSword.visible = false;
		if (this.backSheath) this.backSheath.visible = false;
		this.rHand.visible = false;
		this.lHand.visible = false;
		if (this.rHandOpen) this.rHandOpen.visible = true;
		if (this.lHandOpen) this.lHandOpen.visible = true;
		this.rSleeve.position.set(0, -.12, -.16);
		this.rSleeve.scale.set(1, 1, 1);
		this.rSleeveVoid.position.set(0, -.215, -.365);
		this.upper.position.y = .84 + breathe * .007;
		this.head.rotation.set(-.05 + breathe * .02, Math.sin(elapsed * .65) * .04, 0);
		// Slight heroic gothic foot stance so both Doc Martens boots show toe, welt stitch, laces & heel tab clearly
		this.legL.rotation.set(-.04, .18, -.035);
		this.legR.rotation.set(.05, -.22, .035);
		this.cloakSkirt.rotation.set(.05 + breathe * .015 + (pose === "wings" ? .14 : 0), 0, Math.sin(elapsed * 1.1) * .015);
		// Both arms draped forward & slightly outward so dark grey hands & glossy pointy black nails are prominently inspectable
		this.armR.position.set(.30, .44, -.02);
		this.armR.scale.setScalar(1);
		this.armR.rotation.set(-.56 + breathe * .03, -.18, -.16);
		this.armL.position.set(-.30, .43, -.02);
		this.armL.scale.setScalar(1);
		this.armL.rotation.set(.26 + breathe * .03, .22, .16);
		if (pose === "wings") {
			const flap = Math.sin(elapsed * 2.6) * .16;
			this.wingL.rotation.set(-.12, .16 + flap, .14 + flap * .35);
			this.wingR.rotation.set(-.12, -.16 - flap, -.14 - flap * .35);
		} else {
			const sway = Math.sin(elapsed * 1.5) * .035;
			this.wingL.rotation.set(.05, .64 + sway, -.06);
			this.wingR.rotation.set(.05, -.64 - sway, .06);
		}
		this._animateFlameEyes(elapsed, 1.08);
	}
	dispose() {
		this.root.traverse((o) => {
			if (o.geometry) o.geometry.dispose();
		});
		for (const m of this.mats || []) m.dispose?.();
	}
};
var GameRenderer = class {
	constructor(canvas, world, opts = {}) {
		this.views = /* @__PURE__ */ new Map();
		this.indoorFogCol = new Color(394243);
		this.outdoorFogCol = new Color(659744);
		this.forestFogCol = new Color(0x112a1f);
		this.fogBlend = 0;
		this.fogBlend2 = 0;
		this.coop = false;
		this.splitLayout = "horizontal";
		this.shadowsEnabled = SHADOWS_ON;
		this.shake = 0;
		this.shake2 = 0;
		this.dip = 0;
		this.dip2 = 0;
		this.flashT = 0;
		this.flashT2 = 0;
		this.pxW = 640;
		this.pxH = 400;
		this.simElapsed = 0;
		this.playerLight = [
			.3,
			.3,
			.3
		];
		this.playerLight2 = [
			.3,
			.3,
			.3
		];
		this.lightT = 0;
		this.unsubs = [];
		this.scratchFwd = {
			x: 0,
			y: 0,
			z: 0
		};
		this.tourLookTarget = new Vector3();
		ColorManagement.enabled = true;
		this.world = world;
		this.canvas = canvas;
		this.renderer = new WebGLRenderer({
			canvas,
			antialias: false, // no MSAA (mobile included; the low-res PS1-style buffer does not need it)
			powerPreference: "high-performance"
		});
		this.isSoftwareGl = detectSoftwareWebGL(this.renderer);
		this.baseRenderHeight = opts.renderHeight ?? (this.isSoftwareGl ? 320 : 400);
		this.renderHeight = this.baseRenderHeight;
		this.ps1On = false;
		this.ps1FogCol = new Color(PS1_SETTINGS.FogColor);
		this.setPs1(PS1_STYLE, false);
		this.shadowsEnabled = SHADOWS_ON;
		this.renderer.outputColorSpace = SRGBColorSpace;
		this.renderer.toneMapping = GREYBOX_MODE ? 0 : 4;
		this.brightness = .7;
		this.antialias = false;
		this.renderer.toneMappingExposure = 1.45 * BASE_BRIGHTNESS;
		this.renderer.shadowMap.enabled = SHADOWS_ON;
		this.renderer.shadowMap.type = 1; // PCF: slightly soft edges, cheap enough at the low PS1 resolution
		this.renderer.autoClear = false;
		this.renderer.setClearColor(GREYBOX_MODE ? GREY_SKY_COLOR : 394243, 1);
		this.scene = new Scene();
		this.scene.fog = new FogExp2(GREYBOX_MODE ? GREY_SKY_COLOR : 394243, .044);
		if (GREYBOX_MODE) {
			// Greybox: no environment map, simple sky colour.
			this.indoorFogCol.set(GREY_SKY_COLOR);
			this.outdoorFogCol.set(GREY_SKY_COLOR);
			this.envTex = null;
		} else {
			this.envTex = null;
		}
		// near plane .12 (not .05): 2.4x more depth precision, so walkways/walls no longer flicker against each other
		this.camera = new PerspectiveCamera(BASE_FOV, 16 / 9, .12, 860);
		this.camera.rotation.order = "YXZ";
		this.camera2 = new PerspectiveCamera(BASE_FOV, 16 / 9, .12, 860);
		this.camera2.rotation.order = "YXZ";
		this.lights = new LightRig();
		this.field = new LightField(world.level, this.lights);
		this.levelMesh = buildLevelMesh(world.level, this.field);
		this.exterior = GREYBOX_MODE ? new GreyExterior() : new ExteriorWorld(world.level);
		this.props = new PropsView(world.level, this.field);
		this.particles = GREYBOX_MODE ? new GreyParticleView(world.particles) : new ParticleView(world.particles);
		this.decals = GREYBOX_MODE ? new GreyDecalView() : new DecalView(this.field, world.level);
		this.projectiles = new ProjectileView();
		this.propViews = new PropView();
		this.shockwaves = new ShockwaveView();
		this.pickups = new PickupView();
		this.gibs = GREYBOX_MODE ? new GreyGibView(this.field) : new GibView(this.field);
		this.harpoons = [new HarpoonView(), new HarpoonView(), new HarpoonView(), new HarpoonView()];
		this.harpoon = this.harpoons[0];
		this.harpoon2 = this.harpoons[1];
		this.avatars = [new PlayerAvatarView(0), new PlayerAvatarView(1), new PlayerAvatarView(2), new PlayerAvatarView(3)];
		this.deathmatch = false;
		this.viewPlayerIdx = 0;
		this.spectateSlot = 0;
		this.currentSpectateSlot = -1;
		this.skybox = GREYBOX_MODE ? new GreySkybox() : new NightSkybox();
		this.viewmodel = GREYBOX_MODE ? new GreyViewmodel() : new Viewmodel();
		this.viewmodel2 = GREYBOX_MODE ? new GreyViewmodel() : new Viewmodel();
		this.enemyGroup = new Group();
		this.customGroup = new Group();
		this.customGroup.name = "custom_visuals";
		this.customVisuals = /* @__PURE__ */ new Map();
		this.scene.add(
			this.customGroup, this.skybox.mesh, this.lights.group, this.exterior.group, this.levelMesh,
			this.props.group, this.enemyGroup, this.gibs.group,
			this.harpoons[0].group, this.harpoons[1].group, this.harpoons[2].group, this.harpoons[3].group,
			this.avatars[0].root, this.avatars[1].root, this.avatars[2].root, this.avatars[3].root,
			this.viewmodel.root, this.viewmodel2.root,
			this.projectiles.group, this.propViews.group, this.shockwaves.group, this.pickups.group, this.decals.group, this.particles.group
		);
		this.grates = buildCeilingGrates(world.level);
		this.lights.grates = this.grates.grates;
		this.scene.add(this.grates.group);
		this.heaven = GREYBOX_MODE ? null : new HeavenView(world.level);
		if (this.heaven) this.scene.add(this.heaven.group);
		this.forestMist = GREYBOX_MODE ? null : new ForestGroundFog(world.level);
		if (this.forestMist) this.scene.add(this.forestMist.group);
		this.stalactites = new StalactiteView();
		this.scene.add(this.stalactites.group);
		this._applyShadowFlags();
		this._bind();
		this.resize();
		if (!this.isSoftwareGl) this.renderer.compile(this.scene, this.camera);
	}
	setCoop(coop, splitLayout = this.splitLayout, opts = null) {
		this.coop = !!coop;
		this.deathmatch = !!(opts && opts.deathmatch);
		this.splitLayout = splitLayout === "vertical" ? "vertical" : "horizontal";
		this.splitScreen = this.deathmatch ? false : (opts && typeof opts.splitScreen === "boolean" ? opts.splitScreen : true);
		this.viewPlayerIdx = opts && typeof opts.viewPlayerIdx === "number" ? Math.max(0, Math.min(3, opts.viewPlayerIdx)) : 0;
		this.spectateSlot = this.viewPlayerIdx;
		this.currentSpectateSlot = -1;
		this.resize();
	}
	cycleSpectate(dir = 1) {
		const slots = this.world?.activeSlots || [0, 1];
		const living = slots.filter((s) => this.world?.allPlayers?.[s]?.alive);
		if (living.length === 0) return -1;
		const curIdx = living.indexOf(this.spectateSlot);
		const nextIdx = curIdx < 0 ? 0 : (curIdx + dir + living.length) % living.length;
		this.spectateSlot = living[nextIdx];
		return this.spectateSlot;
	}
	setShadowsEnabled(enabled, persist = true) {
		const next = !!enabled;
		const changed = this.shadowsEnabled !== next || this.renderer.shadowMap.enabled !== next;
		this.shadowsEnabled = next;
		this.renderer.shadowMap.enabled = next;
		this.renderer.shadowMap.needsUpdate = next;
		this.lights.setShadowsEnabled(next);
		if (next) this._applyShadowFlags();
		if (this.playerShadow) this.playerShadow.visible = next && SHADOW_EXTRA && this.world.player.health > 0;
		if (changed) {
			const seen = /* @__PURE__ */ new Set();
			const touch = (m) => {
				if (!m || seen.has(m)) return;
				seen.add(m);
				if (m.isMeshStandardMaterial) m.needsUpdate = true;
			};
			this.scene.traverse((o) => {
				if (!o.material) return;
				if (Array.isArray(o.material)) o.material.forEach(touch);
				else touch(o.material);
			});
		}
		return this.shadowsEnabled;
	}
	/**
	 * LOADING SCREEN: make every shader program and texture the current world needs ready on the graphics card,
	 * so nothing has to be built the first time it comes into view (that build is the "stutter").
	 * Shaders are compiled in batches with compileAsync (the browser compiles them in the background where it can,
	 * so the loading bar keeps moving); `onProgress(0..1)` moves the bar.
	 */
	async prewarm(onProgress = () => {}) {
		if (this.isSoftwareGl && this._prewarmedOnce) {
			onProgress(1);
			return;
		}
		const r = this.renderer;
		const cam = this.camera;
		if (SHADOW_EXTRA && this.shadowsEnabled) this._extraShadowSweep(true);
		// things that only appear during play (gore, gibs, thrown props, fireballs...): a hidden sample of each
		const kit = this._warmKit();
		if (kit) this.scene.add(kit);
		const leaves = [];
		this.scene.traverse((o) => {
			if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.layers.test(cam.layers)) leaves.push(o);
		});
		const BATCHES = 14;
		const per = Math.max(1, Math.ceil(leaves.length / BATCHES));
		const steps = Math.ceil(leaves.length / per) + 3;
		let done = 0;
		const tick = () => onProgress(Math.min(1, ++done / steps));
		const yieldFrame = () => new Promise((res) => setTimeout(res, 0));
		r.setRenderTarget(null);
		for (let i = 0; i < leaves.length; i += per) {
			const batch = leaves.slice(i, i + per);
			// a stand-in "scene" holding just this batch (lights come from the real scene)
			const holder = {
				traverse(cb) {
					for (const o of batch) cb(o);
				},
				traverseVisible() {}
			};
			try {
				await r.compileAsync(holder, cam, this.scene);
			} catch (err) {
				console.warn("[bloodkeep] shader warm-up batch failed:", err);
			}
			tick();
			await yieldFrame();
		}
		// first-person viewmodel renders on VM_LAYER inside this.scene so it uses real-time world lights & shadows
		this.viewmodel.root.visible = true;
		try {
			await r.compileAsync(this.viewmodel.root, this.viewmodel.camera, this.scene);
		} catch (err) {} finally {
			this.viewmodel.root.visible = false;
		}
		tick();
		// tower performance mode uses fewer shadow-casting lights: compile that variant here too, so walking
		// into the tower never rebuilds shaders mid-game
		if (this.shadowsEnabled) {
			this.lights.setTowerShadowMode(true);
			try {
				await r.compileAsync(this.scene, cam);
				this.viewmodel.root.visible = true;
				await r.compileAsync(this.viewmodel.root, this.viewmodel.camera, this.scene);
			} catch (err) {
				console.warn("[bloodkeep] tower shader warm-up failed:", err);
			} finally {
				this.viewmodel.root.visible = false;
			}
			this.lights.setTowerShadowMode(false);
			tick();
			await yieldFrame();
		}
		// upload every texture now (otherwise each one is sent to the graphics card the first time it is seen)
		const seen = /* @__PURE__ */ new Set();
		const addTex = (t) => {
			if (t && t.isTexture && !t.isRenderTargetTexture && !seen.has(t)) seen.add(t);
		};
		const scanMat = (m) => {
			for (const k in m) addTex(m[k]);
			if (m.uniforms) for (const k in m.uniforms) addTex(m.uniforms[k]?.value);
			if (m.retroUniforms) for (const k in m.retroUniforms) addTex(m.retroUniforms[k]?.value);
		};
		const scanObj = (o) => {
			if (!o.material) return;
			if (Array.isArray(o.material)) o.material.forEach(scanMat);
			else scanMat(o.material);
		};
		this.scene.traverse(scanObj);
		if (!GREYBOX_MODE) for (const k in getTextures()) addTex(getTextures()[k]);
		let n = 0;
		for (const t of seen) {
			if (t.image || t.isDataTexture) r.initTexture(t);
			if (++n % 24 === 0) await yieldFrame();
		}
		tick();
		// one real frame through the whole chain (shadow maps, weapon, screen tint, glow) builds the last few
		if (!this._fadeQuad) {
			this._fadeScene = new Scene();
			this._fadeCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
			this._fadeQuad = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
			this._fadeScene.add(this._fadeQuad);
		}
		try {
			r.compile(this._fadeScene, this._fadeCam);
			r.clear();
			r.render(this.scene, cam);
			this._renderViewmodel(this.viewmodel, cam);
			this._applyAA();
			if (!GREYBOX_MODE) (this.bloom ||= new BloomPost(r)).render();
		} catch (err) {
			console.warn("[bloodkeep] warm-up frame failed:", err);
		}
		this._clearWarmKit(kit);
		this._prewarmedOnce = true;
		tick();
		onProgress(1);
	}
	/** Hidden samples of everything that is only created during play, so their shaders get built while loading. */
	_warmKit() {
		if (GREYBOX_MODE) return null;
		const kit = new Group();
		kit.name = "warm_kit";
		kit.visible = false;
		const tryAdd = (fn) => {
			try {
				const o = fn();
				if (o) kit.add(o);
			} catch (err) {}
		};
		// gore pieces (stumps, wounds, opened chest, gib chunks)
		for (const name of ["stump", "wound", "ribcage", "chunk0", "chunk1", "chunk2", "chunk3"]) tryAdd(() => buildGoreModel(name));
		// every kind of projectile and shockwave, parked far below the world and removed again after warm-up
		const far = -900;
		this._warmIds = [];
		for (const kind of ["arrow", "bolt", "fireorb", "gob", "crate", "barrel"]) try {
			const id = `warm_${kind}`;
			this.projectiles.add({ id, kind, x: 0, y: far, z: 0, vx: 0, vy: 0, vz: 1 });
			this._warmIds.push(["p", id]);
		} catch (err) {}
		for (const color of ["crimson", "green", "amber"]) try {
			const id = `warm_sw_${color}`;
			this.shockwaves.add({ id, color, x: 0, y: far, z: 0, radius: .1, maxRadius: 3 });
			this._warmIds.push(["s", id]);
		} catch (err) {}
		// Shockwave rings and fireball trails throw their materials away when they end, and the graphics card then
		// forgets that shader too. Hidden copies of those materials stay in the scene for good, so it is kept.
		if (!this._shaderKeepers) {
			this._shaderKeepers = new Group();
			this._shaderKeepers.name = "shader_keepers";
			this._shaderKeepers.visible = false;
			const keepGeo = new PlaneGeometry(.01, .01);
			const seenKey = /* @__PURE__ */ new Set();
			const keep = (o) => {
				if (!o.material || Array.isArray(o.material)) return;
				const m = o.material;
				const key = `${o.isSprite ? "S" : "M"}|${m.type}|${m.transparent}|${m.blending}|${m.side}|${m.depthWrite}|${!!m.map}`;
				if (seenKey.has(key)) return;
				seenKey.add(key);
				const c = m.clone();
				this._shaderKeepers.add(o.isSprite ? new Sprite(c) : new Mesh(keepGeo, c));
			};
			for (const g of [this.projectiles.group, this.shockwaves.group]) g.traverse(keep);
		}
		if (!this._shaderKeepers.parent) this.scene.add(this._shaderKeepers);
		return kit;
	}
	_clearWarmKit(kit) {
		if (kit) this.scene.remove(kit);
		for (const [k, id] of this._warmIds || []) try {
			if (k === "p") this.projectiles.remove(id);
			else this.shockwaves.remove(id);
		} catch (err) {}
		this._warmIds = [];
	}
	/** Which level pieces block light (cast) and which show shadows on them (receive). Always tagged so shadows toggle cleanly at runtime. */
	_applyShadowFlags() {
		const lit = (o) => o.isMesh && o.material && o.material.isMeshStandardMaterial;
		// walls, floors, ceilings, towers, bridges, cage bars: block light and catch shadows
		this.levelMesh.traverse((o) => {
			if (lit(o)) o.castShadow = o.receiveShadow = true;
		});
		// props: catch shadows; whether they block light was chosen per piece (torch/lantern/brazier iron does not)
		this.props.group.traverse((o) => {
			if (lit(o)) o.receiveShadow = true;
		});
		// blood on floors and walls darkens with the surface under it
		this.decals.group.traverse((o) => {
			if (lit(o)) o.receiveShadow = true;
		});
		if (this.propViews) this.propViews.group.traverse((o) => {
			if (lit(o)) o.castShadow = o.receiveShadow = true;
		});
		if (this.stalactites) this.stalactites.group.traverse((o) => {
			if (lit(o)) o.castShadow = o.receiveShadow = true;
		});
		if (this.heaven) this.heaven.group.traverse((o) => {
			if (lit(o) && !o.material.transparent && !o.userData.noCast) o.castShadow = o.receiveShadow = true;
		});
		if (this.enemyGroup) this.enemyGroup.traverse((o) => {
			if (lit(o) && !o.material.transparent) o.castShadow = o.receiveShadow = true;
		});
		if (this.viewmodel?.root) this.viewmodel._prepareTree?.(this.viewmodel.root);
		if (this.viewmodel2?.root) this.viewmodel2._prepareTree?.(this.viewmodel2.root);
		if (SHADOW_EXTRA && this.shadowsEnabled) this._extraShadowSweep(true);
	}
	/** Draw first-person viewmodel in world space on VM_LAYER, reusing the already-rendered world lights & shadow maps. */
	_renderViewmodel(vm, worldCam) {
		if (!vm || !vm.root) return;
		vm.root.position.copy(worldCam.position);
		vm.root.quaternion.copy(worldCam.quaternion);
		vm.camera.position.copy(worldCam.position);
		vm.camera.quaternion.copy(worldCam.quaternion);
		vm.root.visible = true;
		vm.root.updateMatrixWorld(true);
		vm.camera.updateMatrixWorld(true);
		const sm = this.renderer.shadowMap;
		const prevAuto = sm.autoUpdate;
		const prevNeeds = sm.needsUpdate;
		sm.autoUpdate = false;
		sm.needsUpdate = false;
		this.renderer.clearDepth();
		this.renderer.render(this.scene, vm.camera);
		sm.autoUpdate = prevAuto;
		sm.needsUpdate = prevNeeds;
		vm.root.visible = false;
	}
	/** SHADOW_EXTRA build: everything solid in these groups blocks light (temples, God, outer forest, pickups, thrown props, harpoon, stalactites...). */
	_extraShadowSweep(all) {
		const solid = (o) => o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material.transparent && !o.userData.noCast && o.name !== "valley_terrain";
		const groups = [this.pickups?.group, this.propViews?.group, this.projectiles?.group, this.harpoon?.group, this.customGroup, this.gibs?.group, this.stalactites?.group];
		// (the far forest ring / mountains outside the level stay without shadows: far away and very heavy to draw)
		if (all) groups.push(this.heaven?.group);
		for (const g of groups) if (g) g.traverse((o) => {
			if (solid(o)) o.castShadow = o.receiveShadow = true;
		});
		if (all && this.exterior?.group) this.exterior.group.traverse((o) => {
			if (o.name === "valley_terrain") o.receiveShadow = true;
		});
	}
	/** SHADOW_EXTRA build: an invisible stand-in body for the player, so you cast your own shadow from torches and the moon. */
	_updatePlayerShadow(player) {
		if (!this.playerShadow) {
			const m = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
			const g = new Group();
			const part = (geo, x, y, z) => {
				const p = new Mesh(geo, m);
				p.position.set(x, y, z);
				p.castShadow = true;
				p.frustumCulled = false;
				g.add(p);
			};
			part(new BoxGeometry(.5, .66, .26), 0, 1.15, 0); // torso
			part(new SphereGeometry(.14, 8, 6), 0, 1.65, 0); // head
			part(new BoxGeometry(.17, .82, .17), -.13, .41, 0); // legs
			part(new BoxGeometry(.17, .82, .17), .13, .41, 0);
			part(new BoxGeometry(.12, .62, .12), -.33, 1.12, 0); // arms
			part(new BoxGeometry(.12, .62, .12), .33, 1.12, -.12);
			part(new BoxGeometry(.06, .06, .8), .33, 1.25, -.5); // shotgun held forward
			g.scale.setScalar(1.18);
			this.playerShadow = g;
			this.scene.add(g);
		}
		const g = this.playerShadow;
		g.visible = player.health > 0;
		g.position.set(player.x, player.y, player.z);
		g.rotation.y = player.yaw ?? 0;
	}
	toggleShadows() {
		return this.setShadowsEnabled(!this.shadowsEnabled);
	}
	/** Dispose and rebuild everything that is generated from the level layout. */
	_rebuildLevel() {
		const world = this.world;
		for (const g of [this.levelMesh, this.exterior.group, this.props.group, this.decals.group]) {
			this.scene.remove(g);
			g.traverse((o) => {
				if (o.geometry) o.geometry.dispose();
			});
		}
		this.exterior.dispose();
		this.field = new LightField(world.level, this.lights);
		this.levelMesh = buildLevelMesh(world.level, this.field);
		this.exterior = GREYBOX_MODE ? new GreyExterior() : new ExteriorWorld(world.level);
		this.props = new PropsView(world.level, this.field);
		this.decals = GREYBOX_MODE ? new GreyDecalView() : new DecalView(this.field, world.level);
		this.gibs.field = this.field;
		this.scene.add(this.exterior.group, this.levelMesh, this.props.group, this.decals.group);
		// ceiling grates: cool-blue beams + dust; their spotlights join the existing light pool
		if (this.grates) {
			this.scene.remove(this.grates.group);
			this.grates.shafts.dispose();
		}
		this.grates = buildCeilingGrates(world.level);
		this.lights.grates = this.grates.grates;
		this.scene.add(this.grates.group);
		if (this.heaven) {
			this.scene.remove(this.heaven.group);
			this.heaven.dispose();
		}
		this.heaven = new HeavenView(world.level);
		this.scene.add(this.heaven.group);
		if (this.forestMist) {
			this.scene.remove(this.forestMist.group);
			this.forestMist.dispose();
		}
		this.forestMist = new ForestGroundFog(world.level);
		this.scene.add(this.forestMist.group);
		if (!this.stalactites) {
			this.stalactites = new StalactiteView();
			this.scene.add(this.stalactites.group);
		}
		this._applyShadowFlags();
	}
	_syncHeavenRealm(elapsed, camX, camY, camZ, level, isSplitViewport = false) {
		const showRealm = shouldShowHeavenRealm(camX, camY, camZ, level);
		if (this.heaven) {
			this.heaven.update(elapsed, camY, camX, camZ, level, this.levelMesh, this.props);
		} else {
			if (this.levelMesh) {
				for (const ch of this.levelMesh.children) {
					if (/^(floor|wall|ceil)_(cloud|gold)$/.test(ch.name)) ch.visible = showRealm;
				}
			}
			if (this.props?.heavenGroup) this.props.heavenGroup.visible = showRealm;
		}
		const gate = computeHeavenRealmGate(level);
		if (gate) {
			for (const [, view] of this.views) {
				if (view.e.z < gate.gateZ && view.e.y >= gate.heavenY - 8) {
					if (!isSplitViewport) view._preHeavenVis = view.root.visible;
					view.root.visible = showRealm ? (view._preHeavenVis ?? view.root.visible) : false;
				}
			}
			if (this.pickups?.items) {
				for (const entry of this.pickups.items.values()) {
					if (entry.g.position.z < gate.gateZ && entry.g.position.y >= gate.heavenY - 8) {
						if (!isSplitViewport) entry._preHeavenVis = entry.g.visible;
						entry.g.visible = showRealm ? (entry._preHeavenVis ?? entry.g.visible) : false;
					}
				}
			}
		}
	}
	_bind() {
		const bus = this.world.bus;
		const on = (evt, fn) => {
			this.unsubs.push(bus.on(evt, fn));
		};
		on("level:loaded", () => this._rebuildLevel());
		on("lava:burn", ({ x, y, z }) => this.lights.flash(x, y + 1, z, 1, .45, .08, 50, 14, .5));
		on("acid:sizzle", ({ x, y, z }) => this.lights.flash(x, y + .9, z, .22, 1, .16, 42, 13, .4));
		on("cutscene:fire", ({ x, y, z }) => this.lights.flash(x + (Math.random() - .5) * 6, y + 1.5, z + (Math.random() - .5) * 6, 1, .25, .05, 60, 18, .35));
		on("prop:spawn", (p) => this.propViews.add(p));
		on("prop:remove", (id) => this.propViews.remove(id));
		on("crate:smash", (ev) => this.propViews.smash(ev));
		on("world:reset", () => {
			for (const v of this.views.values()) v.dispose();
			this.views.clear();
			this.gibs.clear();
			this.clearCustomVisuals();
			this.projectiles.clear();
			this.propViews.clear();
			this.shockwaves.clear();
			this.pickups.clear();
			this.decals.clear();
			this.props.setUnlocked(false);
			this.props.doorOpen = 0;
			this.shake = 0;
			this.shake2 = 0;
			this.dip = 0;
			this.dip2 = 0;
			this.flashT = 0;
			this.flashT2 = 0;
			this.simElapsed = 0;
		});
		on("enemy:spawn", (enemy) => {
			const view = GREYBOX_MODE ? new GreyEnemyView(enemy, this.field, this.world) : new EnemyView(enemy, this.field, this.world);
			this.views.set(enemy.id, view);
			this.enemyGroup.add(view.root);
		});
		on("enemy:wound", ({ enemy, wound }) => this.views.get(enemy.id)?.addWound(wound));
		on("enemy:wingLost", ({ enemy, side }) => {
			const v = this.views.get(enemy.id);
			if (v && v.severWing) v.severWing(side);
			else if (v && v.wings) v.wings[side === "L" ? 0 : 1].visible = false;
		});
		on("enemy:armorBreak", ({ enemy, part, x, z }) => {
			this.views.get(enemy.id)?.breakArmor(part);
			this._shakeFrom(x, z, .14);
		});
		on("enemy:sever", ({ enemy, part }) => this.views.get(enemy.id)?.severPart(part));
		on("enemy:die", ({ enemy }) => {
			if (!enemy.gibbed && enemy.acidT === undefined && enemy.lavaT === undefined) {
				this.decals.pool(enemy.x, enemy.z, enemy.type === "fiend" || enemy.type === "juggernaut" ? 2.5 : 1.9, enemy.y);
				for (let i = 0; i < 3; i++) this.decals.floor(enemy.x + (Math.random() - .5) * 1.1, enemy.z + (Math.random() - .5) * 1.1, .9 + Math.random() * .7, enemy.y);
			}
		});
		on("enemy:gib", ({ x, y, z, enemy }) => {
			this._shakeFrom(x, z, .5);
			this.decals.pool(x, z, 2.75, enemy ? enemy.y : y - 1.1);
		});
		on("enemy:crash", (e) => this._shakeFrom(e.x, e.z, .35));
		on("enemy:charge", (e) => this._shakeFrom(e.x, e.z, .08));
		on("gib:spawn", (body) => this.gibs.add(body));
		on("gib:remove", (id) => this.gibs.remove(id));
		on("projectile:spawn", (p) => this.projectiles.add(p));
		on("projectile:remove", (id) => this.projectiles.remove(id));
		on("shockwave:spawn", (sw) => {
			this.shockwaves.add(sw);
			if (sw.color === "green") this.lights.flash(sw.x, sw.y + 1, sw.z, .25, 1, .15, 90, 16, .7);
			this._shakeFrom(sw.x, sw.z, .28);
		});
		on("shockwave:remove", (id) => this.shockwaves.remove(id));
		on("pickup:spawn", (item) => this.pickups.add(item));
		on("pickup:take", (item) => {
			this.pickups.take(item.id);
			if (item.kind === "key") this.props.setUnlocked(true);
		});
		on("blood:splat", ({ x, y, z, size }) => this.decals.floor(x, z, size, y));
		on("blood:wallsplat", ({ x, y, z, nx, nz, size }) => this.decals.wall(x, y, z, nx, nz, size));
		on("blood:footprint", ({ x, y, z, yaw, side, alpha }) => this.decals.footprint(x, y, z, yaw, side, alpha));
		on("blood:winggust", ({ x, z, dirX, dirZ, strength }) => {
			this.decals.disturbPoolsNear(x, z, dirX, dirZ, strength);
			this.shake += .035 * strength;
		});
		on("pellet:wall", (hit) => this.decals.hole(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, .16));
		on("exec:hit", ({ kind, last, playerIndex }) => {
			const heavy = kind === "stomp" || kind === "curbstomp" || kind === "point_blank";
			const dipAmt = heavy ? .1 : .04;
			const shakeAmt = heavy ? last ? .9 : .5 : kind === "decap" || kind === "throat_cleave" || last ? .45 : .2;
			if (playerIndex === 1) {
				this.dip2 += dipAmt;
				this.shake2 += shakeAmt;
				if (kind === "point_blank" && last) this.flashT2 = Math.max(this.flashT2, .16);
			} else {
				this.dip += dipAmt;
				this.shake += shakeAmt;
				if (kind === "point_blank" && last) this.flashT = Math.max(this.flashT, .16);
			}
		});
		const addLocalShake = (playerIndex, amt, flash = 0) => {
			if (this.deathmatch) {
				if (playerIndex === this.viewPlayerIdx) {
					this.shake += amt;
					if (flash) this.flashT = Math.max(this.flashT, flash);
				}
				return;
			}
			if (playerIndex === 1) {
				this.shake2 += amt;
				if (flash) this.flashT2 = Math.max(this.flashT2, flash);
			} else {
				this.shake += amt;
				if (flash) this.flashT = Math.max(this.flashT, flash);
			}
		};
		on("weapon:fire", (e) => {
			this.lights.flash(e.x, e.y, e.z, 1, .78, .45, 40, 11, .09);
			addLocalShake(e?.playerIndex ?? 0, .035, .14);
		});
		on("projectile:impact", (e) => {
			if (e.kind === "fireorb") this.lights.flash(e.x, e.y, e.z, 1, .45, .12, 30, 9, .35);
		});
		on("player:ignite", (ev) => {
			if (ev) this.lights.flash(ev.x, ev.y, ev.z, 1, .45, .08, 48, 13, .45);
			addLocalShake(ev?.playerIndex ?? 0, .22);
		});
		on("harpoon:fire", (ev) => {
			addLocalShake(ev?.playerIndex ?? 0, .022);
		});
		on("harpoon:hook", ({ x, z }) => {
			this._shakeFrom(x, z, .16);
		});
		on("harpoon:fling", ({ x, z }) => {
			this._shakeFrom(x, z, .24);
		});
		on("enemy:splat", ({ x, z }) => {
			this._shakeFrom(x, z, .52);
		});
		on("harpoon:wall", ({ x, z }) => {
			this._shakeFrom(x, z, .08);
		});
		on("harpoon:deflect", ({ x, z }) => {
			this._shakeFrom(x, z, .09);
		});
		on("player:hurt", (ev) => {
			const add = Math.min(.5, (ev?.dmg || 0) * .012);
			addLocalShake(ev?.playerIndex ?? 0, add);
		});
		on("player:sever", (ev) => {
			if (ev && typeof ev.x === "number") this.lights.flash(ev.x, ev.y || 1, ev.z || 0, 1, .12, .08, 36, 10, .24);
			addLocalShake(ev?.playerIndex ?? 0, .42);
		});
		on("player:pitfall", (ev) => {
			addLocalShake(ev?.playerIndex ?? 0, .35);
		});
		on("player:land", (ev) => {
			const add = ev?.heavyFlightLand
				? Math.min(.28, .12 + (ev.intensity || .6) * .16)
				: Math.min(.12, (ev?.speed || 0) * .008);
			addLocalShake(ev?.playerIndex ?? 0, add);
		});
	}
	/** Remove every visual that was created through createEntityVisual(). */
	clearCustomVisuals() {
		for (const entry of this.customVisuals.values()) {
			entry.mesh.removeFromParent();
			entry.mesh.traverse((o) => {
				if (o.geometry) o.geometry.dispose();
				if (o.material) o.material.dispose();
			});
		}
		this.customVisuals.clear();
	}
	_shakeFrom(x, z, amp) {
		const p = this.world.player;
		const dist = Math.hypot(p.x - x, p.z - z);
		this.shake += amp * Math.max(0, 1 - dist / 22);
		if (this.coop && this.world.player2) {
			const p2 = this.world.player2;
			const dist2 = Math.hypot(p2.x - x, p2.z - z);
			this.shake2 += amp * Math.max(0, 1 - dist2 / 22);
		}
	}
	/** Switch the PS1 look on/off. Only changes drawing: resolution, texture filtering, wobble, colour steps, fog. */
	setPs1(on, redraw = true) {
		this.ps1On = !!on;
		SHARED_UNIFORMS.uLevels.value = ps1Levels(this.ps1On);
		SHARED_UNIFORMS.uWobbleGrid.value = ps1WobbleGrid(this.ps1On);
		this.renderHeight = this._chosenHeight();
		this.canvas.style.imageRendering = this.ps1On ? "pixelated" : "";
		this.ps1FogCol.set(PS1_SETTINGS.FogColor);
		if (!GREYBOX_MODE) {
			// no texture mip-blending in PS1 mode: crisp, shimmery pixels like the real thing
			for (const t of Object.values(getTextures()).flat()) {
				if (t && t.isTexture && t.magFilter === NearestFilter) {
					t.minFilter = this.ps1On ? NearestFilter : NearestMipmapLinearFilter;
					t.needsUpdate = true;
				}
			}
		}
		if (redraw) this.resize();
	}
	/** Brightness from Settings (1 = normal, default .7, .5 - 2). */
	setBrightness(v) {
		this.brightness = Math.max(.5, Math.min(2, v || 1));
	}
	/** Anti-aliasing from Settings (FXAA, default off; mobile forces it off). */
	setAntialias(on) {
		this.antialias = !!on && !IS_MOBILE;
		if (this.antialias) this.fxaa ||= new FxaaPost(this.renderer);
		return this.antialias;
	}
	_applyAA() {
		if (this.antialias) (this.fxaa ||= new FxaaPost(this.renderer)).render();
	}
	/** Internal resolution from Settings: "auto" (240 rows with the PS1 look, else the default), a fixed row count, or "native". */
	setRenderRes(choice, h) {
		this.resChoice = choice;
		this.resFixedH = h || 0;
		this.renderHeight = this._chosenHeight();
		this.resize();
	}
	_chosenHeight() {
		if (this.resChoice === "native") return Infinity;
		if (this.resFixedH) return this.resFixedH;
		// PS1 look: about 480x270 (crunchy pixels that still show the light shafts clearly)
		return this.ps1On ? Math.max(60, Math.round(270 / Math.max(.25, PS1_SETTINGS.PixelSize))) : this.baseRenderHeight;
	}
	resize() {
		const w = this.canvas.clientWidth || window.innerWidth;
		const h = this.canvas.clientHeight || window.innerHeight;
		if (w <= 0 || h <= 0) return;
		// never draw more rows than the screen really has (its CSS height x device pixel ratio);
		// mobile is capped so a 3x phone screen does not render at full native resolution
		const dpr = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? MOBILE_MAX_PIXEL_RATIO : Infinity);
		const targetH = Math.max(1, Math.min(this.renderHeight, Math.round(h * dpr)));
		const aspect = w / h;
		const targetW = Math.max(1, Math.round(targetH * aspect));
		this.renderer.setSize(targetW, targetH, false);
		this.pxW = targetW;
		this.pxH = targetH;
		let vpW = targetW;
		let vpH = targetH;
		if (this.coop && this.splitScreen !== false) {
			if (this.splitLayout === "vertical") vpW = Math.max(1, Math.floor(targetW / 2));
			else vpH = Math.max(1, Math.floor(targetH / 2));
		}
		const vpAspect = vpW / vpH;
		this.camera.aspect = vpAspect;
		this.camera.updateProjectionMatrix();
		this.viewmodel.resize(vpAspect);
		this.camera2.aspect = vpAspect;
		this.camera2.updateProjectionMatrix();
		this.viewmodel2.resize(vpAspect);
		this.particles.setScale(vpH / (2 * Math.tan(this.camera.fov * Math.PI / 360)));
	}
	_applyFogFor(player, blendKey, dt) {
		const world = this.world;
		const outTarget = (world.level.isSkyOpenAt ? world.level.isSkyOpenAt(player.x, player.z, player.y) : world.level.isOutdoorAt(player.x, player.z)) ? 1 : 0;
		this[blendKey] += (outTarget - this[blendKey]) * Math.min(1, dt * 3.5);
		const fb = this[blendKey];
		const fog = this.scene.fog;
		fog.color.copy(this.indoorFogCol).lerp(this.outdoorFogCol, fb);
		fog.density = (.036 * (1 - fb) + .0044 * fb) * (GREYBOX_MODE ? .3 : 1);
		if (world.level.index === 2 && !GREYBOX_MODE) {
			fog.color.copy(this.forestFogCol);
			fog.density = .017;
		}
		if (this.ps1On) {
			fog.color.copy(this.ps1FogCol);
			fog.density = 1.6 / Math.max(5, PS1_SETTINGS.FogDistance);
		}
		if (world.level.inTowerArea(player.x, player.z) && !GREYBOX_MODE) fog.density = Math.min(fog.density, .0085);
		fog.density *= FOG_AMOUNT;
		if (this.dayBlend > .01 && !GREYBOX_MODE) {
			fog.color.setRGB(.86, .9, .97);
			fog.density = Math.max(fog.density, .0055 * this.dayBlend);
		}
	}
	_renderViewportOverlay(cam) {
		const world = this.world;
		const cs = world.cutscene;
		const bp = world.level.bloodPoolAt && world.level.bloodPoolAt(cam.position.x, cam.position.z);
		const ap = world.level.acidPoolAt && world.level.acidPoolAt(cam.position.x, cam.position.z);
		const camInPit = world.level.isPitAt(cam.position.x, cam.position.z);
		const underBlood = !!bp && camInPit && cam.position.y < bp.y + .02;
		const underAcid = !!ap && camInPit && cam.position.y < ap.y + .02;
		if (cs || underBlood || underAcid || this._fadeQuad && this._fadeQuad.material.opacity > 0) {
			if (!this._fadeQuad) {
				this._fadeScene = new Scene();
				this._fadeCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
				this._fadeQuad = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
				this._fadeScene.add(this._fadeQuad);
			}
			const red = cs ? cs.red : 0, fade = cs ? cs.fade : 0;
			if (underAcid && !cs) {
				this._fadeQuad.material.color.setRGB(.05, .36, .04);
				this._fadeQuad.material.opacity = .84;
			} else if (underBlood && !cs) {
				this._fadeQuad.material.color.setRGB(.22, .005, .005);
				this._fadeQuad.material.opacity = .9;
			} else {
				this._fadeQuad.material.color.setRGB(.55 * (1 - fade), .02 * (1 - fade), 0);
				this._fadeQuad.material.opacity = Math.min(1, Math.max(fade, red * .55));
			}
			this.renderer.render(this._fadeScene, this._fadeCam);
		}
	}
	render(dt, elapsed, lookYaw = 0, lookPitch = 0, titleTour = false, lookYaw2 = 0, lookPitch2 = 0) {
		const world = this.world;
		const player = world.player;
		const cam = this.camera;
		SHARED_UNIFORMS.uTime.value = elapsed;
		if (titleTour) {
			this.renderer.setScissorTest(false);
			this.renderer.setViewport(0, 0, this.pxW, this.pxH);
			const fullAspect = this.pxW / Math.max(1, this.pxH);
			if (Math.abs(cam.aspect - fullAspect) > .01) {
				cam.aspect = fullAspect;
				cam.updateProjectionMatrix();
			}
			for (const av of this.avatars) av.root.visible = false;
			for (const hp of this.harpoons) hp.group.visible = false;
			const sway = Math.sin(elapsed * .19);
			const drift = Math.sin(elapsed * .13);
			// the castle (level 1) sits at its own offset inside the connected world
			const o = world.level.subs ? world.level.subs[1].offset : { dx: 0, dz: 0 };
			const cx = (38 + o.dx) * world.level.cell + sway * 14;
			const cz = (59 + o.dz) * world.level.cell + drift * 7.5;
			const cy0 = 11.2 + Math.sin(elapsed * .28) * 1.4;
			const roof = world.level.ceilAt(cx, cz) - 1.4;
			const want = Math.min(cy0, roof);
			this.tourCy = this.tourCy == null || Math.abs(this.tourCy - want) > 6 ? want : this.tourCy + (want - this.tourCy) * Math.min(1, dt * 2.5);
			const cy = Math.min(this.tourCy, roof);
			cam.position.set(cx, cy, cz);
			this.tourLookTarget.set((36 + o.dx) * world.level.cell - sway * 6, 9.8 - (cy0 - cy) * .9, (22 + o.dz) * world.level.cell);
			cam.lookAt(this.tourLookTarget);
			this.skybox.follow(cx, cy, cz);
			const fog = this.scene.fog;
			fog.color.copy(this.outdoorFogCol);
			fog.density = .0044 * FOG_AMOUNT;
			this.renderer.toneMappingExposure = 1.45 * BASE_BRIGHTNESS * this.brightness;
			if (Math.abs(cam.fov - BASE_FOV) > .05) {
				cam.fov = BASE_FOV;
				cam.updateProjectionMatrix();
			}
			this.lights.update(elapsed, dt, { x: cx, z: cz, eyeY: cy }, world.level, world.projectiles.list);
			this.props.update(elapsed, cx, cz, 95);
			for (const [id, view] of this.views) {
				view.update(elapsed, dt);
				if (view.e.removed) {
					view.dispose();
					this.views.delete(id);
				}
			}
			this.pickups.update(elapsed);
			this._syncHeavenRealm(elapsed, cx, cy, cz, world.level, false);
			this.renderer.clear();
			this.renderer.render(this.scene, cam);
			this._applyAA();
			return;
		}
		const simDt = dt * world.timeScale;
		this.simElapsed += simDt;
		SHARED_UNIFORMS.uTime.value = this.simElapsed;
		const isDm = !!(this.deathmatch || world.deathmatch);
		const isCoop = !isDm && !!(this.coop && world.coop && world.player2);
		const isSplit = isCoop && this.splitScreen !== false;
		const localIdx = isDm ? (world.localSlot ?? this.viewPlayerIdx ?? 0) : (isCoop && !isSplit && this.viewPlayerIdx === 1 ? 1 : 0);
		let dmViewIdx = localIdx;
		let isSpectating = false;
		if (isDm) {
			const myPl = world.allPlayers?.[localIdx];
			if (myPl && !myPl.alive && world.state === "playing") {
				const slots = world.activeSlots || [0, 1];
				const living = slots.filter((s) => world.allPlayers?.[s]?.alive);
				if (living.length > 0) {
					if (!living.includes(this.spectateSlot)) this.spectateSlot = living[0];
					dmViewIdx = this.spectateSlot;
					isSpectating = true;
				}
			}
		}
		this.currentSpectateSlot = isSpectating ? dmViewIdx : -1;
		world.spectateSlot = this.currentSpectateSlot;
		const dayT = world.levelIndex === 4 ? 1 : 0;
		this.dayBlend = (this.dayBlend ?? 0) + (dayT - (this.dayBlend ?? 0)) * Math.min(1, dt * 1.5);
		this.skybox.uniforms && (this.skybox.uniforms.uDay.value = this.dayBlend);
		this.lights.day = this.dayBlend;
		const hellLift = world.levelIndex === 5 ? 1.55 : 1;
		const dmSlowFor = (pl) => {
			if (!pl || !pl.alive) return 0;
			const extScale = world.getLocalTimeScale ? world.getLocalTimeScale(pl.x, pl.z, pl.id) : 1;
			const extStr = Math.max(0, Math.min(1, (1 - extScale) / .72));
			return Math.max(pl.slowMoStrength || 0, extStr);
		};
		const localSlow = isDm ? dmSlowFor(world.allPlayers?.[dmViewIdx] || player) : (isCoop ? (world.allPlayers?.[localIdx]?.slowMoStrength || 0) : world.slowMoStrength);
		this.renderer.toneMappingExposure = ((world.level.index === 2 ? 1.75 : world.level.index === 1 || world.level.index === 3 ? 1.3 : 1.45) * BASE_BRIGHTNESS * hellLift * (1 - .5 * (this.dayBlend || 0)) + localSlow * .08) * this.brightness;
		const poseCam = (targetCam, pl, shakeKey, dipKey) => {
			this[shakeKey] = Math.max(0, this[shakeKey] - simDt * 1.6);
			if (world.cutscene) this[shakeKey] = Math.max(this[shakeKey], world.cutscene.shake);
			const s = Math.min(.6, this[shakeKey]);
			const sx = (Math.random() - .5) * s * .05;
			const sy = (Math.random() - .5) * s * .05;
			const bobY = Math.abs(Math.sin(pl.bobPhase)) * .05 * pl.bobAmp;
			const execPush = pl.execPush || 0;
			targetCam.position.set(pl.x + sx - Math.sin(pl.yaw) * Math.cos(pl.pitch) * execPush, pl.eyeY + bobY + sy + Math.sin(pl.pitch) * execPush, pl.z + sz0(pl, execPush));
			const deadDrop = pl.alive ? 0 : Math.min(1, pl.deathT * 1.5);
			this[dipKey] *= Math.max(0, 1 - 7 * simDt);
			targetCam.rotation.order = "YXZ";
			targetCam.rotation.set(pl.pitch + pl.kickPitch - this[dipKey] - deadDrop * .25 + (Math.random() - .5) * s * .02, pl.yaw, pl.kickRoll + (pl.execRoll || 0) + (pl.limpRoll || 0) + Math.sin(pl.bobPhase) * .004 * pl.bobAmp + deadDrop * .55 + (Math.random() - .5) * s * .02);
			const plSlow = isDm ? dmSlowFor(pl) : (isCoop ? (pl.slowMoStrength || 0) : world.slowMoStrength);
			const targetFov = BASE_FOV - plSlow * 6.5;
			if (Math.abs(targetCam.fov - targetFov) > .05) {
				targetCam.fov += (targetFov - targetCam.fov) * Math.min(1, dt * 16);
				targetCam.updateProjectionMatrix();
				const vpH = isSplit && this.splitLayout === "horizontal" ? Math.max(1, Math.floor(this.pxH / 2)) : this.pxH;
				this.particles.setScale(vpH / (2 * Math.tan(targetCam.fov * Math.PI / 360)));
			}
		};
		if (isDm) {
			poseCam(cam, world.allPlayers[dmViewIdx] || player, "shake", "dip");
		} else {
			poseCam(cam, player, "shake", "dip");
			if (isCoop) poseCam(this.camera2, world.player2, "shake2", "dip2");
		}
		// Smooth, wall-collision-safe 3rd-person cinematic camera for all 10 redone assassinations (boot stomps stay 1st-person)
		const applyThirdPersonExecCam = (targetCam, targetPl, tpExec, shakeVal, refKey, sideKey) => {
			if (!tpExec || !tpExec.enemy || !targetPl) {
				this[refKey] = null;
				return false;
			}
			const p = Math.min(1, tpExec.t / Math.max(.01, tpExec.dur));
			const sm = (a, b, x) => {
				const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-5, b - a)));
				return u * u * (3 - 2 * u);
			};
			const tpBlend = sm(0, .13, p) * (1 - sm(.88, 1, p));
			const e = tpExec.enemy;
			const kind = tpExec.kind;
			const fwdX = -Math.sin(targetPl.yaw);
			const fwdZ = -Math.cos(targetPl.yaw);
			const rightX = Math.cos(targetPl.yaw);
			const rightZ = -Math.sin(targetPl.yaw);
			const midX = targetPl.x * .46 + e.x * .54;
			const midZ = targetPl.z * .46 + e.z * .54;
			const baseY = Math.min(targetPl.y, e.y);
			// Choose left or right camera side once per execution based on wall clearance (prefer player's right/sword side)
			if (this[refKey] !== tpExec) {
				this[refKey] = tpExec;
				const probeY = baseY + 1.25;
				const hitR = world.physics.raycast(midX, probeY, midZ, rightX, 0, rightZ, 3.4);
				const hitL = world.physics.raycast(midX, probeY, midZ, -rightX, 0, -rightZ, 3.4);
				const clearR = hitR ? hitR.t : 3.4;
				const clearL = hitL ? hitL.t : 3.4;
				this[sideKey] = clearR >= clearL - .35 ? 1 : -1;
			}
			const side = this[sideKey] || 1;
			// Per-finisher dramatic orbit angle, distance, focal height, and elevation
			let ang = 1.42 - .34 * p;
			let dist = 2.55 - .25 * p;
			let focusY = baseY + 1.15;
			let camH = .18;
			if (kind === "stab") {
				ang = 1.46 - .48 * sm(.2, .65, p);
				dist = 2.58 - .36 * sm(.22, .62, p);
				focusY = baseY + 1.12;
				camH = .16;
			} else if (kind === "decap") {
				ang = 1.22 + .46 * sm(.25, .75, p);
				dist = 2.48 - .22 * sm(.35, .6, p);
				focusY = baseY + 1.38;
				camH = .2;
			} else if (kind === "spine_rip") {
				ang = 1.88 - .46 * sm(.2, .75, p);
				dist = 2.68 - .28 * sm(.25, .72, p);
				focusY = baseY + 1.15;
				camH = -.1 + .38 * sm(.3, .72, p);
			} else if (kind === "throat_cleave") {
				ang = 1.34 + .44 * sm(.2, .7, p);
				dist = 2.45 - .28 * sm(.3, .62, p);
				focusY = baseY + 1.3;
				camH = .12;
			} else if (kind === "gut_impale") {
				ang = 1.54 - .24 * sm(.2, .82, p);
				dist = 2.66 - .18 * sm(.2, .65, p);
				focusY = baseY + 1.06;
				camH = .08;
			} else if (kind === "point_blank") {
				ang = 1.32 + .34 * sm(.55, .8, p);
				dist = 2.38 + .32 * sm(.58, .78, p);
				focusY = baseY + 1.18;
				camH = .06;
			} else if (kind === "g_heart") {
				ang = 1.36 + .52 * sm(.25, .88, p);
				dist = 3.55 + .55 * sm(.68, .92, p);
				focusY = baseY + 1.52 + .3 * sm(.68, .86, p);
				camH = -.08 + .4 * sm(.65, .9, p);
			} else if (kind === "g_helm") {
				const leap = sm(.44, .64, p) * (1 - sm(.68, .82, p));
				ang = 1.3 + .38 * p;
				dist = 3.75 - .3 * sm(.55, .8, p);
				focusY = baseY + 1.55 + leap * .72;
				camH = .25 + leap * .48;
			} else if (kind === "g_jaw") {
				ang = 1.32 + .42 * p;
				dist = 3.38 - .25 * sm(.25, .78, p);
				focusY = baseY + 1.5;
				camH = -.2 + .35 * sm(.55, .82, p);
			} else if (kind === "g_devil") {
				ang = 1.18 + .78 * p;
				dist = 4.55 - .4 * sm(.55, .85, p);
				focusY = baseY + 2.12 + .35 * sm(.6, .76, p);
				camH = .52 + .35 * sm(.6, .76, p);
			}
			const dirX = Math.sin(ang) * side * rightX + Math.cos(ang) * fwdX;
			const dirZ = Math.sin(ang) * side * rightZ + Math.cos(ang) * fwdZ;
			const desiredY = focusY + camH;
			let vx = dirX * dist;
			let vy = desiredY - focusY;
			let vz = dirZ * dist;
			const fullLen = Math.hypot(vx, vy, vz);
			if (fullLen > .001) {
				const hit = world.physics.raycast(midX, focusY, midZ, vx / fullLen, vy / fullLen, vz / fullLen, fullLen + .38);
				if (hit && hit.t < fullLen + .34) {
					const safe = Math.max(1.05, hit.t - .36);
					const k = safe / fullLen;
					vx *= k;
					vy *= k;
					vz *= k;
				}
			}
			let cx = midX + vx;
			let cz = midZ + vz;
			const ceilHere = world.level.ceilAtForY(cx, cz, baseY);
			let cy = Math.max(baseY + .35, Math.min(ceilHere - .28, focusY + vy));
			// Apply subtle impact shake onto 3rd-person camera
			const sh = Math.min(.6, shakeVal);
			if (sh > .001) {
				cx += (Math.random() - .5) * sh * .08;
				cy += (Math.random() - .5) * sh * .08;
				cz += (Math.random() - .5) * sh * .08;
			}
			this._exPos1 ||= new Vector3();
			this._exPos2 ||= new Vector3();
			this._exLook ||= new Vector3();
			this._exUp ||= new Vector3(0, 1, 0);
			this._exMat ||= new Matrix4();
			this._exQ1 ||= new Quaternion();
			this._exQ2 ||= new Quaternion();
			this._exPos1.copy(targetCam.position);
			this._exQ1.copy(targetCam.quaternion);
			this._exPos2.set(cx, cy, cz);
			this._exLook.set(midX, focusY, midZ);
			this._exMat.lookAt(this._exPos2, this._exLook, this._exUp);
			this._exQ2.setFromRotationMatrix(this._exMat);
			targetCam.position.lerpVectors(this._exPos1, this._exPos2, tpBlend);
			targetCam.quaternion.slerpQuaternions(this._exQ1, this._exQ2, tpBlend);
			return tpBlend > .16;
		};
		const tpExec = !isDm && world.exec?.active?.isThirdPerson ? world.exec.active : null;
		const tpExec2 = !isDm && isCoop && world.exec2?.active?.isThirdPerson ? world.exec2.active : null;
		const showP1ThirdPerson = applyThirdPersonExecCam(cam, player, tpExec, this.shake, "_execCamRef", "_execCamSide");
		const showP2ThirdPerson = isCoop ? applyThirdPersonExecCam(this.camera2, world.player2, tpExec2, this.shake2, "_execCamRef2", "_execCamSide2") : false;
		this.flashT = Math.max(0, this.flashT - simDt);
		this.flashT2 = Math.max(0, this.flashT2 - simDt);
		const flashStrength = this.flashT / .14 * 3.4;
		// Flickering warm firelight whenever a player is burning from lava
		for (const pl of world.players) {
			if (pl.alive && pl.burnT > 0 && Math.random() < dt * 14) {
				this.lights.flash(pl.x, pl.y + 1.15, pl.z, 1, .42, .06, 26, 9, .14);
			}
		}
		this.lightT -= dt;
		const dmViewPl = isDm ? (world.allPlayers?.[dmViewIdx] || player) : player;
		if (this.lightT <= 0) {
			this.lightT = .12;
			this.field.sample(dmViewPl.x, dmViewPl.y + 1.4, dmViewPl.z, 0, 0, 0, this.playerLight);
			if (isCoop) this.field.sample(world.player2.x, world.player2.y + 1.4, world.player2.z, 0, 0, 0, this.playerLight2);
		}
		const addBurnLight = (base, pl) => {
			if (!pl || !pl.alive || pl.burnT <= 0) return base;
			const f = (.65 + .35 * Math.sin(this.simElapsed * 28 + pl.id)) * Math.min(1, pl.burnT / 1.2);
			return [base[0] + f * .85, base[1] + f * .32, base[2] + f * .05];
		};
		const p1Light = addBurnLight(this.playerLight, dmViewPl);
		const p2Light = isCoop ? addBurnLight(this.playerLight2, world.player2) : this.playerLight2;
		this.particles.setLight(p1Light[0] + flashStrength * .38, p1Light[1] + flashStrength * .26, p1Light[2] + flashStrength * .14);
		this.decals.update(simDt);
		const p2 = world.player2;
		const p1Sky = world.level.isSkyOpenAt ? world.level.isSkyOpenAt(dmViewPl.x, dmViewPl.z, dmViewPl.y) : world.level.isOutdoorAt(dmViewPl.x, dmViewPl.z);
		const p2Sky = isCoop && (world.level.isSkyOpenAt ? world.level.isSkyOpenAt(p2.x, p2.z, p2.y) : world.level.isOutdoorAt(p2.x, p2.z));
		const cullRange = p1Sky || world.level.inTowerArea(dmViewPl.x, dmViewPl.z) || (isCoop && (p2Sky || world.level.inTowerArea(p2.x, p2.z))) ? 130 : 72;
		this.props.update(this.simElapsed, dmViewPl.x, dmViewPl.z, isSplit ? 220 : cullRange);
		if (world.state === "won") this.props.open(simDt);
		for (const [id, view] of this.views) {
			if (view.e.removed) {
				view.dispose();
				this.views.delete(id);
				continue;
			}
			let dist = Math.hypot(view.e.x - dmViewPl.x, view.e.z - dmViewPl.z);
			if (isCoop) dist = Math.min(dist, Math.hypot(view.e.x - p2.x, view.e.z - p2.z));
			const visible = dist < cullRange;
			view.root.visible = visible;
			if (visible) view.update(this.simElapsed, simDt);
		}
		this.gibs.update(world.gibs.bodies);
		const dmAvatarVisible = [false, false, false, false];
		if (isDm) {
			const activeSlots = world.activeSlots || [0];
			for (let s = 0; s < 4; s++) {
				const isActive = activeSlots.includes(s);
				if (!isActive) {
					this.harpoons[s].group.visible = false;
					this.avatars[s].root.visible = false;
					continue;
				}
				const pl = world.allPlayers[s];
				const hp = world.allHarpoons[s];
				const dist = Math.hypot(pl.x - dmViewPl.x, pl.z - dmViewPl.z);
				if (hp && (hp.phase !== "idle" || hp.carry || hp.thrown || hp.reelProp) && dist < cullRange) {
					this.harpoons[s].update(hp, pl, this.field);
				} else {
					this.harpoons[s].group.visible = false;
				}
				const showAvatar = (s !== dmViewIdx || !dmViewPl.alive) && dist < cullRange;
				dmAvatarVisible[s] = showAvatar;
				this.avatars[s].root.visible = showAvatar;
				if (showAvatar) {
					this.avatars[s].setDetailLod(dist);
					this.avatars[s].update(pl, world.allSwords[s], this.simElapsed, false, world.allWeapons[s]);
				}
			}
			this.viewmodel.setLight(p1Light);
			const dmLookYaw = localIdx > 0 ? lookYaw2 : lookYaw;
			const dmLookPitch = localIdx > 0 ? lookPitch2 : lookPitch;
			this.viewmodel.update(
				simDt,
				world.allWeapons[dmViewIdx],
				dmViewPl,
				this.simElapsed,
				isSpectating ? 0 : dmLookYaw,
				isSpectating ? 0 : dmLookPitch,
				{ active: null },
				world.allHarpoons[dmViewIdx],
				world.allSwords[dmViewIdx]
			);
		} else {
			this.harpoons[0].update(world.harpoon, player, this.field);
			if (isCoop) this.harpoons[1].update(world.harpoon2, p2, this.field);
			else this.harpoons[1].group.visible = false;
			this.harpoons[2].group.visible = false;
			this.harpoons[3].group.visible = false;
			this.avatars[2].root.visible = false;
			this.avatars[3].root.visible = false;
			this.viewmodel.setLight(p1Light);
			this.viewmodel.update(simDt, world.weapon, player, this.simElapsed, lookYaw, lookPitch, world.exec, world.harpoon, world.sword);
			if (tpExec) {
				this.avatars[0].updateExec(player, tpExec, this.simElapsed);
			} else if (isCoop) {
				this.avatars[0].update(player, world.sword, this.simElapsed, !!world.exec?.active, world.weapon);
			}
			if (isCoop) {
				this.viewmodel2.setLight(p2Light);
				this.viewmodel2.update(simDt, world.weapon2, p2, this.simElapsed, lookYaw2, lookPitch2, world.exec2, world.harpoon2, world.sword2);
				if (tpExec2) {
					this.avatars[1].updateExec(p2, tpExec2, this.simElapsed);
				} else {
					this.avatars[1].update(p2, world.sword2, this.simElapsed, !!world.exec2?.active, world.weapon2);
				}
			} else {
				this.avatars[0].root.visible = showP1ThirdPerson;
				this.avatars[1].root.visible = false;
			}
		}
		this.projectiles.update(world.projectiles.list);
		this.shockwaves.update(world.projectiles.shockwaves);
		this._updateSlowMoBubbles(world, isCoop || isDm);
		this.pickups.update(this.simElapsed, dmViewPl.x, dmViewPl.z, isSplit ? 220 : cullRange);
		this.particles.update();
		this.propViews.update(world.props.list, simDt, world.level);
		const primaryCam = isDm ? cam : (localIdx === 1 ? this.camera2 : cam);
		const primaryVm = isDm ? this.viewmodel : (localIdx === 1 ? this.viewmodel2 : this.viewmodel);
		const primaryPl = isDm ? dmViewPl : (localIdx === 1 ? p2 : player);
		const primaryFogKey = !isDm && localIdx === 1 ? "fogBlend2" : "fogBlend";
		this._syncHeavenRealm(this.simElapsed, primaryCam.position.x, primaryCam.position.y, primaryCam.position.z, world.level, false);
		// inside a fog veil the whole view whites out (strongest in the middle of the passage)
		{
			let white = 0;
			const c = primaryCam.position;
			for (const v of world.level.fogVeils || []) {
				if (c.x < v.x0 - .3 || c.x > v.x1 + .3 || c.y < v.y0 - .5 || c.y > v.y1 + .5) continue;
				const into = Math.min(c.z - (v.z0 - .4), (v.z1 + .6) - c.z);
				if (into > 0) white = Math.max(white, Math.min(1, into / 1.6));
			}
			if (!this.veilOverlay && this.canvas.parentElement) {
				const d = document.createElement("div");
				d.style.cssText = "position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,#ffffff 0%,#f4f8ff 60%,#e6eefa 100%);opacity:0";
				this.canvas.parentElement.appendChild(d);
				this.veilOverlay = d;
			}
			if (this.veilOverlay) {
				const o = white.toFixed(3);
				if (this.veilOverlay.style.opacity !== o) this.veilOverlay.style.opacity = o;
			}
		}
		this.stalactites?.update(world, this.simElapsed);
		if (!isSplit) {
			const fullAspect = this.pxW / Math.max(1, this.pxH);
			if (Math.abs(primaryCam.aspect - fullAspect) > .01) {
				primaryCam.aspect = fullAspect;
				primaryCam.updateProjectionMatrix();
				primaryVm.resize(fullAspect);
			}
			this.renderer.setScissorTest(false);
			this.renderer.setViewport(0, 0, this.pxW, this.pxH);
			this.skybox.follow(primaryCam.position.x, primaryCam.position.y, primaryCam.position.z);
			this._applyFogFor(primaryPl, primaryFogKey, dt);
			this.lights.update(this.simElapsed, simDt, primaryPl, world.level, world.projectiles.list);
			if (SHADOW_EXTRA && this.shadowsEnabled) {
				this._updatePlayerShadow(primaryPl);
				this._shadowSweepT = (this._shadowSweepT ?? 0) - dt;
				if (this._shadowSweepT <= 0) {
					this._shadowSweepT = .4;
					this._extraShadowSweep(false);
				}
			}
			let hideVm = false;
			if (isDm) {
				for (let s = 0; s < 4; s++) {
					this.avatars[s].root.visible = dmAvatarVisible[s];
				}
				hideVm = !dmViewPl.alive;
			} else {
				hideVm = (localIdx === 0 && showP1ThirdPerson) || (localIdx === 1 && showP2ThirdPerson);
				this.avatars[0].root.visible = (isCoop && localIdx === 1 && player.alive) || (localIdx === 0 && showP1ThirdPerson);
				this.avatars[1].root.visible = (isCoop && localIdx === 0 && p2.alive) || (localIdx === 1 && showP2ThirdPerson);
			}
			this.renderer.clear();
			this.renderer.render(this.scene, primaryCam);
			if (!hideVm) this._renderViewmodel(primaryVm, primaryCam);
			this._renderViewportOverlay(primaryCam);
		} else {
			const W = this.pxW;
			const H = this.pxH;
			const halfW = Math.floor(W / 2);
			const halfH = Math.floor(H / 2);
			const viewports = this.splitLayout === "vertical"
				? [
					{ x: 0, y: 0, w: halfW, h: H, cam: this.camera, vm: this.viewmodel, pl: player, fogKey: "fogBlend" },
					{ x: halfW, y: 0, w: W - halfW, h: H, cam: this.camera2, vm: this.viewmodel2, pl: p2, fogKey: "fogBlend2" }
				]
				: [
					{ x: 0, y: halfH, w: W, h: H - halfH, cam: this.camera, vm: this.viewmodel, pl: player, fogKey: "fogBlend" },
					{ x: 0, y: 0, w: W, h: halfH, cam: this.camera2, vm: this.viewmodel2, pl: p2, fogKey: "fogBlend2" }
				];
			this.renderer.setScissorTest(false);
			this.renderer.setViewport(0, 0, W, H);
			this.renderer.clear();
			this.renderer.setScissorTest(true);
			for (let vpIdx = 0; vpIdx < 2; vpIdx++) {
				const vp = viewports[vpIdx];
				const vpAspect = vp.w / Math.max(1, vp.h);
				if (Math.abs(vp.cam.aspect - vpAspect) > .01) {
					vp.cam.aspect = vpAspect;
					vp.cam.updateProjectionMatrix();
					vp.vm.resize(vpAspect);
				}
				const hideVm = (vpIdx === 0 && showP1ThirdPerson) || (vpIdx === 1 && showP2ThirdPerson);
				this.avatars[0].root.visible = (vpIdx === 1 && player.alive) || (vpIdx === 0 && showP1ThirdPerson);
				this.avatars[1].root.visible = (vpIdx === 0 && p2.alive) || (vpIdx === 1 && showP2ThirdPerson);
				this.skybox.follow(vp.cam.position.x, vp.cam.position.y, vp.cam.position.z);
				this._syncHeavenRealm(this.simElapsed, vp.cam.position.x, vp.cam.position.y, vp.cam.position.z, world.level, true);
				this._applyFogFor(vp.pl, vp.fogKey, dt);
				this.lights.update(this.simElapsed, vpIdx === 0 ? simDt : 0, vp.pl, world.level, world.projectiles.list);
				this.renderer.setViewport(vp.x, vp.y, vp.w, vp.h);
				this.renderer.setScissor(vp.x, vp.y, vp.w, vp.h);
				this.renderer.clearDepth();
				this.renderer.render(this.scene, vp.cam);
				if (!hideVm) this._renderViewmodel(vp.vm, vp.cam);
				this._renderViewportOverlay(vp.cam);
			}
			this.avatars[0].root.visible = false;
			this.avatars[1].root.visible = false;
			this.renderer.setScissorTest(false);
			this.renderer.setViewport(0, 0, W, H);
		}
		this._applyAA();
		// glow on fire, lava and bright edges (whole finished frame, weapon included)
		if (!GREYBOX_MODE) (this.bloom ||= new BloomPost(this.renderer)).render();
	}
	_updateSlowMoBubbles(world, showBubbles) {
		if (!showBubbles) {
			if (this.slowMoBubbles) {
				for (const b of this.slowMoBubbles) b.group.visible = false;
			}
			return;
		}
		const baseR = HARPOON_CFG.slowMoBubbleRadius || 15;
		if (!this.slowMoBubbles) {
			const R = baseR;
			const makeBubble = (tint) => {
				const group = new Group();
				const outerGeo = new RingGeometry(R - .24, R + .06, 64);
				outerGeo.rotateX(-Math.PI / 2);
				const outerMat = new MeshBasicMaterial({
					color: tint,
					transparent: true,
					opacity: 0,
					depthWrite: false,
					side: 2
				});
				const outerRing = new Mesh(outerGeo, outerMat);
				outerRing.position.y = .14;
				const innerGeo = new RingGeometry(R * .62 - .12, R * .62 + .04, 48);
				innerGeo.rotateX(-Math.PI / 2);
				const innerMat = new MeshBasicMaterial({
					color: 0xd94848,
					transparent: true,
					opacity: 0,
					depthWrite: false,
					side: 2
				});
				const innerRing = new Mesh(innerGeo, innerMat);
				innerRing.position.y = .12;
				const domeGeo = new SphereGeometry(R, 32, 18, 0, Math.PI * 2, 0, Math.PI * .52);
				const domeMat = new MeshBasicMaterial({
					color: tint,
					transparent: true,
					opacity: 0,
					depthWrite: false,
					side: 2,
					wireframe: false
				});
				const dome = new Mesh(domeGeo, domeMat);
				group.add(outerRing, innerRing, dome);
				group.visible = false;
				this.scene.add(group);
				return { group, outerRing, innerRing, dome, outerMat, innerMat, domeMat };
			};
			this.slowMoBubbles = [makeBubble(0xd96858), makeBubble(0x5fa8e8), makeBubble(0xe8b048), makeBubble(0xa86be8)];
		}
		const radiusMul = world.deathmatch ? ((HARPOON_CFG.dmSlowMoBubbleRadius || 18) / baseR) : 1;
		const players = world.deathmatch && Array.isArray(world.allPlayers)
			? world.allPlayers
			: [world.player, world.player2];
		for (let i = 0; i < this.slowMoBubbles.length; i++) {
			const pl = players[i];
			const b = this.slowMoBubbles[i];
			const amt = pl && pl.alive ? (pl.slowMoBubble || 0) : 0;
			if (amt <= .02) {
				b.group.visible = false;
				continue;
			}
			b.group.visible = true;
			b.group.position.set(pl.x, pl.y, pl.z);
			const sc = (.2 + .8 * amt) * radiusMul;
			b.group.scale.set(sc, sc, sc);
			const pulse = .85 + .15 * Math.sin(this.simElapsed * 6 + i * 2.1);
			b.outerRing.rotation.y = this.simElapsed * .35;
			b.innerRing.rotation.y = -this.simElapsed * .55;
			b.outerMat.opacity = .42 * amt * pulse;
			b.innerMat.opacity = .22 * amt * (1.15 - pulse * .25);
			b.domeMat.opacity = .055 * amt * pulse;
		}
	}
	dispose() {
		this.veilOverlay?.remove();
		if (this.slowMoBubbles) {
			for (const b of this.slowMoBubbles) {
				this.scene.remove(b.group);
				b.outerRing.geometry.dispose();
				b.innerRing.geometry.dispose();
				b.dome.geometry.dispose();
				b.outerMat.dispose();
				b.innerMat.dispose();
				b.domeMat.dispose();
			}
			this.slowMoBubbles = null;
		}
		for (const off of this.unsubs) off();
		this.unsubs.length = 0;
		for (const v of this.views.values()) v.dispose();
		this.views.clear();
		this.shockwaves.clear();
		this.exterior.dispose();
		this.skybox.dispose();
		if (this.envTex) this.envTex.dispose();
		this.clearCustomVisuals();
		this.fxaa?.dispose();
		this.renderer.dispose();
	}
};



// =====================================================================================
// ===== PUBLIC HOOKS: the ONLY functions gameplay code should call ====================
// Gameplay owns positions, rotations, hitboxes and states. It passes them in here.
// See ARCHITECTURE.md for the full list and examples.
// =====================================================================================
var activeVisuals = null;
/** Create the visuals (renderer, scene, lights, sky, views). Call once with the game canvas and the world. */
function createVisuals(canvas, world, opts = {}) {
	activeVisuals = new GameRenderer(canvas, world, opts);
	return activeVisuals;
}
/** Tear everything down (call when the game screen unmounts). */
function disposeVisuals() {
	if (!activeVisuals) return;
	activeVisuals.dispose();
	activeVisuals = null;
}
function toColor(c) {
	if (c === void 0 || c === null) return new Color(11184810);
	if (Array.isArray(c)) return new Color(c[0], c[1], c[2]);
	return new Color(c);
}
function applyRotation(obj, rot) {
	if (rot === void 0 || rot === null) return;
	obj.rotation.order = "YXZ";
	if (typeof rot === "number") obj.rotation.set(0, rot, 0);
	else if ("yaw" in rot || "pitch" in rot || "roll" in rot) obj.rotation.set(rot.pitch || 0, rot.yaw || 0, rot.roll || 0);
	else obj.rotation.set(rot.x || 0, rot.y || 0, rot.z || 0);
}
/**
 * Create a simple visual for a NEW gameplay entity (trap, grenade, trigger zone, marker...).
 * type: "box" | "sphere" | "cylinder" | "capsule"
 * opts: { size: number | [w,h,d], radius, height, color: 0xRRGGBB | [r,g,b], pos: {x,y,z}, rot, visible }
 * Always flat-coloured, in greybox and in full-visual mode. Re-using an id replaces the old visual.
 * (Enemies, projectiles, pickups, gibs and particles do NOT use this: they appear automatically
 *  when the game emits its event-bus events such as "enemy:spawn" / "projectile:spawn".)
 */
function createEntityVisual(type, id, opts = {}) {
	const v = activeVisuals;
	if (!v) return false;
	removeVisual(id);
	const size = opts.size ?? 1;
	const [sx, sy, sz] = Array.isArray(size) ? size : [size, size, size];
	const radius = opts.radius ?? Math.max(sx, sz) * .5;
	const height = opts.height ?? sy;
	const mat = GREYBOX_MODE ? new VertexLitMaterial({ color: toColor(opts.color) }) : new MeshBasicMaterial({ color: toColor(opts.color) });
	let mesh;
	if (type === "sphere") mesh = new Mesh(new SphereGeometry(radius, 14, 10), mat);
	else if (type === "cylinder") mesh = new Mesh(new CylinderGeometry(radius, radius, height, 14), mat);
	else if (type === "capsule") {
		mesh = new Group();
		const body = new Mesh(new CylinderGeometry(radius, radius, Math.max(.01, height - radius * 2), 14), mat);
		const top = new Mesh(new SphereGeometry(radius, 14, 8), mat);
		const bottom = new Mesh(new SphereGeometry(radius, 14, 8), mat);
		top.position.y = (height - radius * 2) / 2;
		bottom.position.y = -(height - radius * 2) / 2;
		mesh.add(body, top, bottom);
	} else mesh = new Mesh(new BoxGeometry(sx, sy, sz), mat);
	mesh.name = "custom:" + String(id);
	if (opts.pos) mesh.position.set(opts.pos.x, opts.pos.y, opts.pos.z);
	applyRotation(mesh, opts.rot);
	if (opts.visible === false) mesh.visible = false;
	v.customGroup.add(mesh);
	v.customVisuals.set(id, { mesh, mat });
	return true;
}
/** Move/rotate a visual made with createEntityVisual. pos = {x,y,z}. rot = yaw number, or {x,y,z} radians, or {yaw,pitch,roll}. */
function updateVisualTransform(id, pos, rot) {
	const entry = activeVisuals && activeVisuals.customVisuals.get(id);
	if (!entry) return false;
	if (pos) entry.mesh.position.set(pos.x, pos.y, pos.z);
	applyRotation(entry.mesh, rot);
	return true;
}
/** Change colour (0xRRGGBB or [r,g,b]) of a custom visual, e.g. to flash it when hit. */
function setVisualColor(id, color) {
	const entry = activeVisuals && activeVisuals.customVisuals.get(id);
	if (!entry) return false;
	entry.mat.color.copy(toColor(color));
	return true;
}
/** Show or hide a custom visual without deleting it. */
function setVisualVisible(id, visible) {
	const entry = activeVisuals && activeVisuals.customVisuals.get(id);
	if (!entry) return false;
	entry.mesh.visible = !!visible;
	return true;
}
/** Delete a custom visual and free its memory. Safe to call with an unknown id. */
function removeVisual(id) {
	const v = activeVisuals;
	const entry = v && v.customVisuals.get(id);
	if (!entry) return false;
	entry.mesh.removeFromParent();
	entry.mesh.traverse((o) => {
		if (o.geometry) o.geometry.dispose();
	});
	entry.mat.dispose();
	v.customVisuals.delete(id);
	return true;
}

export { GREYBOX_MODE, PlayerAvatarView, createVisuals, disposeVisuals, createEntityVisual, updateVisualTransform, setVisualColor, setVisualVisible, removeVisual };
