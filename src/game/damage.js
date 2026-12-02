import { BASE_SKELETON, ENEMY_DEFS, ENEMY_SCALE, FLYERS, PART_NAMES, PIVOT_Y } from "./constants.js";
// src/game/damage.ts
var KNIGHT_ARMOR_HP = {
	head: 12,
	torso: 18,
	arm: 10,
	leg: 12
};
var skeletonCache = {};
var RENDER_BOX = {
	head: { c: [0, 1.55, 0], h: [.16, .17, .16] },
	torso: { c: [0, 1.07, 0], h: [.22, .31, .14] },
	armL: { c: [-.33, 1.02, 0], h: [.1, .32, .1] },
	armR: { c: [.33, 1.02, 0], h: [.1, .32, .1] }
};
function getSkeleton(type) {
	const existing = skeletonCache[type];
	if (existing) return existing;
	const { bulk } = ENEMY_SCALE[type];
	const out = {};
	for (const part of PART_NAMES) {
		const p = BASE_SKELETON[part];
		const r = RENDER_BOX[part] || { c: p.center, h: p.half };
		out[part] = {
			// rc / rh = where the MODEL is drawn (visuals only). c / h = the hitbox (gameplay).
			rc: [
				r.c[0] * bulk,
				r.c[1],
				r.c[2] * bulk
			],
			rh: [
				r.h[0] * bulk,
				r.h[1],
				r.h[2] * bulk
			],
			c: [
				p.center[0] * bulk,
				p.center[1],
				p.center[2] * bulk
			],
			h: [
				p.half[0] * bulk,
				p.half[1],
				p.half[2] * bulk
			],
			j: [
				p.joint[0] * bulk,
				p.joint[1],
				p.joint[2] * bulk
			]
		};
	}
	skeletonCache[type] = out;
	return out;
}
var nextEnemyId = 1;
function createEnemy(type, x, z, yaw) {
	const def = ENEMY_DEFS[type];
	const parts = {};
	for (const name of PART_NAMES) {
		const group = name === "head" ? "head" : name === "torso" ? "torso" : name.startsWith("arm") ? "arm" : "leg";
		const hp = def.hp[group];
		const armor = type === "knight" ? KNIGHT_ARMOR_HP[group] : 0;
		parts[name] = {
			hp,
			max: hp,
			severed: false,
			wounds: 0,
			armor,
			armorMax: armor,
			armorBroken: armor <= 0
		};
	}
	return {
		id: nextEnemyId++,
		type,
		def,
		x,
		z,
		y: 0,
		yaw,
		pitch: 0,
		vx: 0,
		vz: 0,
		radius: def.radius,
		parts,
		wingHp: FLYERS[type] ? { L: 16, R: 16 } : null,
		buffT: 0,
		wingLost: { L: false, R: false },
		alive: true,
		gibbed: false,
		removed: false,
		state: "idle",
		stateT: 0,
		alert: false,
		alertT: 0,
		seesPlayer: false,
		distP: 99,
		lastKnown: null,
		target: null,
		think: 0,
		walkPhase: 0,
		speedNow: 0,
		attackT: 0,
		attackKind: null,
		flinch: 0,
		stagger: 0,
		hurtFlash: 0,
		windup: 0,
		deathT: 0,
		deathDir: 1,
		wounds: [],
		stumps: [],
		charging: false,
		painCool: 0,
		struck: false
	};
}
function groundedPivotY(pitch) {
	const tilt = Math.min(Math.PI * .5, Math.abs(pitch));
	return PIVOT_Y * Math.cos(tilt) + .15 * Math.sin(tilt);
}
function localToWorld(enemy, local, out = {
	x: 0,
	y: 0,
	z: 0
}) {
	const scale = ENEMY_SCALE[enemy.type].scale;
	const pivotY = groundedPivotY(enemy.pitch);
	const cp = Math.cos(enemy.pitch);
	const sp = Math.sin(enemy.pitch);
	const dy = local[1] - PIVOT_Y;
	const dz = local[2];
	const wy = (pivotY + dy * cp - dz * sp) * scale;
	const wzLocal = (dy * sp + dz * cp) * scale;
	const wxLocal = local[0] * scale;
	const cy = Math.cos(enemy.yaw);
	const sy = Math.sin(enemy.yaw);
	out.x = enemy.x + wxLocal * cy + wzLocal * sy;
	out.y = enemy.y + (enemy.leapY || 0) - (enemy.slumpDrop || 0) * scale + wy;
	out.z = enemy.z - wxLocal * sy + wzLocal * cy;
	return out;
}
function partWorldCenter(enemy, part, out = {
	x: 0,
	y: 0,
	z: 0
}) {
	return localToWorld(enemy, getSkeleton(enemy.type)[part].c, out);
}
function jointWorldPos(enemy, part, out = {
	x: 0,
	y: 0,
	z: 0
}) {
	return localToWorld(enemy, getSkeleton(enemy.type)[part].j, out);
}
function intersectAabb(o, d, c, h) {
	let tMin = -Infinity;
	let tMax = Infinity;
	let hitAxis = -1;
	let hitSign = 0;
	for (let axis = 0; axis < 3; axis++) {
		const lo = c[axis] - h[axis];
		const hi = c[axis] + h[axis];
		if (Math.abs(d[axis]) < 1e-9) {
			if (o[axis] < lo || o[axis] > hi) return null;
			continue;
		}
		let t0 = (lo - o[axis]) / d[axis];
		let t1 = (hi - o[axis]) / d[axis];
		let sign = -1;
		if (t0 > t1) {
			const tmp = t0;
			t0 = t1;
			t1 = tmp;
			sign = 1;
		}
		if (t0 > tMin) {
			tMin = t0;
			hitAxis = axis;
			hitSign = sign;
		}
		if (t1 < tMax) tMax = t1;
		if (tMin > tMax) return null;
	}
	if (tMax < 0) return null;
	if (tMin < 0) return {
		t: 0,
		axis: -1,
		sign: 0
	};
	return {
		t: tMin,
		axis: hitAxis,
		sign: hitSign
	};
}
var rayOrigLocal = [
	0,
	0,
	0
];
var rayDirLocal = [
	0,
	0,
	0
];
function raycastEnemyParts(enemy, ox, oy, oz, dx, dy, dz, maxDist, includeWings = false) {
	const scale = ENEMY_SCALE[enemy.type].scale;
	const pivotY = groundedPivotY(enemy.pitch);
	const cy = Math.cos(enemy.yaw);
	const sy = Math.sin(enemy.yaw);
	const cp = Math.cos(-enemy.pitch);
	const sp = Math.sin(-enemy.pitch);
	const rx = ox - enemy.x;
	const ry = oy - (enemy.y + (enemy.leapY || 0) - (enemy.slumpDrop || 0) * scale);
	const rz = oz - enemy.z;
	let lx = (rx * cy - rz * sy) / scale;
	let lz = (rx * sy + rz * cy) / scale;
	let ly = ry / scale;
	let ty = ly - pivotY;
	rayOrigLocal[0] = lx;
	rayOrigLocal[1] = PIVOT_Y + ty * cp - lz * sp;
	rayOrigLocal[2] = ty * sp + lz * cp;
	lx = (dx * cy - dz * sy) / scale;
	lz = (dx * sy + dz * cy) / scale;
	ly = dy / scale;
	rayDirLocal[0] = lx;
	rayDirLocal[1] = ly * cp - lz * sp;
	rayDirLocal[2] = ly * sp + lz * cp;
	const skel = getSkeleton(enemy.type);
	let best = null;
	for (const part of PART_NAMES) {
		if (enemy.parts[part].severed) continue;
		const hit = intersectAabb(rayOrigLocal, rayDirLocal, skel[part].c, skel[part].h);
		if (!hit || hit.t > maxDist) continue;
		if (!best || hit.t < best.t) best = {
			t: hit.t,
			part,
			axis: hit.axis,
			sign: hit.sign
		};
	}
	if (includeWings && enemy.wingHp) {
		// Gargoyle wings: extra shootable boxes behind the shoulders.
		const wb = (ENEMY_SCALE[enemy.type].bulk ?? 1);
		for (const side of ["L", "R"]) {
			if (enemy.wingLost[side]) continue;
			const sg = side === "L" ? -1 : 1;
			const hit = intersectAabb(rayOrigLocal, rayDirLocal, [sg * .74 * wb, 1.55, .28 * wb], [.42 * wb, .45, .14 * wb]);
			if (!hit || hit.t > maxDist) continue;
			if (!best || hit.t < best.t) best = {
				t: hit.t,
				part: "wing" + side,
				axis: hit.axis,
				sign: hit.sign
			};
		}
	}
	if (!best) return null;
	const nLocal = [
		0,
		0,
		0
	];
	if (best.axis >= 0) nLocal[best.axis] = best.sign;
	else nLocal[1] = 1;
	const cpFwd = Math.cos(enemy.pitch);
	const spFwd = Math.sin(enemy.pitch);
	const ny = nLocal[1] * cpFwd - nLocal[2] * spFwd;
	const nzP = nLocal[1] * spFwd + nLocal[2] * cpFwd;
	return {
		t: best.t,
		part: best.part,
		axis: best.axis,
		sign: best.sign,
		nx: nLocal[0] * cy + nzP * sy,
		ny,
		nz: -nLocal[0] * sy + nzP * cy,
		lx: rayOrigLocal[0] + rayDirLocal[0] * best.t,
		ly: rayOrigLocal[1] + rayDirLocal[1] * best.t,
		lz: rayOrigLocal[2] + rayDirLocal[2] * best.t,
		px: ox + dx * best.t,
		py: oy + dy * best.t,
		pz: oz + dz * best.t
	};
}
function countLegs(enemy) {
	return (enemy.parts.legL.severed ? 0 : 1) + (enemy.parts.legR.severed ? 0 : 1);
}
function countArms(enemy) {
	return (enemy.parts.armL.severed ? 0 : 1) + (enemy.parts.armR.severed ? 0 : 1);
}
var ENEMY_SPEED_SCALE = .85; // global enemy slow-down (1 = original speed)
function enemySpeed(enemy) {
	return enemySpeedRaw(enemy) * ENEMY_SPEED_SCALE * (enemy.buffT > 0 ? 1.38 : 1);
}
function enemySpeedRaw(enemy) {
	const legs = countLegs(enemy);
	let mult = legs === 2 ? 1 : legs === 1 ? .5 : -1;
	// every lost arm slows an enemy down a little more
	const arms = countArms(enemy);
	if (mult >= 0) return enemy.def.speed * mult * (arms === 2 ? 1 : arms === 1 ? .85 : .7);
	return countArms(enemy) > 0 ? enemy.def.crawlSpeed : enemy.def.crawlSpeed * .3;
}
function applyPartDamage(enemy, part, dmg) {
	const outcomes = [];
	if (enemy.gibbed) return outcomes;
	const p = enemy.parts[part];
	if (p.severed) return outcomes;
	let hpDmg = dmg;
	let struckArmor = false;
	if (!p.armorBroken && p.armor > 0) {
		struckArmor = true;
		const prevArmor = p.armor;
		p.armor -= dmg;
		if (p.armor <= 0) {
			const overflow = -p.armor;
			p.armor = 0;
			p.armorBroken = true;
			outcomes.push({
				kind: "armorBreak",
				part
			});
			hpDmg = prevArmor * .35 + overflow;
		} else hpDmg = dmg * .25;
	}
	p.hp -= hpDmg;
	if (!struckArmor || p.armorBroken) p.wounds++;
	enemy.hurtFlash = .15;
	outcomes.push({
		kind: "hit",
		part,
		dmg: hpDmg,
		armored: struckArmor
	});
	if (part === "torso") {
		if (p.hp <= -enemy.def.gibAt || p.hp <= 0 && hpDmg > enemy.def.gibAt * 1.5) {
			outcomes.push({ kind: "gib" });
			return outcomes;
		}
		if (p.hp <= 0 && enemy.alive) outcomes.push({
			kind: "die",
			cause: "torso"
		});
		return outcomes;
	}
	if (p.hp <= 0) {
		p.severed = true;
		outcomes.push({
			kind: "sever",
			part,
			overkill: -p.hp
		});
		if (part === "head" && enemy.alive) outcomes.push({
			kind: "die",
			cause: "decapitated"
		});
	}
	return outcomes;
}

export { KNIGHT_ARMOR_HP, skeletonCache, getSkeleton, nextEnemyId, createEnemy, groundedPivotY, localToWorld, partWorldCenter, jointWorldPos, intersectAabb, rayOrigLocal, rayDirLocal, raycastEnemyParts, countLegs, countArms, enemySpeed, applyPartDamage };
