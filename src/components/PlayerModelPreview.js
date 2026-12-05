import * as import_react from "react";
import * as import_jsx_runtime from "react/jsx-runtime";
import {
	ACESFilmicToneMapping,
	CanvasTexture,
	CircleGeometry,
	Color,
	CylinderGeometry,
	DirectionalLight,
	FogExp2,
	HemisphereLight,
	MathUtils,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	PCFSoftShadowMap,
	PMREMGenerator,
	PerspectiveCamera,
	SRGBColorSpace,
	Scene,
	TorusGeometry,
	Vector3,
	WebGLRenderer
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { PlayerAvatarView } from "../visuals.js";

const CAMERA_PRESETS = [
	{ id: "full", label: "Full Body", pos: [0.85, 1.38, 3.35], target: [0, 1.12, 0] },
	{ id: "hood", label: "Hood Void", pos: [0.32, 1.88, 1.02], target: [0, 1.82, 0.05] },
	{ id: "hands", label: "Hands & Nails", pos: [0.68, 1.24, 1.28], target: [0, 1.14, 0.25] },
	{ id: "boots", label: "Doc Martens", pos: [0.58, 0.36, 1.18], target: [0, 0.22, 0.04] },
	{ id: "wings", label: "Bat Wings", pos: [1.55, 1.62, -2.55], target: [0, 1.38, -0.15] }
];

const POSE_OPTIONS = [
	{ id: "stance", label: "Gothic Stance" },
	{ id: "wings", label: "Wings Spread" },
	{ id: "armed", label: "Armed" },
	{ id: "walk", label: "Walking" }
];

const LIGHT_PRESETS = [
	{
		id: "studio",
		label: "Studio Rim",
		bg: 0x100e13,
		fog: 0x100e13,
		keyCol: 0xfff0dd,
		keyInt: 2.75,
		rimCol: 0x8bb6ff,
		rimInt: 2.45,
		fillCol: 0xc2d0eb,
		fillInt: 1.05,
		hemiSky: 0x7688aa,
		hemiGnd: 0x2a201b,
		hemiInt: 1.05,
		envInt: 0.72
	},
	{
		id: "torch",
		label: "Torchlight",
		bg: 0x0b0706,
		fog: 0x0b0706,
		keyCol: 0xffa652,
		keyInt: 3.1,
		rimCol: 0x5d80b8,
		rimInt: 1.65,
		fillCol: 0xff6e30,
		fillInt: 0.9,
		hemiSky: 0x4b5670,
		hemiGnd: 0x2c160c,
		hemiInt: 0.65,
		envInt: 0.42
	},
	{
		id: "moon",
		label: "Moonlight",
		bg: 0x070a12,
		fog: 0x070a12,
		keyCol: 0x9ec0ff,
		keyInt: 2.6,
		rimCol: 0xd0e2ff,
		rimInt: 2.3,
		fillCol: 0x45608a,
		fillInt: 0.85,
		hemiSky: 0x4e6894,
		hemiGnd: 0x151822,
		hemiInt: 0.68,
		envInt: 0.48
	}
];

function detectSoftwareGl() {
	try {
		const gl = document.createElement("canvas").getContext("webgl2");
		if (!gl) return true;
		const ext = gl.getExtension("WEBGL_debug_renderer_info");
		const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
		const gpu = String(gl.getParameter(param) || "");
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
	} catch {
		return false;
	}
}

function makeContactShadowTexture() {
	const c = document.createElement("canvas");
	c.width = 128;
	c.height = 128;
	const ctx = c.getContext("2d");
	const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
	g.addColorStop(0, "rgba(0,0,0,0.82)");
	g.addColorStop(0.45, "rgba(0,0,0,0.42)");
	g.addColorStop(1, "rgba(0,0,0,0)");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, 128, 128);
	const tex = new CanvasTexture(c);
	tex.colorSpace = SRGBColorSpace;
	return tex;
}

