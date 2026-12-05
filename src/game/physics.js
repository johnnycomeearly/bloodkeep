
// src/game/physics.ts
function intersectRayAabb(ox, oy, oz, dx, dy, dz, b, maxT) {
	let tMin = 0;
	let tMax = maxT;
	let hitAxis = -1;
	let hitSign = 0;
	if (Math.abs(dx) < 1e-9) {
		if (ox < b.minX || ox > b.maxX) return null;
	} else {
		let t0 = (b.minX - ox) / dx;
		let t1 = (b.maxX - ox) / dx;
		let sign = -1;
		if (t0 > t1) {
			const tmp = t0;
			t0 = t1;
			t1 = tmp;
			sign = 1;
		}
		if (t0 > tMin) {
			tMin = t0;
			hitAxis = 0;
			hitSign = sign;
		}
		if (t1 < tMax) tMax = t1;
		if (tMin > tMax) return null;
	}
	if (Math.abs(dy) < 1e-9) {
		if (oy < b.minY || oy > b.maxY) return null;
	} else {
		let t0 = (b.minY - oy) / dy;
		let t1 = (b.maxY - oy) / dy;
		let sign = -1;
		if (t0 > t1) {
			const tmp = t0;
			t0 = t1;
			t1 = tmp;
			sign = 1;
		}
		if (t0 > tMin) {
			tMin = t0;
			hitAxis = 1;
			hitSign = sign;
		}
		if (t1 < tMax) tMax = t1;
		if (tMin > tMax) return null;
	}
	if (Math.abs(dz) < 1e-9) {
		if (oz < b.minZ || oz > b.maxZ) return null;
	} else {
		let t0 = (b.minZ - oz) / dz;
		let t1 = (b.maxZ - oz) / dz;
		let sign = -1;
		if (t0 > t1) {
			const tmp = t0;
			t0 = t1;
			t1 = tmp;
			sign = 1;
		}
		if (t0 > tMin) {
			tMin = t0;
			hitAxis = 2;
			hitSign = sign;
		}
		if (t1 < tMax) tMax = t1;
		if (tMin > tMax) return null;
	}
	if (hitAxis < 0 || tMin <= 0 || tMin > maxT) return null;
	const nx = hitAxis === 0 ? hitSign : 0;
	const ny = hitAxis === 1 ? hitSign : 0;
	const nz = hitAxis === 2 ? hitSign : 0;
	const kind = hitAxis === 1 ? hitSign > 0 ? "floor" : "ceil" : "wall";
	return {
		t: tMin,
		x: ox + dx * tMin,
		y: oy + dy * tMin,
		z: oz + dz * tMin,
		nx,
		ny,
		nz,
		kind
	};
}
var Physics = class {
	constructor(level) {
		this.propBoxes = [];
		this.obstacleBoxes = [];
		this.level = level;
		for (const p of level.props) {
			if (!p.solid) continue;
			const hw = (p.w || 1.2) * .5;
			const hd = (p.d || 1.2) * .5;
			const propH = p.kind === "fountain" ? 1.55 : p.kind === "throne" ? 2.8 : 1.35;
			this.propBoxes.push({
				minX: p.x - hw,
				maxX: p.x + hw,
				minZ: p.z - hd,
				maxZ: p.z + hd,
				minY: p.y - .1,
				maxY: p.y + propH
			});
		}
		for (const ob of level.obstacles) this.obstacleBoxes.push({
			minX: ob.x0,
			maxX: ob.x1,
			minZ: ob.z0,
			maxZ: ob.z1,
			minY: ob.minY,
			maxY: ob.maxY
		});
		// support columns under catwalks and ramps are solid (bodies, shots, sight)
		if (level.supportPillars) for (const b of level.supportPillars()) this.obstacleBoxes.push(b);
		// iron-bar cages over the tower bridges: they stop bodies, but shots and sight pass between the bars
		if (level.cageBoxes) for (const b of level.cageBoxes()) this.obstacleBoxes.push(b);
		// closed exit doors between levels block bodies, shots and sight until they slide open
		for (const g of level.gates || []) {
			if (g.final) continue;
			const half = level.cell * .5, wz = g.z - .15 * level.cell;
			this.obstacleBoxes.push({ minX: g.x - half, maxX: g.x + half, minZ: wz - .3, maxZ: wz + .55, minY: g.y - .5, maxY: g.y + 5.5, gate: g });
		}
		// standing torches (braziers) on the ground are solid: nothing walks or flies through them
		for (const t of level.torches) {
			if (!t.brazier) continue;
			const by = t.baseY ?? level.floorAt(t.x, t.z);
			this.obstacleBoxes.push({
				minX: t.x - .42,
				maxX: t.x + .42,
				minZ: t.z - .42,
				maxZ: t.z + .42,
				minY: by,
				maxY: by + 1.45
			});
		}
	}
	_cellBlocksHoriz(cx, cz, feetY, stepHeight, avoidPits, curCx, curCz) {
		if (cx === curCx && cz === curCz) return false;
		const lv = this.level;
		const cs = lv.cell;
		const curValid = curCx !== undefined && lv.inBounds(curCx, curCz);
		const curSolid = curValid ? lv.isSolid(curCx, curCz) : false;
		const curOutdoor = curValid ? lv.isOutdoor(curCx, curCz) : false;
		const curRoof = curValid ? lv.roofTopAt(curCx, curCz) : null;
		const inIndoorRoom = curValid && !curSolid && !curOutdoor && (curRoof === null || feetY < curRoof - .45);
		const targetRoof = lv.roofTopAt(cx, cz);
		// Level 3 Moon Throne exit house pitched wooden roof: passable above the eaves
		const eh = lv._exitHouse;
		if (eh && lv.inBounds(cx, cz) && lv.regionOf[lv.idx(cx, cz)] === "L3:exit_room" && !inIndoorRoom) {
			if (feetY + stepHeight >= eh.eave) return false;
		}
		if (lv.isSolid(cx, cz)) {
			if (targetRoof === null || inIndoorRoom) return true;
			return feetY + stepHeight < targetRoof;
		}
		const onTargetRoof = targetRoof !== null && feetY + stepHeight >= targetRoof;
		if (avoidPits && lv.isPit(cx, cz) && !onTargetRoof) return true;
		const i = lv.idx(cx, cz);
		if (!onTargetRoof && (lv.slopeDir[i] !== 0 ? Math.min(lv.floorStartY[i], lv.floorEndY[i]) : lv.floorY[i]) > feetY + stepHeight) return true;
		// Upper facade walls between a taller open cell and an adjacent lower indoor room (nbrTop .. wallTop)
		if (curValid && !curSolid && !inIndoorRoom) {
			const curWallTop = lv.wallTopAt(curCx, curCz);
			const targetWallTop = lv.wallTopAt(cx, cz);
			if (curOutdoor && !lv.isOutdoor(cx, cz) && targetWallTop < curWallTop - .05) {
				if (feetY + 1.15 > targetWallTop && feetY + stepHeight < curWallTop) return true;
			}
			if (!curOutdoor && lv.isOutdoor(cx, cz) && curWallTop < targetWallTop - .05) {
				if (feetY + stepHeight < targetWallTop) return true;
			}
		}
		if (!lv.isOutdoor(cx, cz)) {
			if (inIndoorRoom) {
				if (lv.ceil[i] < feetY + 1.15) return true;
			} else if (!onTargetRoof && lv.ceil[i] < feetY + 1.15) {
				return true;
			}
		}
		return false;
	}
	_pushOutAabb(rx, rz, radius, minX, maxX, minZ, maxZ) {
		const qx = Math.max(minX, Math.min(rx, maxX));
		const qz = Math.max(minZ, Math.min(rz, maxZ));
		const dx = rx - qx;
		const dz = rz - qz;
		const d2 = dx * dx + dz * dz;
		if (d2 >= radius * radius) return {
			x: rx,
			z: rz
		};
		const d = Math.sqrt(d2);
		if (d > 1e-6) {
			const push = radius - d;
			return {
				x: rx + dx / d * push,
				z: rz + dz / d * push
			};
		}
		const ox = Math.min(rx - minX, maxX - rx);
		const oz = Math.min(rz - minZ, maxZ - rz);
		if (ox < oz) return {
			x: rx + (rx - minX < maxX - rx ? -ox - radius : ox + radius),
			z: rz
		};
		return {
			x: rx,
			z: rz + (rz - minZ < maxZ - rz ? -oz - radius : oz + radius)
		};
	}
	resolve(x, z, radius, feetY = 0, stepHeight = .95, avoidPits = false) {
		const cs = this.level.cell;
		let rx = x;
		let rz = z;
		const headY = feetY + 1.72;
		for (let iter = 0; iter < 3; iter++) {
			const curCx = Math.floor(rx / cs);
			const curCz = Math.floor(rz / cs);
			const minX = Math.floor((rx - radius) / cs);
			const maxX = Math.floor((rx + radius) / cs);
			const minZ = Math.floor((rz - radius) / cs);
			const maxZ = Math.floor((rz + radius) / cs);
			for (let cz = minZ; cz <= maxZ; cz++) for (let cx = minX; cx <= maxX; cx++) {
				if (!this._cellBlocksHoriz(cx, cz, feetY, stepHeight, avoidPits, curCx, curCz)) continue;
				const out = this._pushOutAabb(rx, rz, radius, cx * cs, (cx + 1) * cs, cz * cs, (cz + 1) * cs);
				rx = out.x;
				rz = out.z;
			}
			for (let i = 0; i < this.propBoxes.length; i++) {
				const b = this.propBoxes[i];
				if (feetY >= b.maxY - .1 || headY <= b.minY) continue;
				const out = this._pushOutAabb(rx, rz, radius, b.minX, b.maxX, b.minZ, b.maxZ);
				rx = out.x;
				rz = out.z;
			}
			for (let i = 0; i < this.obstacleBoxes.length; i++) {
				const b = this.obstacleBoxes[i];
				if (b.gate && b.gate.open > .8) continue;
				// Locked exit gates also prevent flying/walking over their passage roof to skip a level
				if (b.gate) {
					if (headY <= b.minY) continue;
					const out = this._pushOutAabb(rx, rz, radius, b.minX - .45, b.maxX + .45, b.minZ, b.maxZ);
					rx = out.x;
					rz = out.z;
					continue;
				}
				if (feetY >= b.maxY - stepHeight * .5 || headY <= b.minY) continue;
				const out = this._pushOutAabb(rx, rz, radius, b.minX, b.maxX, b.minZ, b.maxZ);
				rx = out.x;
				rz = out.z;
			}
			for (let i = 0; i < this.level.temples.length; i++) {
				const out = this._templePush(rx, rz, radius, feetY, headY, stepHeight, this.level.temples[i]);
				rx = out.x;
				rz = out.z;
			}
			for (const T of this.level.towers) {
				const out = this._towerPush(rx, rz, radius, feetY, T);
				rx = out.x;
				rz = out.z;
			}
			const catwalks = this.level.catwalks;
			for (let i = 0; i < catwalks.length; i++) {
				const cw = catwalks[i];
				if (rx + radius <= cw.x0 || rx - radius >= cw.x1 || rz + radius <= cw.z0 || rz - radius >= cw.z1) continue;
				const sx = Math.max(cw.x0, Math.min(rx, cw.x1));
				const sz = Math.max(cw.z0, Math.min(rz, cw.z1));
				const topY = this.level.catwalkTopAt(cw, sx, sz, .05);
				if (topY === null) continue;
				const botY = topY - cw.thickness;
				if (feetY + stepHeight >= topY || headY <= botY + .04) continue;
				const out = this._pushOutAabb(rx, rz, radius, cw.x0, cw.x1, cw.z0, cw.z1);
				rx = out.x;
				rz = out.z;
			}
		}
		return {
			x: rx,
			z: rz
		};
	}
	/** Level 3: push a body out of the round tower wall. Inside a doorway tunnel it is kept between the tunnel's sides. */
	_towerPush(x, z, radius, feetY, T) {
		const dx = x - T.cx, dz = z - T.cz;
		const d = Math.hypot(dx, dz) || 1e-6;
		if (d < T.R - radius) return { x, z };
		// in (or entering) a doorway tunnel: stay between its side walls
		for (const dr of T.doors) {
			const rel = dr.ax === "x" ? dz : dx;
			const out = dr.ax === "x" ? dx * dr.sgn : dz * dr.sgn;
			if (out < 0 || Math.abs(rel - dr.t) > dr.half || feetY < dr.y0 - .25 || feetY > dr.y1 - 1) continue;
			if (d > dr.dEnd + radius) return { x, z };
			const lim = dr.half - radius;
			const cl = Math.max(dr.t - lim, Math.min(dr.t + lim, rel));
			if (d < T.R) return { x, z };
			return dr.ax === "x" ? { x, z: T.cz + cl } : { x: T.cx + cl, z };
		}
		if (d < T.R + 1.5) {
			const k = (T.R - radius) / d;
			return { x: T.cx + dx * k, z: T.cz + dz * k };
		}
		return { x, z };
	}
	/** Keep a body out of the solid decorative dome / pediment on top of a Heaven temple roof. */
	_templePush(x, z, radius, feetY, headY, stepHeight, t) {
		if (!t || !t.roofType || headY <= t.roofBase) return { x, z };
		let nx = x, nz = z;
		if (t.roofType === "dome") {
			// below the dome peak: the drum side, then the shrinking dome cross-section
			if (feetY + stepHeight < t.peakY) {
				const dx = nx - t.cx, dz = nz - t.cz;
				const r = Math.hypot(dx, dz) || 1e-6;
				const R = t.domeR;
				let rLimit;
				if (feetY + stepHeight <= t.domeBase) rLimit = R;
				else {
					const dy = Math.min(R, feetY + stepHeight - t.domeBase);
					rLimit = Math.sqrt(Math.max(0, R * R - dy * dy));
				}
				if (r < rLimit + radius) {
					const k = (rLimit + radius) / r;
					nx = t.cx + dx * k;
					nz = t.cz + dz * k;
				}
			}
			// the thin spire above the peak is solid too
			if (t.spireTop && headY > t.peakY && feetY < t.spireTop) {
				const dx = nx - t.cx, dz = nz - t.cz, r = Math.hypot(dx, dz) || 1e-6, lim = .35 + radius;
				if (r < lim) {
					const k = lim / r;
					nx = t.cx + dx * k;
					nz = t.cz + dz * k;
				}
			}
			return { x: nx, z: nz };
		}
		if (feetY + stepHeight >= t.peakY) return { x, z };
		const u = t.alongX ? nz - t.cz : nx - t.cx;
		const v = t.alongX ? nx - t.cx : nz - t.cz;
		const hu = Math.abs(u), hv = Math.abs(v), hs = t.span * .5, hl = t.len * .5;
		if (hu > hs || hv > hl) return { x, z };
		// solid where the sloped roof is above what one step can climb
		const uLimit = feetY + stepHeight <= t.roofBase ? hs
			: Math.max(0, hs * (1 - (feetY + stepHeight - t.roofBase) / t.hh));
		if (hu >= uLimit + radius) return { x, z };
		const uPush = uLimit + radius - hu, vPush = hl + radius - hv;
		if (uPush <= vPush) {
			const s = u >= 0 ? 1 : -1, nu = s * (hu + uPush);
			return t.alongX ? { x: nx, z: t.cz + nu } : { x: t.cx + nu, z: nz };
		}
		const s = v >= 0 ? 1 : -1, nv = s * (hv + vPush);
		return t.alongX ? { x: t.cx + nv, z: nz } : { x: nx, z: t.cz + nv };
	}
	moveCircle(x, z, dx, dz, radius, feetY = 0, stepHeight = .95, avoidPits = false) {
		const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * .5)));
		let cx = x;
		let cz = z;
		let curY = feetY;
		for (let i = 0; i < steps; i++) {
			cx += dx / steps;
			cz += dz / steps;
			const res = this.resolve(cx, cz, radius, curY, stepHeight, avoidPits);
			cx = res.x;
			cz = res.z;
			const f = this.level.floorAtForY(cx, cz, curY, stepHeight);
			if (f > curY && f <= curY + stepHeight) curY = f;
		}
		return {
			x: cx,
			z: cz
		};
	}
	hasLOS(x1, y1, z1, x2, y2, z2) {
		const dx = x2 - x1;
		const dy = y2 - y1;
		const dz = z2 - z1;
		const dist = Math.hypot(dx, dy, dz);
		const horiz = Math.hypot(dx, dz);
		if (horiz < 1e-5) return true;
		const wall = this.level.castGrid(x1, z1, dx, dz, horiz, y1, dy / horiz);
		if (wall && wall.t < horiz - .1) return false;
		const invD = 1 / (dist || 1);
		const rdx = dx * invD;
		const rdy = dy * invD;
		const rdz = dz * invD;
		for (let i = 0; i < this.obstacleBoxes.length; i++) if (!this.obstacleBoxes[i].cage && (!this.obstacleBoxes[i].gate || this.obstacleBoxes[i].gate.open <= .8) && intersectRayAabb(x1, y1, z1, rdx, rdy, rdz, this.obstacleBoxes[i], dist - .1)) return false;
		const steps = Math.min(28, Math.max(2, Math.ceil(horiz / 1.8)));
		let prevY = y1;
		for (let i = 1; i < steps; i++) {
			const t = i / steps;
			const px = x1 + dx * t;
			const py = y1 + dy * t;
			const pz = z1 + dz * t;
			const ry = this.level.roofAt(px, pz);
			if (this.level.isSolidAt(px, pz)) {
				if (ry === null || py <= ry + .05) return false;
			} else {
				if (py < this.level.floorAt(px, pz) - .05) return false;
				if (ry !== null && ((prevY < ry - .02 && py > ry + .02) || (prevY > ry + .02 && py < ry - .02))) return false;
			}
			if (py > this.level.ceilAtForY(px, pz, py) + .05) return false;
			prevY = py;
		}
		return true;
	}
	sweepClear(x, z, dx, dz, dist, radius, feetY = 0, avoidPits = true) {
		const len = Math.hypot(dx, dz);
		if (len < 1e-6) return true;
		const nx = dx / len;
		const nz = dz / len;
		const px = -nz * radius;
		const pz = nx * radius;
		if (this.level.castGrid(x + px, z + pz, nx, nz, dist)) return false;
		if (this.level.castGrid(x - px, z - pz, nx, nz, dist)) return false;
		if (this.level.castGrid(x, z, nx, nz, dist)) return false;
		const samples = Math.max(2, Math.ceil(dist / 1.8));
		let prevY = feetY;
		for (let i = 1; i <= samples; i++) {
			const s = dist * i / samples;
			const sx = x + nx * s;
			const sz = z + nz * s;
			if (avoidPits && this.level.isPitAt(sx, sz)) return false;
			const fy = this.level.floorAtForY(sx, sz, prevY, 1.35);
			if (Math.abs(fy - prevY) > 1.35) return false;
			prevY = fy;
		}
		return true;
	}
	/**
	* Full 3D raycast against level walls, multi-floor slabs/steps, overhead catwalks, aerial obstacles, and indoor ceilings.
	*/
	raycast(ox, oy, oz, dx, dy, dz, maxDist) {
		const horiz = Math.hypot(dx, dz);
		let best = null;
		if (horiz > 1e-6) {
			const wHit = this.level.castGrid(ox, oz, dx, dz, maxDist * horiz, oy, dy / horiz);
			if (wHit) {
				const t = wHit.t / horiz;
				if (t <= maxDist) {
					const hy = oy + dy * t;
					if (hy <= this.level.ceilAtForY(wHit.x - wHit.nx * .1, wHit.z - wHit.nz * .1, hy) + 18) best = {
						t,
						x: wHit.x,
						y: hy,
						z: wHit.z,
						nx: wHit.nx,
						ny: 0,
						nz: wHit.nz,
						kind: "wall"
					};
				}
			}
		}
		for (let i = 0; i < this.obstacleBoxes.length; i++) {
			if (this.obstacleBoxes[i].cage) continue;
			if (this.obstacleBoxes[i].gate && this.obstacleBoxes[i].gate.open > .8) continue;
			const limit = best ? best.t : maxDist;
			const hit = intersectRayAabb(ox, oy, oz, dx, dy, dz, this.obstacleBoxes[i], limit);
			if (hit && (!best || hit.t < best.t)) best = hit;
		}
		const limitT = best ? best.t : maxDist;
		const step = .25;
		let prevX = ox;
		let prevY = oy;
		let prevZ = oz;
		const catwalks = this.level.catwalks;
		for (let t = step; t <= limitT; t += step) {
			const px = ox + dx * t;
			const py = oy + dy * t;
			const pz = oz + dz * t;
			for (let i = 0; i < catwalks.length; i++) {
				const cw = catwalks[i];
				const topY = this.level.catwalkTopAt(cw, px, pz, 0);
				if (topY !== null) {
					const botY = topY - cw.thickness;
					if (py <= topY && py >= botY) {
						if (prevY > topY) return {
							t,
							x: px,
							y: topY,
							z: pz,
							nx: 0,
							ny: 1,
							nz: 0,
							kind: "floor"
						};
						if (prevY < botY) return {
							t,
							x: px,
							y: botY,
							z: pz,
							nx: 0,
							ny: -1,
							nz: 0,
							kind: "ceil"
						};
						const hLen = horiz || 1;
						return {
							t,
							x: px,
							y: py,
							z: pz,
							nx: -dx / hLen,
							ny: 0,
							nz: -dz / hLen,
							kind: "wall"
						};
					}
				}
			}
			const ry = this.level.roofAt(px, pz);
			if (ry !== null) {
				if (prevY > ry && py <= ry) return {
					t,
					x: px,
					y: ry,
					z: pz,
					nx: 0,
					ny: 1,
					nz: 0,
					kind: "floor"
				};
				if (!this.level.isSolidAt(px, pz) && prevY < ry - .03 && py >= ry - .03) return {
					t,
					x: px,
					y: ry - .03,
					z: pz,
					nx: 0,
					ny: -1,
					nz: 0,
					kind: "ceil"
				};
			}
			const fl = this.level.floorAt(px, pz);
			if (py <= fl) {
				const prevFl = this.level.floorAt(prevX, prevZ);
				if (prevY < fl - .15 && prevFl < fl - .15) {
					const hLen = horiz || 1;
					return {
						t,
						x: px,
						y: py,
						z: pz,
						nx: -dx / hLen,
						ny: 0,
						nz: -dz / hLen,
						kind: "wall"
					};
				}
				return {
					t,
					x: px,
					y: fl,
					z: pz,
					nx: 0,
					ny: 1,
					nz: 0,
					kind: "floor"
				};
			}
			const cl = this.level.ceilAtForY(px, pz, prevY);
			if (py >= cl) return {
				t,
				x: px,
				y: cl,
				z: pz,
				nx: 0,
				ny: -1,
				nz: 0,
				kind: "ceil"
			};
			prevX = px;
			prevY = py;
			prevZ = pz;
		}
		return best;
	}
};

export { intersectRayAabb, Physics };
