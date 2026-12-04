let node_fs = require("node:fs");
let node_os = require("node:os");
let node_path = require("node:path");
// statusline/ansi.ts
function depthOf(env) {
	if ((env["NO_COLOR"] ?? "") !== "") return "none";
	const ct = (env["COLORTERM"] ?? "").toLowerCase();
	if (ct === "truecolor" || ct === "24bit") return "truecolor";
	if (env["WT_SESSION"] !== void 0) return "truecolor";
	if (/^(iTerm\.app|WezTerm|vscode|ghostty|Hyper)$/.test(env["TERM_PROGRAM"] ?? "")) return "truecolor";
	if (/(kitty|ghostty|wezterm|alacritty|foot|direct|truecolor)/.test(env["TERM"] ?? "")) return "truecolor";
	return "256";
}
const channel = (h, i) => Number.parseInt(h.slice(i, i + 2), 16);
const rgb = (h) => [
	channel(h, 1),
	channel(h, 3),
	channel(h, 5)
];
const LEVELS = [
	0,
	95,
	135,
	175,
	215,
	255
];
const near = (v) => LEVELS.reduce((best, l, i) => Math.abs(l - v) < Math.abs((LEVELS[best] ?? 0) - v) ? i : best, 0);
const dist = (a, b) => a.reduce((n, x, i) => n + (x - (b[i] ?? 0)) ** 2, 0);
function xterm256(hex) {
	const c = rgb(hex);
	const [r, g, b] = [
		near(c[0]),
		near(c[1]),
		near(c[2])
	];
	const cube = 16 + 36 * r + 6 * g + b;
	const cubeRgb = [
		LEVELS[r] ?? 0,
		LEVELS[g] ?? 0,
		LEVELS[b] ?? 0
	];
	const avg = (c[0] + c[1] + c[2]) / 3;
	const gi = Math.max(0, Math.min(23, Math.round((avg - 8) / 10)));
	const grey = 8 + 10 * gi;
	return dist(c, [
		grey,
		grey,
		grey
	]) < dist(c, cubeRgb) ? 232 + gi : cube;
}
const color = (hex, layer, depth) => depth === "truecolor" ? `\x1b[${layer};2;${rgb(hex).join(";")}m` : `\x1b[${layer};5;${xterm256(hex)}m`;
const CONTROLS = /[\x00-\x1f\x7f-\x9f]/g;
const printable = (text) => text.replaceAll(CONTROLS, "");
const ansi = (segs, depth) => depth === "none" ? segs.map((x) => printable(x.t)).join("") : segs.map((x) => `\x1b[0m${x.b === true ? "\x1B[1m" : ""}${x.fg !== void 0 ? color(x.fg, 38, depth) : ""}${x.bg !== void 0 ? color(x.bg, 48, depth) : ""}${printable(x.t)}`).join("") + "\x1B[0m";
// hooks/shared/calls/fields.ts
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
// hooks/shared/look/width.ts
const ANSI = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~]/g;
const graphemes = new Intl.Segmenter(void 0, { granularity: "grapheme" });
const ZERO_WIDTH = /^[\p{M}\p{Cf}\p{Cc}]+$/u;
const FLAG = /^\p{Regional_Indicator}\p{Regional_Indicator}$/u;
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const EMOJI_PRESENTATION = /^\p{Emoji_Presentation}/u;
const VS15 = "︎";
const VS16 = "️";
const KEYCAP = "⃣";
const ZWJ = "‍";
const WIDE = [
	[4352, 4447],
	[11904, 12350],
	[12353, 13311],
	[13312, 19903],
	[19968, 40959],
	[40960, 42191],
	[44032, 55203],
	[63744, 64255],
	[65072, 65103],
	[65280, 65376],
	[65504, 65510],
	[131072, 196605],
	[196608, 262141]
];
function stripAnsi(s) {
	return s.replace(ANSI, "");
}
function clusterCells(cluster) {
	if (ZERO_WIDTH.test(cluster)) return 0;
	if (cluster.includes(VS15)) return 1;
	if (cluster.includes(VS16) || cluster.includes(KEYCAP) || FLAG.test(cluster)) return 2;
	if (cluster.includes(ZWJ) && PICTOGRAPHIC.test(cluster)) return 2;
	if (EMOJI_PRESENTATION.test(cluster)) return 2;
	const first = cluster.codePointAt(0);
	if (first === void 0) throw new Error("cells: the grapheme segmenter returned an empty cluster");
	return WIDE.some(([lo, hi]) => first >= lo && first <= hi) ? 2 : 1;
}
const ONE_CELL_RANGES = [
	[32, 126],
	[160, 172],
	[174, 591],
	[8208, 8231],
	[8240, 8286],
	[8304, 8351],
	[9472, 9631]
];
const hex = (cp) => `\\u${cp.toString(16).padStart(4, "0")}`;
const ONE_CELL$1 = new RegExp(`^[${ONE_CELL_RANGES.map(([lo, hi]) => `${hex(lo)}-${hex(hi)}`).join("")}]*$`, "u");
function takesFastPath(s) {
	return ONE_CELL$1.test(s);
}
function widthOf$1(s) {
	return takesFastPath(s) ? s.length : segmentedWidth(s);
}
function segmentedWidth(s) {
	let total = 0;
	for (const { segment } of graphemes.segment(stripAnsi(s))) total += clusterCells(segment);
	return total;
}
// hooks/shared/look/paths.ts
function headOf$1(s, n) {
	let out = "";
	let w = 0;
	for (const ch of s) {
		const cw = widthOf$1(ch);
		if (w + cw > n) break;
		out += ch;
		w += cw;
	}
	return out;
}
function cutTitle(t, n) {
	if (widthOf$1(t) <= n) return t;
	if (n <= 1) return n === 1 ? "…" : "";
	return `${headOf$1(t, n - 1)}…`;
}
// hooks/shared/look/palette.ts
const TOKEN = {
	bg: "#0B0B0E",
	surface: "#14141B",
	code: "#0F0F14",
	codeHead: "#16161D",
	pane: "#0D0E12",
	paneCard: "#13141A",
	hairline: "#1E1E26",
	spine: "#24242E",
	textBright: "#ECECF1",
	text: "#B2B2BC",
	muted: "#7C7C88",
	dim: "#5E5E6A",
	accent: "#FAB387",
	machine: "#7EC8BE",
	machineDim: "#4E7A75",
	ok: "#96D292",
	err: "#EC84A0",
	warn: "#E8B98A",
	agent: "#B4A0DE",
	link: "#8FB8DE",
	barDone: "#3F6E68",
	wordmark: "#3A4846",
	wordmarkVersion: "#56706B"
};
const TINT = {
	addedLine: "#111B15",
	addedWord: "#1D3A28",
	removedLine: "#1D1317",
	removedWord: "#3A1E27",
	errCard: "#1A1216",
	zebra: "#121218",
	drawer: "#121219",
	selected: "#1E1E26",
	dividerFocused: "#2A2A34"
};
const STATUS = {
	slab: "#111117",
	tileCalm: "#17171F",
	tileWarm: "#1E1A15",
	tileHot: "#22161C",
	edgeCalm: "#2E5A55",
	meterOff: TINT.dividerFocused,
	meterQuarter: "#3A3A47",
	rule: TINT.dividerFocused,
	effortOff: "#2C2C37",
	label: "#7A7A86",
	faint: "#6E6E7A",
	eyeCalm: "#5BEBA6",
	eyeWarm: TOKEN.accent,
	eyeHot: "#D7263D"
};
const GHOST_ROWS = [
	"#A29DB0",
	"#4F4B59",
	"#403D49",
	"#35323D"
];
const ICON = {
	branch: "",
	pr: "",
	bolt: ""
};
const ICON_W = 2;
const BAR = "▮";
const TG = 1;
const EFFORT = {
	low: 1,
	medium: 2,
	high: 3,
	xhigh: 4,
	max: 5
};
const toneOf = (p) => p < 60 ? "calm" : p < 85 ? "warm" : "hot";
const COLOR = {
	calm: TOKEN.machine,
	warm: TOKEN.warn,
	hot: TOKEN.err
};
const TILE = {
	calm: STATUS.tileCalm,
	warm: STATUS.tileWarm,
	hot: STATUS.tileHot
};
const EDGE = {
	calm: STATUS.edgeCalm,
	warm: TOKEN.warn,
	hot: TOKEN.err
};
const EYE = {
	calm: STATUS.eyeCalm,
	warm: STATUS.eyeWarm,
	hot: STATUS.eyeHot
};
const len = (segs) => segs.reduce((n, x) => n + cellsOf(x.t), 0);
const ONE_CELL = /^[\x20-\x7e\u2014\u2212\u2190-\u21ff\u2500-\u25ff\ue000-\uf8ff]*$/;
const cellsOf = (t) => ONE_CELL.test(t) ? t.length : widthOf$1(t);
const sp = (n) => n > 0 ? [{ t: " ".repeat(n) }] : [];
function fit(segs, w) {
	const n = len(segs);
	if (n > w) throw new Error(`overflow ${n}>${w}: ${segs.map((x) => x.t).join("")}`);
	return [...segs, ...sp(w - n)];
}
function clip(segs, w) {
	if (len(segs) <= w) return segs;
	const out = [];
	let room = w;
	for (const x of segs) {
		const n = cellsOf(x.t);
		if (n > room) {
			out.push({
				...x,
				t: cutTitle(x.t, room)
			});
			break;
		}
		out.push(x);
		room -= n;
	}
	return out;
}
const lr = (l, r, w) => fit([
	...l,
	...sp(Math.max(1, w - len(l) - len(r))),
	...r
], w);
const onbg = (segs, bg) => segs.map((x) => x.bg === void 0 ? {
	...x,
	bg
} : x);
const worst = (f) => Math.max(f.ctx.pct ?? 0, f.five.pct ?? 0, f.week.pct ?? 0);
function mark(pressure) {
	const pixels = [
		".####.",
		"#W##W#",
		"######",
		"#.##.#"
	];
	const eye = EYE[toneOf(pressure)];
	const at = (r, c) => {
		const k = pixels[r]?.[c];
		return k === "#" ? GHOST_ROWS[r] ?? null : k === "W" ? eye : null;
	};
	const halves = (a, b) => {
		const row = [];
		for (let c = 0; c < 6; c++) {
			const top = at(a, c);
			const bot = at(b, c);
			if (top !== null && bot !== null && top === bot) row.push({
				t: "█",
				fg: top
			});
			else if (top !== null && bot !== null) row.push({
				t: "▀",
				fg: top,
				bg: bot
			});
			else if (top !== null) row.push({
				t: "▀",
				fg: top
			});
			else if (bot !== null) row.push({
				t: "▄",
				fg: bot
			});
			else row.push({ t: " " });
		}
		return row;
	};
	return [halves(0, 1), halves(2, 3)];
}
function meter(p, w, pace, bg) {
	const f = Math.round(p / 100 * w);
	const k = pace === null ? -1 : Math.min(w - 1, Math.floor(pace / 100 * w));
	const q = new Set([
		.25,
		.5,
		.75
	].map((x) => Math.round(w * x)));
	const out = [];
	for (let i = 0; i < w; i++) {
		const fg = i === k ? TOKEN.textBright : i < f ? COLOR[toneOf(p)] : q.has(i) ? STATUS.meterQuarter : STATUS.meterOff;
		out.push({
			t: BAR,
			fg,
			bg
		});
	}
	return out;
}
const icon = (o, k, fg) => o.icons ? [{
	t: `${ICON[k]} `,
	fg
}] : [];
const kfmt = (n) => n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n);
function left(f, wide, icons) {
	const o = {
		icons,
		slab: false
	};
	const effortN = EFFORT[f.effort] ?? 0;
	const model = [[{
		t: f.model,
		fg: TOKEN.textBright,
		b: true
	}], [...Array.from({ length: 5 }, (_, i) => ({
		t: BAR,
		fg: i < effortN ? TOKEN.accent : STATUS.effortOff
	})), ...wide && f.effort !== "" ? [{
		t: ` ${f.effort}`,
		fg: STATUS.label
	}] : []]];
	const repo = [[{
		t: f.repo,
		fg: TOKEN.textBright,
		b: true
	}], f.branch === "" ? [] : [
		...icon(o, "branch", TOKEN.machineDim),
		{
			t: f.branch,
			fg: TOKEN.machine
		},
		...f.dirty ? [{
			t: " ●",
			fg: TOKEN.accent
		}] : []
	]];
	if (f.pr !== null) {
		const color = f.pr.state === "changes requested" ? TOKEN.err : TOKEN.warn;
		return [
			model,
			repo,
			[[...icon(o, "pr", color), {
				t: `PR #${f.pr.n}`,
				fg: TOKEN.textBright,
				b: true
			}], [{
				t: wide ? f.pr.state : f.pr.state.split(" ")[0] ?? "",
				fg: color
			}]]
		];
	}
	return [
		model,
		repo,
		[f.added === 0 && f.removed === 0 ? [{
			t: "no edits yet",
			fg: STATUS.faint
		}] : [{
			t: `+${kfmt(f.added)}`,
			fg: TOKEN.ok
		}, {
			t: ` −${kfmt(f.removed)}`,
			fg: TOKEN.err
		}], f.cache !== null ? wide ? [...icon(o, "bolt", TOKEN.machineDim), {
			t: `cache ${f.cache}`,
			fg: STATUS.label
		}] : [{
			t: "cache",
			fg: STATUS.label
		}] : f.elapsed !== null ? [{
			t: (wide ? "session " : "") + f.elapsed,
			fg: STATUS.label
		}] : []]
	];
}
function render(f, w, o) {
	if (w < 90) return [[{ t: fallback(f, w) }]];
	const wide = w >= 140;
	const [g1, g2] = mark(worst(f));
	const [model, repo, ch] = left(f, wide, o.icons);
	const [mW, rW, cW] = left(f, wide, true).map(([a, b]) => Math.max(len(a), len(b)));
	const prSlot = ICON_W + `PR #${f.pr?.n ?? 23}`.length;
	let modelW = Math.max(wide ? 12 : 8, mW ?? 0);
	let repoW = rW ?? 0;
	const chW = Math.max(wide ? 17 : 8, prSlot, cW ?? 0);
	const g = wide ? {
		mark: 4,
		rule: 3,
		tiles: 3
	} : {
		mark: 2,
		rule: 1,
		tiles: 2
	};
	const margin = o.slab ? 2 : 0;
	const fixed = () => margin + 6 + modelW + repoW + chW + g.mark + (wide ? 2 * (2 * g.rule + 1) : 4 * g.rule) + g.tiles;
	while (w - fixed() - 2 < 42 && Math.max(modelW, repoW) > 8) if (modelW >= repoW) modelW--;
	else repoW--;
	const cols = [
		[
			model[0],
			model[1],
			modelW
		],
		[
			repo[0],
			repo[1],
			repoW
		],
		[
			ch[0],
			ch[1],
			chW
		]
	];
	const tw = Math.floor((w - fixed() - 2) / 3);
	if (wide && tw > 54) g.rule += Math.min(2, Math.floor((w - fixed() - 2 - 162) / 4));
	const l1 = [...sp(margin), ...g1];
	const l2 = [...sp(margin), ...g2];
	for (const [i, [a, b, cw]] of cols.entries()) {
		const sep = i === 0 ? sp(g.mark) : wide ? [
			...sp(g.rule),
			{
				t: "│",
				fg: STATUS.rule
			},
			...sp(g.rule)
		] : sp(2 * g.rule);
		l1.push(...sep, ...fit(clip(a, cw), cw));
		l2.push(...sep, ...fit(clip(b, cw), cw));
	}
	l1.push(...sp(g.tiles));
	l2.push(...sp(g.tiles));
	const avail = w - len(l1) - 2;
	const base = Math.floor(avail / 3);
	const extra = avail % 3;
	const tiles = [
		[
			"context",
			"ctx",
			f.ctx
		],
		[
			"5-hour",
			"5h",
			f.five
		],
		[
			"week",
			"wk",
			f.week
		]
	];
	for (const [i, [name, short, r]] of tiles.entries()) {
		const tileW = base + (i < extra ? 1 : 0);
		const known = r.pct !== null;
		const p = r.pct ?? 0;
		const reset = known ? r.reset : null;
		const isLimit = name !== "context";
		const isReached = isLimit && known && r.state === "reached";
		const isAlmost = isLimit && known && !isReached && p >= 85;
		const pace = known && !isAlmost && !isReached ? r.pace : null;
		const tone = toneOf(p);
		const bg = TILE[tone];
		const inner = tileW - 5;
		const val = known ? fit([{
			t: String(p),
			fg: p < 60 ? TOKEN.textBright : COLOR[tone],
			b: true
		}, {
			t: "%",
			fg: p < 60 ? STATUS.faint : COLOR[tone]
		}], 4) : fit([{
			t: "—",
			fg: STATUS.faint
		}], 4);
		const labels = (wide ? [name, short] : [short]).map((x) => ` ${x.toUpperCase()}`);
		const resetSegs = (full) => reset !== null ? [{
			t: full ? `↻ ${reset}` : `↻${reset.split(" ")[0] ?? ""}`,
			fg: STATUS.faint
		}] : [];
		const notes = [];
		if (p >= 85 && name === "context") notes.push([{
			t: "compacts at 95%",
			fg: TOKEN.warn
		}], [{
			t: "at 95%",
			fg: TOKEN.warn
		}]);
		if (isAlmost) {
			const leftSeg = {
				t: `${leftText(r.left ?? 100 - p)} left`,
				fg: TOKEN.err
			};
			notes.push(...reset === null ? [] : [[
				leftSeg,
				{
					t: " ",
					fg: STATUS.faint
				},
				...resetSegs(true)
			], [
				leftSeg,
				{
					t: " ",
					fg: STATUS.faint
				},
				...resetSegs(false)
			]], [leftSeg]);
		}
		if (reset !== null && (wide || p >= 85)) notes.push(resetSegs(true), resetSegs(false));
		if (isLimit && r.state === "new") notes.push([{
			t: "new window",
			fg: STATUS.faint
		}]);
		notes.push([]);
		let lab = [];
		let meta = [];
		pick: for (const l of labels) for (const m of notes) if (len(val) + l.length + 1 + len(m) <= inner) {
			lab = [{
				t: l,
				fg: p < 85 ? STATUS.label : TOKEN.err
			}];
			meta = m;
			break pick;
		}
		const head = isReached ? reachedSegs(reset, inner) : lr([...val, ...lab], meta, inner);
		const sep = i > 0 ? sp(TG) : [];
		const edge = {
			t: "▏",
			fg: EDGE[tone],
			bg
		};
		l1.push(...sep, edge, ...onbg([
			...sp(2),
			...head,
			...sp(2)
		], bg));
		l2.push(...sep, edge, ...onbg(sp(2), bg), ...meter(p, inner, pace, bg), ...onbg(sp(2), bg));
	}
	if (len(l1) !== w || len(l2) !== w) throw new Error(`row width ${len(l1)}/${len(l2)} != ${w}`);
	return o.slab ? [onbg(l1, STATUS.slab), onbg(l2, STATUS.slab)] : [l1, l2];
}
const leftText = (points) => points < 1 ? "<1%" : `${Math.ceil(points)}%`;
const limitWord = (t) => ({
	t,
	fg: TOKEN.err,
	b: true
});
const limitWhen = (t) => ({
	t,
	fg: TOKEN.err
});
function reachedSegs(reset, inner) {
	return fit((reset === null ? [[limitWord("LIMIT REACHED")]] : [
		[limitWord("LIMIT REACHED"), limitWhen(` · resets ${/\d/.test(reset) ? "in " : ""}${reset}`)],
		[limitWord("LIMIT REACHED"), limitWhen(` · ↻ ${reset}`)],
		[limitWord("LIMIT"), limitWhen(` ↻ ${reset}`)],
		[limitWord("LIMIT"), limitWhen(` ↻${reset.split(" ")[0] ?? ""}`)]
	]).find((f) => len(f) <= inner) ?? [limitWord("LIMIT")], inner);
}
const pctText = (r) => r.state === "reached" ? "LIMIT" : r.pct === null ? "—" : `${r.pct}%`;
function fallback(f, w) {
	return cutTitle(`${f.model} · ${f.repo}${f.branch !== "" ? ` ${f.branch}` : ""}${f.dirty ? " ●" : ""} · ctx ${pctText(f.ctx)} · 5h ${pctText(f.five)} · wk ${pctText(f.week)}`, w);
}
// statusline/facts.ts
const FIVE_HOURS = 18e6;
const SEVEN_DAYS = 6048e5;
const DAYS = [
	"Sun",
	"Mon",
	"Tue",
	"Wed",
	"Thu",
	"Fri",
	"Sat"
];
const obj = (v) => isRecord(v) ? v : {};
const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const str = (v) => typeof v === "string" ? v : null;
const pct = (v) => {
	const n = num(v);
	return n === null ? null : Math.max(0, Math.min(100, Math.round(n)));
};
const toMs = (v) => {
	const n = num(v);
	if (n !== null) return n < 0xe8d4a51000 ? n * 1e3 : n;
	const s = str(v);
	if (s === null) return null;
	const t = Date.parse(s);
	return Number.isNaN(t) ? null : t;
};
const dur = (ms) => {
	const m = Math.max(0, Math.round(ms / 6e4));
	if (m < 60) return `${m}m`;
	const h = Math.floor(m / 60);
	return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
function limit(l, windowMs, now) {
	const raw = num(l?.used_percentage);
	const at = toMs(l?.resets_at);
	if (raw !== null && at !== null && at <= now) return {
		pct: null,
		reset: null,
		pace: null,
		state: "new"
	};
	if (raw === null) return {
		pct: null,
		reset: null,
		pace: null
	};
	const isReached = raw >= 100;
	const used = isReached ? 100 : raw >= 85 ? Math.min(99, Math.round(raw)) : pct(raw) ?? 0;
	const told = isReached ? { state: "reached" } : raw >= 85 ? { left: 100 - raw } : {};
	if (at === null) return {
		pct: used,
		reset: null,
		pace: null,
		...told
	};
	const left = at - now;
	return {
		pct: used,
		reset: left > 864e5 ? DAYS[new Date(at).getDay()] ?? null : dur(left),
		pace: Math.max(0, Math.min(100, (windowMs - left) / windowMs * 100)),
		...told
	};
}
function cacheLeft(pc, now) {
	if (!isRecord(pc)) return null;
	if (pc["warm"] === false) return "cold";
	const at = toMs(pc["expires_at"]);
	if (at === null) return null;
	return at > now ? dur(at - now) : "cold";
}
function prOf(pr) {
	const p = obj(pr);
	const n = num(p["number"]);
	const state = str(p["review_state"]);
	if (n === null) return null;
	if (state === "changes_requested") return {
		n,
		state: "changes requested"
	};
	if (state === "pending") return {
		n,
		state: "pending"
	};
	return null;
}
function limitsOf(live, cached) {
	const l = obj(live);
	const one = (key) => windowOf(l[key]) ?? cached?.[key] ?? null;
	if (!isRecord(l["five_hour"]) && !isRecord(l["seven_day"]) && cached === null) return {};
	return {
		five_hour: one("five_hour"),
		seven_day: one("seven_day")
	};
}
const windowOf = (v) => isRecord(v) ? {
	used_percentage: v["used_percentage"],
	resets_at: v["resets_at"]
} : null;
const EFFORTS = new Set([
	"low",
	"medium",
	"high",
	"xhigh",
	"max"
]);
const short = (s, n) => s.length <= n && /^[\x20-\x7e]*$/.test(s);
const baseName = (p) => p.split(/[\\/]/).findLast(Boolean) ?? "";
function factsOf(json, git, limits, now) {
	const j = obj(json);
	const ws = obj(j["workspace"]);
	const dir = str(ws["current_dir"]) ?? str(j["cwd"]) ?? "";
	const repo = str(obj(ws["repo"])["name"]) ?? baseName(str(ws["project_dir"]) ?? dir);
	const model = obj(j["model"]);
	const name = (str(model["display_name"]) ?? str(model["id"]) ?? "Claude").replace(/^Claude\s+/i, "");
	const level = str(obj(j["effort"])["level"]) ?? "";
	const cost = obj(j["cost"]);
	const duration = num(cost["total_duration_ms"]) ?? 0;
	const branch = str(obj(j["worktree"])["branch"]) ?? git?.branch ?? "";
	return {
		model: short(name, 24) ? name : headOf$1(name, 24),
		effort: EFFORTS.has(level) ? level : "",
		repo: short(repo, 24) ? repo : headOf$1(repo, 24),
		branch: short(branch, 20) ? branch : cutTitle(branch, 20),
		dirty: git?.dirty ?? false,
		added: Math.max(0, num(cost["total_lines_added"]) ?? 0),
		removed: Math.max(0, num(cost["total_lines_removed"]) ?? 0),
		pr: prOf(j["pr"]),
		cache: cacheLeft(j["prompt_cache"], now),
		elapsed: duration >= 6e4 ? dur(duration) : null,
		ctx: {
			pct: pct(obj(j["context_window"])["used_percentage"]),
			reset: null,
			pace: null
		},
		five: limit(limits.five_hour, FIVE_HOURS, now),
		week: limit(limits.seven_day, SEVEN_DAYS, now)
	};
}
function overlay(base, top) {
	if (!isRecord(base) || !isRecord(top)) return top;
	const out = { ...base };
	for (const [k, v] of Object.entries(top)) out[k] = overlay(base[k], v);
	return out;
}
// hooks/shared/program.ts
const isWindowsOs = (platform) => platform === "win32" || platform === "windows";
function programPlaces(name, path, platform) {
	const isWindows = isWindowsOs(platform);
	const file = isWindows ? `${name}.exe` : name;
	const isAbsolute = (dir) => isWindows ? /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(dir) : dir.startsWith("/");
	return (path ?? "").split(isWindows ? ";" : ":").filter(isAbsolute).map((dir) => `${dir.replace(/[\\/]+$/, "")}${isWindows ? "\\" : "/"}${file}`);
}
function widthOf(env) {
	const cols = Number(env["COLUMNS"]) || 160;
	const padding = Number(env["GF_PADDING"] ?? 0) || 0;
	const max = Number(env["GF_MAXW"]) || 210;
	return Math.min(cols - 4 - 2 * padding, max);
}
function cacheDir(env, platform = process.platform, home = (0, node_os.homedir)()) {
	if (platform === "win32") {
		const local = env["LOCALAPPDATA"];
		return node_path.win32.join(local !== void 0 && node_path.win32.isAbsolute(local) ? local : node_path.win32.join(home, "AppData", "Local"), "ghostframe", "cache");
	}
	if (platform === "darwin") return node_path.posix.join(home, "Library", "Caches", "ghostframe");
	const xdg = env["XDG_CACHE_HOME"];
	return node_path.posix.join(xdg !== void 0 && node_path.posix.isAbsolute(xdg) ? xdg : node_path.posix.join(home, ".cache"), "ghostframe");
}
const cacheFile = (name, dir) => (0, node_path.join)(dir ?? cacheDir(process.env), name);
function isOwnFile(st, uid) {
	return st.isFile() && (uid === void 0 || st.uid === uid);
}
function readOwn(file) {
	let fd;
	try {
		if ((0, node_fs.lstatSync)(file).isSymbolicLink()) {
			debug(`ignored a link in the cache folder: ${file}`);
			return null;
		}
		fd = (0, node_fs.openSync)(file, node_fs.constants.O_RDONLY | (node_fs.constants.O_NOFOLLOW ?? 0));
		if (!isOwnFile((0, node_fs.fstatSync)(fd), process.getuid?.())) {
			debug(`ignored a cache file that is not this user's: ${file}`);
			return null;
		}
		return (0, node_fs.readFileSync)(fd, "utf8");
	} catch {
		return null;
	} finally {
		if (fd !== void 0) (0, node_fs.closeSync)(fd);
	}
}
function ensureDir(dir) {
	(0, node_fs.mkdirSync)(dir, {
		recursive: true,
		mode: 448
	});
}
function debug(msg) {
	if (process.env["GF_DEBUG"] !== "1") return;
	try {
		const file = cacheFile("debug.log");
		ensureDir((0, node_path.join)(file, ".."));
		(0, node_fs.appendFileSync)(file, `${new Date().toISOString()} ${msg}\n`, { mode: 384 });
	} catch {}
}
const RENAME_WAIT_MS = 10;
const isHeld = (e) => {
	const code = typeof e === "object" && e !== null && "code" in e ? e.code : void 0;
	return code === "EPERM" || code === "EBUSY" || code === "EACCES";
};
function writeAtomic(path, text, tries = 1) {
	const tmp = `${path}.${process.pid}.tmp`;
	ensureDir((0, node_path.join)(path, ".."));
	(0, node_fs.writeFileSync)(tmp, text, {
		flag: "wx",
		mode: 384
	});
	for (let n = 1;; n++) try {
		(0, node_fs.renameSync)(tmp, path);
		return;
	} catch (e) {
		if (!isHeld(e) || n >= tries) {
			(0, node_fs.rmSync)(tmp, { force: true });
			throw e;
		}
		debug(`rename ${path} refused (${String(e)}), try ${n} of ${tries}`);
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_WAIT_MS);
	}
}
const GIT_FILE_MAX = 4096;
function readSmall(file) {
	const fd = (0, node_fs.openSync)(file, node_fs.constants.O_RDONLY | (node_fs.constants.O_NONBLOCK ?? 0));
	try {
		const st = (0, node_fs.fstatSync)(fd);
		if (!st.isFile() || st.size > GIT_FILE_MAX) return void 0;
		const bytes = Buffer.alloc(st.size);
		return bytes.toString("utf8", 0, (0, node_fs.readSync)(fd, bytes, 0, st.size, 0));
	} finally {
		(0, node_fs.closeSync)(fd);
	}
}
const isRemoteGitDir = (gitDir, platform = process.platform) => platform === "win32" && /^[\\/]{2}/.test(gitDir);
function headOf(dir) {
	for (let at = dir;;) {
		const dotGit = (0, node_path.join)(at, ".git");
		let isDir;
		try {
			isDir = (0, node_fs.lstatSync)(dotGit).isDirectory();
		} catch {}
		if (isDir !== void 0) try {
			const named = isDir ? dotGit : readSmall(dotGit)?.split("\n").find((l) => l.startsWith("gitdir:"))?.slice(7).trim();
			if (named === void 0 || named.length === 0 || isRemoteGitDir(named)) return null;
			const head = readSmall((0, node_path.join)((0, node_path.isAbsolute)(named) ? "" : at, named, "HEAD"))?.trim();
			if (head === void 0) return null;
			return /^ref:\s*refs\/heads\/(.+)$/.exec(head)?.[1] ?? "detached";
		} catch {
			return null;
		}
		const up = (0, node_path.dirname)(at);
		if (up === at) return null;
		at = up;
	}
}
function gitIn(env, platform = process.platform) {
	for (const file of programPlaces("git", env["PATH"] ?? env["Path"], platform)) try {
		const st = (0, node_fs.statSync)(file);
		if (st.isFile() && (isWindowsOs(platform) || (st.mode & 73) !== 0)) return file;
	} catch {}
	return null;
}
let gitFound;
const gitPath = () => gitFound === void 0 ? gitFound = gitIn(process.env) : gitFound;
function dirtyOf(dir) {
	const bin = gitPath();
	if (bin === null) {
		debug("git is not in any absolute folder on PATH");
		return null;
	}
	const { spawnSync } = process.getBuiltinModule("node:child_process");
	const git = (...args) => {
		const r = spawnSync(bin, [
			"-c",
			"core.fsmonitor=false",
			"-C",
			dir,
			"--no-optional-locks",
			...args
		], {
			stdio: [
				"ignore",
				"pipe",
				"ignore"
			],
			encoding: "utf8",
			timeout: 800,
			windowsHide: true
		});
		return {
			code: r.status,
			out: r.stdout ?? ""
		};
	};
	const tracked = git("diff-index", "--no-ext-diff", "--no-textconv", "--quiet", "HEAD", "--");
	debug(`git diff-index ${dir}: exit ${tracked.code}`);
	if (tracked.code === 1) return true;
	const isUnborn = tracked.code !== 0 && git("rev-parse", "--verify", "--quiet", "HEAD").code === 1;
	if (tracked.code !== 0 && !isUnborn) return null;
	const rest = git("ls-files", ...isUnborn ? ["--cached"] : [], "--others", "--exclude-standard", "--directory", "--no-empty-directory");
	return rest.code === 0 ? rest.out.trim().length > 0 : null;
}
function hash(s) {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return (h >>> 0).toString(16).padStart(8, "0");
}
const gitName = (dir) => `git-${hash(dir)}.json`;
const REFRESH_WAIT_MS = 1e4;
function spawnRefresh(entry) {
	return (dir, cache) => {
		try {
			const { spawn } = process.getBuiltinModule("node:child_process");
			spawn(process.execPath, [
				...process.execArgv,
				entry,
				"--git-refresh",
				dir,
				cache
			], {
				detached: true,
				stdio: "ignore",
				windowsHide: true
			}).unref();
		} catch (e) {
			debug(`git refresh not started: ${String(e)}`);
		}
	};
}
function refreshGit(dir, now, cache) {
	const dirty = dirtyOf(dir);
	try {
		writeAtomic(cacheFile(gitName(dir), cache), JSON.stringify({
			at: now,
			dir,
			dirty
		}), 20);
	} catch (e) {
		debug(`git cache not written: ${String(e)}`);
	}
}
function gitOf(dir, now, cache, refresh) {
	const branch = headOf(dir);
	if (branch === null) return null;
	let folder;
	let file;
	try {
		folder = cache ?? cacheDir(process.env);
		file = cacheFile(gitName(dir), folder);
	} catch (e) {
		debug(`git cache folder unknown: ${String(e)}`);
		return {
			branch,
			dirty: false
		};
	}
	let c = {};
	try {
		const read = JSON.parse(readOwn(file) ?? "");
		if (isRecord(read) && read["dir"] === dir) c = read;
	} catch {}
	const age = (key) => {
		const at = c[key];
		return typeof at === "number" ? now - at : Number.POSITIVE_INFINITY;
	};
	const dirty = typeof c["dirty"] === "boolean" ? c["dirty"] : false;
	if (!(age("at") >= 0 && age("at") < 5e3) && !(age("asked") >= 0 && age("asked") < REFRESH_WAIT_MS)) try {
		writeAtomic(file, JSON.stringify({
			...c,
			dir,
			asked: now
		}));
		refresh(dir, folder);
	} catch (e) {
		if (isHeld(e)) {
			debug(`git refresh asked, its mark not written (the cache file is held): ${String(e)}`);
			refresh(dir, folder);
		} else debug(`git refresh not asked, the cache is not written: ${String(e)}`);
	}
	return {
		branch,
		dirty
	};
}
function readLimits(file) {
	try {
		const c = JSON.parse(readOwn(file ?? cacheFile("limits.json")) ?? "");
		return isRecord(c) ? c : null;
	} catch {
		return null;
	}
}
function writeLimits(limits, file) {
	try {
		writeAtomic(file ?? cacheFile("limits.json"), JSON.stringify(limits));
	} catch (e) {
		debug(`limits cache not written: ${String(e)}`);
	}
}
function iconsOn(env) {
	if (env["GF_ICONS"] === "0") return false;
	if (env["GF_ICONS"] === "1") return true;
	try {
		const dir = env["CLAUDE_CONFIG_DIR"] ?? (0, node_path.join)((0, node_os.homedir)(), ".claude");
		const s = JSON.parse((0, node_fs.readFileSync)((0, node_path.join)(dir, "settings.json"), "utf8"));
		const configs = isRecord(s) && isRecord(s["pluginConfigs"]) ? s["pluginConfigs"] : {};
		for (const [key, cfg] of Object.entries(configs)) {
			const options = isRecord(cfg) ? cfg["options"] : void 0;
			if (/^ghostframe(@|$)/.test(key) && isRecord(options) && options["statuslineIcons"] === false) return false;
		}
	} catch (e) {
		debug(`settings not read for icons: ${String(e)}`);
	}
	return true;
}
// statusline/main.ts
function main() {
	const env = process.env;
	let raw = "";
	try {
		raw = (0, node_fs.readFileSync)(0, "utf8");
	} catch (e) {
		debug(`stdin not read: ${String(e)}`);
	}
	let json = {};
	try {
		json = JSON.parse(raw.replace(/^﻿/, "") || "{}");
	} catch (e) {
		debug(`bad json: ${String(e)}`);
	}
	const fixture = env["GF_FIXTURE"];
	if (fixture !== void 0) try {
		json = overlay(json, JSON.parse((0, node_fs.readFileSync)(fixture, "utf8")));
	} catch (e) {
		debug(`fixture not read: ${String(e)}`);
	}
	const now = Date.now();
	const w = widthOf(env);
	const j = typeof json === "object" && json !== null ? json : {};
	const dir = [j.workspace?.current_dir, j.cwd].find((d) => typeof d === "string") ?? process.cwd();
	const live = limitsOf(j.rate_limits, null);
	const limits = live.five_hour && live.seven_day ? live : limitsOf(j.rate_limits, readLimits());
	if (live.five_hour || live.seven_day) writeLimits(limits);
	let facts = null;
	try {
		facts = factsOf(json, gitOf(dir, now, void 0, spawnRefresh(process.argv[1] ?? "")), limits, now);
		debug(`COLUMNS=${env["COLUMNS"]} W=${w}`);
		return render(facts, w, {
			icons: iconsOn(env),
			slab: env["GF_SLAB"] === "1"
		}).map((r) => ansi(r, depthOf(env))).join("\n");
	} catch (e) {
		debug(`fallback: ${String(e)}`);
		return facts !== null ? ansi([{ t: fallback(facts, Math.max(1, w)) }], "none") : "ghostframe";
	}
}
const [flag, refreshDir, refreshCache] = process.argv.slice(2);
if (flag === "--git-refresh" && refreshDir !== void 0) refreshGit(refreshDir, Date.now(), refreshCache);
else {
	let out = "ghostframe";
	try {
		out = main();
	} catch (e) {
		debug(`failed: ${String(e)}`);
	}
	process.stdout.write(`${out}\n`);
}

//# sourceMappingURL=statusline.js.map