const _camGoalPos = new Vector3();
const _camGoalTarget = new Vector3();
const _orbitOffset = new Vector3();

function PlayerModelPreview({ onClose, onUiMove, onUiSelect }) {
	const mountRef = (0, import_react.useRef)(null);
	const [camPreset, setCamPreset] = (0, import_react.useState)("full");
	const [pose, setPose] = (0, import_react.useState)("stance");
	const [lightPreset, setLightPreset] = (0, import_react.useState)("studio");
	const [autoSpin, setAutoSpin] = (0, import_react.useState)(true);
	const [dockCollapsed, setDockCollapsed] = (0, import_react.useState)(false);

	const stateRef = (0, import_react.useRef)({
		camPreset: "full",
		pose: "stance",
		lightPreset: "studio",
		autoSpin: true,
		transitionActive: false,
		applyLight: null,
		triggerCam: null
	});
	stateRef.current.pose = pose;
	stateRef.current.autoSpin = autoSpin;

	const selectCamPreset = (0, import_react.useCallback)((id) => {
		setCamPreset(id);
		stateRef.current.camPreset = id;
		stateRef.current.triggerCam?.(id);
		onUiSelect?.();
	}, [onUiSelect]);

	const selectPose = (0, import_react.useCallback)((id) => {
		setPose(id);
		stateRef.current.pose = id;
		onUiSelect?.();
	}, [onUiSelect]);

	const selectLight = (0, import_react.useCallback)((id) => {
		setLightPreset(id);
		stateRef.current.lightPreset = id;
		stateRef.current.applyLight?.(id);
		onUiSelect?.();
	}, [onUiSelect]);

	(0, import_react.useEffect)(() => {
		const onKey = (ev) => {
			if (ev.code === "Escape") {
				ev.preventDefault();
				onUiSelect?.();
				onClose?.();
			} else if (ev.code === "KeyH") {
				setDockCollapsed((v) => !v);
				onUiMove?.();
			} else if (ev.code === "Space") {
				ev.preventDefault();
				setAutoSpin((v) => !v);
				onUiMove?.();
			} else if (ev.code === "Digit1") selectCamPreset("full");
			else if (ev.code === "Digit2") selectCamPreset("hood");
			else if (ev.code === "Digit3") selectCamPreset("hands");
			else if (ev.code === "Digit4") selectCamPreset("boots");
			else if (ev.code === "Digit5") selectCamPreset("wings");
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, onUiMove, onUiSelect, selectCamPreset]);

	(0, import_react.useEffect)(() => {
		const mount = mountRef.current;
		if (!mount) return;
		const isSoftwareGl = detectSoftwareGl();
		const renderer = new WebGLRenderer({
			antialias: !isSoftwareGl,
			powerPreference: "high-performance"
		});
		renderer.outputColorSpace = SRGBColorSpace;
		renderer.toneMapping = ACESFilmicToneMapping;
		renderer.toneMappingExposure = 1.18;
		renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
		renderer.shadowMap.enabled = !isSoftwareGl;
		renderer.shadowMap.type = PCFSoftShadowMap;
		renderer.domElement.style.cssText = "width:100%;height:100%;display:block;outline:none;cursor:grab";
		mount.appendChild(renderer.domElement);

		const scene = new Scene();
		scene.background = new Color(0x100e13);
		scene.fog = new FogExp2(0x100e13, 0.052);

		const pmrem = new PMREMGenerator(renderer);
		const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
		scene.environment = envTex;
		scene.environmentIntensity = 0.72;
		pmrem.dispose();

		const camera = new PerspectiveCamera(40, Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight), 0.05, 60);
		camera.position.set(0.85, 1.38, 3.35);

		const controls = new OrbitControls(camera, renderer.domElement);
		controls.target.set(0, 1.12, 0);
		controls.enableDamping = !isSoftwareGl;
		controls.dampingFactor = 0.08;
		controls.minDistance = 0.62;
		controls.maxDistance = 6.5;
		controls.maxPolarAngle = Math.PI * 0.56;
		controls.minPolarAngle = 0.14;
		controls.update();

		const onControlStart = () => {
			stateRef.current.transitionActive = false;
			renderer.domElement.style.cursor = "grabbing";
		};
		const onControlEnd = () => {
			renderer.domElement.style.cursor = "grab";
		};
		controls.addEventListener("start", onControlStart);
		controls.addEventListener("end", onControlEnd);

		// Sculpted dark gothic stone pedestal + soft contact shadow grounding
		const pedestalMat = new MeshStandardMaterial({ color: 0x1c1a20, roughness: 0.86, metalness: 0.12 });
		const trimMat = new MeshStandardMaterial({ color: 0x3b332c, roughness: 0.52, metalness: 0.45 });
		const floorMat = new MeshStandardMaterial({ color: 0x0c0b0f, roughness: 0.94, metalness: 0.04 });

		const pedestal = new Mesh(new CylinderGeometry(1.18, 1.34, 0.22, 32), pedestalMat);
		pedestal.position.y = -0.11;
		pedestal.receiveShadow = true;
		scene.add(pedestal);

		const pedRim = new Mesh(new TorusGeometry(1.19, 0.022, 10, 48), trimMat);
		pedRim.rotation.x = Math.PI / 2;
		pedRim.position.y = -0.008;
		scene.add(pedRim);

		const stageFloor = new Mesh(new CircleGeometry(14, 40), floorMat);
		stageFloor.rotation.x = -Math.PI / 2;
		stageFloor.position.y = -0.22;
		stageFloor.receiveShadow = true;
		scene.add(stageFloor);

		const shadowTex = makeContactShadowTexture();
		const contactShadowMat = new MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.62, depthWrite: false });
		const contactShadow = new Mesh(new CircleGeometry(0.92, 24), contactShadowMat);
		contactShadow.rotation.x = -Math.PI / 2;
		contactShadow.position.y = 0.003;
		scene.add(contactShadow);

		// 3-Point Gothic Studio Lighting Rig (Key + Cool Rim + Subtle Front Fill + Under-Hood Crimson Accent)
		const hemiLight = new HemisphereLight(0x7688aa, 0x2a201b, 1.05);
		scene.add(hemiLight);

		const keyLight = new DirectionalLight(0xfff0dd, 2.75);
		keyLight.position.set(2.8, 4.4, 3.2);
		keyLight.castShadow = !isSoftwareGl;
		keyLight.shadow.mapSize.set(1024, 1024);
		keyLight.shadow.camera.near = 0.5;
		keyLight.shadow.camera.far = 14;
		keyLight.shadow.camera.left = -2.2;
		keyLight.shadow.camera.right = 2.2;
		keyLight.shadow.camera.top = 2.8;
		keyLight.shadow.camera.bottom = -1.2;
		keyLight.shadow.bias = -0.0005;
		keyLight.shadow.normalBias = 0.02;
		scene.add(keyLight);

		const rimLight = new DirectionalLight(0x8bb6ff, 2.45);
		rimLight.position.set(-2.6, 3.1, -3.0);
		scene.add(rimLight);

		const fillLight = new DirectionalLight(0xc2d0eb, 1.05);
		fillLight.position.set(-2.4, 1.3, 2.6);
		scene.add(fillLight);

		const applyLight = (id) => {
			const lp = LIGHT_PRESETS.find((x) => x.id === id) || LIGHT_PRESETS[0];
			scene.background.setHex(lp.bg);
			scene.fog.color.setHex(lp.fog);
			keyLight.color.setHex(lp.keyCol);
			keyLight.intensity = lp.keyInt;
			rimLight.color.setHex(lp.rimCol);
			rimLight.intensity = lp.rimInt;
			fillLight.color.setHex(lp.fillCol);
			fillLight.intensity = lp.fillInt;
			hemiLight.color.setHex(lp.hemiSky);
			hemiLight.groundColor.setHex(lp.hemiGnd);
			hemiLight.intensity = lp.hemiInt;
			scene.environmentIntensity = lp.envInt;
		};
		stateRef.current.applyLight = applyLight;
		applyLight(stateRef.current.lightPreset);

		const triggerCam = (id) => {
			const p = CAMERA_PRESETS.find((x) => x.id === id) || CAMERA_PRESETS[0];
			_camGoalPos.set(p.pos[0], p.pos[1], p.pos[2]);
			_camGoalTarget.set(p.target[0], p.target[1], p.target[2]);
			stateRef.current.transitionActive = true;
		};
		stateRef.current.triggerCam = triggerCam;

		// Mount the actual remade in-game PlayerAvatarView on the turntable!
		const avatar = new PlayerAvatarView(0);
		avatar.updatePreview("stance", 0);
		scene.add(avatar.root);

		const resize = () => {
			const w = Math.max(1, mount.clientWidth);
			const h = Math.max(1, mount.clientHeight);
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
			renderer.setSize(w, h, false);
		};
		resize();
		const ro = new ResizeObserver(resize);
		ro.observe(mount);

		if (!isSoftwareGl) renderer.compile(scene, camera);

		let disposed = false;
		let frameId = 0;
		let lastTs = performance.now();
		let elapsed = 0;
		let spinYaw = 0;
		const padPrev = { lb: false, rb: false, y: false, x: false, b: false };

		const afterDraw = (cb) => {
			const gl = renderer.getContext();
			if (!gl || typeof gl.fenceSync !== "function") {
				frameId = window.setTimeout(cb, 80);
				return;
			}
			const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
			gl.flush();
			const poll = () => {
				if (disposed) {
					if (sync) gl.deleteSync(sync);
					return;
				}
				const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
				if (st === gl.UNSIGNALED) {
					frameId = window.setTimeout(poll, 5);
				} else {
					if (sync) gl.deleteSync(sync);
					frameId = window.setTimeout(cb, 80);
				}
			};
			frameId = window.setTimeout(poll, 5);
		};

		const pollGamepad = (dt) => {
			if (!navigator.getGamepads) return;
			const pads = Array.from(navigator.getGamepads()).filter((p) => p && p.connected);
			const pad = pads[0];
			if (!pad) return;
			const axX = Math.abs(pad.axes[2] || 0) > 0.16 ? pad.axes[2] : (Math.abs(pad.axes[0] || 0) > 0.16 ? pad.axes[0] : 0);
			const axY = Math.abs(pad.axes[3] || 0) > 0.16 ? pad.axes[3] : (Math.abs(pad.axes[1] || 0) > 0.16 ? pad.axes[1] : 0);
			if (axX !== 0 || axY !== 0) {
				stateRef.current.transitionActive = false;
				_orbitOffset.subVectors(camera.position, controls.target);
				const r = _orbitOffset.length();
				let theta = Math.atan2(_orbitOffset.x, _orbitOffset.z) - axX * dt * 2.1;
				let phi = Math.acos(MathUtils.clamp(_orbitOffset.y / Math.max(1e-4, r), -1, 1)) + axY * dt * 1.4;
				phi = MathUtils.clamp(phi, 0.18, Math.PI * 0.55);
				_orbitOffset.set(
					r * Math.sin(phi) * Math.sin(theta),
					r * Math.cos(phi),
					r * Math.sin(phi) * Math.cos(theta)
				);
				camera.position.copy(controls.target).add(_orbitOffset);
			}
			// LT / RT zoom
			const lt = pad.buttons[6]?.value || 0;
			const rt = pad.buttons[7]?.value || 0;
			if (lt > 0.15 || rt > 0.15) {
				stateRef.current.transitionActive = false;
				_orbitOffset.subVectors(camera.position, controls.target);
				const nextLen = MathUtils.clamp(_orbitOffset.length() + (lt - rt) * dt * 2.8, controls.minDistance, controls.maxDistance);
				_orbitOffset.setLength(nextLen);
				camera.position.copy(controls.target).add(_orbitOffset);
			}
			const lb = !!pad.buttons[4]?.pressed;
			const rb = !!pad.buttons[5]?.pressed;
			const yBtn = !!pad.buttons[3]?.pressed;
			const xBtn = !!pad.buttons[2]?.pressed;
			const bBtn = !!pad.buttons[1]?.pressed || !!pad.buttons[9]?.pressed;
			if (lb && !padPrev.lb) {
				const idx = (CAMERA_PRESETS.findIndex((c) => c.id === stateRef.current.camPreset) - 1 + CAMERA_PRESETS.length) % CAMERA_PRESETS.length;
				selectCamPreset(CAMERA_PRESETS[idx].id);
			}
			if (rb && !padPrev.rb) {
				const idx = (CAMERA_PRESETS.findIndex((c) => c.id === stateRef.current.camPreset) + 1) % CAMERA_PRESETS.length;
				selectCamPreset(CAMERA_PRESETS[idx].id);
			}
			if (yBtn && !padPrev.y) {
				const idx = (POSE_OPTIONS.findIndex((p) => p.id === stateRef.current.pose) + 1) % POSE_OPTIONS.length;
				selectPose(POSE_OPTIONS[idx].id);
			}
			if (xBtn && !padPrev.x) {
				setAutoSpin((v) => !v);
				onUiMove?.();
			}
			if (bBtn && !padPrev.b) {
				onUiSelect?.();
				onClose?.();
			}
			padPrev.lb = lb;
			padPrev.rb = rb;
			padPrev.y = yBtn;
			padPrev.x = xBtn;
			padPrev.b = bBtn;
		};

		const tick = () => {
			if (disposed) return;
			const now = performance.now();
			const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
			lastTs = now;
			elapsed += dt;

			pollGamepad(dt);

			avatar.updatePreview(stateRef.current.pose, elapsed);
			if (stateRef.current.autoSpin && !isSoftwareGl) {
				spinYaw += dt * 0.34;
			}
			avatar.root.rotation.y = Math.PI + spinYaw;

			if (stateRef.current.transitionActive) {
				camera.position.x = MathUtils.damp(camera.position.x, _camGoalPos.x, 7.5, dt);
				camera.position.y = MathUtils.damp(camera.position.y, _camGoalPos.y, 7.5, dt);
				camera.position.z = MathUtils.damp(camera.position.z, _camGoalPos.z, 7.5, dt);
				controls.target.x = MathUtils.damp(controls.target.x, _camGoalTarget.x, 7.5, dt);
				controls.target.y = MathUtils.damp(controls.target.y, _camGoalTarget.y, 7.5, dt);
				controls.target.z = MathUtils.damp(controls.target.z, _camGoalTarget.z, 7.5, dt);
				if (camera.position.distanceTo(_camGoalPos) < 0.008 && controls.target.distanceTo(_camGoalTarget) < 0.008) {
					stateRef.current.transitionActive = false;
				}
			}

			controls.update();
			renderer.render(scene, camera);
			if (isSoftwareGl) afterDraw(tick);
			else frameId = requestAnimationFrame(tick);
		};

		frameId = requestAnimationFrame(tick);

		return () => {
			disposed = true;
			cancelAnimationFrame(frameId);
			window.clearTimeout(frameId);
			ro.disconnect();
			controls.removeEventListener("start", onControlStart);
			controls.removeEventListener("end", onControlEnd);
			controls.dispose();
			avatar.dispose();
			pedestal.geometry.dispose();
			pedRim.geometry.dispose();
			stageFloor.geometry.dispose();
			contactShadow.geometry.dispose();
			pedestalMat.dispose();
			trimMat.dispose();
			floorMat.dispose();
			contactShadowMat.dispose();
			shadowTex.dispose();
			envTex.dispose();
			renderer.dispose();
			renderer.domElement.remove();
		};
	}, [onClose, onUiMove, onUiSelect, selectCamPreset, selectPose]);

	const btnCls = (active) =>
		`cursor-pointer px-2.5 py-1.5 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase border transition-colors ${
			active
				? "bg-[#7a1612] text-[#f8e1b6] border-[#e6b368]"
				: "bg-[#1a1311] hover:bg-[#2a1f1a] text-[#cbb08b] border-[#4b382a]"
		}`;

	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "fixed inset-0 z-40 bg-[#0d0b10] select-none overflow-hidden",
		children: [
			/* Dedicated isolated WebGL canvas mount */
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				ref: mountRef,
				className: "absolute inset-0"
			}),
			/* Minimal Top-Left Title Badge + Top-Right Return Button */
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "pointer-events-none absolute top-4 left-4 right-4 z-10 flex items-start justify-between gap-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "pointer-events-auto bg-[#120d0c]/90 border border-[#594232] px-3.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.75)]",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
								className: "font-display text-xs sm:text-sm font-bold tracking-[0.22em] text-[#f2d6a6] uppercase",
								children: "Player Model Preview"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "font-mono text-[10px] tracking-[0.08em] text-[#9b8068] mt-0.5",
								children: "Drag to orbit · Scroll to zoom · Right-drag to pan"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							onUiSelect?.();
							onClose?.();
						},
						className: "pointer-events-auto cursor-pointer px-4 py-2 bg-[#7a1612] hover:bg-[#991d17] text-[#f8e1b6] border-2 border-[#c68f56] font-display font-bold text-xs tracking-[0.2em] uppercase shadow-[0_6px_18px_rgba(0,0,0,0.8)] transition-colors",
						children: "Title Menu"
					})
				]
			}),
			/* Unified Collapsible Bottom Control Dock (Zero Center Viewport Occlusion) */
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "pointer-events-none fixed left-1/2 -translate-x-1/2 bottom-4 z-10 flex flex-col items-center w-[min(940px,95vw)]",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							setDockCollapsed((v) => !v);
							onUiMove?.();
						},
						className: "pointer-events-auto cursor-pointer mb-1.5 px-3 py-1 bg-[#140f0d]/92 hover:bg-[#231915] text-[#cbb08b] border border-[#594232] font-mono text-[10px] tracking-[0.14em] uppercase",
						children: dockCollapsed ? "▴ Show Controls (H)" : "▾ Hide Controls (H)"
					}),
					!dockCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "pointer-events-auto w-full bg-[#130d0b]/94 border-2 border-[#594232] shadow-[0_14px_40px_rgba(0,0,0,0.9)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5",
						children: [
							/* Camera Angle Presets */
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center gap-1.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono text-[9px] tracking-[0.16em] text-[#8d745d] uppercase mr-1",
										children: "View"
									}),
									...CAMERA_PRESETS.map((p) =>
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => selectCamPreset(p.id),
											className: btnCls(camPreset === p.id),
											children: p.label
										}, p.id)
									)
								]
							}),
							/* Pose Presets */
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center gap-1.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono text-[9px] tracking-[0.16em] text-[#8d745d] uppercase mr-1",
										children: "Pose"
									}),
									...POSE_OPTIONS.map((p) =>
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => selectPose(p.id),
											className: btnCls(pose === p.id),
											children: p.label
										}, p.id)
									)
								]
							}),
							/* Lighting & Turntable Spin */
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center gap-1.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono text-[9px] tracking-[0.16em] text-[#8d745d] uppercase mr-1",
										children: "Light"
									}),
									...LIGHT_PRESETS.map((l) =>
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => selectLight(l.id),
											className: btnCls(lightPreset === l.id),
											children: l.label
										}, l.id)
									),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => {
											setAutoSpin((v) => !v);
											onUiMove?.();
										},
										className: btnCls(autoSpin),
										children: autoSpin ? "Spin: On" : "Spin: Off"
									})
								]
							})
						]
					})
				]
			})
		]
	});
}

export { PlayerModelPreview };
