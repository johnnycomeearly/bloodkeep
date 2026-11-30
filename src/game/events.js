import { error, warn } from "three";
// src/game/events.ts
var EventBus = class {
	constructor() {
		this.handlers = /* @__PURE__ */ new Map();
	}
	on(event, fn) {
		let list = this.handlers.get(event);
		if (!list) {
			list = [];
			this.handlers.set(event, list);
		}
		list.push(fn);
		return () => this.off(event, fn);
	}
	off(event, fn) {
		const list = this.handlers.get(event);
		if (!list) return;
		const idx = list.indexOf(fn);
		if (idx >= 0) list.splice(idx, 1);
	}
	emit(event, payload) {
		const list = this.handlers.get(event);
		if (!list) return;
		for (let i = 0; i < list.length; i++) try {
			list[i](payload);
		} catch (err) {
			if (!this._warned) {
				this._warned = true;
				console.warn("[bloodkeep] event handler error (" + event + "):", err);
			}
		}
	}
};

export { EventBus };
