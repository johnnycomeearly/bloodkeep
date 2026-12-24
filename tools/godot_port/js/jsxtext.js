// A stand-in for React that only writes the tags as text.
const NAME = { className: "class", strokeWidth: "stroke-width", strokeLinejoin: "stroke-linejoin", strokeLinecap: "stroke-linecap", fillRule: "fill-rule", stopColor: "stop-color", stopOpacity: "stop-opacity", floodColor: "flood-color", floodOpacity: "flood-opacity", paintOrder: "paint-order", colorInterpolationFilters: "color-interpolation-filters" };
const text = (c) => Array.isArray(c) ? c.map(text).join("") : c == null || c === false ? "" : String(c);
export function jsx(type, props) {
	if (typeof type === "function") return type(props);
	const { children, ...rest } = props; return `<${type} ${Object.entries(rest).map(([k, v]) => `${NAME[k] || k}="${v}"`).join(" ")}>${text(children)}</${type}>`;
}
export const jsxs = jsx;
