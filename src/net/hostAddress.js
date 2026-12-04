// Helpers for joining a friend's Bloodkeep host directly (desktop app / LAN).
// A "host address" is what the host app shows, for example "192.168.1.5:3000".

export function normalizeHostAddress(raw) {
	let s = String(raw ?? "").trim();
	if (!s) return "";
	let secure = false;
	const scheme = s.match(/^([a-z]+):\/\//i);
	if (scheme) {
		const name = scheme[1].toLowerCase();
		secure = name === "https" || name === "wss";
		s = s.slice(scheme[0].length);
	}
	s = s.split(/[/?#]/)[0];
	const match = s.match(/^(\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+)(?::(\d{1,5}))?$/);
	if (!match) return "";
	const port = match[2] ? Number(match[2]) : 3000;
	if (!Number.isInteger(port) || port < 1 || port > 65535) return "";
	return `${secure ? "wss://" : ""}${match[1]}:${port}`;
}

export function hostAddressToWsUrl(address) {
	const clean = normalizeHostAddress(address);
	if (!clean) return "";
	if (clean.startsWith("wss://")) return `wss://${clean.slice(6)}/ws`;
	return `ws://${clean}/ws`;
}

export function hostAddressToHttpUrl(address) {
	const clean = normalizeHostAddress(address);
	if (!clean) return "";
	const secure = clean.startsWith("wss://");
	const host = secure ? clean.slice(6) : clean;
	return `${secure ? "https" : "http"}://${host}`;
}
