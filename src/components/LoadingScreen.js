// Loading screen: black screen with the game's name and a blood-red bar.
// build.mjs puts the same screen (#bk-loading) straight into the HTML, so it already shows while the
// browser is still reading the game's code; this class takes it over and moves the bar for real.
var CSS = `
#bk-loading{position:fixed;inset:0;z-index:9999;background:#050403;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;padding:0 16px;transition:opacity .35s ease;cursor:default}
#bk-loading.bk-hide{opacity:0;pointer-events:none}
#bk-loading .bk-title{color:#d8b473;font:700 clamp(30px,7vw,72px) Georgia,serif;letter-spacing:.24em;text-indent:.24em;text-shadow:0 0 24px rgba(150,20,10,.55),0 3px 0 #000}
#bk-loading .bk-track{position:relative;width:min(80vw,520px);height:10px;border:1px solid #5a3a1c;background:#120806;overflow:hidden;box-shadow:0 0 18px rgba(0,0,0,.9) inset}
#bk-loading .bk-fill{position:absolute;inset:0 auto 0 0;width:0;background:linear-gradient(#b3160f,#5e0705);transition:width .25s ease-out}
#bk-loading .bk-fill.bk-boot{animation:bkBoot 6s cubic-bezier(.15,.7,.3,1) forwards}
#bk-loading .bk-shine{position:absolute;top:0;bottom:0;width:30%;background:linear-gradient(90deg,transparent,rgba(255,190,150,.28),transparent);animation:bkShine 1.1s linear infinite}
#bk-loading .bk-pct{color:#8a6a45;font:600 13px Georgia,serif;letter-spacing:.3em;min-height:1em}
@keyframes bkBoot{from{width:0}to{width:30%}}
@keyframes bkShine{from{transform:translateX(-110%)}to{transform:translateX(370%)}}
`;
var MARKUP = `<div class="bk-title">BLOODKEEP</div><div class="bk-track"><div class="bk-fill bk-boot"></div><div class="bk-shine"></div></div><div class="bk-pct"></div>`;

/** The same screen as plain HTML, for build.mjs to put in the page before the game's code. */
export const LOADING_HTML = `<style>${CSS}</style><div id="bk-loading">${MARKUP}</div>`;

export class LoadingScreen {
	constructor() {
		let el = document.getElementById("bk-loading");
		if (!el) {
			const st = document.createElement("style");
			st.textContent = CSS;
			document.head.appendChild(st);
			el = document.createElement("div");
			el.id = "bk-loading";
			el.innerHTML = MARKUP;
			document.body.appendChild(el);
		}
		this.el = el;
		this.fill = el.querySelector(".bk-fill");
		this.pct = el.querySelector(".bk-pct");
		this.value = 0;
		this.visible = !el.classList.contains("bk-hide");
		// the bar must never go backwards: start from wherever the HTML version had crept to
		if (this.fill.classList.contains("bk-boot")) {
			const w = this.fill.getBoundingClientRect().width / Math.max(1, this.fill.parentElement.getBoundingClientRect().width);
			this.fill.classList.remove("bk-boot");
			this.set(w);
		}
	}
	/** Show the screen with the bar at `from` (0-1). */
	show(from = 0) {
		this.value = 0;
		this.fill.style.transition = "none";
		this.set(from);
		void this.fill.offsetWidth;
		this.fill.style.transition = "";
		this.el.classList.remove("bk-hide");
		this.visible = true;
	}
	/** Move the bar to `p` (0-1). */
	set(p) {
		p = Math.max(this.value, Math.min(1, p));
		this.value = p;
		this.fill.style.width = `${(p * 100).toFixed(1)}%`;
		this.pct.textContent = `${Math.round(p * 100)}%`;
	}
	hide() {
		this.set(1);
		this.el.classList.add("bk-hide");
		this.visible = false;
	}
}

/** Wait until the browser has drawn a frame (so the bar really moves on screen). */
export function nextFrame() {
	return new Promise((resolve) => {
		let done = false;
		const go = () => {
			if (!done) {
				done = true;
				resolve();
			}
		};
		requestAnimationFrame(() => setTimeout(go, 0));
		setTimeout(go, 120); // hidden tab: no animation frames
	});
}
