// Turns the browser game's title (letters and bat wings) into pictures: PAGE=l.js node serve.mjs
import { TitleLogo } from "./src/components/TitleLogo.js";
const box = document.createElement("div"); box.innerHTML = TitleLogo({}); const svg = box.querySelector("svg"); svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
const K = 2, PAD = 40, log = (m) => fetch("/log", { method: "POST", body: String(m) });
/** One layer: keep only what `keep` leaves in a copy of the title, cut out x, y, w, h of it. */
async function layer(name, x, y, w, h, keep) {
	const s = svg.cloneNode(true); keep(s); s.setAttribute("viewBox", `${x} ${y} ${w} ${h}`); s.setAttribute("width", w * K); s.setAttribute("height", h * K); s.removeAttribute("class");
	const im = new Image(); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(s)); await im.decode();
	const c = document.createElement("canvas"); c.width = w * K; c.height = h * K; c.getContext("2d").drawImage(im, 0, 0, w * K, h * K);
	await fetch("/save?n=tex/" + name + ".png", { method: "POST", body: await new Promise((r) => c.toBlob(r)) }); await log(name + " " + [x, y, w, h]);
}
(async () => {
	try {
		const [, , W, H] = svg.getAttribute("viewBox").split(" ").map(Number); log("size " + W + " " + H);
		const kids = (s) => [...s.children].filter((e) => e.tagName !== "defs");
		const only = (s, i) => kids(s).forEach((e, k) => { if (k !== i) e.remove(); });
		const wing = (pick) => (s) => { only(s, 0); const g = s.querySelector(".sa-wing-l > g") || s.querySelector(".sa-wing-l"); [...g.children].forEach((e, k, a) => { const tip = e.classList.contains("sa-wing-tip"), at = a.findIndex((q) => q.classList.contains("sa-wing-tip")); if (!pick(k - at)) e.remove(); }); };
		await layer("title_wing_skin", -PAD, -PAD, 500, H + PAD * 2, wing((k) => k < 0));
		await layer("title_wing_tip", -PAD, -PAD, 500, H + PAD * 2, wing((k) => k === 0));
		await layer("title_wing_arm", -PAD, -PAD, 500, H + PAD * 2, wing((k) => k > 0));
		await layer("title_glow", 0, -PAD, W, H + PAD * 2, (s) => only(s, 2));
		await layer("title_name", 0, -PAD, W, H + PAD * 2, (s) => kids(s).forEach((e, k) => { if (k < 3) e.remove(); }));
	} catch (e) { await log("ERROR " + e.stack); }
	fetch("/quit", { method: "POST" });
})();
