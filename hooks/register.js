import { atom, read, update } from "claude-code";
// hooks/cockpit/version.ts
let version = "dev";
const pluginVersion = () => version;
async function readVersion($) {
	try {
		const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`));
		const v = typeof manifest === "object" && manifest !== null && "version" in manifest ? manifest.version : void 0;
		version = typeof v === "string" && v.length > 0 ? v : "dev";
	} catch (error) {
		$.ui.log(`cockpit: plugin manifest not read for the wordmark: ${String(error)}`, { to: "debug" });
	}
}
// hooks/shared/budget.ts
const OWN_MAX_MS = 1e3;
function ownTimeLine(hook, budget) {
	const own = budget.ms - budget.remainingMs;
	return budget.ms > 0 && Number.isFinite(budget.remainingMs) && own > OWN_MAX_MS ? `hook ${hook} ran ${Math.round(own)} ms of its own work, over the ${OWN_MAX_MS} ms guard` : void 0;
}
function noteOwnTime($, hook, budget) {
	const line = ownTimeLine(hook, budget);
	if (line !== void 0) $.ui.log(line, { to: "debug" });
}
// hooks/shared/tokens.ts
const C = {
	bg: "#0b0b0e",
	surface: "#1e1e26",
	hairline: "#2c2c36",
	rule: "#3a3a48",
	ruleStrong: "#545462",
	dim: "#4e4e5a",
	muted: "#686874",
	text: "#b2b2bc",
	textBright: "#ececf1",
	accent: "#fab387",
	link: "#8fb8de",
	web: "#7ec8be",
	agent: "#b4a0de",
	ok: "#96d292",
	warn: "#e8b98a",
	err: "#ec84a0",
	add: "#96d292",
	del: "#ec84a0"
};
// hooks/shared/layout.ts
const G = {
	cross: "+",
	hEdge: "┄",
	vEdge: "┆",
	spine: "│",
	branch: "├─",
	last: "└─",
	hang: "╰─",
	done: "●",
	running: "◐",
	interrupted: "◌",
	denied: "✕",
	ask: "◇",
	rail: "▎",
	ok: "✓",
	fail: "✗",
	ellipsis: "…",
	sep: " · "
};
function measure(columns) {
	if (columns === void 0 || !Number.isFinite(columns)) return;
	const m = Math.min(96, Math.floor(columns) - 14);
	return m >= 20 ? m : void 0;
}
function layout(columns) {
	if (columns === void 0 || !Number.isFinite(columns)) return;
	if (columns < 100) {
		const width = Math.floor(columns) - 2;
		return width >= 20 ? {
			width,
			gutter: 2,
			narrow: true
		} : void 0;
	}
	const width = measure(columns);
	return width === void 0 ? void 0 : {
		width,
		gutter: 12,
		narrow: false
	};
}
const ruleWidth = (lay) => lay === void 0 || lay.narrow ? void 0 : lay.gutter + lay.width;
// hooks/shared/look/width.ts
const ANSI$1 = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~]/g;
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
	return s.replace(ANSI$1, "");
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
const ONE_CELL = new RegExp(`^[${ONE_CELL_RANGES.map(([lo, hi]) => `${hex(lo)}-${hex(hi)}`).join("")}]*$`, "u");
function takesFastPath(s) {
	return ONE_CELL.test(s);
}
function graphemesOf(s) {
	if (takesFastPath(s)) return s.split("");
	return Array.from(graphemes.segment(s), (g) => g.segment);
}
function widthOf(s) {
	return takesFastPath(s) ? s.length : segmentedWidth(s);
}
function segmentedWidth(s) {
	let total = 0;
	for (const { segment } of graphemes.segment(stripAnsi(s))) total += clusterCells(segment);
	return total;
}
// hooks/shared/text.ts
const cellWidth = (cluster) => widthOf(cluster);
const vw = (s) => widthOf(s);
const TRAIL = /[\s.,;:!?·…—–\-/]+$/u;
const WORD_KEEP = .6;
function cutWords(s, n) {
	const chars = graphemesOf(s);
	let out = "";
	let w = 0;
	let i = 0;
	for (; i < chars.length; i++) {
		const cw = cellWidth(chars[i] ?? "");
		if (w + cw > n) break;
		out += chars[i];
		w += cw;
	}
	if (i < chars.length && !/\s/.test(chars[i] ?? "")) {
		const space = out.search(/\s\S*$/);
		if (space > 0 && vw(out.slice(0, space)) >= Math.ceil(n * WORD_KEEP)) out = out.slice(0, space);
	}
	const trimmed = out.replace(TRAIL, "");
	return trimmed.length > 0 ? trimmed : out;
}
function clip(s, n) {
	if (n <= 0) return "";
	if (vw(s) <= n) return s;
	return cutWords(s, n - 1) + G.ellipsis;
}
function hardClip(s, n) {
	if (n <= 0) return "";
	if (vw(s) <= n) return s;
	let out = "";
	let w = 0;
	for (const ch of graphemesOf(s)) {
		const cw = cellWidth(ch);
		if (w + cw > n - 1) break;
		out += ch;
		w += cw;
	}
	return out + G.ellipsis;
}
function clipMiddle(s, n) {
	if (vw(s) <= n) return s;
	if (n <= 2) return hardClip(s, n);
	const chars = graphemesOf(s);
	const keep = n - 1;
	const tail = Math.ceil(keep / 2);
	let head = "";
	let hw = 0;
	for (const ch of chars) {
		if (hw + cellWidth(ch) > keep - tail) break;
		head += ch;
		hw += cellWidth(ch);
	}
	let end = "";
	let ew = 0;
	for (let i = chars.length - 1; i >= 0; i--) {
		const ch = chars[i] ?? "";
		if (ew + cellWidth(ch) > keep - hw) break;
		end = ch + end;
		ew += cellWidth(ch);
	}
	return head + G.ellipsis + end;
}
function pad(s, n, align = "left") {
	const c = clip(s, n);
	const gap = n - vw(c);
	if (gap <= 0) return c;
	if (align === "right") return " ".repeat(gap) + c;
	if (align === "center") {
		const l = Math.floor(gap / 2);
		return " ".repeat(l) + c + " ".repeat(gap - l);
	}
	return c + " ".repeat(gap);
}
const SUP$1 = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n) => [...String(n)].map((d) => SUP$1[Number(d)] ?? d).join("");
// hooks/shared/url.ts
const HOME$1 = /^(?:[A-Za-z]:)?\/(?:Users|home)\/[^/]+(?=\/|$)/i;
const norm = (x) => x.replace(/\\/g, "/").replace(/\/+$/, "");
function relPath(p, cwd) {
	const a = norm(p);
	if (cwd !== void 0 && cwd.length > 0) {
		const b = norm(cwd);
		if (a.toLowerCase().startsWith(`${b.toLowerCase()}/`)) return a.slice(b.length + 1);
	}
	return a.replace(HOME$1, "~");
}
const HOME_VAR = /^(?:~|%USERPROFILE%|\$env:USERPROFILE|\$\{env:USERPROFILE\}|\$HOME|\$\{HOME\})(?=\/|$)/i;
const isAtHome = (path) => HOME_VAR.test(path.replaceAll("\\", "/"));
function isOffProject(shown) {
	if (/^(?:~|[A-Za-z]:|)(?:\/|$)/.test(shown)) return true;
	let depth = 0;
	for (const part of shown.split("/")) {
		depth += part === ".." ? -1 : part === "." || part === "" ? 0 : 1;
		if (depth < 0) return true;
	}
	return false;
}
function onDisk(path, cwd, home) {
	const slashed = path.replaceAll("\\", "/");
	const lead = HOME_VAR.exec(slashed)?.[0];
	if (lead !== void 0 && home === void 0) throw new Error(`no home folder to expand ${lead} in ${path}`);
	const p = lead === void 0 || home === void 0 ? slashed : `${home.replaceAll("\\", "/").replace(/\/+$/, "")}${slashed.slice(lead.length)}`;
	return /^(?:[A-Za-z]:)?\//.test(p) ? p : `${cwd.replaceAll("\\", "/").replace(/\/+$/, "")}/${p}`;
}
function clipPath(p, n) {
	if (vw(p) <= n) return p;
	const parts = p.split("/");
	const headCount = parts[0] === "~" || /^[A-Za-z]:$/.test(parts[0] ?? "") || parts[0] === "" ? 2 : 1;
	const keepTail = (lead, stop) => {
		let tail = parts[parts.length - 1] ?? "";
		if (vw(`${lead}…/${tail}`) > n) return void 0;
		for (let i = parts.length - 2; i >= stop; i--) {
			const next = `${parts[i]}/${tail}`;
			if (vw(`${lead}…/${next}`) > n) break;
			tail = next;
		}
		return `${lead}…/${tail}`;
	};
	if (parts.length > headCount + 1) {
		const withHead = keepTail(`${parts.slice(0, headCount).join("/")}/`, headCount);
		if (withHead !== void 0) return withHead;
	}
	if (parts.length > 1) {
		const bare = keepTail("", 1);
		if (bare !== void 0) return bare;
	}
	return clipMiddle(p, n);
}
function sourceLabel(url) {
	const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:www\.)?([^/?#]+)([^?#]*)/i.exec(url.trim());
	const host = cleanHost(urlHost(url) ?? m?.[1] ?? url);
	const segs = (m?.[2] ?? "").split("/").map((x) => {
		try {
			return decodeURIComponent(x);
		} catch {
			return x;
		}
	}).map((x) => x.replace(INVISIBLE, "")).filter((x) => x.length > 0);
	if (host === "github.com" && segs.length >= 2) {
		const [, repo, kind, n] = segs;
		if ((kind === "issues" || kind === "pull") && n !== void 0 && /^\d+$/.test(n)) return `${repo}#${n}`;
		if (segs.length === 2) return `${segs[0]}/${repo}`;
	}
	const meaningful = segs.map((x) => x.replace(/\.(html?|md|php|aspx?)$/i, "")).filter((x) => x.length > 0 && !/^(index|default)$/i.test(x));
	const last = meaningful[meaningful.length - 1];
	return last === void 0 ? host : `${host} · ${dropId(last)}`;
}
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;
const cleanHost = (host) => host.replace(INVISIBLE, "").replace(/^.*@/, "").replace(/^www\./i, "").toLowerCase();
function urlHost(url) {
	try {
		const { host } = new URL(url.trim());
		return host.length > 0 ? host.replace(/^www\./, "") : void 0;
	} catch {
		return;
	}
}
const TRAILING_ID = /[-_](?=[0-9a-f]*\d)[0-9a-f]{8,}$/i;
const dropId = (slug) => {
	const t = slug.replace(TRAILING_ID, "");
	return t.length > 0 ? t : slug;
};
function splitUrl(url) {
	const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/i.exec(url.trim());
	return [m?.[1] ?? url, m?.[2] ?? ""];
}
// hooks/shared/calls/fields.ts
const s$1 = (v) => typeof v === "string" && v.trim().length > 0 ? v : void 0;
const isRecord$3 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const obj$2 = (v) => isRecord$3(v) ? v : void 0;
const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : void 0;
const isObject$1 = (v) => typeof v === "object" && v !== null;
// hooks/shared/calls/describe.ts
const TEST_CMD = /(?:^|&&|\|\||[;|(\n])\s*(?:(?:\w+=\S*|time|env|sudo|exec|nohup)\s+|timeout(?:\s+-[ks]\s+[^\s-]\S*|\s+-(?![ks]\s)\S+)*\s+\d\S*\s+|nice(?:\s+-n\s+\S+)?\s+|(?:ba|z|da)?sh\s+-c\s+["']?)*(?:(?:npx|bunx|uvx|pnpm\s+exec|pnpm|yarn|npm\s+run|bun\s+run|bun|uv\s+run|poetry\s+run|pipenv\s+run|python3?\s+-m)\s+)?(?:[\w.~-]*\/)*(vitest|jest|pytest|playwright\s+test|bun\s+test|claude\s+plugin\s+test|npm\s+(?:run\s+)?test|pnpm\s+(?:run\s+)?test|yarn\s+test|cargo\s+test|go\s+test|dotnet\s+test|deno\s+test|mocha)\b(?![./])/;
const DENIED = /doesn't want to proceed|user (denied|rejected)|^\s*Permission to use .+ has been denied/im;
const GIT = String.raw`\bgit(?:\s+-[Cc]\s+\S+|\s+--[\w-]+(?:=\S+)?)*\s+`;
const GIT_COMMIT = new RegExp(`${GIT}commit\\b`);
const GIT_PUSH = new RegExp(`${GIT}push\\b`);
const COMMIT_HEAD = /^\[(?:detached HEAD|[^\]\s]+)(?: \(root-commit\))? ([0-9a-f]{7,40})\] (.+)$/m;
function mcpName(tool) {
	const m = /^mcp__(.+?)__(.+)$/.exec(tool);
	return m ? [m[1] ?? "", m[2] ?? ""] : void 0;
}
function describe(tool, input, cwd) {
	const i = obj$2(input);
	if (i === void 0) return void 0;
	const path = (k) => {
		const v = s$1(i[k]);
		return v === void 0 ? void 0 : {
			target: relPath(v, cwd),
			isPath: true
		};
	};
	switch (tool) {
		case "Read": {
			const p = path("file_path");
			return p && {
				verb: "read",
				...p
			};
		}
		case "Edit":
		case "MultiEdit": {
			const p = path("file_path");
			return p && {
				verb: "edit",
				...p
			};
		}
		case "NotebookEdit": {
			const p = path("notebook_path");
			return p && {
				verb: "edit",
				...p
			};
		}
		case "Write": {
			const p = path("file_path");
			return p && {
				verb: "write",
				...p
			};
		}
		case "Bash":
		case "PowerShell": {
			const cmd = s$1(i["command"])?.split("\n")[0]?.trim();
			const said = s$1(i["description"])?.replace(/\s+/g, " ").trim();
			return cmd === void 0 ? void 0 : {
				verb: TEST_CMD.test(cmd) ? "test" : "shell",
				target: said ?? cmd,
				isPath: false
			};
		}
		case "Grep": {
			const pat = s$1(i["pattern"]);
			const where = s$1(i["path"]) ?? s$1(i["glob"]);
			return pat === void 0 ? void 0 : {
				verb: "search",
				target: where ? `"${pat}" in ${relPath(where, cwd)}` : `"${pat}"`,
				isPath: false
			};
		}
		case "Glob": {
			const pat = s$1(i["pattern"]);
			return pat === void 0 ? void 0 : {
				verb: "find",
				target: pat,
				isPath: false
			};
		}
		case "WebFetch": {
			const url = s$1(i["url"]);
			return url === void 0 ? void 0 : {
				verb: "fetch",
				target: sourceLabel(url),
				isPath: false,
				isLabel: true,
				targetColor: C.muted
			};
		}
		case "WebSearch": {
			const q = s$1(i["query"]);
			return q === void 0 ? void 0 : {
				verb: "search",
				target: q,
				isPath: false
			};
		}
		case "Agent":
		case "Task": {
			const d = s$1(i["description"]) ?? s$1(i["subagent_type"]);
			return d === void 0 ? void 0 : {
				verb: "agent",
				target: d,
				isPath: false
			};
		}
		case "TodoWrite": return Array.isArray(i["todos"]) ? {
			verb: "todo",
			target: `${i["todos"].length} items`,
			isPath: false
		} : void 0;
		case "Skill": {
			const name = s$1(i["skill"]);
			return name === void 0 ? void 0 : {
				verb: "skill",
				target: name,
				isPath: false
			};
		}
		case "AskUserQuestion": {
			const qs = Array.isArray(i["questions"]) ? i["questions"] : [];
			const first = s$1(obj$2(qs[0])?.["question"]);
			if (first === void 0) return void 0;
			return {
				verb: "ask",
				target: qs.length > 1 ? `${qs.length} questions` : first,
				isPath: false
			};
		}
		case "ExitPlanMode": return {
			verb: "plan",
			target: "plan for review",
			isPath: false
		};
		case "EnterPlanMode": return {
			verb: "plan",
			target: "entered plan mode",
			isPath: false
		};
		case "TaskCreate": {
			const subject = s$1(i["subject"]);
			return subject === void 0 ? void 0 : {
				verb: "task",
				target: subject,
				isPath: false
			};
		}
		case "TaskUpdate": {
			const id = s$1(i["taskId"]);
			const subject = s$1(i["subject"]);
			return id === void 0 ? void 0 : {
				verb: "task",
				target: subject ? `#${id} ${subject}` : `#${id}`,
				isPath: false
			};
		}
		default: {
			const m = mcpName(tool);
			return m ? {
				verb: "mcp",
				target: `${m[0]} · ${m[1]}`,
				isPath: false
			} : void 0;
		}
	}
}
function runnerOf(command) {
	const m = TEST_CMD.exec(command);
	if (m === null) return void 0;
	return (m[1] ?? m[0]).replace(/\s+/g, " ").replace(/ run /, " ");
}
// hooks/shared/calls/tests.ts
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const NOISE = /^[ \t]*Shell cwd was reset to [^\n]*(?:\n|$)/gm;
const stripNoise = (t) => t.replace(NOISE, "");
const withoutControls = (t) => t.replace(/\r\n?/g, "\n").replace(ANSI, "");
const CONTROL$1 = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const showControls = (t) => t.replace(CONTROL$1, (c) => {
	const n = c.charCodeAt(0);
	return n < 32 ? String.fromCharCode(9216 + n) : n === 127 ? "␡" : `\\x${n.toString(16)}`;
});
const clean = (t) => stripNoise(withoutControls(t));
const countsIn = (line) => {
	const out = {};
	for (const m of line.matchAll(/(\d+)\s+(passed|passing|pass|failed|failing|fail|errors?|skipped|skip|todo|ignored|pending)\b/gi)) {
		const n = Number(m[1]);
		const word = (m[2] ?? "").toLowerCase();
		const key = word.startsWith("pass") ? "passed" : /^(fail|error)/.test(word) ? "failed" : "skipped";
		out[key] = (out[key] ?? 0) + n;
	}
	return out;
};
const full = (c) => c.passed === void 0 && c.failed === void 0 ? void 0 : {
	passed: c.passed ?? 0,
	failed: c.failed ?? 0,
	skipped: c.skipped ?? 0
};
const last = (xs) => xs[xs.length - 1];
function parseTests(raw) {
	const lines = clean(raw).split("\n");
	const vj = last(lines.filter((l) => /^\s*Tests:?\s+\d/.test(l)));
	if (vj !== void 0) return full(countsIn(vj.replace(/\d+\s+total/, "")));
	const py = last(lines.filter((l) => {
		const t = l.trimEnd();
		const count = /(?<!\d)\d+ (passed|failed|error)/.exec(t);
		return /^=+ /.test(t) && t.endsWith("=") && count !== null && / in [\d.]+s/.test(t.slice(count.index));
	}));
	if (py !== void 0) return full(countsIn(py));
	const cargo = lines.filter((l) => l.startsWith("test result: "));
	if (cargo.length > 0) return cargo.map(countsIn).reduce((a, c) => ({
		passed: a.passed + (c.passed ?? 0),
		failed: a.failed + (c.failed ?? 0),
		skipped: a.skipped + (c.skipped ?? 0)
	}), {
		passed: 0,
		failed: 0,
		skipped: 0
	});
	const dotnet = last(lines.filter((l) => /\bFailed:\s+\d+, Passed:\s+\d+/.test(l)));
	if (dotnet !== void 0) return full(countsIn(dotnet.replace(/\b(Passed|Failed|Skipped):\s+(\d+)/g, "$2 $1")));
	const deno = last(lines.filter((l) => /^(?:ok|FAILED) \| \d+ passed/.test(l.trim())));
	if (deno !== void 0) return full(countsIn(deno));
	const goLines = lines.filter((l) => /^(?:ok|FAIL)\s+\S+\s+(?:[\d.]+s|\(cached\))/.test(l));
	if (goLines.length > 0) return {
		passed: goLines.filter((l) => l.startsWith("ok")).length,
		failed: goLines.filter((l) => l.startsWith("FAIL")).length,
		skipped: 0
	};
	const tail = {};
	for (const l of lines) {
		const m = /^\s*(\d+)\s+(pass|passed|passing|fail|failed|failing|skip|skipped|pending)\b(?:\s*\([\d.]+m?s\))?\s*$/.exec(l);
		if (m !== null) Object.assign(tail, countsIn(`${m[1]} ${m[2]}`));
	}
	return full(tail);
}
// hooks/shared/look/command.ts
const PREFIX$1 = /^\s*(?:cd(?:\s+\/d)?|pushd|Set-Location(?:\s+-(?:Literal)?Path)?)\s+("[^"]*"|'[^']*'|[^\s;&]+)\s*(?:&&|;)\s*/i;
function stripCd(cmd) {
	let rest = cmd;
	let dir;
	for (let m = PREFIX$1.exec(rest); m !== null; m = PREFIX$1.exec(rest)) {
		dir = (m[1] ?? "").replace(/^["']|["']$/g, "");
		rest = rest.slice(m[0].length);
	}
	return {
		command: rest.trim(),
		dir
	};
}
// hooks/shared/look/paths.ts
const slashes = (p) => p.replace(/\\/g, "/");
const trimEnd = (p) => p.length > 1 ? p.replace(/\/+$/, "") : p;
const HOME = /^(?:[A-Za-z]:)?\/(?:Users|home)\/[^/]+(?=\/|$)/i;
function within(p, root) {
	const isDrive = /^[A-Za-z]:/.test(root);
	const a = isDrive ? p.toLowerCase() : p;
	const b = isDrive ? root.toLowerCase() : root;
	return a === b || a.startsWith(`${b}/`);
}
function showPath(p, roots = {}) {
	const a = trimEnd(slashes(p.trim()));
	if (a === "~" || a.startsWith("~/")) return a;
	if (!/^(?:[A-Za-z]:)?\//.test(a)) return a.replace(/^(?:\.\/)+/, "");
	const project = roots.project === void 0 || roots.project.length === 0 ? void 0 : trimEnd(slashes(roots.project));
	const drive = /^[A-Za-z]:/.test(project ?? "") ? a.replace(/^\/([A-Za-z])(?=\/|$)/, (_, d) => `${d.toUpperCase()}:`) : a;
	if (project !== void 0 && within(drive, project)) return drive.length === project.length ? "." : drive.slice(project.length + 1);
	const home = roots.home === void 0 || roots.home.length === 0 ? void 0 : trimEnd(slashes(roots.home));
	if (home !== void 0) return within(a, home) ? `~${a.slice(home.length)}` : a;
	return a.replace(HOME, "~");
}
function splitPath(p) {
	const at = p.lastIndexOf("/");
	return at < 0 ? {
		folder: "",
		file: p
	} : {
		folder: p.slice(0, at + 1),
		file: p.slice(at + 1)
	};
}
function headOf$1(s, n) {
	let out = "";
	let w = 0;
	for (const ch of s) {
		const cw = widthOf(ch);
		if (w + cw > n) break;
		out += ch;
		w += cw;
	}
	return out;
}
function tailOf(s, n) {
	const chars = Array.from(s);
	let out = "";
	let w = 0;
	for (let i = chars.length - 1; i >= 0; i--) {
		const cw = widthOf(chars[i] ?? "");
		if (w + cw > n) break;
		out = (chars[i] ?? "") + out;
		w += cw;
	}
	return out;
}
function middle(s, n) {
	if (n <= 1) return n === 1 ? "…" : "";
	const tail = Math.ceil((n - 1) / 2);
	return `${headOf$1(s, n - 1 - tail)}…${tailOf(s, tail)}`;
}
function keepEnds(first, between, last, sep, n) {
	let tail = last;
	if (widthOf(`${first}${sep}…${sep}${tail}`) > n) return void 0;
	for (let i = between.length - 1; i >= 0; i--) {
		const next = `${between[i] ?? ""}${sep}${tail}`;
		if (widthOf(`${first}${sep}…${sep}${next}`) > n) break;
		tail = next;
	}
	return `${first}${sep}…${sep}${tail}`;
}
function cutPath(p, n) {
	if (widthOf(p) <= n) return p;
	const parts = p.split("/");
	const file = parts.at(-1) ?? p;
	if (parts.length >= 3) {
		const lead = parts[0] === "~" || parts[0] === "" || /^[A-Za-z]:$/.test(parts[0] ?? "") ? 2 : 1;
		const first = parts.slice(0, lead).join("/");
		const kept = parts.length > lead + 1 ? keepEnds(first, parts.slice(lead, -1), file, "/", n) : void 0;
		if (kept !== void 0) return kept;
	}
	return widthOf(`…/${file}`) <= n && parts.length > 1 ? `…/${file}` : middle(p, n);
}
function cutUrl(url, n) {
	if (widthOf(url) <= n) return url;
	const m = /^([a-z][a-z0-9+.-]*:\/\/)?([^/]*)(\/.*)?$/i.exec(url);
	const host = `${m?.[1] ?? ""}${m?.[2] ?? url}`;
	const segs = (m?.[3] ?? "").split("/").filter((s) => s.length > 0);
	const last = segs.at(-1);
	if (last !== void 0 && segs.length > 1) {
		const kept = keepEnds(host, segs.slice(0, -1), last, "/", n);
		if (kept !== void 0) return kept;
	}
	return middle(url, n);
}
function cutCommand(cmd, n) {
	if (widthOf(cmd) <= n) return cmd;
	const words = cmd.split(/\s+/).filter((w) => w.length > 0);
	const lead = words.length > 2 && !(words[1] ?? "").startsWith("-") ? 2 : 1;
	if (words.length > lead + 1) {
		const kept = keepEnds(words.slice(0, lead).join(" "), words.slice(lead, -1), words.at(-1) ?? "", " ", n);
		if (kept !== void 0) return kept;
	}
	return middle(cmd, n);
}
function cutTitle(t, n) {
	if (widthOf(t) <= n) return t;
	if (n <= 1) return n === 1 ? "…" : "";
	return `${headOf$1(t, n - 1)}…`;
}
// hooks/cockpit/steps/failures.ts
const WITH_SUBCOMMANDS = new Set([
	"bun",
	"npm",
	"pnpm",
	"yarn",
	"git",
	"gh",
	"cargo",
	"go",
	"docker",
	"kubectl"
]);
const FAILURE_KINDS = new Set([
	"test",
	"shell",
	"edit",
	"write",
	"agent",
	"notebook"
]);
const canFail = (kind) => FAILURE_KINDS.has(kind);
const wordsOf = (cmd) => (cmd.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? []).map((w) => w.replace(/^["']|["']$/g, ""));
const isFlag = (w) => w.startsWith("-");
const isAssignment = (w) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(w);
const isPathLike = (w) => /[/\\]/.test(w) || /\.[A-Za-z0-9]+$/.test(w) || w.startsWith("~");
const firstCommand = (cmd) => statementsOf(cmd)[0] ?? cmd;
const PS_ASSIGNMENT = /^\s*\$[A-Za-z_][\w:]*\s*[+-]?=\s*/;
const REDIRECT$1 = /^[0-9*]?>>?/;
const isBareRedirect = (w) => /^[0-9*]?>>?$/.test(w);
const PWSH_STATEMENT = /^(?:[[($@{'"0-9]|(?:foreach|for|while|do|if|switch|try|function)\b)/i;
const BASH_STATEMENT = /^(?:[({]|(?:for|while|until|if|case|function)\b)/;
const DIR_OPTION = /^-[Cc]$|^--(?:context|namespace|git-dir|work-tree|cwd|prefix)$/;
function unwrapped(words) {
	const head = (words[0] ?? "").replace(/^.*[/\\]/, "");
	let at = 1;
	if (head === "time" || head === "nohup" || head === "env" || head === "nice") {
		const isOwn = (w) => isFlag(w) || head === "env" && isAssignment(w);
		while (at < words.length && isOwn(words[at] ?? "")) at += words[at] === "-n" ? 2 : 1;
	} else if (head === "timeout") {
		while (at < words.length && isFlag(words[at] ?? "")) at += /^-[ks]$/.test(words[at] ?? "") ? 2 : 1;
		at++;
	} else return words;
	return at < words.length ? unwrapped(words.slice(at)) : words;
}
function statementsOf(cmd, isPipeASplit = true) {
	const out = [];
	let depth = 0;
	let quote = "";
	let from = 0;
	for (let i = 0; i < cmd.length; i++) {
		const ch = cmd[i] ?? "";
		const isPipe = ch === "|" && (isPipeASplit || cmd[i + 1] === "|");
		if (quote.length > 0) {
			if (ch === quote) quote = "";
		} else if (ch === "\"" || ch === "'") quote = ch;
		else if ("([{".includes(ch)) depth++;
		else if (")]}".includes(ch)) depth = Math.max(0, depth - 1);
		else if (depth === 0 && (ch === ";" || isPipe || ch === "&" && cmd[i + 1] === "&")) {
			out.push(cmd.slice(from, i).trim());
			i += cmd[i + 1] === ch ? 1 : 0;
			from = i + 1;
		}
	}
	return [...out, cmd.slice(from).trim()].filter((s) => s.length > 0);
}
const testStatement = (statements) => statements.find((s) => TEST_CMD.test(s.replace(PS_ASSIGNMENT, "").trim()));
function firstPwshCommand(cmd) {
	for (const part of statementsOf(cmd)) {
		const assigned = part.replace(PS_ASSIGNMENT, "");
		const called = assigned.replace(/^\s*&\s+/, "");
		if (called !== assigned || !PWSH_STATEMENT.test(called.trimStart())) return called;
		if (!PS_ASSIGNMENT.test(part)) return void 0;
	}
}
function withoutRedirects(words) {
	return words.filter((w, i) => !REDIRECT$1.test(w) && !isBareRedirect(words[i - 1] ?? ""));
}
function failureKey(kind, command, file, project, shell = "bash") {
	if (kind === "edit" || kind === "write" || kind === "notebook") return {
		program: kind === "notebook" ? "edit" : kind,
		sub: "",
		target: showPath(file, { project })
	};
	const bare = stripCd(command).command;
	const stated = (kind === "test" ? testStatement(statementsOf(bare))?.replace(PS_ASSIGNMENT, "") : void 0) ?? (shell === "pwsh" ? firstPwshCommand(bare) : firstCommand(bare));
	if (stated === void 0 || shell === "bash" && BASH_STATEMENT.test(stated.trimStart())) return {
		program: shell,
		sub: "",
		target: ""
	};
	const words = unwrapped(withoutRedirects(wordsOf(stated)).filter((w, i, all) => !(isAssignment(w) && all.slice(0, i).every(isAssignment))));
	const program = (words[0] ?? "").replace(/^.*[/\\]/, "").replace(/\.(?:exe|cmd)$/i, "");
	const rest = words.slice(1).filter((_, i, all) => !(i > 0 && DIR_OPTION.test(all[i - 1] ?? "")));
	const isPluginTest = program === "claude" && rest[0] === "plugin" && rest[1] === "test";
	const subAt = isPluginTest ? 1 : WITH_SUBCOMMANDS.has(program) ? rest.findIndex((w) => !isFlag(w)) : -1;
	const sub = isPluginTest ? "plugin test" : subAt < 0 ? "" : rest[subAt] ?? "";
	const args = rest.slice(subAt + 1).filter((w) => !isFlag(w) && !(isPluginTest && /^\.[/\\]?$/.test(w)));
	const found = args.find(isPathLike) ?? (kind === "test" ? args[0] : void 0);
	return {
		program,
		sub,
		target: found === void 0 ? "" : showPath(found, { project })
	};
}
const GATE_SCRIPT = /^(?:check|test|verify)(?::[\w-]+)?$/;
function isGateCommand(command) {
	const stated = firstCommand(stripCd(command).command).replace(PS_ASSIGNMENT, "");
	const [program = "", ...rest] = unwrapped(withoutRedirects(wordsOf(stated)));
	const [verb = "", script = "", ...more] = rest.filter((w, i) => !isFlag(w) && !(i > 0 && /^--?(?:cwd|prefix|filter|dir|C)$/.test(rest[i - 1] ?? "")));
	if (program === "mise") return (verb === "run" || verb === "r") && [script, ...more].some((w) => GATE_SCRIPT.test(w));
	if (/^(?:bun|npm|pnpm|yarn)$/.test(program)) return verb === "run" && GATE_SCRIPT.test(script) || program !== "bun" && verb === "test" && script === "";
	return false;
}
function passesGate(command, output) {
	if (!statementsOf(stripCd(command).command).some(isGateCommand)) return false;
	const summary = parseTests(output);
	return summary !== void 0 && summary.failed === 0 && summary.passed > 0;
}
const keyText = (k) => `${k.program} ·${k.sub.length > 0 ? ` ${k.sub}` : ""} ·${k.target.length > 0 ? ` ${k.target}` : ""}`;
function keyOf(text) {
	const m = /^(.*?) ·(?: (.*?))? ·(?: (.*))?$/.exec(text);
	return m === null ? {
		program: text,
		sub: "",
		target: ""
	} : {
		program: m[1] ?? "",
		sub: m[2] ?? "",
		target: m[3] ?? ""
	};
}
const family = (program) => program === "write" ? "edit" : program;
function fixes(later, failed) {
	if (family(later.program) !== family(failed.program) || later.sub !== failed.sub) return false;
	if (later.target === failed.target || later.target.length === 0) return true;
	return failed.target.startsWith(`${later.target.replace(/\/+$/, "")}/`);
}
const HOOK_ERROR = /hook error: \[([^\]]*)\]:\s*([^\r\n]*)/;
const FORMATTER = /^(?:Out-String|Out-Null|Out-Host|Select-Object|Format-\w+|Tee-Object|head|tail|tee|cat|less|more)\b/i;
const REDIRECTION = /\s+[0-9*]?>>?(?:&[0-9]|\s*(?:"[^"]*"|'[^']*'|[^\s;|&]+))/g;
function subjectCommand(command, shell, isTest = false, project) {
	const chain = statementsOf(stripCd(command).command, false);
	const isBare = (s) => PS_ASSIGNMENT.test(s) && PWSH_STATEMENT.test(s.replace(PS_ASSIGNMENT, "").trimStart());
	const statement = (isTest ? testStatement(chain) : void 0) ?? (shell === "pwsh" ? chain.find((s) => !isBare(s)) : void 0) ?? chain[0] ?? "";
	const pipeline = statementsOf(shell === "pwsh" ? statement.replace(PS_ASSIGNMENT, "") : statement);
	while (pipeline.length > 1 && FORMATTER.test(pipeline.at(-1) ?? "")) pipeline.pop();
	return shownPaths(pipeline.join(" | ").replace(REDIRECTION, "").trim(), project);
}
const PATH_ARG = /(["'])((?:[A-Za-z]:[\\/]|\/[a-z]\/)[^"']*)\1|(?<![\w-])((?:[A-Za-z]:[\\/]|\/[a-z]\/)[^\s;|&"']*)/g;
function shownPaths(subject, project) {
	return subject.replace(/\s-(?:Literal)?Path\s+(?=\S)/gi, " ").replace(/\s-Confirm:\$(?:false|true)\b/gi, "").replace(PATH_ARG, (_, _q, quoted, bare) => {
		const shown = showPath(quoted ?? bare ?? "", project === void 0 ? {} : { project });
		return quoted !== void 0 && /\s/.test(shown) ? `"${shown}"` : shown;
	});
}
const COMMIT = /^git((?:\s+(?:-C(?:\s+(?:"[^"]*"(?=\s)|'[^']*'(?=\s)|(?!"[^"]*"\s|'[^']*'\s|-[\w-]+(?:=\S+)?\s)\S+))?|-(?!C\s)[\w-]+(?:=\S+)?(?=\s)))*)\s+commit\b/;
function commitIn(command) {
	const { command: rest, dir } = stripCd(command);
	for (const statement of statementsOf(rest, false)) {
		const m = COMMIT.exec(statement.replace(PS_ASSIGNMENT, "").trim());
		if (m === null || /\s--dry-run\b/.test(statement)) continue;
		return { dir: /-C\s+("[^"]*"|'[^']*'|\S+)/.exec(m[1] ?? "")?.[1]?.replace(/^["']|["']$/g, "") ?? dir };
	}
}
function commitSubject(command) {
	const { command: rest } = stripCd(command);
	for (const raw of statementsOf(rest, false)) {
		const statement = raw.replace(PS_ASSIGNMENT, "").trim();
		if (!COMMIT.test(statement) || /\s--dry-run\b/.test(statement)) continue;
		const flag = /\s(-[a-z]*m)\s+(@'|@"|"([^"]*)"|'([^']*)'|(\S+))/.exec(statement);
		if (flag === null) return (statement.split("\n")[0] ?? "").replace(REDIRECTION, "").trim();
		const isHereString = flag[2] === "@'" || flag[2] === "@\"";
		const after = rest.slice(rest.indexOf(raw) + raw.indexOf(flag[0]) + flag[0].length);
		const said = isHereString ? after.split("\n").find((l) => l.trim() !== "") ?? "" : flag[3] ?? flag[4] ?? flag[5] ?? "";
		return `${statement.slice(0, flag.index).trim()} ${flag[1]} "${said.split("\n")[0]?.trim() ?? ""}"`;
	}
}
function hookWords(text) {
	const m = HOOK_ERROR.exec(text);
	if (m === null) return void 0;
	const words = wordsOf(m[1] ?? "");
	return {
		script: (words.findLast((w) => /\.[A-Za-z0-9]+$/.test(w)) ?? words.at(-1) ?? "").replace(/^.*[/\\]/, ""),
		message: (m[2] ?? "").trim()
	};
}
function ruledStatement(command, rule) {
	const prefix = /^\w+\(([^:)]+)(?::\*)?\)$/.exec(rule.trim())?.[1]?.trim();
	if (prefix === void 0 || prefix.length === 0) return void 0;
	return statementsOf(stripCd(command).command).find((s) => s === prefix || s.startsWith(`${prefix} `));
}
const NO_MATCH = new Set([
	"grep",
	"egrep",
	"fgrep",
	"rg",
	"ag",
	"ack",
	"findstr",
	"select-string",
	"sls",
	"where-object",
	"?",
	"test",
	"["
]);
const DIFFERS = new Set(["diff", "cmp"]);
function negativeAnswer(command, exit, stderr, shell = "bash") {
	if (exit !== 1 || stderr !== void 0 && stderr.trim().length > 0) return void 0;
	const tail = statementsOf(stripCd(command).command, false).at(-1) ?? "";
	const stage = statementsOf(shell === "pwsh" ? tail.replace(PS_ASSIGNMENT, "") : tail).at(-1) ?? "";
	const words = unwrapped(withoutRedirects(wordsOf(stage)).filter((w, i, all) => !(isAssignment(w) && all.slice(0, i).every(isAssignment))));
	const program = (words[0] ?? "").replace(/^.*[/\\]/, "").replace(/\.exe$/i, "").toLowerCase();
	if (NO_MATCH.has(program) || program === "git" && words.includes("grep")) return "no match";
	if (DIFFERS.has(program)) return "differs";
	if (program === "git" && words.includes("diff") && (words.includes("--exit-code") || words.includes("--quiet"))) return "differs";
}
const SCRIPT = String.raw`(?:check|build|lint|typecheck|test|verify)(?::[\w-]+)?`;
const CHECKS = [
	/^(?:tsc|eslint|oxlint|ruff|mypy|pyright|biome|actionlint|zizmor|make|gradle|gradlew|mvn|mvnw|invoke-pester)$/i,
	new RegExp(String.raw`^mise (?:run |r )?${SCRIPT}$`),
	new RegExp(String.raw`^(?:bun|npm|pnpm|yarn) (?:run )?${SCRIPT}$`),
	/^cargo (?:build|check|test|clippy)$/,
	/^go (?:build|test|vet)$/,
	/^dotnet (?:build|test)$/,
	/^deno (?:check|lint|test)$/
];
const RUNNER = /^(?:npx|bunx|uvx|pnpm exec|pnpm dlx|yarn dlx|bun x|uv run|poetry run|python3? -m)\s+/;
function isCheckCommand(command) {
	const stated = firstCommand(stripCd(command).command).replace(PS_ASSIGNMENT, "");
	const [program = "", ...rest] = unwrapped(withoutRedirects(wordsOf(stated)).filter((w, i, all) => !(isAssignment(w) && all.slice(0, i).every(isAssignment)))).join(" ").replace(RUNNER, "").replace(/^\S*[/\\]/, "").split(" ");
	const head = [program, ...rest.filter((w) => !w.startsWith("-")).slice(0, 2)];
	if (/^prettier$/i.test(program)) return rest.includes("--check") || rest.includes("-c");
	return CHECKS.some((re) => re.test(program) || re.test(head.slice(0, 2).join(" ")) || re.test(head.join(" ")));
}
// hooks/cockpit/steps/kinds.ts
const isRecord$2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const rec = (v) => isRecord$2(v) ? v : {};
const str = (v) => typeof v === "string" && v.trim().length > 0 ? v : void 0;
const int = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : void 0;
const firstLine = (t) => t.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
const isShell = (tool) => tool === "Bash" || tool === "PowerShell";
const command = (input) => firstLine(str(rec(input)["command"]) ?? "");
const UNLISTED = new Set([
	"TodoWrite",
	"TaskCreate",
	"TaskUpdate",
	"TaskList",
	"TaskGet",
	"ToolSearch",
	"WaitForMcpServers",
	"SubagentHandback"
]);
function kindOf(tool, input) {
	if (isShell(tool)) return TEST_CMD.test(command(input)) ? "test" : "shell";
	const mcp = mcpName(tool);
	if (mcp !== void 0) return /playwright|browser/i.test(mcp[0]) || mcp[1].startsWith("browser_") ? "browser" : "mcp";
	switch (tool) {
		case "Glob":
		case "Grep":
		case "LSP": return "search";
		case "WebSearch": return "web";
		case "WebFetch": return "fetch";
		case "NotebookEdit": return "notebook";
		case "Agent":
		case "Task": return "agent";
		case "TaskCreate":
		case "TaskUpdate":
		case "TodoWrite": return "todo";
		default: return describe(tool, input)?.verb ?? tool.toLowerCase().slice(0, 8);
	}
}
const subjectOf = (tool, input, cwd) => showControls(subjectText(tool, input, cwd));
function subjectText(tool, input, cwd) {
	const i = rec(input);
	if (isShell(tool)) return commitSubject(typeof i["command"] === "string" ? i["command"] : command(input)) ?? subjectCommand(command(input), tool === "PowerShell" ? "pwsh" : "bash", kindOf(tool, input) === "test", cwd);
	switch (tool) {
		case "Read": {
			const path = relPath(str(i["file_path"]) ?? "", cwd);
			const from = int(i["offset"]);
			const count = int(i["limit"]);
			return from === void 0 ? path : count === void 0 ? `${path}:${from}` : `${path}:${from}-${from + count - 1}`;
		}
		case "WebSearch": return `"${str(i["query"]) ?? ""}"`;
		case "WebFetch": {
			const url = str(i["url"]) ?? "";
			try {
				const u = new URL(url);
				return `${u.host}${u.pathname.replace(/\/$/, "")}`;
			} catch {
				return url;
			}
		}
		case "AskUserQuestion": return str(rec(Array.isArray(i["questions"]) ? i["questions"][0] : void 0)["header"]) ?? describe(tool, input)?.target ?? "";
		default: {
			const mcp = mcpName(tool);
			if (mcp !== void 0 && kindOf(tool, input) === "browser") return [mcp[1].replace(/^browser_/, ""), str(i["element"]) ?? str(i["url"]) ?? ""].filter((x) => x.length > 0).join(" ");
			return describe(tool, input, cwd)?.target ?? "";
		}
	}
}
// hooks/shared/look/format.ts
const two = (n) => String(n).padStart(2, "0");
function clockTime(ms) {
	const d = new Date(ms);
	return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}
function rulerTime(ms, spanMs) {
	return spanMs < 12e4 ? clockTime(ms) : clockTime(ms).slice(0, 5);
}
const DAYS = [
	"Sun",
	"Mon",
	"Tue",
	"Wed",
	"Thu",
	"Fri",
	"Sat"
];
function dayWord(ms, prevMs) {
	if (prevMs === void 0 || new Date(ms).toDateString() === new Date(prevMs).toDateString()) return "";
	return DAYS[new Date(ms).getDay()] ?? "";
}
function duration(ms) {
	if (!Number.isFinite(ms) || ms < 0) return "";
	if (ms < 1e3) return "<1s";
	const s = Math.floor(ms / 1e3);
	if (s < 60) return `${s}s`;
	if (s < 3600) return `${Math.floor(s / 60)}m ${two(s % 60)}s`;
	return `${Math.floor(s / 3600)}h ${two(Math.floor(s % 3600 / 60))}m`;
}
const isCommandTurn = (turnNo) => !Number.isInteger(turnNo);
const typedAfter = (turnNo) => Math.floor(turnNo) + 1;
const commandAfter = (turnNo) => {
	const typed = Math.floor(turnNo);
	return typed + Math.min(99, Math.round((turnNo - typed) * 100) + 1) / 100;
};
const turnName = (turnNo) => isCommandTurn(turnNo) ? "the command" : `turn ${turnNo}`;
const turnLabel = (turnNo) => isCommandTurn(turnNo) ? "COMMAND" : `TURN ${turnNo}`;
function count$1(n, noun) {
	const [one, many] = typeof noun === "string" ? [noun, `${noun}s`] : noun;
	return `${n} ${n === 1 ? one : many}`;
}
function timeRange(start, end, day = "") {
	return `${day.length > 0 ? `${day} ` : ""}${clockTime(start)} → ${end === void 0 ? "now" : clockTime(end)}`;
}
// hooks/shared/look/glyphs.ts
const GLYPH = {
	turn: "◆",
	ok: "✓",
	fail: "×",
	needs: "!",
	blocked: "⊘",
	agent: "◇",
	live: "●",
	notice: "●",
	thought: "∴",
	you: "❯",
	added: "↳",
	queued: "⋯",
	toAgent: "›",
	bullet: "›",
	current: "▸",
	open: "○",
	shipped: "↗",
	slash: "/",
	note: "▲",
	next: "→",
	interrupted: "◼",
	folded: "┊",
	spine: "│",
	branch: "├",
	last: "└",
	bar: "━",
	barEnd: "╸",
	barStart: "╺",
	tick: "┬",
	rule: "─",
	edgeTop: "▄",
	edgeBottom: "▀",
	pillStart: "▐",
	pillEnd: "▌",
	change: "■",
	wrapped: "↩",
	quote: "▏",
	denied: "▍",
	uncited: "·",
	ellipsis: "…",
	minus: "−",
	sep: " · "
};
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
function superscript(n) {
	return String(n).split("").map((d) => SUP[Number(d)] ?? d).join("");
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
const TRACE_STEPS = [
	"#2E3A39",
	"#3B524F",
	"#496965",
	"#56817C",
	"#639992",
	"#71B0A8",
	"#7EC8BE"
];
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
TINT.dividerFocused, TINT.dividerFocused, TOKEN.accent;
const PILL = {
	done: "#132019",
	live: "#2A1D15",
	failed: "#24141A",
	needsYou: "#241C12",
	plan: "#10201E",
	agent: "#1C1726",
	interrupted: "#1A1A21"
};
// hooks/shared/look/trace.ts
const RISING = "⣀⣠⣤⣴⣶⣾⣿";
const FALLING = "⣀⣄⣤⣦⣶⣷⣿";
function trace(levels) {
	return levels.map((raw, i) => {
		const level = Math.max(0, Math.min(6, Math.round(raw)));
		return {
			t: (i > 0 && Math.round(levels[i - 1] ?? 0) > level ? FALLING : RISING)[level] ?? "⣀",
			color: TRACE_STEPS[level] ?? TRACE_STEPS[0]
		};
	});
}
const THOUGHT_LEVELS = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	5,
	3,
	2,
	4,
	6,
	5,
	2,
	0
];
function levelsOf(times, spanMs, buckets, top = 6) {
	if (buckets <= 0) return [];
	const counts = Array.from({ length: buckets }, () => 0);
	for (const t of times) {
		const at = spanMs <= 0 ? 0 : Math.min(buckets - 1, Math.floor(t / spanMs * buckets));
		counts[at] = (counts[at] ?? 0) + 1;
	}
	const max = Math.max(1, ...counts);
	return counts.map((n) => Math.round(n / max * top));
}
function sparkline(levels, failed = new Set()) {
	return levels.map((l, i) => ({
		t: "▁▂▃▄▅▆▇█"[Math.max(0, Math.min(7, Math.round(l)))] ?? "▁",
		color: failed.has(i) ? TOKEN.err : TOKEN.machine
	}));
}
// hooks/shared/calls/results.ts
function stripTags(text) {
	const out = [];
	const opens = [-1];
	for (const ch of text) {
		const at = opens[out.length] ?? -1;
		const named = out.length - at > (out[at + 1] === "/" ? 2 : 1);
		if (ch === ">" && at !== -1 && named) {
			out.length = at;
			opens.length = at + 1;
			continue;
		}
		opens.push(ch === "<" ? out.length : ch === "/" ? at === out.length - 1 ? at : -1 : /[a-z_-]/i.test(ch) ? at : -1);
		out.push(ch);
	}
	return out.join("");
}
function firstErrorLine(text) {
	return stripTags(clean(text)).split("\n").map((l) => l.trim()).find((l) => l.length > 0 && !/^(error:\s*)?exit code\b/i.test(l)) ?? "";
}
const lineCount$1 = (t) => t.length === 0 ? 0 : t.replace(/(?<!\n)\n+$/, "").split("\n").length;
function patchCounts(patch) {
	if (!Array.isArray(patch)) return void 0;
	let adds = 0;
	let dels = 0;
	for (const h of patch) {
		const lines = obj$2(h)?.["lines"];
		if (!Array.isArray(lines)) return void 0;
		for (const l of lines) {
			if (typeof l !== "string") continue;
			if (l.startsWith("+")) adds++;
			else if (l.startsWith("-")) dels++;
		}
	}
	return {
		adds,
		dels
	};
}
const plus = (n) => ({
	text: `+${n}`,
	color: C.add
});
const minus = (n) => ({
	text: `−${n}`,
	color: C.del
});
function resultOf(tool, output) {
	const o = obj$2(output);
	switch (tool) {
		case "Read": {
			const file = obj$2(o?.["file"]);
			const content = s$1(file?.["content"]);
			const n = content === void 0 ? num(file?.["numLines"]) : content.length === 0 ? 0 : content.replace(/\r?\n$/, "").split("\n").length;
			return n === void 0 ? void 0 : [{
				text: `${n} ${n === 1 ? "line" : "lines"}`,
				color: C.muted
			}];
		}
		case "Edit":
		case "MultiEdit":
		case "Write": {
			const c = patchCounts(o?.["structuredPatch"]);
			if (c && (c.adds > 0 || c.dels > 0)) return changeParts(c.adds, c.dels);
			const content = s$1(o?.["content"]);
			const n = content === void 0 ? 0 : lineCount$1(content);
			return tool === "Write" && n > 0 ? changeParts(n, 0) : void 0;
		}
		case "Grep": {
			const mode = s$1(o?.["mode"]);
			const n = mode === "content" ? num(o?.["numLines"]) : mode === "count" ? num(o?.["numMatches"]) : num(o?.["numFiles"]);
			const unit = mode === "content" ? "lines" : mode === "count" ? "matches" : "files";
			if (n === void 0) return void 0;
			return [{
				text: n === 0 ? "no matches" : `${n} ${n === 1 ? unit.replace(/s$/, "") : unit}`,
				color: C.muted
			}];
		}
		case "Glob": {
			const n = num(o?.["numFiles"]);
			return n === void 0 ? void 0 : [{
				text: n === 0 ? "no files" : `${n} ${n === 1 ? "file" : "files"}`,
				color: C.muted
			}];
		}
		case "WebSearch": {
			const r = o?.["results"];
			return Array.isArray(r) ? [{
				text: `${r.length} results`,
				color: C.muted
			}] : void 0;
		}
		case "WebFetch": {
			const code = num(o?.["code"]);
			return code === void 0 ? void 0 : [{
				text: `${code}`,
				color: code < 400 ? C.ok : C.err
			}];
		}
		case "AskUserQuestion": {
			const answers = Object.values(obj$2(o?.["answers"]) ?? {}).filter((a) => typeof a === "string");
			if (answers.length === 0) return void 0;
			if (answers.length > 1) return [{
				text: `${answers.length} answered`,
				color: C.ok
			}];
			return [{
				text: `❯ ${clip(answers[0] ?? "", ANSWER_W)}`,
				color: C.link
			}];
		}
		case "ExitPlanMode": return [{
			text: "approved",
			color: C.ok
		}];
		case "TaskCreate": {
			const id = s$1(obj$2(o?.["task"])?.["id"]);
			return id === void 0 ? void 0 : [{
				text: `#${id}`,
				color: C.muted
			}];
		}
		default: return;
	}
}
const ANSWER_W = 28;
function changeParts(adds, dels) {
	return [...adds > 0 ? [plus(adds)] : [], ...dels > 0 ? [minus(dels)] : []];
}
// hooks/shared/calls/ships.ts
const words$1 = (command) => command.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? [];
const unquote = (word) => word.replace(/"([^"]*)"|'([^']*)'/g, "$1$2");
const flag = (command, names) => {
	const ws = words$1(command);
	for (const n of names) for (const [i, w] of ws.entries()) {
		const next = ws[i + 1];
		if (w === n && next !== void 0) return unquote(next);
		if (w.startsWith(`${n}=`)) return unquote(w.slice(n.length + 1));
	}
};
const isShipCommand = (command) => GIT_COMMIT.test(command) || GIT_PUSH.test(command) || /\bgh\s+pr\s+create\b/.test(command);
function parseShip(id, command, raw) {
	const text = clean(raw);
	const ship = { id };
	if (GIT_COMMIT.test(command)) {
		const head = COMMIT_HEAD.exec(text);
		const stat = /(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?/.exec(text);
		if (head !== null) ship.commit = {
			sha: (head[1] ?? "").slice(0, 7),
			subject: (head[2] ?? "").trim(),
			files: Number(stat?.[1] ?? 0),
			adds: Number(stat?.[2] ?? 0),
			dels: Number(stat?.[3] ?? 0)
		};
	}
	if (GIT_PUSH.test(command)) {
		const m = /^\s*[+*=!-]?\s*(?:[0-9a-f]+\.\.\.?[0-9a-f]+|\[new branch\]|\[new tag\])\s+(\S+)\s+->\s+(\S+)/m.exec(text);
		if (m !== null) ship.push = {
			from: m[1] ?? "",
			to: m[2] ?? ""
		};
	}
	if (/\bgh\s+pr\s+create\b/.test(command)) {
		const m = /(https:\/\/\S+\/pull\/(\d+))/.exec(text);
		if (m !== null) {
			const head = flag(command, ["--head", "-H"]);
			const base = flag(command, ["--base", "-B"]);
			ship.pr = {
				n: Number(m[2]),
				url: m[1] ?? "",
				...head !== void 0 ? { head } : {},
				...base !== void 0 ? { base } : {}
			};
		}
	}
	return ship.commit || ship.push || ship.pr ? ship : void 0;
}
function shellText(output) {
	if (typeof output === "string") return stripNoise(output);
	if (typeof output === "object" && output !== null) {
		const stdout = "stdout" in output ? output.stdout : void 0;
		const stderr = "stderr" in output ? output.stderr : void 0;
		return stripNoise([stdout, stderr].filter((x) => typeof x === "string").join("\n"));
	}
	return "";
}
// hooks/shared/look/words.ts
const wholeCommand = (input) => s$1(obj$2(input)?.["command"]) ?? "";
const commandOf$3 = (input) => stripCd((s$1(obj$2(input)?.["command"]) ?? "").split("\n")[0]?.trim() ?? "").command;
const exitOf$1 = (text) => {
	const m = /exit code[:\s]+(\d+)/i.exec(text);
	return m === null ? void 0 : Number(m[1]);
};
// hooks/cockpit/steps/results.ts
const INTERRUPTED = /\binterrupted\b|doesn't want to take this action right now/i;
const NO_MODULE = /\bCannot find (?:module|package) ['"][^'"]+['"]/;
const NOT_LOADED = "did not load";
const lastLine = (t) => t.split("\n").findLast((l) => l.trim().length > 0)?.trim() ?? "";
const plural$1 = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const CHECK_CMD = /(?:^|[\s/])(?:oxlint|eslint|biome|prettier|oxfmt|ruff|black|gofmt|rustfmt|clippy|tsc|mypy|shellcheck|actionlint|zizmor|lint|fmt|format|typecheck)\b/;
const gitSub = (sub) => new RegExp(String.raw`^git(?:\s+-[Cc]\s+\S+|\s+--[\w-]+(?:=\S+)?)*\s+${sub}\b`);
const GIT_STATUS = gitSub("status");
const GIT_DIFF = gitSub("diff");
function gitStatus(text) {
	const lines = text.split("\n");
	const short = lines.filter((l) => /^[ MADRCU?!]{2} \S/.test(l));
	let changed = short.filter((l) => !l.startsWith("??")).length;
	let untracked = short.length - changed;
	if (short.length === 0) {
		const at = lines.findIndex((l) => l.startsWith("Untracked files:"));
		const listed = (from, to) => lines.slice(from, to).filter((l) => l.startsWith("	")).length;
		changed = listed(0, at < 0 ? lines.length : at);
		untracked = at < 0 ? 0 : listed(at, lines.length);
	}
	if (changed > 0 && untracked > 0) return `${changed} changed +${untracked} new`;
	if (changed > 0) return `${changed} changed`;
	return untracked > 0 ? `${untracked} untracked` : "clean";
}
function gitDiff(text) {
	const added = /(\d+) insertions?\(\+\)/.exec(text)?.[1];
	const removed = /(\d+) deletions?\(-\)/.exec(text)?.[1];
	const isStat = added !== void 0 || removed !== void 0;
	const lines = text.split("\n");
	const adds = isStat ? Number(added ?? 0) : lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length;
	const dels = isStat ? Number(removed ?? 0) : lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
	return adds + dels === 0 ? "no changes" : [...adds > 0 ? [`+${adds}`] : [], ...dels > 0 ? [`−${dels}`] : []].join(" ");
}
function listing(text) {
	const items = text.split("\n").filter((l) => l.trim().length > 0 && !/^total \d+$/.test(l.trim()) && !/(?:^|\s)\.\.?$/.test(l.trim()));
	return items.length === 0 ? "empty" : plural$1(items.length, "item");
}
function shellSummary(cmd, text) {
	if (GIT_STATUS.test(cmd)) return gitStatus(text);
	if (GIT_DIFF.test(cmd)) return gitDiff(text);
	if (/^ls\b/.test(cmd)) return listing(text);
	const line = lastLine(text);
	if (line.length === 0) return CHECK_CMD.test(cmd) ? "clean" : "no output";
	if (text.split("\n").filter((l) => l.trim().length > 0).length > 1) return "done";
	return widthOf(line) <= 14 && !/^[[{"'<]|[/\\]|^[0-9a-f]{7,40}\s|^exit \d+$/i.test(line) ? line : "done";
}
const tonesText = (tones) => tones?.map((t) => t.text).join(" ") ?? "";
function failure(kind, tool, outcome) {
	const said = outcome.deny ?? outcome.text ?? "";
	if (INTERRUPTED.test(said)) return {
		result: "interrupted",
		mark: ""
	};
	if (outcome.deny !== void 0 || DENIED.test(said)) return {
		result: "denied",
		mark: ""
	};
	if (kind === "test") {
		const c = parseTests(said);
		if (c !== void 0 && c.failed > 0) return {
			result: `${c.failed} of ${c.passed + c.failed} fail`,
			mark: "✕"
		};
	}
	if (isShell(tool)) {
		const code = /exit code[:\s]+(\d+)/i.exec(said)?.[1];
		return {
			result: code === void 0 ? "failed" : `exit ${code}`,
			mark: "✕"
		};
	}
	if (kind === "read" && /does not exist|not found|no such file/i.test(said)) return {
		result: "not found",
		mark: "✕"
	};
	if (kind === "edit" && /not found|no match/i.test(said)) return {
		result: "no match",
		mark: "✕"
	};
	if (/has not been read yet/i.test(said)) return {
		result: "not read",
		mark: "✕"
	};
	if (/modified since read/i.test(said)) return {
		result: "file changed",
		mark: "✕"
	};
	if (/timed? ?out/i.test(said)) return {
		result: "timed out",
		mark: "✕"
	};
	const line = firstErrorLine(said);
	return {
		result: line.length > 0 && widthOf(line) <= 14 ? line : "failed",
		mark: "✕"
	};
}
function outcomeOf(kind, tool, input, outcome, fixes) {
	if (outcome.isCut === true) return {
		result: "interrupted",
		mark: ""
	};
	const output = `${outcome.text ?? ""}\n${shellText(outcome.result)}`;
	if (kind === "test" && outcome.deny === void 0 && parseTests(output)?.passed === 0 && NO_MODULE.test(output)) return {
		result: NOT_LOADED,
		mark: "✕"
	};
	const passed = kind === "test" && outcome.isError === true && outcome.deny === void 0 ? parseTests(outcome.text ?? "") : void 0;
	if (passed !== void 0 && passed.failed === 0 && passed.passed > 0 && !INTERRUPTED.test(outcome.text ?? "")) return {
		result: `${passed.passed} pass`,
		mark: fixes ? "✓" : ""
	};
	if (outcome.isError === true || outcome.deny !== void 0) return failure(kind, tool, outcome);
	const out = outcome.result;
	const cmd = command(input);
	const whole = typeof rec(input)["command"] === "string" ? String(rec(input)["command"]) : cmd;
	const ship = isShell(tool) && isShipCommand(whole) ? parseShip("", whole, shellText(out)) : void 0;
	const isShipped = outcome.commit !== void 0 || ship?.commit !== void 0 || ship?.push !== void 0 || ship?.pr !== void 0;
	if (kind === "test") {
		const c = parseTests(shellText(out));
		if (c !== void 0 && (c.failed > 0 || !isShipped)) return c.failed > 0 ? {
			result: `${c.failed} of ${c.passed + c.failed} fail`,
			mark: "✕"
		} : {
			result: `${c.passed} pass`,
			mark: fixes ? "✓" : ""
		};
	}
	if (isShell(tool)) {
		if (outcome.commit !== void 0 && ship?.commit === void 0 && ship?.push === void 0 && ship?.pr === void 0) return {
			result: outcome.commit.sha,
			mark: "±"
		};
		if (ship?.pr !== void 0) return {
			result: `PR #${ship.pr.n}`,
			mark: "↗"
		};
		if (ship?.push !== void 0) return {
			result: ship.push.to,
			mark: "↗"
		};
		if (ship?.commit !== void 0) return {
			result: ship.commit.sha,
			mark: "±"
		};
		return {
			result: shellSummary(cmd, shellText(out)),
			mark: fixes ? "✓" : ""
		};
	}
	switch (tool) {
		case "WebFetch": {
			const r = rec(out);
			const code = int(r["code"]);
			const bytes = int(r["bytes"]);
			const size = bytes === void 0 ? "" : ` · ${Math.max(1, Math.round(bytes / 1e3))} kB`;
			return code === void 0 ? {
				result: "",
				mark: ""
			} : {
				result: `${code}${size}`,
				mark: code >= 400 ? "✕" : ""
			};
		}
		case "Skill": return {
			result: "loaded",
			mark: ""
		};
		case "TodoWrite": {
			const listed = rec(input)["todos"];
			const todos = Array.isArray(listed) ? listed : [];
			return {
				result: `${todos.filter((t) => rec(t)["status"] === "completed").length} of ${todos.length}`,
				mark: ""
			};
		}
		case "AskUserQuestion": return {
			result: tonesText(resultOf(tool, out)).replace(/^❯ /, ""),
			mark: ""
		};
		default: return {
			result: tonesText(resultOf(tool, out)) || (mcpName(tool) === void 0 ? "" : firstLine(outcome.text ?? "")),
			mark: ""
		};
	}
}
// hooks/cockpit/steps/log.ts
const STEPS_MAX$1 = 5e3;
function newLog(turn, startedAt) {
	return {
		turn,
		startedAt,
		segmentStart: startedAt,
		segmentFrom: 0,
		segmentMs: 0,
		workedMs: 0,
		steps: [],
		dropped: 0,
		turnNo: 0,
		isTurnRunning: false,
		said: "",
		mode: null,
		modeSince: null,
		asking: [],
		last: null,
		prev: null
	};
}
function newTurn(log, turn, startedAt, files = 0, isCommand = false) {
	const prev = log.steps.length > 0 ? {
		turnNo: log.turnNo,
		steps: log.steps,
		dropped: log.dropped
	} : log.prev;
	const cut = log.turnNo > 0 && (log.last?.state === "interrupted" || log.isTurnRunning) ? { cut: {
		turnNo: log.turnNo,
		steps: log.steps.length + log.dropped,
		files,
		startedAt: log.startedAt
	} } : {};
	return {
		...newLog(turn, startedAt),
		turnNo: isCommand ? commandAfter(log.turnNo) : typedAfter(log.turnNo),
		isTurnRunning: true,
		prev,
		...cut,
		...log.agentWork === void 0 ? {} : { agentWork: log.agentWork }
	};
}
function continueTurn(log, turn, at) {
	if (log.turnNo === 0) return newTurn(log, turn, at);
	return {
		...log,
		turn,
		engineTurns: [...new Set([...engineTurnsOf(log), turn])],
		isTurnRunning: true,
		isResuming: false,
		segmentStart: at,
		segmentFrom: log.steps.length + log.dropped,
		segmentMs: 0,
		said: "",
		mode: null,
		modeSince: null,
		asking: []
	};
}
const engineTurnsOf = (log) => log.engineTurns ?? (log.turn === null ? [] : [log.turn]);
function noteResuming(log) {
	return log.turnNo > 0 ? {
		...log,
		isResuming: true
	} : log;
}
const isSuperseded = (log, turn) => log.isTurnRunning && log.turn !== turn && engineTurnsOf(log).includes(turn);
function noteSaid(log, text) {
	const line = text.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
	const sentence = /^.*?[.!?](?=\s|$)/.exec(line)?.[0] ?? line;
	return sentence.length === 0 ? log : {
		...log,
		said: sentence
	};
}
function noteMode(log, mode, at) {
	return log.mode === mode ? log : {
		...log,
		mode,
		modeSince: at
	};
}
function askStep(log, id) {
	return log.asking.includes(id) ? log : {
		...log,
		asking: [...log.asking, id]
	};
}
function unaskStep(log, id) {
	return log.asking.includes(id) ? {
		...log,
		asking: log.asking.filter((x) => x !== id)
	} : log;
}
const isFailedMark = (s) => s.mark === "✕";
const isShipMark = (s) => s.mark === "↗" || s.mark === "±";
const isTurnFailure = (s) => s.mark === "✕" && canFail(s.kind) && s.state === void 0;
const succeeded = (t) => !t.isRunning && t.mark !== "✕" && t.state === void 0 && t.result !== "interrupted";
function isShownFailure(steps, index) {
	const s = steps[index];
	if (s === void 0 || !isTurnFailure(s)) return false;
	const before = steps.filter((t, k) => k !== index && isTurnFailure(t) && (t.clock < s.clock || t.clock === s.clock && k < index));
	return !before.some((t) => t.key === s.key) && new Set(before.map((t) => t.key)).size < 3;
}
function fixesFailure(t, failed) {
	const key = keyOf(failed.key);
	return succeeded(t) && (fixes(keyOf(t.key), key) || isGate(t) && isCheck(failed)) || (key.program === "edit" || key.program === "write") && t.changed?.includes(key.target) === true;
}
const isGate = (s) => s.gate === true;
function isOpen(steps, index) {
	const s = steps[index];
	return s !== void 0 && isTurnFailure(s) && !steps.slice(index + 1).some((t) => fixesFailure(t, s));
}
function noteChanged(log, id, paths) {
	const at = log.steps.findIndex((s) => s.id === id);
	const s = log.steps[at];
	return s === void 0 ? log : restated({
		...log,
		steps: log.steps.with(at, {
			...s,
			changed: [...paths]
		})
	});
}
const isCheck = (s) => s.kind === "test" && s.result !== "did not load" || s.kind === "shell" && isCheckCommand(s.subject);
const isAgentFailure = (s) => s.kind === "agent" && !s.isRunning && s.state === void 0 && (s.failed ?? 0) > 0;
function failureCounts(steps, from = 0) {
	const failed = new Set();
	const open = new Set();
	const stray = new Set();
	for (const [i, s] of steps.entries()) {
		if (i < from) continue;
		if (isAgentFailure(s)) {
			failed.add(s.key);
			open.add(s.key);
		}
		if (!isTurnFailure(s)) continue;
		failed.add(s.key);
		if (isOpen(steps, i)) (isCheck(s) ? open : stray).add(s.key);
	}
	return {
		failed: [...failed],
		open: [...open],
		stray: [...stray].filter((k) => !open.has(k))
	};
}
function refusal(end) {
	const said = end.outcome.deny ?? end.outcome.text ?? "";
	if (end.outcome.isCut === true) return void 0;
	if (end.blockedBy !== void 0) return {
		state: "blocked",
		why: end.blockedBy
	};
	const hook = hookWords(said);
	if (hook !== void 0) return {
		state: "blocked",
		why: `by a hook · ${hook.script}${hook.message.length > 0 ? ` · ${hook.message}` : ""}`
	};
	if (DENIED.test(said)) return {
		state: "denied",
		why: ""
	};
	if (end.outcome.deny === void 0) return void 0;
	const by = /classifier|auto[- ]mode/i.test(said) ? "by the classifier" : /sandbox/i.test(said) ? "by the sandbox" : "by a policy";
	const reason = said.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
	return {
		state: "blocked",
		why: reason.length > 0 ? `${by} · ${reason}` : by
	};
}
const clockOf = (log, at) => Math.max(0, at - (log.startedAt ?? at));
function startStep(started, call, cwd) {
	if (UNLISTED.has(call.tool)) return started;
	const log = started.startedAt === null ? {
		...started,
		startedAt: call.at,
		segmentStart: started.segmentStart ?? call.at
	} : started;
	const kind = kindOf(call.tool, call.input);
	if (kind === "agent") {
		const at = log.steps.findLastIndex((s) => s.kind === "agent" && s.isRunning);
		const launch = log.steps[at];
		if (launch !== void 0) {
			const calls = [...launch.calls ?? [], call.id];
			const joined = {
				...launch,
				calls,
				subject: `${calls.length} launched`
			};
			return {
				...log,
				steps: log.steps.with(at, joined)
			};
		}
		return push(log, {
			id: call.id,
			kind,
			subject: "1 launched",
			key: `agent:${call.id}`,
			result: "",
			mark: "",
			isRunning: true,
			clock: clockOf(log, call.at),
			calls: [call.id],
			done: 0,
			failed: 0
		});
	}
	const subject = subjectOf(call.tool, call.input, cwd);
	const file = rec(call.input)["file_path"] ?? rec(call.input)["notebook_path"];
	return push(log, {
		id: call.id,
		kind,
		subject,
		key: keyText(failureKey(kind, command(call.input), typeof file === "string" ? file : "", cwd, call.tool === "PowerShell" ? "pwsh" : "bash")),
		result: "",
		mark: "",
		isRunning: true,
		clock: clockOf(log, call.at)
	});
}
function push(log, row) {
	const steps = [...log.steps, row];
	const over = Math.max(0, steps.length - STEPS_MAX$1);
	return {
		...log,
		steps: steps.slice(over),
		dropped: log.dropped + over
	};
}
function settleStep(log, end) {
	const at = log.steps.findIndex((s) => s.isRunning && (s.id === end.id || s.calls?.includes(end.id) === true));
	const row = log.steps[at];
	if (row === void 0) return log;
	const clock = clockOf(log, end.at);
	if (row.kind === "agent") {
		const isFailed = end.outcome.isError === true || end.outcome.deny !== void 0;
		return !isFailed && isLaunchedOnly(end.outcome.result) ? log : endLaunched(log, end.id, isFailed, end.at);
	}
	const asking = log.asking.filter((id) => id !== end.id);
	const settled = (step) => ({
		...log,
		asking,
		mode: "requesting",
		modeSince: end.at,
		steps: log.steps.with(at, step)
	});
	const refused = refusal(end);
	const isShell = end.tool === "Bash" || end.tool === "PowerShell";
	if (refused === void 0 && isShell && end.outcome.isError !== true && typeof rec(end.outcome.result)["backgroundTaskId"] === "string") return settled({
		...row,
		result: "in background",
		mark: "",
		isRunning: true,
		background: log.startedAt === null ? end.at : log.startedAt + row.clock
	});
	if (refused !== void 0) return settled({
		...row,
		subject: end.blockedSubject ?? row.subject,
		result: refused.state,
		mark: "",
		isRunning: false,
		clock,
		state: refused.state,
		why: refused.why
	});
	const said = end.outcome.text ?? "";
	const stderr = rec(end.outcome.result)["stderr"];
	const summary = row.kind === "test" ? parseTests(said) : void 0;
	const shell = end.tool === "PowerShell" ? "pwsh" : "bash";
	const negative = end.outcome.isError === true && summary === void 0 ? negativeAnswer(command(end.input), exitOf$1(said), typeof stderr === "string" ? stderr : void 0, shell) : void 0;
	if (negative !== void 0) return settled({
		...row,
		result: negative,
		mark: "",
		isRunning: false,
		clock
	});
	const isFix = log.steps.some((s, i) => i < at && isOpen(log.steps, i) && fixes(keyOf(row.key), keyOf(s.key)));
	const { result, mark } = outcomeOf(row.kind, end.tool, end.input, end.outcome, isFix);
	const isShellTool = end.tool === "Bash" || end.tool === "PowerShell";
	const isBackgrounded = typeof rec(end.outcome.result)["backgroundTaskId"] === "string";
	const isGatePass = mark !== "✕" && !isBackgrounded && (row.kind === "shell" && isGateCommand(row.subject) || row.kind === "test" && keyOf(row.key).target === "" || isShellTool && passesGate(command(end.input), `${said}\n${shellText(end.outcome.result)}`));
	return settled({
		...row,
		result,
		mark,
		isRunning: false,
		clock,
		...end.outcome.commit === void 0 ? {} : { commit: end.outcome.commit },
		...isGatePass ? { gate: true } : {}
	});
}
function isLaunchedOnly(result) {
	const status = typeof result === "object" && result !== null && "status" in result ? result.status : void 0;
	return status === "async_launched" || status === "remote_launched";
}
function settleLaunch(steps, call, isFailed, clockAt) {
	const i = steps.findIndex((s) => s.kind === "agent" && s.calls?.includes(call) === true);
	const row = steps[i];
	if (row === void 0 || row.ended?.includes(call) === true) return void 0;
	const ended = [...row.ended ?? [], call];
	const done = (row.done ?? 0) + (isFailed ? 0 : 1);
	const failed = (row.failed ?? 0) + (isFailed ? 1 : 0);
	const isRunning = ended.length < (row.calls?.length ?? 1);
	const result = isRunning ? "" : [`${done} done`, ...failed > 0 ? [`${failed} failed`] : []].join(" · ");
	return steps.with(i, {
		...row,
		ended,
		done,
		failed,
		isRunning,
		result,
		mark: "",
		clock: isRunning || clockAt === void 0 ? row.clock : clockAt
	});
}
function endLaunched(log, call, isFailed, at) {
	const settle = (steps, clockAt) => settleLaunch(steps, call, isFailed, clockAt);
	const own = settle(log.steps, clockOf(log, at));
	if (own !== void 0) return restated({
		...log,
		steps: own
	});
	const prev = log.prev === null ? void 0 : settle(log.prev.steps, void 0);
	return prev === void 0 || log.prev === null ? log : {
		...log,
		prev: {
			...log.prev,
			steps: prev
		}
	};
}
function endBackground(log, call, exit, ms, at) {
	const settle = (steps) => {
		const i = steps.findIndex((s) => s.id === call && s.background !== void 0 && s.isRunning);
		const row = steps[i];
		if (row === void 0 || row.background === void 0) return void 0;
		const took = ms ?? Math.max(0, at - row.background);
		const result = `${exit === null ? "stopped" : `exit ${exit}`} · ${duration(took)}`;
		const isGatePass = exit === 0 && (row.kind === "shell" && isGateCommand(row.subject) || row.kind === "test" && keyOf(row.key).target === "");
		return steps.with(i, {
			...row,
			isRunning: false,
			result,
			mark: exit === 0 ? "" : "✕",
			ranMs: took,
			...isGatePass ? { gate: true } : {}
		});
	};
	const own = settle(log.steps);
	if (own !== void 0) return restated({
		...log,
		steps: own
	});
	const prev = log.prev === null ? void 0 : settle(log.prev.steps);
	return prev === void 0 || log.prev === null ? log : {
		...log,
		prev: {
			...log.prev,
			steps: prev
		}
	};
}
function verdict(steps, isAborted, isError = false, said = "") {
	const last = steps.at(-1);
	const told = said.length > 0 ? said : last === void 0 ? "no steps" : `${last.kind} ${last.subject}`;
	if (isAborted) {
		const cutAt = steps.findLast((s) => s.result === "interrupted");
		return {
			state: "interrupted",
			story: cutAt === void 0 ? told : `cut at ${cutAt.kind} ${cutAt.subject}`,
			wait: ""
		};
	}
	if (isError) return {
		state: "failed",
		story: "ended in an error",
		wait: "ask Claude to continue"
	};
	if (steps.length === 0) return {
		state: "done",
		story: told,
		wait: ""
	};
	const counts = failureCounts(steps);
	const first = steps.find((s, i) => isOpen(steps, i) && s.key === counts.open[0]);
	if (first !== void 0) return {
		state: "failed",
		story: `${first.kind} ${first.subject}`,
		wait: "ask Claude to continue"
	};
	const shipped = steps.findLast((s) => s.mark === "↗");
	const committed = steps.findLast((s) => s.mark === "±");
	const firstStray = steps.find((s, i) => isOpen(steps, i) && counts.stray.includes(s.key));
	const facts = [
		...firstStray === void 0 ? [] : [`${firstStray.kind} ${firstStray.subject} failed`],
		...committed === void 0 ? [] : [`↗ ${committed.result}`],
		...shipped === void 0 ? [] : [`↗ ${shipped.result}`]
	];
	return {
		state: "done",
		story: facts.length > 0 ? facts.join(" · ") : told,
		wait: ""
	};
}
function restated(log) {
	if (log.isTurnRunning || log.last === null || log.last.state === "interrupted") return log;
	const isError = log.last.isError === true;
	return {
		...log,
		last: {
			...log.last,
			...verdict(log.steps, false, isError, log.said)
		}
	};
}
function endTurn(log, engineMs, isAborted = false, endedAt, isError = false, turn) {
	if (turn !== void 0 && isSuperseded(log, turn)) return log;
	const segmentMs = endedAt !== void 0 && log.segmentStart !== null ? Math.max(0, endedAt - log.segmentStart) : engineMs;
	const turnEnd = log.startedAt === null ? void 0 : endedAt !== void 0 ? Math.max(0, endedAt - log.startedAt) : log.workedMs + segmentMs;
	const isCut = (s) => s.isRunning && s.background === void 0 && (isAborted || s.kind !== "agent");
	const steps = log.steps.map((s) => isCut(s) ? {
		...s,
		isRunning: false,
		result: "interrupted",
		mark: "",
		clock: turnEnd ?? s.clock
	} : s);
	const workedMs = log.workedMs + segmentMs;
	const last = {
		...verdict(steps, isAborted, isError && !isAborted, log.said),
		...isError && !isAborted ? { isError: true } : {},
		durationMs: turnEnd ?? segmentMs,
		endedAt: log.segmentStart === null ? null : log.segmentStart + segmentMs
	};
	return {
		...log,
		steps,
		segmentMs,
		workedMs,
		isTurnRunning: false,
		asking: [],
		mode: null,
		modeSince: null,
		last
	};
}
const pageOf = (subject) => subject.toLowerCase().replace(/^www\./, "");
function noteAgentWork(log, tool, input, cwd) {
	if (kindOf(tool, input) !== "fetch") return log;
	const had = log.agentWork?.pages ?? [];
	return {
		...log,
		agentWork: { pages: [...new Set([...had, pageOf(subjectOf(tool, input, cwd))])] }
	};
}
function clearAgentWork(log, counted) {
	const had = log.agentWork;
	if (had === void 0 || counted === void 0) return log;
	const pages = had.pages.filter((p) => !counted.pages.includes(p));
	const { agentWork: _, ...rest } = log;
	return pages.length === 0 ? rest : {
		...rest,
		agentWork: { pages }
	};
}
function receiptOf(log, files) {
	const from = 0;
	const all = log.steps;
	const counts = failureCounts(all, from);
	const open = counts.open.flatMap((key) => {
		const s = all.findLast((t, i) => i >= from && t.key === key && (isTurnFailure(t) || isAgentFailure(t)));
		return s === void 0 ? [] : [{
			kind: s.kind,
			subject: s.subject,
			result: s.result,
			clock: s.clock
		}];
	});
	const steps = all.slice(from);
	const pages = new Set([...steps.filter((s) => s.kind === "fetch").map((s) => pageOf(s.subject)), ...log.agentWork?.pages ?? []]);
	const launched = steps.filter((s) => s.kind === "agent").reduce((n, s) => n + (s.calls?.length ?? 1), 0);
	const kinds = {};
	for (const s of steps) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
	const durationMs = log.last?.durationMs ?? log.workedMs;
	const levels = levelsOf(steps.map((s) => s.clock), durationMs, Math.max(3, Math.min(12, steps.length)));
	const pr = steps.findLast((s) => s.mark === "↗" && /^PR #\d+$/.test(s.result))?.result;
	const isCut = log.last?.state === "interrupted";
	const isError = log.last?.isError === true;
	const state = isCut ? "interrupted" : open.length > 0 || isError ? "failed" : "done";
	return {
		turn: log.turn,
		turnNo: log.turnNo,
		answer: "",
		state,
		agents: 0,
		steps: all.length + log.dropped,
		failures: counts.failed.length,
		fixed: counts.failed.length - counts.open.length - counts.stray.length,
		stray: counts.stray.length,
		...isError ? { isError: true } : {},
		blocked: steps.filter((s) => s.state === "blocked").length,
		files,
		launched,
		sources: pages.size,
		commit: steps.findLast((s) => s.mark === "±")?.result ?? "",
		levels,
		kinds,
		shipped: steps.findLast((s) => s.mark === "±")?.result ?? pr ?? "",
		open,
		durationMs
	};
}
// hooks/cockpit/agents/roster.ts
const ROSTER_MAX = 200;
function addAgent(roster, start) {
	const agent = {
		id: start.id,
		call: start.call,
		parent: start.parent,
		name: start.name,
		...start.called === void 0 || start.called.length === 0 ? {} : { called: [...start.called] },
		isBackground: start.isBackground,
		...start.turnNo === void 0 ? {} : { turnNo: start.turnNo },
		state: "running",
		kind: "",
		subject: "",
		steps: 0,
		startedAt: start.at,
		endedAt: null,
		subjectAt: start.at,
		pending: null
	};
	if (roster.findIndex((a) => a.id === start.id) >= 0) return [...roster];
	const list = [...roster, agent];
	const over = list.length - ROSTER_MAX;
	return over > 0 ? list.filter((a, i) => a.state === "running" || i >= over) : list;
}
const SUBJECT_MS = 1e3;
const AGENT_STEPS_MAX = 500;
function logOf(a) {
	return {
		...newLog(null, a.startedAt),
		steps: a.log ?? [],
		dropped: a.logDropped ?? 0,
		turnNo: 1,
		isTurnRunning: true
	};
}
function withLog(a, log) {
	const over = Math.max(0, log.steps.length - AGENT_STEPS_MAX);
	return {
		...a,
		log: log.steps.slice(over),
		logDropped: log.dropped + over
	};
}
function agentStep(roster, id, tool, input, cwd, at, callId) {
	return roster.map((a) => {
		if (a.id !== id || a.state !== "running" || UNLISTED.has(tool)) return a;
		const step = {
			kind: kindOf(tool, input),
			subject: subjectOf(tool, input, cwd)
		};
		const logged = callId === void 0 ? a : withLog(a, startStep(logOf(a), {
			id: callId,
			tool,
			input,
			at
		}, cwd));
		return at - a.subjectAt >= SUBJECT_MS ? {
			...logged,
			...step,
			steps: a.steps + 1,
			subjectAt: at,
			pending: null
		} : {
			...logged,
			steps: a.steps + 1,
			pending: step
		};
	});
}
function agentStepEnd(roster, id, end) {
	return roster.map((a) => a.id === id && a.log !== void 0 ? withLog(a, settleStep(logOf(a), end)) : a);
}
function agentLaunchEnd(roster, parent, call, isFailed, at) {
	return roster.map((a) => a.id === parent && a.log !== void 0 ? withLog(a, endLaunched(logOf(a), call, isFailed, at)) : a);
}
function head$1(text) {
	return (text.split("\n").find((l) => l.trim().length > 0) ?? "").replace(/^[\s#>*-]+/, "").replaceAll(/[*_`]/g, "").trim();
}
function endAgent(roster, end) {
	return roster.map((a) => {
		if (a.id !== end.id) return a;
		const isDone = end.status === "completed";
		const said = head$1(end.text);
		const subject = isDone ? `· ${a.steps} ${a.steps === 1 ? "step" : "steps"}` : end.status === "stopped" ? "stopped" : said.length > 0 ? said : "failed";
		return {
			...a,
			state: isDone ? "done" : "failed",
			kind: isDone ? "reported" : "failed",
			subject,
			endedAt: end.at,
			pending: null
		};
	});
}
function endTurnAgents(roster, isAborted, at) {
	if (!isAborted) return [...roster];
	return roster.map((a) => a.state === "running" && !a.isBackground ? {
		...a,
		state: "failed",
		kind: "failed",
		subject: "interrupted",
		endedAt: at
	} : a);
}
function startTurnAgents(roster) {
	return roster.filter((a) => a.state === "running");
}
function markBackground(roster, call) {
	return roster.map((a) => a.call === call && !a.isBackground ? {
		...a,
		isBackground: true
	} : a);
}
function reconcile(roster, listed, at) {
	return roster.map((a) => {
		if (a.state !== "running") return a;
		const status = listed.find((l) => l.id === a.id)?.taskStatus;
		if (status === "running" || status === "pending" || status === "paused") return a;
		return status === "completed" ? {
			...a,
			state: "done",
			kind: "done",
			subject: "",
			endedAt: at
		} : {
			...a,
			state: "failed",
			kind: "failed",
			subject: status === "failed" ? "failed" : "stopped",
			endedAt: at
		};
	});
}
const anyRunning = (roster) => roster.some((a) => a.state === "running");
const waitingOn = (roster, turnNo) => roster.filter((a) => a.state === "running" && a.parent === null && (turnNo === void 0 || a.turnNo === void 0 || a.turnNo === turnNo)).length;
const runningFromEarlier = (roster, turnNo) => roster.filter((a) => a.state === "running" && a.parent === null && a.turnNo !== void 0 && a.turnNo < turnNo);
const nothingWritten = (base = 0) => ({
	chunks: new Map(),
	index: void 0,
	base
});
function frontDrop(was, now) {
	const [first] = now;
	if (now.length === 0 || first === void 0) return was.length;
	const at = was.indexOf(first);
	return at < 0 ? 0 : at;
}
function chunksOf(index) {
	if (index.length === 0) return [];
	const first = Math.floor(index.base / 20);
	const last = Math.floor((index.base + index.length - 1) / 20);
	return Array.from({ length: last - first + 1 }, (_, k) => first + k);
}
function chunkWrites(written, was, now) {
	written.base += frontDrop(was, now);
	const index = {
		base: written.base,
		length: now.length
	};
	const live = new Set(chunksOf(index));
	const chunks = [];
	for (const c of live) {
		const items = now.slice(Math.max(0, c * 20 - index.base), (c + 1) * 20 - index.base);
		const had = written.chunks.get(c);
		if (had === void 0 || had.length !== items.length || items.some((x, k) => x !== had[k])) chunks.push([c, items]);
	}
	for (const c of written.chunks.keys()) if (!live.has(c)) chunks.push([c, []]);
	for (const [c, items] of chunks) if (items.length === 0) written.chunks.delete(c);
	else written.chunks.set(c, items);
	const isMoved = written.index === void 0 || written.index.base !== index.base || written.index.length !== index.length;
	written.index = index;
	return {
		chunks,
		index: isMoved ? index : void 0
	};
}
function joinChunks(index, read) {
	const numbers = chunksOf(index);
	const list = read.flat();
	if (read.length !== numbers.length || list.length !== index.length) throw new Error(`chunked list: the index holds ${index.length} items in ${numbers.length} chunks, the chunks ${list.length} in ${read.length}`);
	const chunks = new Map();
	numbers.forEach((c, k) => {
		const items = read[k];
		if (items !== void 0 && items.length > 0) chunks.set(c, items);
	});
	return {
		list,
		written: {
			chunks,
			index,
			base: index.base
		}
	};
}
// hooks/cockpit/sections/files.ts
const EDITS$2 = new Set([
	"Edit",
	"MultiEdit",
	"Write",
	"NotebookEdit"
]);
const lineCount = (t) => t.length === 0 ? 0 : t.replace(/(?<!\n)\n+$/, "").split("\n").length;
const DELETE = /^\s*(?:git\s+rm|rm|del|erase|Remove-Item|ri)\s+(\S.*)$/i;
function shownPath(path, cwd) {
	const bare = path.replace(/^["']|["']$/g, "");
	const here = cwd ?? ".";
	return relPath(bare.replace(/^(?:\$\{PWD\}|\$PWD|%CD%)(?=[\\/]|$)/i, here).replace(/^(?:\$\{HOME\}|\$HOME|%USERPROFILE%|\$env:USERPROFILE|\$\{env:USERPROFILE\})(?=[\\/]|$)/i, "~").replace(/^\.(?=[\\/])/, here).replaceAll("\\", "/"), cwd);
}
function add$1(files, change) {
	const at = files.findIndex((f) => f.path === change.path);
	const had = files[at];
	return had === void 0 ? [...files, change] : files.with(at, merged(had, change));
}
function merged(had, change) {
	const tag = change.tag === "del" ? "del" : had.tag === "del" ? "" : had.tag;
	return {
		...had,
		tag,
		adds: had.adds + change.adds,
		dels: had.dels + change.dels,
		...by(had.isAgent === true || change.isAgent === true)
	};
}
const by = (isAgent) => isAgent ? { isAgent: true } : {};
const REDIRECT = /(?:^|[^0-9&>])>>?[ \t]*([^\s&|;<>]+)/g;
const HERE_OPEN = /@(['"])\r?\n/g;
const HEREDOC_OPEN = /<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n/g;
function withoutHereStrings(text) {
	const last = {
		"'": text.lastIndexOf("\n'@"),
		"\"": text.lastIndexOf("\n\"@")
	};
	let out = "";
	let at = 0;
	HERE_OPEN.lastIndex = 0;
	for (let m = HERE_OPEN.exec(text); m !== null; m = HERE_OPEN.exec(text)) {
		const quote = m[1] === "\"" ? "\"" : "'";
		const end = last[quote] < HERE_OPEN.lastIndex ? -1 : text.indexOf(`\n${quote}@`, HERE_OPEN.lastIndex);
		if (end < 0) {
			HERE_OPEN.lastIndex = m.index + 1;
			continue;
		}
		out += `${text.slice(at, m.index)}''`;
		at = end + 3;
		HERE_OPEN.lastIndex = at;
	}
	return out + text.slice(at);
}
function withoutHeredocs(text) {
	const closers = new Map();
	for (let nl = text.indexOf("\n"); nl >= 0; nl = text.indexOf("\n", nl + 1)) {
		const next = text.indexOf("\n", nl + 1);
		const raw = text.slice(nl + 1, next < 0 ? text.length : next);
		const line = next >= 0 && raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		const word = line.replace(/^[ \t]*/, "");
		const list = closers.get(word) ?? [];
		list.push([nl, nl + 1 + line.length]);
		closers.set(word, list);
	}
	let out = "";
	let at = 0;
	HEREDOC_OPEN.lastIndex = 0;
	for (let m = HEREDOC_OPEN.exec(text); m !== null; m = HEREDOC_OPEN.exec(text)) {
		const from = HEREDOC_OPEN.lastIndex;
		const close = firstAt(closers.get(m[2] ?? "") ?? [], from);
		if (close === void 0) {
			HEREDOC_OPEN.lastIndex = m.index + 1;
			continue;
		}
		out += text.slice(at, m.index) + (m[3] ?? "");
		at = close;
		HEREDOC_OPEN.lastIndex = at;
	}
	return out + text.slice(at);
}
function firstAt(lines, from) {
	let lo = 0;
	let hi = lines.length;
	while (lo < hi) {
		const mid = lo + hi >> 1;
		if ((lines[mid]?.[0] ?? 0) < from) lo = mid + 1;
		else hi = mid;
	}
	return lines[lo]?.[1];
}
const TEE = /\b(?:tee|touch)\s+(?:-a\s+)?([^\s&|;<>]+)/g;
const PS_WRITE = /\b(?:Out-File|Set-Content|Add-Content)\s+(?:-(?:Path|FilePath|LiteralPath)\s+)?([^\s&|;<>]+)/gi;
function writeTargets(command) {
	const code = withoutHeredocs(withoutHereStrings(command));
	const named = [
		...code.matchAll(REDIRECT),
		...code.matchAll(TEE),
		...code.matchAll(PS_WRITE)
	].map((m) => m[1] ?? "");
	return [...new Set(named.filter((p) => p.length > 0 && !/^(?:\/dev\/null|nul|\$null)$/i.test(p)))];
}
function filesFromDiff(files, before, after, root, cwd, isAgent = false) {
	const was = new Map();
	const list = new Map();
	const base = root.replace(/[\\/]+$/, "");
	const isHere = shownPath(`${base}/x`, cwd) === "x";
	for (const b of before) was.set(b.path, b);
	for (const f of files) list.set(f.path, f);
	for (const now of after) {
		const had = was.get(now.path);
		const adds = had === void 0 ? now.added : now.added - had.added;
		const dels = had === void 0 ? now.removed : now.removed - had.removed;
		if (had !== void 0 && adds <= 0 && dels <= 0) continue;
		const path = isHere ? now.path : shownPath(`${base}/${now.path}`, cwd);
		const tag = had === void 0 && now.isUntracked ? "new" : "";
		const change = isAgent ? {
			path,
			tag,
			adds: Math.max(0, adds),
			dels: Math.max(0, dels),
			isAgent: true
		} : {
			path,
			tag,
			adds: Math.max(0, adds),
			dels: Math.max(0, dels)
		};
		const row = list.get(path);
		list.set(path, row === void 0 ? change : merged(row, change));
	}
	return Array.from(list.values());
}
function filesFromCommand(files, command, cwd, isAgent = false, isOffOnly = false) {
	return writeTargets(command).map((path) => shownPath(path, cwd)).filter((path) => !isOffOnly || isOffProject(path)).reduce((list, path) => add$1(list, {
		path,
		tag: "",
		adds: 0,
		dels: 0,
		...by(isAgent)
	}), [...files]);
}
function deleted(command) {
	return command.split(/&&|\|\||;|\n/).flatMap((part) => {
		const m = DELETE.exec(part);
		return m === null ? [] : (m[1] ?? "").split(/\s+/).flatMap((a) => a.length === 0 || a.startsWith("-") ? [] : [a.replace(/^["']|["']$/g, "")]);
	});
}
function noteFiles(files, tool, input, result, cwd, isAgent = false) {
	const i = obj$2(input) ?? {};
	const o = obj$2(result);
	if (EDITS$2.has(tool)) {
		const path = s$1(i["file_path"]) ?? s$1(i["notebook_path"]);
		if (path === void 0) return [...files];
		const counts = patchCounts(o?.["structuredPatch"]);
		const isCreate = tool === "Write" && o?.["type"] === "create";
		const content = s$1(o?.["content"]) ?? s$1(i["content"]) ?? "";
		const adds = counts !== void 0 && (counts.adds > 0 || counts.dels > 0) ? counts.adds : isCreate ? lineCount(content) : 0;
		const dels = counts?.dels ?? 0;
		const shown = shownPath(path, cwd);
		const isOff = isOffProject(shown);
		return add$1(files, {
			path: shown,
			tag: isCreate ? "new" : "",
			adds: isOff ? 0 : adds,
			dels: isOff ? 0 : dels,
			...by(isAgent)
		});
	}
	if (tool === "Bash" || tool === "PowerShell") return deleted(s$1(i["command"]) ?? "").reduce((list, path) => add$1(list, {
		path: shownPath(path, cwd),
		tag: "del",
		adds: 0,
		dels: 0,
		...by(isAgent)
	}), [...files]);
	return [...files];
}
// hooks/shared/range.ts
const TRIPLE = /^(\d+)\.(\d+)\.(\d+)$/;
const tripleOf = (text) => {
	const m = TRIPLE.exec(text);
	return m === null ? void 0 : [
		Number(m[1]),
		Number(m[2]),
		Number(m[3])
	];
};
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
function parseRange(text) {
	const m = /^>=(\S+) <(\S+)$/.exec(text);
	const min = m === null ? void 0 : tripleOf(m[1] ?? "");
	const below = m === null ? void 0 : tripleOf(m[2] ?? "");
	if (min === void 0 || below === void 0 || compare(min, below) >= 0) throw new Error(`engines range "${text}" is not ">=a.b.c <x.y.z" with a floor below its ceiling`);
	return {
		min,
		below
	};
}
function inRange(version, range) {
	const v = tripleOf(version.replace(/-.*$/, ""));
	if (v === void 0) throw new Error(`"${version}" is not a Claude Code release version`);
	return compare(v, range.min) >= 0 && compare(v, range.below) < 0;
}
const rangeText = (range) => `${range.min.join(".")} and later, below ${range.below.join(".")}`;
// hooks/shared/engine.ts
let check;
let isDormantNow = false;
let dormantNote = "";
const isDormant = () => isDormantNow;
const dormantText = () => dormantNote;
function checkEngineOnce($) {
	check ??= runCheck($);
	return check;
}
async function runCheck($) {
	try {
		if ((await $.env.get("GHOSTFRAME_ENGINE_CHECK") ?? "") === "0") {
			$.ui.log("engine check: GHOSTFRAME_ENGINE_CHECK=0, so the Claude Code version is not checked", { to: "debug" });
			return;
		}
		const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`));
		const engines = typeof manifest === "object" && manifest !== null && "engines" in manifest ? manifest.engines : void 0;
		const text = typeof engines === "object" && engines !== null && "claude-code" in engines ? engines["claude-code"] : void 0;
		const plugin = typeof manifest === "object" && manifest !== null && "version" in manifest ? String(manifest.version) : "dev";
		if (typeof text !== "string") throw new Error("the manifest has no engines[\"claude-code\"] range");
		const range = parseRange(text);
		const { version, base } = await $.session.version();
		if (inRange(base ?? version, range)) return;
		isDormantNow = true;
		dormantNote = `version ${plugin} is tested with Claude Code ${rangeText(range)}; this session runs ${version}, so it draws nothing and Claude Code looks as it does without it. Update ghostframe, or set GHOSTFRAME_ENGINE_CHECK=0 to try it anyway.`;
		const notice = dormantNote;
		$.ui.log(notice);
		$.ui.log(`engine check: dormant, Claude Code ${version} is outside ${text}`, { to: "debug" });
	} catch (error) {
		try {
			$.ui.log(`engine check: the Claude Code version was not checked: ${String(error)}`, { to: "debug" });
		} catch {}
	}
}
async function dormantFor($) {
	await checkEngineOnce($);
	return isDormantNow;
}
// hooks/cockpit/switch.ts
let isOptionOn = false;
let envSwitch;
const OFF_NOTE = "cockpit is off · enable with /config (Cockpit pane) or GHOSTFRAME_COCKPIT=1";
const isOn = () => !isDormant() && (envSwitch ?? isOptionOn);
const noticeSink = () => isOn() ? { to: "debug" } : {};
function setOptionOn(value) {
	isOptionOn = value;
}
function setEnvSwitch(value) {
	envSwitch = value;
	isEnvRead = true;
}
let isEnvRead = false;
async function readEnvOnce($) {
	if (isEnvRead) return;
	isEnvRead = true;
	const was = isOn();
	setEnvSwitch(await envSwitchOf($));
	if (isOn() !== was) $.ui.invalidate("ui.render");
}
async function envSwitchOf($) {
	try {
		return switchOf(await $.env.get("GHOSTFRAME_COCKPIT") ?? "");
	} catch {
		return;
	}
}
function switchOf(value) {
	if (/^(1|true|on|yes)$/i.test(value)) return true;
	if (/^(0|false|off|no)$/i.test(value)) return false;
}
// hooks/shared/program.ts
const isWindowsOs = (platform) => platform === "win32" || platform === "windows";
function programPlaces(name, path, platform) {
	const isWindows = isWindowsOs(platform);
	const file = isWindows ? `${name}.exe` : name;
	const isAbsolute = (dir) => isWindows ? /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(dir) : dir.startsWith("/");
	return (path ?? "").split(isWindows ? ";" : ":").filter(isAbsolute).map((dir) => `${dir.replace(/[\\/]+$/, "")}${isWindows ? "\\" : "/"}${file}`);
}
// hooks/shared/run.ts
let where;
const found = new Map();
async function firstThere($, places) {
	const there = await Promise.all(places.map(async (place) => $.fs.exists(place).catch(() => false)));
	return places.find((_, i) => there[i] === true);
}
function programOn($, name) {
	let at = found.get(name);
	if (at === void 0) {
		where ??= (async () => ({
			platform: (await $.session.info()).platform,
			path: await $.env.get("PATH") ?? await $.env.get("Path")
		}))();
		const known = where;
		at = (async () => {
			const { platform, path } = await known;
			return firstThere($, programPlaces(name, path, platform));
		})();
		found.set(name, at);
	}
	return at;
}
async function runProgram($, argv, init) {
	const [name, ...args] = argv;
	const file = await programOn($, name);
	if (file === void 0) throw new Error(`${name} is not in any absolute folder on PATH`);
	return $.process.run([file, ...args], init);
}
// hooks/cockpit/guard.ts
const GIT_TIMEOUT_MS = 5e3;
const isCaselessOn = (platform) => platform === "windows" || platform === "macos";
const NO_DIFF_PROGRAMS = ["--no-ext-diff", "--no-textconv"];
const diffArgs = (path) => [
	"diff",
	...NO_DIFF_PROGRAMS,
	"HEAD",
	"--",
	path
];
const NUMSTAT_ARGS = [
	"diff",
	...NO_DIFF_PROGRAMS,
	"--numstat",
	"-z",
	"--no-renames",
	"HEAD",
	"--"
];
const slashed = (path) => path.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "").replaceAll("\\", "/").replace(/\/+$/, "");
const asFolder = (path) => path.length === 0 || /^[A-Za-z]:$/.test(path) ? `${path}/` : path;
async function ignoresCase($) {
	caseAnswer ??= (async () => {
		try {
			return isCaselessOn((await $.session.info()).platform);
		} catch {
			return false;
		}
	})();
	return caseAnswer;
}
let caseAnswer;
const compared = (path, isCaseless) => isCaseless ? slashed(path).toLowerCase() : slashed(path);
const isSame = (real, path, isCaseless) => real !== void 0 && real !== null && compared(real, isCaseless) === compared(path, isCaseless);
const GIT_ENV = {
	GIT_CONFIG_COUNT: "1",
	GIT_CONFIG_KEY_0: "core.fsmonitor",
	GIT_CONFIG_VALUE_0: "false"
};
async function git($, args, cwd) {
	const ran = runProgram($, ["git", ...args], {
		cwd,
		env: { ...GIT_ENV },
		timeoutMs: GIT_TIMEOUT_MS
	});
	let timer;
	const late = new Promise((_, reject) => {
		timer = $.clock.after(GIT_TIMEOUT_MS, () => reject(new Error(`git ${args.join(" ")} timed out after ${GIT_TIMEOUT_MS} ms`)));
	});
	try {
		return await Promise.race([ran, late]);
	} finally {
		timer?.cancel();
	}
}
let home;
async function diskPath($, path, cwd) {
	if (!isAtHome(path)) return onDisk(path, cwd, void 0);
	home ??= (async () => await $.env.get("USERPROFILE") ?? await $.env.get("HOME"))();
	return onDisk(path, cwd, await home);
}
async function realPath($, path) {
	try {
		return (await $.fs.stat(path, { resolve: true })).realPath;
	} catch (error) {
		return error instanceof Error && error.message.endsWith(" failed: ENOENT") ? null : void 0;
	}
}
async function landsOutside($, path, cwd, isCaseless) {
	return (await placeOf($, path, cwd, isCaseless)).isOutside;
}
async function placeOf($, path, cwd, isCaseless) {
	const [file, root] = await Promise.all([statOf($, await diskPath($, path, cwd)), realPath($, cwd)]);
	return placeFrom(file, root, isCaseless);
}
function placeFrom(file, root, isCaseless) {
	if (file === null) return {
		isOutside: false,
		size: void 0
	};
	if (file === void 0 || file.realPath === void 0 || file.realPath === null || root === void 0 || root === null) return {
		isOutside: true,
		size: void 0
	};
	return {
		isOutside: !compared(file.realPath, isCaseless).startsWith(`${compared(root, isCaseless)}/`),
		size: file.size
	};
}
async function statOf($, path) {
	try {
		return await $.fs.stat(path, { resolve: true });
	} catch (error) {
		return error instanceof Error && error.message.endsWith(" failed: ENOENT") ? null : void 0;
	}
}
// hooks/cockpit/sections/sources.ts
function sameUrl(url) {
	try {
		const u = new URL(url);
		return `${u.host.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
	} catch {
		return url.trim().replace(/\/+$/, "");
	}
}
function add(pages, page) {
	const at = pages.findIndex((p) => sameUrl(p.url) === sameUrl(page.url));
	const had = pages[at];
	if (had === void 0) return [...pages, page];
	const by = had.isAgent === true || page.isAgent === true ? { isAgent: true } : {};
	return pages.with(at, {
		...had,
		status: page.status.length > 0 ? page.status : had.status,
		title: page.title.length > 0 ? page.title : had.title,
		...by
	});
}
function fetchedTitle(result) {
	return (/^\s*(?:\*\*)?Title:(?:\*\*)?\s*(.+)$/im.exec(result)?.[1] ?? "").replace(/\*\*|__|`/g, "").trim();
}
function noteSources(pages, tool, input, outcome, isAgent = false) {
	const o = obj$2(outcome.result);
	if (tool === "WebFetch") {
		const url = s$1(o?.["url"]) ?? s$1(obj$2(input)?.["url"]);
		if (url === void 0) return [...pages];
		const code = num(o?.["code"]);
		const said = /\b([1-5]\d\d)\b/.exec(outcome.text ?? "")?.[1];
		const status = code !== void 0 ? String(code) : outcome.isError === true ? said ?? "failed" : "";
		return add(pages, {
			url,
			title: fetchedTitle(s$1(o?.["result"]) ?? ""),
			status,
			...isAgent ? { isAgent: true } : {}
		});
	}
	if (tool === "WebSearch") {
		const found = (Array.isArray(o?.["results"]) ? o["results"] : []).flatMap((r) => {
			const content = obj$2(r)?.["content"];
			return Array.isArray(content) ? content : [];
		});
		return pages.map((p) => {
			const hit = found.find((f) => sameUrl(s$1(obj$2(f)?.["url"]) ?? "") === sameUrl(p.url));
			const title = s$1(obj$2(hit)?.["title"]);
			return p.title.length === 0 && title !== void 0 ? {
				...p,
				title
			} : p;
		});
	}
	return [...pages];
}
// hooks/cockpit/sections/todo.ts
const STATES = [
	"pending",
	"in_progress",
	"completed"
];
const stateOf = (v) => STATES.find((state) => state === v);
const hasBegun = (items) => items.some((i) => i.state !== "pending");
function noteTodo(todo, tool, input, result) {
	const i = obj$2(input) ?? {};
	if (tool === "TodoWrite") {
		const listed = (Array.isArray(i["todos"]) ? i["todos"] : []).flatMap((t) => {
			const text = s$1(obj$2(t)?.["content"]);
			const state = stateOf(obj$2(t)?.["status"]);
			return text === void 0 || state === void 0 ? [] : [{
				text,
				state
			}];
		});
		const kept = todo.items.flatMap((item) => {
			const now = listed.find((l) => l.text === item.text);
			return now === void 0 ? [] : [{
				...item,
				state: now.state
			}];
		});
		const added = listed.filter((l) => !todo.items.some((item) => item.text === l.text)).map((l, n) => ({
			id: `w${todo.items.length + n}`,
			...l
		}));
		const isChanged = kept.length !== todo.items.length || added.length > 0;
		return {
			items: [...kept, ...added],
			isRevised: todo.isRevised || isChanged && hasBegun(todo.items)
		};
	}
	if (tool === "TaskCreate") {
		const id = s$1(obj$2(obj$2(result)?.["task"])?.["id"]);
		const text = s$1(i["subject"]);
		if (id === void 0 || text === void 0) return todo;
		return {
			items: [...todo.items, {
				id,
				text,
				state: "pending"
			}],
			isRevised: todo.isRevised || hasBegun(todo.items)
		};
	}
	if (tool === "TaskUpdate") {
		const id = s$1(i["taskId"]);
		const status = i["status"];
		if (id === void 0 || !todo.items.some((item) => item.id === id)) return todo;
		if (status === "deleted") return {
			items: todo.items.filter((item) => item.id !== id),
			isRevised: todo.isRevised || hasBegun(todo.items)
		};
		const text = s$1(i["subject"]);
		const state = stateOf(status);
		return {
			...todo,
			items: todo.items.map((item) => item.id === id ? {
				...item,
				...text === void 0 ? {} : { text },
				...state === void 0 ? {} : { state }
			} : item)
		};
	}
	return todo;
}
const startTodo = (todo) => ({
	items: todo.items.every((i) => i.state === "completed") ? [] : todo.items,
	isRevised: false
});
// hooks/shared/held.ts
const known = new Set();
let generation = 0;
function forgetHeld() {
	generation++;
	for (const held of known) {
		held.value = void 0;
		held.loading = void 0;
	}
}
async function loadHeld(held, reading) {
	known.add(held);
	if (held.value !== void 0) return;
	const at = generation;
	held.loading ??= (async () => {
		try {
			const v = await reading;
			if (at === generation) held.value ??= { v };
		} catch (error) {
			held.loading = void 0;
			throw error;
		}
	})();
	await held.loading;
}
function changeHeld(held, fn) {
	if (held.value === void 0) throw new Error("changeHeld before loadHeld");
	const v = Object.freeze(fn(held.value.v));
	held.value = { v };
	return v;
}
function heldValue(held) {
	if (held.value === void 0) throw new Error("heldValue before loadHeld");
	return held.value.v;
}
function setHeld(held, v) {
	known.add(held);
	held.value = { v: Object.freeze(v) };
	return held.value.v;
}
function nextTick(held) {
	held.tick = Math.max(Date.now(), (held.tick ?? 0) + 1);
	return held.tick;
}
const remember = (m, k, v, max) => {
	m.delete(k);
	m.set(k, v);
	while (m.size > max) {
		const oldest = m.keys().next().value;
		if (oldest === void 0) break;
		m.delete(oldest);
	}
};
const textTotals = new WeakMap();
const rememberText = (m, k, v, maxChars) => {
	let total = (textTotals.get(m) ?? 0) - (m.has(k) ? k.length : 0);
	m.delete(k);
	m.set(k, v);
	total += k.length;
	while (total > maxChars) {
		const oldest = m.keys().next().value;
		if (oldest === void 0) break;
		m.delete(oldest);
		total -= oldest.length;
	}
	textTotals.set(m, total);
};
const capTurns = (list, max, current) => {
	let out = list;
	while (out.length > max && out[0] !== void 0 && out[0].turn !== current) {
		const oldest = out[0].turn;
		out = out.filter((x) => x.turn !== oldest);
	}
	return out;
};
// hooks/cockpit/work.ts
const EMPTY = {
	todo: [],
	isRevised: false,
	files: [],
	sources: [],
	cited: []
};
const work = atom({
	plugin: "ghostframe",
	key: "work"
}, EMPTY, { shape: "work-1" });
const EDITS$1 = new Set([
	"Edit",
	"MultiEdit",
	"Write",
	"NotebookEdit"
]);
let copy;
let lastCwd$1;
let lastDiff;
let startDiff;
let startPaths = new Set();
const cwdNow = () => lastCwd$1;
function wasChangedBefore(path) {
	if (startDiff === void 0) return void 0;
	return startPaths.has(`${startDiff.prefix}${path}`);
}
const UNTRACKED_MAX = 2e3;
const RECOUNT_MAX = 50;
const AT_ONCE = 8;
const COUNTS_MAX = 5e3;
const counts = new Map();
let listed;
function numstat(text) {
	const fields = text.split("\0");
	const files = [];
	for (let i = 0; i < fields.length; i++) {
		const [added, removed, ...rest] = (fields[i] ?? "").split("	");
		let path = rest.join("	");
		if (rest.length > 0 && path.length === 0) {
			i += 2;
			path = fields[i] ?? "";
		}
		if (path.length > 0) files.push({
			path,
			added: Number(added) || 0,
			removed: Number(removed) || 0,
			isUntracked: false
		});
	}
	return files;
}
function linesOf$1(text) {
	if (text.length === 0 || text.includes("\0")) return 0;
	return text.replace(/(?<!\n)\n+$/, "").split("\n").length;
}
function untrackedIn(stdout, prefix, isCut) {
	const paths = [];
	let more = 0;
	for (let from = 0, end = stdout.indexOf("\0"); end >= 0; from = end + 1, end = stdout.indexOf("\0", from)) {
		const path = stdout.slice(from, end);
		if (path.length === 0 || !path.startsWith(prefix)) continue;
		if (paths.length < UNTRACKED_MAX) paths.push(path);
		else more++;
	}
	return {
		paths,
		more: isCut ? "many" : more
	};
}
async function atMost(paths, n, run) {
	const out = new Map();
	let next = 0;
	const worker = async () => {
		const path = paths[next++];
		if (path === void 0) return;
		out.set(path, await run(path));
		return worker();
	};
	await Promise.all(Array.from({ length: Math.min(n, paths.length) }, worker));
	return out;
}
async function countOf$1($, tree, path, caseless) {
	try {
		if (await landsOutside($, path.slice(tree.prefix.length), tree.here, caseless)) return 0;
		const file = `${tree.root.replace(/\/$/, "")}/${path}`;
		const { size, mtimeMs } = await $.fs.stat(file);
		const had = counts.get(path);
		if (had !== void 0 && had.size === size && had.mtimeMs === mtimeMs) return had.lines;
		const lines = size > 1048576 ? 0 : linesOf$1(await $.fs.read(file));
		remember(counts, path, {
			size,
			mtimeMs,
			lines
		}, COUNTS_MAX);
		return lines;
	} catch {
		return 0;
	}
}
async function diffNow($, cwd, isRelisted = true) {
	if (cwd === void 0 || copy === null) return void 0;
	try {
		const caseless = await ignoresCase($);
		if (copy === void 0) {
			const top = await git($, ["rev-parse", "--show-toplevel"], cwd);
			if (top.exitCode === 0 && top.stdout.trim().length > 0) {
				const at = await git($, ["rev-parse", "--show-prefix"], cwd);
				if (at.exitCode !== 0) throw new Error(at.stderr.trim());
				const prefix = at.stdout.trim();
				const down = prefix.replace(/\/+$/, "");
				const gitRoot = slashed(top.stdout.trim());
				const here = slashed(cwd);
				const derived = down.length === 0 || compared(here, caseless).endsWith(`/${compared(down, caseless)}`) ? here.slice(0, here.length - (down.length === 0 ? 0 : down.length + 1)) : void 0;
				if (derived !== void 0 && isSame(await realPath($, asFolder(derived)), gitRoot, caseless)) copy = {
					root: asFolder(derived),
					here: asFolder(here),
					prefix
				};
				else {
					const real = await realPath($, cwd);
					const wanted = down.length === 0 ? gitRoot : `${gitRoot}/${down}`;
					if (real === void 0 || real === null) throw new Error(`cannot resolve the session's folder ${cwd}`);
					if (!isSame(real, wanted, caseless)) throw new Error(`the session's folder ${real} is not ${down} under Git's root ${gitRoot}`);
					copy = {
						root: asFolder(gitRoot),
						here: asFolder(wanted),
						prefix
					};
				}
			} else copy = null;
		}
		if (copy === null) return void 0;
		const tree = copy;
		const { root, here, prefix } = tree;
		const hasHead = (await git($, [
			"rev-parse",
			"--verify",
			"--quiet",
			"HEAD"
		], root)).exitCode === 0;
		const tracked = hasHead ? await git($, NUMSTAT_ARGS, root) : {
			exitCode: 0,
			stdout: "",
			stderr: ""
		};
		if (tracked.exitCode !== 0) throw new Error(tracked.stderr.trim());
		if (isRelisted || listed === void 0) {
			const others = await git($, [
				"ls-files",
				...hasHead ? [] : ["--cached"],
				"--others",
				"--exclude-standard",
				"-z"
			], root);
			if (others.exitCode !== 0) throw new Error(others.stderr.trim());
			listed = untrackedIn(others.stdout, prefix, others.isStdoutTruncated);
		}
		const { paths, more } = listed;
		const counted = await atMost([...new Set((paths.length <= RECOUNT_MAX ? paths : paths.filter((p) => !counts.has(p))).slice(0, RECOUNT_MAX))], AT_ONCE, async (path) => countOf$1($, tree, path, caseless));
		const untracked = paths.map((path) => ({
			path,
			added: counted.get(path) ?? counts.get(path)?.lines ?? 0,
			removed: 0,
			isUntracked: true
		}));
		return {
			root,
			here,
			prefix,
			files: [...numstat(tracked.stdout), ...untracked],
			more
		};
	} catch (error) {
		copy = null;
		$.ui.log(`cockpit: git work tree unreadable, [ FILES ] falls back to command targets: ${String(error)}`, noticeSink());
		return;
	}
}
async function shellFiles($, command, cwd, isAgent) {
	const before = lastDiff;
	const now = await diffNow($, cwd);
	lastDiff = now?.files;
	const was = startDiff?.more ?? 0;
	const more = now === void 0 ? void 0 : now.more === "many" || was === "many" ? now.more : Math.max(0, now.more - was);
	return now !== void 0 && before !== void 0 ? {
		apply: (files) => filesFromCommand(filesFromDiff(files, before, now.files, now.root, now.here, isAgent), command, cwd, isAgent, true),
		more
	} : {
		apply: (files) => filesFromCommand(files, command, cwd, isAgent),
		more
	};
}
let elsewhere = new Map();
function namedDir(command, cwd, isCaseless) {
	const named = stripCd(command).dir ?? /\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/.exec(command)?.[1]?.replace(/^["']|["']$/g, "");
	if (named === void 0 || named.length === 0 || named.startsWith("~")) return void 0;
	const isAbsolute = /^(?:[A-Za-z]:)?[\\/]/.test(named);
	const here = compared(cwd, isCaseless);
	const there = compared(named, isCaseless);
	if (isAbsolute ? there === here || there.startsWith(`${here}/`) : !/^\.\.(?:\/|$)/.test(there)) return void 0;
	return isAbsolute ? slashed(named) : `${slashed(cwd)}/${slashed(named)}`;
}
const allowed = [];
const isUnder = (path, folder, isCaseless) => compared(path, isCaseless) === compared(folder, isCaseless) || compared(path, isCaseless).startsWith(`${compared(folder, isCaseless)}/`);
async function projectTrees($) {
	if (copy === void 0 || copy === null) return [];
	const trees = await git($, [
		"worktree",
		"list",
		"--porcelain",
		"-z"
	], copy.root);
	return trees.exitCode === 0 ? trees.stdout.split("\0").flatMap((l) => l.startsWith("worktree ") ? [slashed(l.slice(9))] : []) : [];
}
async function otherTree($, command, cwd, hasRun) {
	if (cwd === void 0) return void 0;
	const isCaseless = await ignoresCase($);
	const dir = namedDir(command, cwd, isCaseless);
	if (dir === void 0) return void 0;
	const allow = (folder) => {
		if (!allowed.some((a) => isUnder(folder, a, isCaseless))) allowed.push(folder);
	};
	try {
		if (hasRun) allow(dir);
		else if (!allowed.some((a) => isUnder(dir, a, isCaseless)) && !(await projectTrees($)).some((t) => isUnder(dir, t, isCaseless))) return void 0;
		const top = await git($, ["rev-parse", "--show-toplevel"], dir);
		if (top.exitCode !== 0 || top.stdout.trim().length === 0) return void 0;
		const root = asFolder(slashed(top.stdout.trim()));
		if (hasRun) allow(root);
		if (copy !== void 0 && copy !== null && isSame(root, copy.root, isCaseless)) return void 0;
		const tracked = await git($, NUMSTAT_ARGS, root);
		const others = await git($, [
			"ls-files",
			"--others",
			"--exclude-standard",
			"-z"
		], root);
		if (tracked.exitCode !== 0 || others.exitCode !== 0) return void 0;
		const untracked = untrackedIn(others.stdout, "", others.isStdoutTruncated).paths.map((path) => ({
			path,
			added: 0,
			removed: 0,
			isUntracked: true
		}));
		return {
			root,
			files: [...numstat(tracked.stdout), ...untracked]
		};
	} catch (error) {
		$.ui.log(`cockpit: another work tree's diff unreadable: ${String(error)}`, { to: "debug" });
		return;
	}
}
async function noteShellStart($, tool, input, cwd) {
	if (tool !== "Bash" && tool !== "PowerShell") return;
	const run = noting.then(async () => {
		const tree = await otherTree($, commandOf$2(input), cwd, false);
		if (tree !== void 0) elsewhere.set(tree.root, tree.files);
	});
	noting = run.catch(() => void 0);
	return run;
}
const commandOf$2 = (input) => typeof input === "object" && input !== null && "command" in input && typeof input.command === "string" ? input.command : "";
async function elsewhereFiles($, command, cwd, isAgent) {
	const tree = await otherTree($, command, cwd, true);
	const before = tree === void 0 ? void 0 : elsewhere.get(tree.root);
	if (tree === void 0 || before === void 0) return void 0;
	elsewhere.set(tree.root, tree.files);
	return (files) => filesFromDiff(files, before, tree.files, tree.root, cwd, isAgent).map((f) => isOffProject(f.path) ? {
		...f,
		adds: 0,
		dels: 0
	} : f);
}
let fetchOrder = new Map();
function noteFetchStart(tool, input) {
	const url = tool === "WebFetch" && typeof input === "object" && input !== null && "url" in input && typeof input.url === "string" ? input.url : void 0;
	if (url !== void 0 && !fetchOrder.has(sameUrl(url))) fetchOrder.set(sameUrl(url), fetchOrder.size);
}
const inFetchOrder = (pages) => pages.toSorted((a, b) => (fetchOrder.get(sameUrl(a.url)) ?? 1e400) - (fetchOrder.get(sameUrl(b.url)) ?? 1e400));
async function startWork($, cwd) {
	lastCwd$1 = cwd ?? lastCwd$1;
	fetchOrder = new Map();
	elsewhere = new Map();
	await update($, work, (w) => {
		const todo = startTodo({
			items: w.todo,
			isRevised: w.isRevised
		});
		return {
			...EMPTY,
			todo: todo.items,
			isRevised: todo.isRevised,
			isReading: true
		};
	});
	startDiff = await diffNow($, cwd);
	startPaths = new Set(startDiff?.files.map((f) => f.path));
	lastDiff = startDiff?.files;
	await update($, work, (w) => ({
		...w,
		isReading: void 0
	}));
}
async function noteWork($, tool, input, outcome, cwd, isAgent = false, onChanged) {
	const run = noting.then(async () => noteWorkNow($, tool, input, outcome, cwd, isAgent)).then(async (changed) => changed.length > 0 ? onChanged?.(changed) : void 0);
	noting = run.catch(() => void 0);
	return run;
}
let noting = Promise.resolve();
async function workSettled() {
	await noting;
}
async function noteWorkNow($, tool, input, outcome, cwd, isAgent) {
	lastCwd$1 = cwd ?? lastCwd$1;
	const isOk = outcome.isError !== true && outcome.deny === void 0;
	const isShell = tool === "Bash" || tool === "PowerShell";
	const command = commandOf$2(input);
	const shell = isShell && outcome.deny === void 0 ? await shellFiles($, command, cwd, isAgent) : void 0;
	const hasRun = outcome.deny === void 0 && !(outcome.isError === true && DENIED.test(outcome.text ?? ""));
	const other = isShell && hasRun ? await elsewhereFiles($, command, cwd, isAgent) : void 0;
	if (isOk && EDITS$1.has(tool)) lastDiff = (await diffNow($, cwd, tool === "Write"))?.files;
	let changed = [];
	await update($, work, (w) => {
		const todo = isOk && !isAgent ? noteTodo({
			items: w.todo,
			isRevised: w.isRevised
		}, tool, input, outcome.result) : {
			items: w.todo,
			isRevised: w.isRevised
		};
		const here = shell === void 0 ? w.files : shell.apply(w.files);
		const files = other === void 0 ? here : other(here);
		const more = shell?.more === void 0 ? {} : shell.more === 0 ? { moreUntracked: void 0 } : { moreUntracked: shell.more };
		const was = new Map(w.files.map((f) => [f.path, f]));
		changed = shell === void 0 ? [] : files.filter((f) => was.get(f.path)?.adds !== f.adds || was.get(f.path)?.dels !== f.dels || was.get(f.path)?.tag !== f.tag).map((f) => f.path);
		return {
			...w,
			todo: todo.items,
			isRevised: todo.isRevised,
			files: isOk ? noteFiles(files, tool, input, outcome.result, cwd, isAgent) : files,
			sources: outcome.deny === void 0 ? inFetchOrder(noteSources(w.sources, tool, input, outcome, isAgent)) : w.sources,
			...more
		};
	});
	return changed;
}
async function noteCited($, cited) {
	await update($, work, (w) => ({
		...w,
		cited: cited.map((c) => ({
			url: c.url,
			title: c.title
		}))
	}));
}
const DIFF_MAX$1 = 400;
async function workDiff($, path) {
	const cwd = lastCwd$1;
	if (cwd === void 0) return [];
	try {
		const diff = await runProgram($, ["git", ...diffArgs(path)], {
			cwd,
			env: { ...GIT_ENV }
		});
		const rows = diff.exitCode === 0 ? diff.stdout.split("\n") : [];
		const from = rows.findIndex((r) => r.startsWith("@@"));
		if (from >= 0) return rows.slice(from, from + DIFF_MAX$1).filter((r, i, all) => i < all.length - 1 || r.length > 0);
		const lines = (await $.fs.read(await diskPath($, path, cwd))).replace(/\n$/, "").split("\n");
		return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].slice(0, DIFF_MAX$1);
	} catch (error) {
		$.ui.log(`cockpit: no diff for ${path}: ${String(error)}`, { to: "debug" });
		return [];
	}
}
async function restoreWork($, record) {
	await update($, work, (w) => w.files.length > 0 || w.sources.length > 0 ? w : {
		...w,
		files: record.files,
		sources: record.sources,
		cited: record.cited
	});
}
async function readWork($) {
	return read($, work);
}
// hooks/cockpit/history/linediff.ts
const CONTEXT = 3;
const DIFF_LINES_MAX = 5e3;
const linesOf = (text) => text.length === 0 ? [] : text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
function script(a, b) {
	const n = a.length;
	const m = b.length;
	const max = n + m;
	const offset = max;
	const v = new Int32Array(2 * max + 2);
	const trace = [];
	outer: for (let d = 0; d <= max; d++) {
		if (d > 500) return void 0;
		trace.push(v.slice());
		for (let k = -d; k <= d; k += 2) {
			let x = k === -d || k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0) ? v[offset + k + 1] ?? 0 : (v[offset + k - 1] ?? 0) + 1;
			let y = x - k;
			while (x < n && y < m && a[x] === b[y]) {
				x++;
				y++;
			}
			v[offset + k] = x;
			if (x >= n && y >= m) break outer;
		}
	}
	const ops = [];
	let x = n;
	let y = m;
	for (let d = trace.length - 1; d >= 0; d--) {
		const t = trace[d] ?? v;
		const k = x - y;
		const prevK = k === -d || k !== d && (t[offset + k - 1] ?? 0) < (t[offset + k + 1] ?? 0) ? k + 1 : k - 1;
		const prevX = t[offset + prevK] ?? 0;
		const prevY = prevX - prevK;
		while (x > prevX && y > prevY) {
			x--;
			y--;
			ops.push({
				kind: " ",
				text: a[x] ?? "",
				a: x,
				b: y
			});
		}
		if (d > 0) {
			if (x === prevX) {
				y--;
				ops.push({
					kind: "+",
					text: b[y] ?? "",
					a: x,
					b: y
				});
			} else {
				x--;
				ops.push({
					kind: "-",
					text: a[x] ?? "",
					a: x,
					b: y
				});
			}
		}
	}
	return ops.toReversed();
}
function edits(a, b) {
	let head = 0;
	while (head < a.length && head < b.length && a[head] === b[head]) head++;
	let tail = 0;
	while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	const aMid = a.slice(head, a.length - tail);
	const bMid = b.slice(head, b.length - tail);
	const walked = aMid.length === 0 ? bMid.map((text, i) => ({
		kind: "+",
		text,
		a: 0,
		b: i
	})) : bMid.length === 0 ? aMid.map((text, i) => ({
		kind: "-",
		text,
		a: i,
		b: 0
	})) : script(aMid, bMid);
	if (walked === void 0) return void 0;
	return [
		...a.slice(0, head).map((text, i) => ({
			kind: " ",
			text,
			a: i,
			b: i
		})),
		...walked.map((op) => ({
			...op,
			a: op.a + head,
			b: op.b + head
		})),
		...a.slice(a.length - tail).map((text, i) => ({
			kind: " ",
			text,
			a: a.length - tail + i,
			b: b.length - tail + i
		}))
	];
}
function lineDiff(before, after) {
	const a = linesOf(before);
	const b = linesOf(after);
	if (a.length > 5e3 || b.length > 5e3) return { over: "lines" };
	const ops = edits(a, b);
	if (ops === void 0) return { over: "changes" };
	const changed = ops.flatMap((op, i) => op.kind === " " ? [] : [i]);
	const out = [];
	let at = 0;
	while (at < changed.length) {
		const first = changed[at] ?? 0;
		let last = first;
		while (at + 1 < changed.length && (changed[at + 1] ?? 0) - last <= 7) {
			at++;
			last = changed[at] ?? last;
		}
		const from = Math.max(0, first - CONTEXT);
		const to = Math.min(ops.length - 1, last + CONTEXT);
		const rows = ops.slice(from, to + 1);
		const head = rows[0];
		const aStart = (head?.a ?? 0) + 1;
		const bStart = (head?.b ?? 0) + 1;
		const aLen = rows.filter((r) => r.kind !== "+").length;
		const bLen = rows.filter((r) => r.kind !== "-").length;
		out.push(`@@ -${aLen === 0 ? aStart - 1 : aStart},${aLen} +${bLen === 0 ? bStart - 1 : bStart},${bLen} @@`, ...rows.map((r) => `${r.kind}${r.text}`));
		at++;
	}
	return out;
}
// hooks/cockpit/history/snapshots.ts
const EDITS = new Set([
	"Edit",
	"MultiEdit",
	"Write",
	"NotebookEdit"
]);
const DIFF_MAX = 400;
let snapshots = new Map();
let tooLarge = new Set();
let reading = new Map();
function resetSnapshots() {
	snapshots = new Map();
	tooLarge = new Set();
	reading = new Map();
}
function targets(tool, input, cwd) {
	const i = obj$2(input) ?? {};
	if (EDITS.has(tool)) {
		const path = s$1(i["file_path"]) ?? s$1(i["notebook_path"]);
		return path === void 0 ? [] : [shownPath(path, cwd)];
	}
	if (tool === "Bash" || tool === "PowerShell") {
		const command = s$1(i["command"]) ?? "";
		return [...writeTargets(command), ...deleted(command)].map((p) => shownPath(p, cwd));
	}
	return [];
}
async function snapshotBefore($, tool, input, cwd) {
	if (cwd === void 0) return;
	const named = [...new Set(targets(tool, input, cwd))].filter((path) => !isOffProject(path));
	const caseless = named.length > 0 && await ignoresCase($);
	const fresh = named.filter((path) => !snapshots.has(path) && !tooLarge.has(path) && !reading.has(path));
	for (const path of fresh) reading.set(path, (async () => {
		try {
			const { isOutside, size } = await placeOf($, path, cwd, caseless);
			if (isOutside) return;
			if (size === void 0) {
				snapshots.set(path, null);
				return;
			}
			if (size > 1048576) {
				tooLarge.add(path);
				return;
			}
			const text = await $.fs.read(await diskPath($, path, cwd));
			if (text.includes("\0")) tooLarge.add(path);
			else snapshots.set(path, text);
		} catch {
			snapshots.set(path, null);
		} finally {
			reading.delete(path);
		}
	})());
	await Promise.all(named.map(async (path) => reading.get(path)));
}
async function fileDiff($, path, cwd) {
	const here = cwd ?? cwdNow();
	if (isOffProject(path) || here !== void 0 && await landsOutside($, path, here, await ignoresCase($))) return {
		path,
		patch: [],
		note: "no diff · outside the project"
	};
	const snap = snapshots.get(path);
	if (cwd !== void 0 && snap !== void 0) {
		let now = "";
		try {
			now = await $.fs.read(await diskPath($, path, cwd));
		} catch {
			now = "";
		}
		const patch = lineDiff(snap ?? "", now);
		if (Array.isArray(patch)) return {
			path,
			patch: patch.slice(0, DIFF_MAX)
		};
		return {
			path,
			patch: [],
			note: patch.over === "lines" ? `no diff · over ${DIFF_LINES_MAX} lines` : `no diff · over 500 changed lines`
		};
	}
	if (tooLarge.has(path)) return {
		path,
		patch: [],
		note: "no diff · the file was too large or binary to keep a copy of"
	};
	const before = wasChangedBefore(path);
	if (before === false) return {
		path,
		patch: await workDiff($, path)
	};
	return {
		path,
		patch: [],
		note: before === true ? "no snapshot · no call named this file before it changed, and it had changes from before the turn" : "no snapshot · no call named this file before it changed, and this is not a Git work tree"
	};
}
// hooks/shared/secret.ts
const REDACTED = "[redacted]";
const KEY_SHAPE = new RegExp(String.raw`(?<![\w-])(?:` + [
	String.raw`sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}`,
	String.raw`gh[pousr]_[A-Za-z0-9]{20,}`,
	String.raw`github_pat_[A-Za-z0-9_]{20,}`,
	String.raw`(?:AKIA|ASIA)[A-Z0-9]{16}\b`,
	String.raw`xox[a-z]-[A-Za-z0-9-]{10,}`,
	String.raw`glpat-[A-Za-z0-9_-]{20,}`,
	String.raw`AIza[0-9A-Za-z_-]{35}`,
	String.raw`[rs]k_(?:live|test)_[0-9A-Za-z]{16,}`,
	String.raw`npm_[A-Za-z0-9]{36}`,
	String.raw`hf_[A-Za-z]{30,}`,
	String.raw`eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}`
].join("|") + ")", "g");
const PEM = /-----BEGIN [A-Z0-9 ]+-----/;
const PRIVATE_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g;
const PRIVATE_END = "PRIVATE KEY-----";
const ASSIGN = /(?<![\w$-])([A-Za-z_][A-Za-z0-9_]*)([ \t]*=[ \t]*["']?)([^\s"'$][^\s"']*)/g;
const SECRET_NAME = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIAL|AUTH(?!OR)/;
const QUOTED = /(?<![\w.-])(["']?[\w.-]+["']?\s*[:=]\s*["'])([^"'\s]{8,})(?=["'])/g;
const QUOTED_NAME = /api[_-]?key|secret|token|passw(?:or)?d|private[_-]?key|access[_-]?key|credential/i;
function withoutPrivateKeys(text) {
	let out = "";
	let from = 0;
	for (const m of text.matchAll(PRIVATE_BEGIN)) {
		if (m.index < from) continue;
		const close = text.indexOf(PRIVATE_END, m.index + m[0].length);
		const to = close === -1 ? text.length : close + 16;
		let start = from;
		for (let nl = text.indexOf("\n", from); nl !== -1 && nl < m.index; nl = text.indexOf("\n", nl + 1)) start = nl + 1;
		out += text.slice(from, start) + text.slice(start, to).replace(/[^\n]+/g, REDACTED);
		from = to;
	}
	return from === 0 ? text : out + text.slice(from);
}
function redactSecrets(text) {
	return withoutPrivateKeys(text).replace(KEY_SHAPE, REDACTED).replace(ASSIGN, (all, name, between, value) => value.length >= 6 && value !== "[redacted]" && /^[A-Z0-9_]+$/.test(name) && SECRET_NAME.test(name) ? `${name}${between}${REDACTED}` : all).replace(QUOTED, (all, before, value) => value !== "[redacted]" && QUOTED_NAME.test(before) ? `${before}${REDACTED}` : all);
}
function redactDeep(value) {
	if (typeof value === "string") return redactSecrets(value);
	if (Array.isArray(value)) {
		if (value.length > 0 && value.every((v) => typeof v === "string")) {
			const joined = value.join("\n");
			const out = redactSecrets(joined);
			if (out === joined) return value;
			const lines = out.split("\n");
			return lines.length === value.length ? lines : value.map(redactSecrets);
		}
		const out = value.map(redactDeep);
		return out.some((v, i) => v !== value[i]) ? out : value;
	}
	if (typeof value === "object" && value !== null) {
		const entries = Object.entries(value);
		const out = entries.map(([k, v]) => [k, redactDeep(v)]);
		return out.some(([, v], i) => v !== entries[i]?.[1]) ? Object.fromEntries(out) : value;
	}
	return value;
}
const TOKEN_RUN = /[A-Za-z0-9+/_=-]{32,}/g;
const MIN_BITS = 4.3;
function bitsPerChar(s) {
	const counts = new Map();
	for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
	let bits = 0;
	for (const n of counts.values()) bits -= n / s.length * Math.log2(n / s.length);
	return bits;
}
const isRandom = (run) => /[A-Z]/.test(run) && /[a-z]/.test(run) && /\d/.test(run) && bitsPerChar(run) >= MIN_BITS;
function looksSecret(text) {
	return redactSecrets(text) !== text || PEM.test(text) || (text.match(TOKEN_RUN) ?? []).some(isRandom);
}
// hooks/cockpit/history/record.ts
const SUBJECT_MAX = 200;
const COMMAND_MAX = 2e3;
const ROW_MAX$1 = 300;
const cut$1 = (text, max) => text.length > max ? `${text.slice(0, max - 1)}…` : text;
const rows$1 = (list) => list.map((l) => cut$1(l, ROW_MAX$1));
const short$1 = (s) => s.subject.length > SUBJECT_MAX ? {
	...s,
	subject: cut$1(s.subject, SUBJECT_MAX)
} : s;
const isTurnRecord = (v) => typeof v === "object" && v !== null && "turnNo" in v && "steps" in v;
const fit$2 = new WeakSet();
function forStore(r) {
	if (fit$2.has(r)) return r;
	const redacted = redactDeep(r);
	if (!isTurnRecord(redacted)) throw new Error("history: a redacted record lost its shape");
	const out = {
		...redacted,
		steps: redacted.steps.map(short$1),
		roster: redacted.roster.map((a) => a.log === void 0 ? a : {
			...a,
			log: a.log.map(short$1)
		}),
		details: redacted.details.map((d) => ({
			...d,
			command: cut$1(d.command, COMMAND_MAX),
			excerpt: rows$1(d.excerpt),
			patch: rows$1(d.patch)
		})),
		diffs: redacted.diffs.map((d) => ({
			...d,
			patch: rows$1(d.patch)
		}))
	};
	fit$2.add(out);
	return out;
}
function recordOf(parts) {
	const { log, work } = parts;
	const turns = [...new Set([...log.engineTurns ?? [], ...parts.receipts.map((r) => r.turn).filter((t) => t !== null)])];
	const roster = parts.roster.map((a) => a.log === void 0 ? a : {
		...a,
		log: a.log.map(short$1)
	});
	const ids = new Set([...log.steps, ...roster.flatMap((a) => a.log ?? [])].map((s) => s.id));
	const steps = log.steps.map(short$1);
	return {
		turnNo: log.turnNo,
		turns,
		startedAt: log.startedAt,
		durationMs: log.workedMs,
		last: log.last,
		steps,
		dropped: log.dropped,
		files: work.files,
		sources: work.sources,
		cited: work.cited,
		roster,
		receipts: [...parts.receipts],
		details: parts.details.filter((d) => ids.has(d.id)),
		diffs: [...parts.diffs],
		isTrimmed: false,
		narration: [...parts.narration ?? []],
		...log.label === void 0 ? {} : { label: log.label }
	};
}
function withRecord(records, record) {
	return [...records.filter((r) => r.turnNo !== record.turnNo), record].toSorted((a, b) => a.turnNo - b.turnNo);
}
const AGENT_STEPS_KEPT = 20;
const isBulky = (r) => r.diffs.length > 0 || r.details.some((d) => d.excerpt.length > 0 || d.patch.length > 0) || r.roster.some((a) => (a.log?.length ?? 0) > AGENT_STEPS_KEPT);
function trimmed(r) {
	const roster = r.roster.map((a) => {
		const over = Math.max(0, (a.log?.length ?? 0) - AGENT_STEPS_KEPT);
		return a.log === void 0 || over === 0 ? a : {
			...a,
			log: a.log.slice(over),
			logDropped: (a.logDropped ?? 0) + over
		};
	});
	return {
		...r,
		roster,
		details: r.details.map((d) => ({
			...d,
			excerpt: [],
			patch: []
		})),
		diffs: [],
		isTrimmed: true
	};
}
const recordSizes = new WeakMap();
const recordSize = (r) => {
	const known = recordSizes.get(r);
	if (known !== void 0) return known;
	const n = JSON.stringify(r).length;
	recordSizes.set(r, n);
	return n;
};
const sizeOf = (k) => k.key.length + JSON.stringify({
	savedAt: k.savedAt,
	turns: []
}).length + k.turns.reduce((n, r) => n + recordSize(r), 0) + Math.max(0, k.turns.length - 1) + 8 + (k.extra ?? 0);
function planBudget(own, others, budget = 4128768) {
	let mine = own;
	let rest = [...others];
	const deleted = [];
	const total = () => sizeOf(mine) + rest.reduce((n, k) => n + sizeOf(k), 0);
	let size = total();
	while (size > budget) {
		const bulky = [mine, ...rest].flatMap((k) => k.turns.flatMap((r, i) => isBulky(r) ? [{
			k,
			i,
			at: r.startedAt ?? 0
		}] : [])).toSorted((a, b) => a.at - b.at)[0];
		if (bulky !== void 0) {
			const stripped = {
				...bulky.k,
				turns: bulky.k.turns.map((r, i) => i === bulky.i ? trimmed(r) : r)
			};
			if (bulky.k === mine) mine = stripped;
			else rest = rest.map((k) => k === bulky.k ? stripped : k);
		} else if (rest.length > 0) {
			const oldest = rest.toSorted((a, b) => a.savedAt - b.savedAt)[0];
			rest = rest.filter((k) => k !== oldest);
			if (oldest !== void 0) deleted.push(oldest.key, ...oldest.also ?? []);
		} else if (mine.turns.length > 1) mine = {
			...mine,
			turns: mine.turns.slice(1)
		};
		else break;
		size = total();
	}
	const changed = rest.filter((k) => others.some((o) => o.key === k.key && o !== k));
	return {
		own: mine,
		others: changed,
		deleted
	};
}
function restoredLog(log, record) {
	return {
		...log,
		turn: record.turns.at(-1) ?? null,
		turnNo: record.turnNo,
		startedAt: record.startedAt,
		segmentStart: record.startedAt,
		workedMs: record.durationMs,
		steps: record.steps,
		dropped: record.dropped,
		isTurnRunning: false,
		last: record.last,
		...record.label === void 0 ? {} : { label: record.label }
	};
}
// hooks/shared/trace.ts
const open = new Set();
function noteRead(source, version) {
	for (const t of open) if (!t.versions.has(source)) t.versions.set(source, version);
	else if (!Object.is(t.versions.get(source), version)) t.isSpoilt = true;
}
function openTrace() {
	const t = {
		versions: new Map(),
		isSpoilt: false
	};
	open.add(t);
	return t;
}
function closeTrace(t) {
	open.delete(t);
}
// hooks/cockpit/history/store.ts
const PREFIX = "history:";
const STAMPS = "prompts:";
const historyTick = atom({
	plugin: "ghostframe",
	key: "historyTick"
}, 0, { shape: "historyTick-1" });
const keptNarration = atom({
	plugin: "ghostframe",
	key: "keptNarration"
}, [], { shape: "keptNarration-1" });
const pin = atom({
	plugin: "ghostframe",
	key: "pin"
}, null, { shape: "pin-1" });
let key;
let others = [];
let fixedSize = 0;
let ownExtra = 0;
const isRecords = (v) => Array.isArray(v) && v.every((r) => typeof r === "object" && r !== null && "turnNo" in r && "steps" in r);
const keptOf = (k, v) => {
	const value = typeof v === "object" && v !== null ? v : {};
	return isRecords(value.turns) ? {
		key: k,
		savedAt: typeof value.savedAt === "number" ? value.savedAt : 0,
		turns: value.turns
	} : void 0;
};
async function keepHistory($, turns) {
	const rows = turns.flatMap((r) => r.narration ?? []);
	setHeld(heldHistory, [...turns]);
	heldNarration.value = { v: new Set(rows) };
	await Promise.all([
		$.state.set({
			plugin: "ghostframe",
			key: "historyTick"
		}, {
			shape: "historyTick-1",
			value: nextTick(heldHistory)
		}),
		$.state.set({
			plugin: "ghostframe",
			key: "keptNarration"
		}, {
			shape: "keptNarration-1",
			value: rows
		}),
		$.state.set({
			plugin: "ghostframe",
			key: "keptNarrationTick"
		}, {
			shape: "keptNarrationTick-1",
			value: nextTick(heldNarration)
		})
	]);
}
const setOf = async (rows) => new Set(await rows);
const heldHistory = {};
const heldNarration = {};
const keptNarrationTick = atom({
	plugin: "ghostframe",
	key: "keptNarrationTick"
}, 0, { shape: "keptNarrationTick-1" });
async function historyNow($) {
	if (heldHistory.value === void 0) await loadHeld(heldHistory, readStoreOrNone($));
	const turns = heldValue(heldHistory);
	noteRead("historyNow", turns);
	return turns;
}
let storedNarration;
let storedRecords;
async function storedRecordList($) {
	if (storedRecords === void 0) try {
		const k = `${PREFIX}${await $.session.id()}`;
		storedRecords = keptOf(k, await $.store.get(k))?.turns ?? [];
	} catch (error) {
		$.ui.log(`cockpit: kept turns not read before the session start: ${String(error)}`, { to: "debug" });
		storedRecords = [];
	}
	return storedRecords;
}
async function storedReceiptList($) {
	return (await storedRecordList($)).flatMap((t) => t.receipts);
}
async function keptRecords($) {
	await read($, historyTick);
	const held = heldHistory.value?.v ?? [];
	const turns = held.length > 0 ? held : await storedRecordList($);
	noteRead("history", turns);
	return turns;
}
async function isKeptNarration($, row) {
	noteRead("keptNarration", await read($, keptNarrationTick));
	if (heldNarration.value === void 0) await loadHeld(heldNarration, setOf(read($, keptNarration)));
	if (heldNarration.value?.v.has(row) === true) return true;
	if (storedNarration === void 0) {
		const k = `${PREFIX}${await $.session.id()}`;
		storedNarration = new Set(keptOf(k, await $.store.get(k))?.turns.flatMap((t) => t.narration ?? []) ?? []);
	}
	return storedNarration.has(row);
}
async function storedTurnCount($) {
	const k = `${PREFIX}${await $.session.id()}`;
	return keptOf(k, await $.store.get(k))?.turns.length ?? 0;
}
async function readStore($) {
	key = `${PREFIX}${await $.session.id()}`;
	others = [];
	fixedSize = 0;
	ownExtra = 0;
	let own = [];
	const keys = await $.store.keys();
	const stored = await Promise.all(keys.map(async (k) => ({
		k,
		value: await $.store.get(k)
	})));
	const values = await Promise.all(stored.map(async ({ k, value }) => ({
		k,
		value: await keptFit($, k, value)
	})));
	const histories = new Map();
	const stamps = new Map();
	for (const { k, value } of values) {
		const kept = k.startsWith(PREFIX) ? keptOf(k, value) : void 0;
		const size = k.length + JSON.stringify(value ?? null).length + 8;
		if (kept !== void 0) histories.set(k.slice(8), kept);
		else if (k.startsWith(STAMPS) && Array.isArray(value)) stamps.set(k.slice(8), {
			size,
			savedAt: newestAt(value)
		});
		else fixedSize += size;
	}
	for (const [id, s] of stamps) {
		const kept = histories.get(id);
		histories.set(id, kept === void 0 ? {
			key: `${STAMPS}${id}`,
			savedAt: s.savedAt,
			turns: [],
			extra: s.size
		} : {
			...kept,
			extra: s.size,
			also: [`${STAMPS}${id}`]
		});
	}
	for (const kept of histories.values()) if (kept.key === key || kept.key === `${STAMPS}${key.slice(8)}`) {
		own = kept.turns;
		ownExtra = kept.extra ?? 0;
	} else others.push(kept);
	return own;
}
async function keptFit($, k, value) {
	const kept = k.startsWith(PREFIX) ? keptOf(k, value) : void 0;
	const fit = kept === void 0 ? redactDeep(value) : {
		savedAt: kept.savedAt,
		turns: kept.turns.map(forStore)
	};
	if (JSON.stringify(fit) === JSON.stringify(value)) return value;
	try {
		await $.store.set(k, fit);
	} catch (error) {
		$.ui.log(`cockpit: a kept value with a secret in it was not rewritten in the store: ${String(error)}`, noticeSink());
	}
	return fit;
}
async function readStoreOrNone($) {
	try {
		return await readStore($);
	} catch (error) {
		$.ui.log(`cockpit: kept turns not read from the store: ${String(error)}`, { to: "debug" });
		return [];
	}
}
const newestAt = (list) => Math.max(0, ...list.map((s) => typeof s === "object" && s !== null && "at" in s && typeof s.at === "number" ? s.at : 0));
async function loadHistory($) {
	await flushStore($);
	const kept = await readStore($);
	const held = heldHistory.value?.v ?? [];
	if (held.length > 0) return held;
	await keepHistory($, kept);
	return kept;
}
async function write($, own, at) {
	if (key === void 0) await readStore($);
	const turns = own.map(forStore);
	const plan = planBudget({
		key: at ?? key ?? `${PREFIX}?`,
		savedAt: Date.now(),
		turns,
		extra: ownExtra
	}, others, 4128768 - fixedSize);
	await Promise.all(plan.deleted.map(async (gone) => $.store.delete(gone)));
	await Promise.all(plan.others.filter((k) => k.key.startsWith(PREFIX)).map(async (k) => $.store.set(k.key, {
		savedAt: k.savedAt,
		turns: k.turns
	})));
	await $.store.set(plan.own.key, {
		savedAt: plan.own.savedAt,
		turns: plan.own.turns
	});
	others = others.filter((o) => !plan.deleted.includes(o.key)).map((o) => plan.others.find((k) => k.key === o.key) ?? o);
	return plan.own.turns;
}
async function saveTurn($, parts) {
	const all = withRecord(await historyNow($), recordOf(parts));
	const keeping = keepHistory($, all);
	askStore($, all);
	await keeping;
}
const STORE_QUIET_MS = 2e3;
let asked$1;
let quiet;
let storing = Promise.resolve();
function askStore($, all) {
	asked$1 = {
		all,
		held: heldHistory.value?.v ?? [],
		at: key
	};
	quiet?.cancel();
	quiet = $.clock.after(STORE_QUIET_MS, () => void flushStore($));
}
async function flushStore($) {
	quiet?.cancel();
	quiet = void 0;
	const now = asked$1;
	asked$1 = void 0;
	if (now !== void 0) storing = storeAfter($, storing, now);
	await storing;
}
async function storeAfter($, before, ask) {
	await before;
	const { all, held, at } = ask;
	try {
		let kept;
		try {
			kept = await write($, all, at);
		} catch (error) {
			$.ui.log(`cockpit: history write refused, reading the store again: ${String(error)}`, noticeSink());
			await readStore($);
			kept = await write($, all, at);
		}
		if (heldHistory.value?.v === held && (kept.length !== all.length || kept.some((r, i) => r !== all[i]))) await keepHistory($, kept);
	} catch (error) {
		$.ui.log(`cockpit: history not kept in the store: ${String(error)}`, noticeSink());
	}
}
async function markCompacted($) {
	const all = (await historyNow($)).map((r) => ({
		...r,
		receipts: r.receipts.map(compacted)
	}));
	setHeld(heldHistory, all);
	askStore($, all);
	await $.state.set({
		plugin: "ghostframe",
		key: "historyTick"
	}, {
		shape: "historyTick-1",
		value: nextTick(heldHistory)
	});
	await flushStore($);
}
const compacted = (r) => ({
	...r,
	isCompacted: true
});
async function changeRecord($, turnNo, change) {
	const all = await historyNow($);
	const at = all.findIndex((r) => r.turnNo === turnNo);
	const had = all[at];
	if (had === void 0) return false;
	const next = all.with(at, change(had));
	const keeping = keepHistory($, next);
	askStore($, next);
	await keeping;
	return true;
}
async function dropTurns($, turnNos) {
	try {
		const all = (await historyNow($)).filter((r) => !turnNos.includes(r.turnNo));
		const keeping = keepHistory($, all);
		askStore($, all);
		await keeping;
		await flushStore($);
	} catch (error) {
		$.ui.log(`cockpit: rewound turns not dropped from the store: ${String(error)}`, { to: "debug" });
	}
}
async function readHistory($) {
	await read($, historyTick);
	return historyNow($);
}
async function readPin($) {
	return read($, pin);
}
async function setPin($, turnNo, liveNo) {
	await update($, pin, () => turnNo === null || turnNo === liveNo ? null : turnNo);
}
// hooks/cockpit/seat.ts
const DESIGNED = [
	72,
	56,
	40
];
const NARROWEST = DESIGNED[2];
const TRANSCRIPT_MIN = 100;
const DIVIDER = 1;
function paneColumns(columns) {
	return DESIGNED.find((body) => columns - body - DIVIDER >= TRANSCRIPT_MIN) ?? NARROWEST;
}
function terminalColumns(placement, viewport, body) {
	return placement === "inline" ? viewport : viewport + body + DIVIDER;
}
// hooks/cockpit/tui.ts
const KEY = "switch:";
const isSwitch = (v) => typeof v === "object" && v !== null && "isFullscreen" in v && typeof v.isFullscreen === "boolean" && "columns" in v && typeof v.columns === "number";
let isSaid = false;
let lookedOn;
async function keepSwitch($, sw) {
	await $.store.set(`${KEY}${await $.session.id()}`, sw);
}
async function clearSwitch($) {
	const key = `${KEY}${await $.session.id()}`;
	if (await $.store.get(key) !== void 0) await $.store.delete(key);
}
async function switchNotice($, isFullscreen, keptTurns) {
	if (isSaid || isFullscreen === void 0 || isFullscreen === lookedOn) return void 0;
	lookedOn = isFullscreen;
	const sw = await $.store.get(`${KEY}${await $.session.id()}`);
	if (!isSwitch(sw) || sw.isFullscreen !== isFullscreen) return void 0;
	isSaid = true;
	if (!sw.isFullscreen) return "fullscreen off · no dock on the main screen · worked nodes from here · /steps opens the log above the prompt";
	const kept = await keptTurns();
	return `fullscreen on · cockpit docked at ${paneColumns(sw.columns)} columns · step logs for ${kept} ${kept === 1 ? "turn" : "turns"}`;
}
// hooks/shared/flow.ts
const flow = atom({
	plugin: "ghostframe",
	key: "flow"
}, [], { shape: "flow-1" });
const held$1 = {};
const flowTick = atom({
	plugin: "ghostframe",
	key: "flowTick"
}, 0, { shape: "flowTick-1" });
async function readFlow($) {
	noteRead("flow", await read($, flowTick));
	return flowNow($);
}
async function flowNow($) {
	if (held$1.value === void 0) await loadHeld(held$1, read($, flow));
	const value = heldValue(held$1);
	noteRead("flowNow", value);
	return value;
}
async function updateFlow($, change) {
	if (held$1.value === void 0) await loadHeld(held$1, read($, flow));
	const value = changeHeld(held$1, change);
	await $.state.set({
		plugin: "ghostframe",
		key: "flow"
	}, {
		shape: "flow-1",
		value
	});
	await $.state.set({
		plugin: "ghostframe",
		key: "flowTick"
	}, {
		shape: "flowTick-1",
		value: nextTick(held$1)
	});
	return value;
}
const ASKS_THE_PERSON = new Set(["AskUserQuestion", "ExitPlanMode"]);
const isNarrationAt = (list, at) => {
	const f = list[at];
	const next = f === void 0 ? void 0 : list.slice(at + 1).find((g) => g.turn === f.turn && g.kind === "tool");
	return next !== void 0 && !ASKS_THE_PERSON.has(next.tool ?? "");
};
// hooks/cockpit/keys/details.ts
const details = atom({
	plugin: "ghostframe",
	key: "details"
}, [], { shape: "details-1" });
const detailsIndex = atom({
	plugin: "ghostframe",
	key: "detailsIndex"
}, null, { shape: "detailsIndex-1" });
const DETAILS_CHUNK = {
	plugin: "ghostframe",
	key: "detailsChunk"
};
const agentDetailsIndex = atom({
	plugin: "ghostframe",
	key: "agentDetailsIndex"
}, null, { shape: "agentDetailsIndex-1" });
const AGENT_DETAILS_CHUNK = {
	plugin: "ghostframe",
	key: "agentDetailsChunk"
};
const EXCERPT = 10;
const ROW_MAX = 300;
const PATCH_MAX = 400;
function commandOf$1(tool, input) {
	const i = obj$2(input) ?? {};
	const named = s$1(i["command"]) ?? s$1(i["file_path"]) ?? s$1(i["notebook_path"]) ?? s$1(i["url"]) ?? s$1(i["query"]) ?? s$1(i["pattern"]);
	if (named !== void 0) return tool === "Grep" && s$1(i["path"]) !== void 0 ? `${named} in ${s$1(i["path"])}` : named;
	if (tool === "Agent" || tool === "Task") {
		const brief = (s$1(i["prompt"]) ?? "").split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
		return [s$1(i["description"]) ?? "", brief].filter((x) => x.length > 0).join(" · ");
	}
	const rest = Object.fromEntries(Object.entries(i).filter(([k]) => k !== "tool" && k !== "tool_use_id" && k !== "agentId"));
	return JSON.stringify(rest).slice(0, 2e3);
}
function outputOf(tool, outcome) {
	const text = tool === "Bash" || tool === "PowerShell" ? shellText(outcome.result) : "";
	if (text.trim().length > 0) return clean(text);
	if (outcome.deny !== void 0) return outcome.deny;
	return clean(outcome.text ?? (typeof outcome.result === "string" ? outcome.result : ""));
}
function patchOf(tool, input, result) {
	const o = obj$2(result);
	const rows = (Array.isArray(o?.["structuredPatch"]) ? o["structuredPatch"] : []).flatMap((h) => {
		const hunk = obj$2(h) ?? {};
		const lines = Array.isArray(hunk["lines"]) ? hunk["lines"].filter((l) => typeof l === "string") : [];
		return [`@@ -${num(hunk["oldStart"]) ?? 0},${num(hunk["oldLines"]) ?? 0} +${num(hunk["newStart"]) ?? 0},${num(hunk["newLines"]) ?? 0} @@`, ...lines];
	});
	if (rows.length > 0) return rows.slice(0, PATCH_MAX);
	const content = tool === "Write" ? s$1(o?.["content"]) ?? s$1(obj$2(input)?.["content"]) : void 0;
	return content === void 0 ? [] : [`@@ -0,0 +1,${content.split("\n").length} @@`, ...content.replace(/\n$/, "").split("\n").map((l) => `+${l}`)].slice(0, PATCH_MAX);
}
async function noteStart($, id, tool, input, at, agent) {
	running$1.set(id, {
		id,
		tool,
		command: commandOf$1(tool, input),
		startAt: at,
		ms: null,
		isFailed: false,
		lines: 0,
		excerpt: [],
		patch: [],
		...agent === void 0 ? {} : { agent }
	});
	await $.state.set({
		plugin: "ghostframe",
		key: "detailsTick"
	}, {
		shape: "detailsTick-1",
		value: nextTick(held)
	});
}
const running$1 = new Map();
const held = {};
const detailsTick = atom({
	plugin: "ghostframe",
	key: "detailsTick"
}, 0, { shape: "detailsTick-1" });
let mainWritten = nothingWritten();
let agentsWritten = nothingWritten();
let isWholeToClear$1 = false;
const endOf = (d) => d.startAt + (d.ms ?? 0);
function mergedDetails(main, agents) {
	const out = [];
	let a = 0;
	for (const d of main) {
		for (let next = agents[a]; next !== void 0 && endOf(next) < endOf(d); next = agents[++a]) out.push(next);
		out.push(d);
	}
	return [...out, ...agents.slice(a)];
}
async function loadDetails($) {
	const [mainIndex, agentsIndex, whole] = await Promise.all([
		read($, detailsIndex),
		read($, agentDetailsIndex),
		read($, details)
	]);
	if (mainIndex === null && agentsIndex === null) {
		mainWritten = nothingWritten();
		agentsWritten = nothingWritten();
		isWholeToClear$1 = whole.length > 0;
		return whole;
	}
	const [main, agents] = await Promise.all([mainIndex === null ? [] : Promise.all(chunksOf(mainIndex).map(async (c) => read($, atom({
		...DETAILS_CHUNK,
		id: String(c)
	}, [], { shape: "detailsChunk-1" })))), agentsIndex === null ? [] : Promise.all(chunksOf(agentsIndex).map(async (c) => read($, atom({
		...AGENT_DETAILS_CHUNK,
		id: String(c)
	}, [], { shape: "agentDetailsChunk-1" }))))]);
	try {
		if (mainIndex === null || agentsIndex === null) throw new Error("chunked list: one of the two indexes is missing");
		const ownMain = joinChunks(mainIndex, main);
		const ownAgents = joinChunks(agentsIndex, agents);
		mainWritten = ownMain.written;
		agentsWritten = ownAgents.written;
		return mergedDetails(ownMain.list, ownAgents.list);
	} catch (error) {
		$.ui.log(`cockpit: step details not read back, started again: ${String(error)}`, { to: "debug" });
		mainWritten = nothingWritten(mainIndex?.base);
		agentsWritten = nothingWritten(agentsIndex?.base);
		return [];
	}
}
async function writeChunks($, was, now) {
	const isMain = (d) => !isAgent(d);
	const main = chunkWrites(mainWritten, was.filter(isMain), now.filter(isMain));
	const agents = chunkWrites(agentsWritten, was.filter(isAgent), now.filter(isAgent));
	const isClearing = isWholeToClear$1;
	isWholeToClear$1 = false;
	try {
		await Promise.all([
			...main.chunks.map(async ([c, items]) => $.state.set({
				...DETAILS_CHUNK,
				id: String(c)
			}, {
				shape: "detailsChunk-1",
				value: [...items]
			})),
			...agents.chunks.map(async ([c, items]) => $.state.set({
				...AGENT_DETAILS_CHUNK,
				id: String(c)
			}, {
				shape: "agentDetailsChunk-1",
				value: [...items]
			})),
			...main.index === void 0 ? [] : [$.state.set({
				plugin: "ghostframe",
				key: "detailsIndex"
			}, {
				shape: "detailsIndex-1",
				value: main.index
			})],
			...agents.index === void 0 ? [] : [$.state.set({
				plugin: "ghostframe",
				key: "agentDetailsIndex"
			}, {
				shape: "agentDetailsIndex-1",
				value: agents.index
			})],
			...isClearing ? [$.state.set({
				plugin: "ghostframe",
				key: "details"
			}, {
				shape: "details-1",
				value: []
			})] : []
		]);
	} catch (error) {
		mainWritten = nothingWritten(mainWritten.base);
		agentsWritten = nothingWritten(agentsWritten.base);
		isWholeToClear$1 = isClearing;
		throw error;
	}
}
async function writeDetails($, change) {
	if (held.value === void 0) await loadHeld(held, loadDetails($));
	await writeChunks($, heldValue(held), changeHeld(held, (list) => capped(change(list))));
	await $.state.set({
		plugin: "ghostframe",
		key: "detailsTick"
	}, {
		shape: "detailsTick-1",
		value: nextTick(held)
	});
}
const isAgent = (d) => d.agent !== void 0;
function capped(list) {
	const keepMain = new Set(list.filter((d) => !isAgent(d)).slice(-300));
	const keepAgents = new Set(list.filter(isAgent).slice(-300));
	return list.filter((d) => keepMain.has(d) || keepAgents.has(d));
}
async function noteEnd($, id, input, outcome, at) {
	const tool = s$1(obj$2(input)?.["tool"]) ?? "";
	const d = running$1.get(id) ?? {
		id,
		tool,
		command: commandOf$1(tool, input),
		startAt: at,
		ms: null,
		isFailed: false,
		lines: 0,
		excerpt: [],
		patch: []
	};
	const isFailed = outcome.isError === true || outcome.deny !== void 0;
	const rows = outputOf(d.tool, outcome).replace(/(?<!\n)\n+$/, "").split("\n").filter((r, _, all) => all.length > 1 || r.length > 0);
	const excerpt = (isFailed ? rows.slice(-10) : rows.slice(0, EXCERPT)).map((r) => r.slice(0, ROW_MAX));
	const exit = isFailed ? exitOf(outcome) : void 0;
	const ended = {
		...d,
		ms: Math.max(0, at - d.startAt),
		isFailed,
		lines: rows.length,
		excerpt,
		patch: isFailed ? [] : patchOf(d.tool, input, outcome.result),
		...exit === void 0 ? {} : { exit }
	};
	running$1.delete(id);
	await writeDetails($, (list) => [...list.filter((x) => x.id !== id), ended]);
}
function exitOf(outcome) {
	const code = obj$2(outcome.result)?.["exitCode"];
	return exitOf$1(outcome.text ?? "") ?? (typeof code === "number" ? code : void 0);
}
async function restoreDetails($, saved) {
	await writeDetails($, (list) => list.length > 0 ? [...list] : [...saved]);
}
async function detailsNow($) {
	if (held.value === void 0) await loadHeld(held, loadDetails($));
	noteRead("details", held.tick ?? heldValue(held));
	return [...heldValue(held), ...running$1.values()];
}
async function readDetails($) {
	await read($, detailsTick);
	return detailsNow($);
}
// hooks/cockpit/mode.ts
const PANE = "cockpit";
const STEPS = "steps";
let isDocked = false;
let isShownAtTurn;
let isBeforeStart = true;
let isSeated = false;
const docked = () => isDocked;
const beforeStart = () => isBeforeStart;
const seated = () => isSeated;
function markStarted() {
	isBeforeStart = false;
}
function setDockedFlag(value) {
	const isChanged = value !== isDocked || !isSeated;
	isSeated = true;
	isDocked = value;
	return isChanged;
}
const shownAtTurn = () => isShownAtTurn ?? true;
async function noteShown($) {
	try {
		const pane = (await $.ui.panes()).find((p) => p.id === PANE);
		isShownAtTurn = pane?.isPlaced !== true || pane.isShown;
	} catch (error) {
		$.ui.log(`cockpit: pane list unavailable: ${String(error)}`, noticeSink());
	}
}
// hooks/cockpit/log.ts
const stepLog = atom({
	plugin: "ghostframe",
	key: "stepLog"
}, null, { shape: "stepLog-5" });
const wholeLog = atom({
	plugin: "ghostframe",
	key: "stepLog"
}, newLog(null, null), { shape: "stepLog-4" });
const logStepsIndex = atom({
	plugin: "ghostframe",
	key: "logStepsIndex"
}, null, { shape: "logStepsIndex-1" });
const prevStepsIndex = atom({
	plugin: "ghostframe",
	key: "prevStepsIndex"
}, null, { shape: "prevStepsIndex-1" });
const LOG_STEPS_CHUNK = {
	plugin: "ghostframe",
	key: "logStepsChunk"
};
const PREV_STEPS_CHUNK = {
	plugin: "ghostframe",
	key: "prevStepsChunk"
};
const heldLog = {};
const stepLogTick = atom({
	plugin: "ghostframe",
	key: "stepLogTick"
}, 0, { shape: "stepLogTick-1" });
const running = atom({
	plugin: "ghostframe",
	key: "running"
}, null, { shape: "running-1" });
let mirrored;
const roster = atom({
	plugin: "ghostframe",
	key: "roster"
}, [], { shape: "roster-2" });
const launched = atom({
	plugin: "ghostframe",
	key: "launched"
}, [], { shape: "launched-1" });
const second = atom({
	plugin: "ghostframe",
	key: "second"
}, 0, { shape: "second-1" });
const frame = atom({
	plugin: "ghostframe",
	key: "frame"
}, 0, { shape: "frame-1" });
const receipts = atom({
	plugin: "ghostframe",
	key: "receipts"
}, [], { shape: "receipts-7" });
const heldReceipts = {};
const receiptsTick = atom({
	plugin: "ghostframe",
	key: "receiptsTick"
}, 0, { shape: "receiptsTick-1" });
const SECOND_MS = 1e3;
const FRAME_MS = 100;
let timers = [];
let lastCwd;
async function logNow($) {
	if (heldLog.value === void 0) await loadHeld(heldLog, loadLog($));
	return heldValue(heldLog);
}
let stepsWritten$1 = nothingWritten();
let prevWritten = nothingWritten();
let lastLog;
const restOf = (log) => ({
	...log,
	steps: [],
	prev: log.prev === null ? null : {
		...log.prev,
		steps: []
	}
});
function isSameRest(a, b) {
	const others = new Map(Object.entries(b));
	if (Object.keys(a).length !== others.size) return false;
	for (const [k, v] of Object.entries(a)) if (k !== "steps" && k !== "prev" && (!others.has(k) || others.get(k) !== v)) return false;
	if (a.prev === null || b.prev === null) return a.prev === b.prev;
	return a.prev.turnNo === b.prev.turnNo && a.prev.dropped === b.prev.dropped;
}
async function loadLog($) {
	const [rest, stepsIndex, prevIndex] = await Promise.all([
		read($, stepLog),
		read($, logStepsIndex),
		read($, prevStepsIndex)
	]);
	stepsWritten$1 = nothingWritten();
	prevWritten = nothingWritten();
	lastLog = void 0;
	if (rest === null) return await read($, wholeLog) ?? newLog(null, null);
	const [steps, prev] = await Promise.all([stepsIndex === null ? [] : Promise.all(chunksOf(stepsIndex).map(async (c) => read($, atom({
		...LOG_STEPS_CHUNK,
		id: String(c)
	}, [], { shape: "logStepsChunk-1" })))), prevIndex === null ? [] : Promise.all(chunksOf(prevIndex).map(async (c) => read($, atom({
		...PREV_STEPS_CHUNK,
		id: String(c)
	}, [], { shape: "prevStepsChunk-1" }))))]);
	try {
		if (stepsIndex === null || prevIndex === null) throw new Error("chunked list: the step log has no index for its steps");
		const own = joinChunks(stepsIndex, steps);
		const before = joinChunks(prevIndex, prev);
		const log = {
			...rest,
			steps: own.list,
			prev: rest.prev === null ? null : {
				...rest.prev,
				steps: before.list
			}
		};
		stepsWritten$1 = own.written;
		prevWritten = before.written;
		lastLog = log;
		return log;
	} catch (error) {
		$.ui.log(`cockpit: step log not read back, its steps started again: ${String(error)}`, noticeSink());
		stepsWritten$1 = nothingWritten(stepsIndex?.base);
		prevWritten = nothingWritten(prevIndex?.base);
		return {
			...rest,
			steps: [],
			prev: rest.prev === null ? null : {
				...rest.prev,
				steps: []
			}
		};
	}
}
async function writeLog($, was, now) {
	const own = chunkWrites(stepsWritten$1, was.steps, now.steps);
	const before = chunkWrites(prevWritten, was.prev?.steps ?? [], now.prev?.steps ?? []);
	const isRestMoved = lastLog === void 0 || !isSameRest(lastLog, now);
	lastLog = now;
	try {
		await Promise.all([
			...own.chunks.map(async ([c, items]) => $.state.set({
				...LOG_STEPS_CHUNK,
				id: String(c)
			}, {
				shape: "logStepsChunk-1",
				value: [...items]
			})),
			...before.chunks.map(async ([c, items]) => $.state.set({
				...PREV_STEPS_CHUNK,
				id: String(c)
			}, {
				shape: "prevStepsChunk-1",
				value: [...items]
			})),
			...isRestMoved ? [$.state.set({
				plugin: "ghostframe",
				key: "stepLog"
			}, {
				shape: "stepLog-5",
				value: restOf(now)
			})] : [],
			...own.index === void 0 ? [] : [$.state.set({
				plugin: "ghostframe",
				key: "logStepsIndex"
			}, {
				shape: "logStepsIndex-1",
				value: own.index
			})],
			...before.index === void 0 ? [] : [$.state.set({
				plugin: "ghostframe",
				key: "prevStepsIndex"
			}, {
				shape: "prevStepsIndex-1",
				value: before.index
			})]
		]);
	} catch (error) {
		stepsWritten$1 = nothingWritten(stepsWritten$1.base);
		prevWritten = nothingWritten(prevWritten.base);
		lastLog = void 0;
		throw error;
	}
}
async function updateLog($, change) {
	if (heldLog.value === void 0) await loadHeld(heldLog, loadLog($));
	const was = heldValue(heldLog);
	const log = changeHeld(heldLog, change);
	await writeLog($, was, log);
	await $.state.set({
		plugin: "ghostframe",
		key: "stepLogTick"
	}, {
		shape: "stepLogTick-1",
		value: nextTick(heldLog)
	});
	const now = log.isTurnRunning ? log.turn : null;
	if (now !== mirrored) {
		mirrored = now;
		await update($, running, () => now);
	}
	return log;
}
async function tickSecond($) {
	await update($, second, (n) => n + 1);
}
async function tickFrame($) {
	await update($, frame, (n) => n + 1);
}
function stopTimers() {
	for (const timer of timers) timer.cancel();
	timers = [];
}
function startTimers($, isTurn) {
	stopTimers();
	timers = [$.clock.every(SECOND_MS, () => void tickSecond($)), ...isTurn ? [$.clock.every(FRAME_MS, () => void tickFrame($))] : []];
}
async function logTurnStart($, turn, at, cwd, isCommand = false, reportCall) {
	if (!isOn()) return;
	const now = await $.clock.now();
	await noteShown($);
	const before = await logNow($);
	const reporter = reportCall === void 0 ? void 0 : (await read($, roster)).find((a) => a.call === reportCall && a.parent === null);
	if (at === void 0 && reporter?.turnNo !== void 0 && reporter.turnNo < Math.floor(before.turnNo) && !before.isTurnRunning) {
		const label = `REPORT · ${reporter.name} · from turn ${String(reporter.turnNo)}`;
		await updateLog($, (l) => ({
			...newTurn(l, turn, now, 0, true),
			label
		}));
	} else if (at === void 0) await updateLog($, (l) => continueTurn(l, turn, now));
	else {
		await writeWaitingReceipt($);
		await noteRewind($, true);
		await applyRewind($);
		const files = (await readWork($)).files.length;
		await updateLog($, (log) => newTurn({
			...log,
			turnNo: lastRemaining(log)
		}, turn, at, files, isCommand));
		rewound.clear();
		await setPin($, null, 0);
		resetSnapshots();
		await startWork($, cwd);
		await settleUnreported($, now);
		await update($, roster, startTurnAgents);
		await clearSwitch($).catch((error) => $.ui.log(`cockpit: /tui note not cleared: ${String(error)}`, noticeSink()));
	}
	lastMode = void 0;
	startTimers($, true);
}
async function logResuming($) {
	if (!isOn()) return;
	await updateLog($, noteResuming);
}
async function settleUnreported($, now) {
	if (!anyRunning(await read($, roster))) return;
	try {
		const listed = await $.agent.list();
		await update($, roster, (list) => reconcile(list, listed, now));
	} catch (error) {
		$.ui.log(`cockpit: agent list unavailable: ${String(error)}`, noticeSink());
	}
}
let lastMode;
const CHUNK_MODE = {
	thinking: "thinking",
	text: "responding",
	input: "tool-input",
	tool: "tool-input"
};
async function logMode($, what) {
	const mode = what === "request" ? "requesting" : CHUNK_MODE[what];
	if (!isOn() || mode === void 0 || mode === lastMode) return;
	lastMode = mode;
	const at = await $.clock.now();
	await updateLog($, (log) => log.isTurnRunning ? noteMode(log, mode, at) : log);
}
async function logStepStart($, e, at, cwd) {
	if (!isOn()) return;
	lastCwd = cwd ?? lastCwd;
	await snapshotBefore($, e.tool, e, cwd);
	await noteShellStart($, e.tool, e, cwd);
	noteFetchStart(e.tool, e);
	await updateLog($, (log) => startStep(log, {
		id: e.tool_use_id,
		tool: e.tool,
		input: e,
		at
	}, cwd));
	await noteStart($, e.tool_use_id, e.tool, e, at);
}
async function logStepEnd($, e, outcome, at, cwd) {
	if (!isOn()) return;
	const ran = await withCommit($, e, outcome ?? {
		isError: true,
		text: "failed"
	}, cwd);
	const block = blocks.get(e.tool_use_id);
	blocks.delete(e.tool_use_id);
	const blockedBy = block?.why;
	const blockedSubject = block?.rule === void 0 ? void 0 : ruledSubject(e, block.rule, cwd);
	await noteEnd($, e.tool_use_id, e, ran, at);
	await updateLog($, (log) => settleStep(log, {
		id: e.tool_use_id,
		tool: e.tool,
		input: e,
		at,
		outcome: ran,
		blockedBy,
		blockedSubject
	}));
	if (e.tool === "Agent" && isLaunchedOnly(ran.result)) {
		launchedAsync.add(e.tool_use_id);
		await update($, roster, (list) => markBackground(list, e.tool_use_id));
	}
	afterCall$1($, e.tool, noteWork($, e.tool, e, ran, cwd, false, async (paths) => {
		await updateLog($, (log) => noteChanged(log, e.tool_use_id, paths));
	}));
	lastMode = "requesting";
}
function afterCall$1($, tool, noted) {
	noted.catch((error) => $.ui.log(`cockpit: a ${tool} call's files not noted: ${String(error)}`, { to: "debug" }));
}
async function withCommit($, e, ran, cwd) {
	const command = Reflect.get(e, "command");
	const commits = !(e.tool === "Bash" || e.tool === "PowerShell") || ran.isError === true || ran.deny !== void 0 || typeof command !== "string" ? void 0 : commitIn(command);
	if (commits === void 0 || typeof command !== "string") return ran;
	if (parseShip(e.tool_use_id, command, shellText(ran.result) || (ran.text ?? ""))?.commit !== void 0) return ran;
	const at = commits.dir === void 0 ? cwd : /^(?:[A-Za-z]:|[/\\~])/.test(commits.dir) || cwd === void 0 ? commits.dir : `${cwd}/${commits.dir}`;
	try {
		const head = await runProgram($, [
			"git",
			"log",
			"-1",
			"--format=%h%x09%s"
		], {
			env: { ...GIT_ENV },
			...at === void 0 ? {} : { cwd: at }
		});
		const [sha = "", subject = ""] = head.stdout.trim().split("	");
		return head.exitCode === 0 && /^[0-9a-f]{7,40}$/.test(sha) ? {
			...ran,
			commit: {
				sha: sha.slice(0, 7),
				subject
			}
		} : ran;
	} catch (error) {
		$.ui.log(`cockpit: commit not read from Git: ${String(error)}`, noticeSink());
		return ran;
	}
}
async function logCited($, cited) {
	if (!isOn() || cited.length === 0) return;
	await noteCited($, cited);
}
const blocks = new Map();
function ruledSubject(e, rule, cwd) {
	const command = Reflect.get(e, "command");
	return (typeof command === "string" ? ruledStatement(command, rule) : void 0)?.split(" ").map((w) => /[/\\]/.test(w) ? showPath(w, { project: cwd }) : w).join(" ");
}
const BLOCKS_MAX = 100;
function logBlocked(id, verdict) {
	if (!isOn()) return;
	const words = verdict.hook === void 0 ? void 0 : hookWords(verdict.reason ?? "");
	const who = verdict.hook !== void 0 ? `by a hook · ${words?.script ?? verdict.hook}` : verdict.rule !== void 0 ? `by a rule · ${verdict.rule}` : "by a policy";
	const said = words?.message ?? verdict.reason?.split("\n").find((l) => l.trim().length > 0)?.trim();
	const reason = verdict.rule !== void 0 || /^Permission to use /i.test(said ?? "") ? void 0 : said;
	blocks.set(id, {
		why: reason === void 0 || reason.length === 0 ? who : `${who} · ${reason}`,
		rule: verdict.rule
	});
	while (blocks.size > BLOCKS_MAX) blocks.delete(blocks.keys().next().value ?? id);
}
async function logAsk($, id) {
	if (!isOn()) return;
	await updateLog($, (log) => askStep(log, id));
}
async function logUnask($, id) {
	if (!isOn()) return;
	await updateLog($, (log) => unaskStep(log, id));
}
async function logSaid($, content) {
	if (!isOn()) return;
	const text = content.findLast((b) => b.type === "text" && typeof b["text"] === "string" && b["text"].trim().length > 0)?.["text"];
	if (typeof text === "string") await updateLog($, (log) => noteSaid(log, text));
}
async function logTurnEnd($, durationMs, isAborted, answer = "", isError = false, turn) {
	if (!isOn()) return;
	await workSettled();
	const now = await $.clock.now();
	const [, agents] = await Promise.all([updateLog($, (log) => endTurn(log, durationMs, isAborted, now, isError, turn)), update($, roster, (list) => endTurnAgents(list, isAborted, now))]);
	const ended = await logNow($);
	if (ended.isTurnRunning) return;
	const waiting = waitingOn(agents, ended.turnNo);
	const isWritten = (await receiptsHeld($)).some((r) => r.turnNo === ended.turnNo);
	if (waiting === 0 && (!isWritten || answer !== "")) {
		unwritten = void 0;
		await writeReceipt($, ended, answer);
	} else if (waiting > 0 && !isWritten) unwritten = {
		turnNo: ended.turnNo,
		answer
	};
	if (anyRunning(await read($, roster))) startTimers($, false);
	else stopTimers();
	await keepTurn($);
}
const launchedAsync = new Set();
async function writeReceipt($, ended, answer) {
	const last = answer === "" ? ended.steps.slice(Math.max(0, ended.segmentFrom - ended.dropped)).at(-1) : void 0;
	const receipt = {
		...receiptOf(ended, (await readWork($)).files.length),
		answer,
		...last === void 0 ? {} : { lastCall: last.calls?.at(-1) ?? last.id }
	};
	const had = (await receiptsHeld($)).find((r) => r.turnNo === receipt.turnNo);
	if (had !== void 0) await changeReceipts($, (list) => list.map((r) => r === had || r.turnNo === receipt.turnNo ? {
		...receipt,
		turn: had.turn
	} : r));
	else await changeReceipts($, (list) => [...list.filter((r) => r.turn !== receipt.turn), receipt].slice(-500));
	await updateLog($, (log) => clearAgentWork(log, ended.agentWork));
}
let unwritten;
async function writeWaitingReceipt($) {
	const log = await logNow($);
	const waited = unwritten;
	unwritten = void 0;
	if (waited === void 0 || waited.turnNo !== log.turnNo || log.isTurnRunning) return;
	if ((await receiptsHeld($)).some((r) => r.turnNo === log.turnNo)) return;
	await writeReceipt($, log, waited.answer);
	await keepTurn($);
}
const DIFFS_MAX = 50;
async function keepTurn($) {
	try {
		const [log, work, agents] = await Promise.all([
			logNow($),
			readWork($),
			read($, roster)
		]);
		const mine = (await receiptsHeld($)).filter((r) => r.turnNo === log.turnNo);
		const turns = new Set([...mine.flatMap((r) => r.turn === null ? [] : [r.turn]), ...log.turn === null ? [] : [log.turn]]);
		const flow = await flowNow($);
		const narration = flow.flatMap((f, i) => f.kind === "text" && f.row !== void 0 && f.turn !== null && turns.has(f.turn) && isNarrationAt(flow, i) ? [f.row] : []);
		const diffs = await Promise.all(work.files.slice(0, DIFFS_MAX).map(async (f) => fileDiff($, f.path, lastCwd)));
		await saveTurn($, {
			log,
			work,
			roster: agents,
			receipts: mine,
			details: await detailsNow($),
			diffs,
			narration
		});
	} catch (error) {
		$.ui.log(`cockpit: turn ${String((await logNow($)).turnNo)} not kept in history: ${String(error)}`, noticeSink());
	}
}
async function logSessionStart($) {
	if (!isOn()) return;
	const records = await loadHistory($);
	const last = records.at(-1);
	if (last === void 0 || (await logNow($)).turnNo > 0) return;
	await updateLog($, (log) => restoredLog(log, last));
	await changeReceipts($, (list) => list.length > 0 ? list : records.flatMap((r) => r.receipts).slice(-500));
	await update($, roster, (list) => list.length > 0 ? list : last.roster);
	await restoreWork($, last);
	await restoreDetails($, last.details);
}
async function seedTurnNo($, turnNo) {
	if (!isOn()) return;
	await updateLog($, (log) => log.turnNo < turnNo && !log.isTurnRunning ? {
		...log,
		turnNo
	} : log);
}
async function logBackgroundEnd($, call, exit, ms) {
	if (!isOn()) return;
	const at = await $.clock.now();
	await updateLog($, (log) => endBackground(log, call, exit, ms, at));
}
async function logAgentStart($, start) {
	if (!isOn()) return;
	const at = await $.clock.now();
	const turnNo = (await logNow($)).turnNo;
	const isBackground = start.isBackground || launchedAsync.delete(start.call);
	await update($, roster, (list) => addAgent(list, {
		...start,
		isBackground,
		at,
		turnNo
	}));
	const known = {
		id: start.id,
		call: start.call,
		name: start.name,
		...start.called === void 0 ? {} : { called: [...start.called] }
	};
	await update($, launched, (list) => [...list.filter((a) => a.id !== start.id), known].slice(-1e3));
}
async function readLaunched($) {
	return read($, launched);
}
async function isListed($, id) {
	return (await read($, roster)).some((a) => a.id === id);
}
async function logAgentStep($, id, e, cwd) {
	if (!isOn() || !await isListed($, id)) return;
	const at = await $.clock.now();
	lastCwd = cwd ?? lastCwd;
	await snapshotBefore($, e.tool, e, cwd);
	await noteShellStart($, e.tool, e, cwd);
	noteFetchStart(e.tool, e);
	await update($, roster, (list) => agentStep(list, id, e.tool, e, cwd, at, e.tool_use_id));
	await noteStart($, e.tool_use_id, e.tool, e, at, id);
}
async function logAgentStepEnd($, id, e, outcome, cwd) {
	if (!isOn() || !await isListed($, id)) return;
	const at = await $.clock.now();
	const ran = outcome ?? {
		isError: true,
		text: "failed"
	};
	await noteEnd($, e.tool_use_id, e, ran, at);
	await update($, roster, (list) => agentStepEnd(list, id, {
		id: e.tool_use_id,
		tool: e.tool,
		input: e,
		at,
		outcome: ran
	}));
	await updateLog($, (log) => noteAgentWork(log, e.tool, e, cwd));
	afterCall$1($, e.tool, noteWork($, e.tool, e, ran, cwd, true));
}
async function logAgentEnd($, end) {
	if (!isOn()) return;
	const at = await $.clock.now();
	const agent = (await read($, roster)).find((a) => a.id === end.id);
	if (agent === void 0) return;
	await update($, roster, (list) => endAgent(list, {
		...end,
		at
	}));
	if (agent.parent === null && agent.call.length > 0) {
		const isFailed = end.status !== "completed";
		await updateLog($, (log) => endLaunched(log, agent.call, isFailed, at));
		if (agent.turnNo !== void 0) {
			const launchedIn = agent.turnNo;
			await changeRecord($, launchedIn, (r) => ({
				...r,
				steps: settleLaunch(r.steps, agent.call, isFailed, void 0) ?? r.steps,
				roster: endAgent(r.roster, {
					...end,
					at
				})
			})).catch((error) => $.ui.log(`cockpit: turn ${String(launchedIn)}'s agent not settled in history: ${String(error)}`, noticeSink()));
		}
	} else if (agent.parent !== null && agent.call.length > 0) {
		const parent = agent.parent;
		await update($, roster, (list) => agentLaunchEnd(list, parent, agent.call, end.status !== "completed", at));
	}
	if (!(await logNow($)).isTurnRunning && !anyRunning(await read($, roster))) stopTimers();
}
async function readRoster($) {
	return read($, roster);
}
async function runningTurn($) {
	const turn = await read($, running) ?? void 0;
	noteRead("running", turn);
	return turn;
}
async function readLog($) {
	await read($, stepLogTick);
	const log = await logNow($);
	noteRead("stepLog", log);
	return log;
}
async function readReceipts($) {
	await read($, receiptsTick);
	const list = await receiptsHeld($);
	noteRead("receipts", list);
	return list;
}
async function receiptsHeld($) {
	if (heldReceipts.value === void 0) await loadHeld(heldReceipts, read($, receipts));
	return heldValue(heldReceipts);
}
async function changeReceipts($, fn) {
	if (heldReceipts.value === void 0) await loadHeld(heldReceipts, read($, receipts));
	const value = changeHeld(heldReceipts, fn);
	await $.state.set({
		plugin: "ghostframe",
		key: "receipts"
	}, {
		shape: "receipts-7",
		value
	});
	await $.state.set({
		plugin: "ghostframe",
		key: "receiptsTick"
	}, {
		shape: "receiptsTick-1",
		value: nextTick(heldReceipts)
	});
}
const rewound = new Set();
let rewindCheckedAt = Number.NEGATIVE_INFINITY;
const REWIND_CHECK_MS = 1500;
let rewindCheckMs = REWIND_CHECK_MS;
const REWIND_CHECK_MIN_MS = 50;
const REWIND_DEPTH = 5;
const isRewindCheckDue = (now, last, every) => now - last >= every;
function rewindIntervalOf(value) {
	return value !== void 0 && /^\d+$/.test(value) ? Math.max(REWIND_CHECK_MIN_MS, Number(value)) : REWIND_CHECK_MS;
}
async function readRewindInterval($) {
	try {
		rewindCheckMs = rewindIntervalOf(await $.env.get("GHOSTFRAME_REWIND_CHECK_MS"));
	} catch {
		rewindCheckMs = REWIND_CHECK_MS;
	}
}
async function isGone$1($, row) {
	return !Array.isArray(await $.session.messages({ after: row }));
}
async function noteRewind($, isForced = false) {
	const now = Date.now();
	if (!isForced && !isRewindCheckDue(now, rewindCheckedAt, rewindCheckMs)) return rewound;
	rewindCheckedAt = now;
	const list = (await receiptsHeld($)).filter((r) => r.isCompacted !== true);
	const turnNos = [...new Set(list.map((r) => r.turnNo))].filter((n) => !rewound.has(n)).toSorted((a, b) => b - a).slice(0, REWIND_DEPTH);
	let gone = [];
	try {
		const answers = turnNos.map((n) => list.findLast((r) => r.turnNo === n && r.answer !== "")?.answer);
		const stays = (await Promise.all(answers.map(async (a) => a === void 0 ? false : isGone$1($, a)))).indexOf(false);
		gone = turnNos.slice(0, stays < 0 ? turnNos.length : stays);
	} catch (error) {
		$.ui.log(`cockpit: rewind not checked: ${String(error)}`, { to: "debug" });
		return rewound;
	}
	if (gone.length === 0) return rewound;
	for (const n of gone) rewound.add(n);
	$.ui.log(`cockpit: turns ${gone.join(", ")} rewound out of the conversation`, { to: "debug" });
	$.clock.after(0, () => void redrawRewound($).catch((error) => $.ui.log(`cockpit: rewound turns not dropped: ${String(error)}`, { to: "debug" })));
	return rewound;
}
async function logCompacted($) {
	if (!isOn()) return;
	await changeReceipts($, (list) => list.map(compacted));
	await markCompacted($);
}
async function redrawRewound($) {
	await applyRewind($);
	$.ui.invalidate("ui.render");
}
async function applyRewind($) {
	if (rewound.size === 0) return;
	await changeReceipts($, (l) => l.filter((r) => !rewound.has(r.turnNo)));
	await dropTurns($, [...rewound]);
}
const lastRemaining = (log) => {
	if (!rewound.has(log.turnNo)) return log.turnNo;
	let n = log.turnNo;
	while (n > 0 && rewound.has(n)) n--;
	return n;
};
async function readFrame($) {
	return read($, frame);
}
async function readSecond($) {
	return read($, second);
}
// hooks/cockpit/band.tsx
const waitingLine = (n) => `${GLYPH.agent.repeat(n)}  Waiting on ${n} ${n === 1 ? "agent" : "agents"}`;
function registerBand(on) {
	on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => {
		try {
			if (!isOn() || e.surface !== "terminal" || e.props.hasSurvey || docked()) return next(e);
			await readSecond($);
			const n = (await readLog($)).isTurnRunning ? 0 : waitingOn(await readRoster($));
			if (n === 0) return next(e);
			const { Text } = $.ui.resolve(e);
			return h(Text, { color: TOKEN.agent }, waitingLine(n));
		} finally {
			noteOwnTime($, "ui.render AbovePrompt", next.budget);
		}
	});
}
// hooks/cockpit/hint.tsx
const keys = new Map();
function backgroundKey(hint) {
	const text = hint.trim();
	if (text.length === 0) return void 0;
	const m = /^\(?(.+?) to run in background\)?$/i.exec(text);
	return m === null ? text.replace(/^\(|\)$/g, "") : `${m[1] ?? ""} background`;
}
const backgroundKeyOf = (id) => keys.get(id);
function registerBackgroundHint(on) {
	on("ui.render", { component: "ToolProgress" }, async ($, e, next) => {
		try {
			if (!isOn() || e.props.kind !== "background_hint") return await next(e);
			const key = backgroundKey(e.props.hint);
			if (key !== void 0) keys.set(e.props.tool_use_id, key);
			return await next({
				...e,
				props: {
					...e.props,
					hint: ""
				}
			});
		} finally {
			noteOwnTime($, "ui.render ToolProgress", next.budget);
		}
	});
}
// hooks/cockpit/keys/view.ts
const FIT = { kind: "fit" };
const EDIT_KINDS = new Set([
	"edit",
	"write",
	"notebook"
]);
const EDIT_TOOLS = new Set([
	"Edit",
	"MultiEdit",
	"Write",
	"NotebookEdit"
]);
const COPIED_MS = 2e3;
const tick = atom({
	plugin: "ghostframe",
	key: "viewTick"
}, 0, { shape: "viewTick-1" });
let view = FIT;
let ring;
let copied;
let viewed;
function noteViewed(agentId) {
	viewed = agentId;
}
function viewNow(isFocused) {
	if (!isFocused) {
		view = FIT;
		tab = "timeline";
		ring = void 0;
	}
	return view;
}
const copiedNote = (now) => copied !== void 0 && now - copied.at < COPIED_MS ? copied.note : void 0;
const hasCopied = () => copied !== void 0;
function noteRing(element) {
	ring = element;
}
const ringNow = () => ring;
async function readViewTick($) {
	return read($, tick);
}
async function redraw($) {
	await update($, tick, (n) => n + 1);
}
async function pinnedRecord($) {
	const pin = await readPin($);
	return pin === null ? void 0 : (await readHistory($)).find((r) => r.turnNo === pin);
}
async function editPatches($, path) {
	return (await readDetails($)).filter((d) => EDIT_TOOLS.has(d.tool) && (d.command.replaceAll("\\", "/") === path || d.command.replaceAll("\\", "/").endsWith(`/${path}`))).flatMap((d) => d.patch);
}
const NOT_DIFFED = /^no diff · (?:outside the project|over \d+ changed lines)$/;
function missing(patch, row, why) {
	const plus = (row?.adds ?? 0) - patch.filter((l) => l.startsWith("+")).length;
	const minus = (row?.dels ?? 0) - patch.filter((l) => l.startsWith("-")).length;
	const parts = [...plus > 0 ? [`+${plus}`] : [], ...minus > 0 ? [`−${minus}`] : []];
	return parts.length === 0 ? why : `… ${parts.join(" ")} more from shell commands · ${why}`;
}
async function fileView($, path) {
	const pinned = await pinnedRecord($);
	if (pinned !== void 0) {
		const kept = pinned.diffs.find((d) => d.path === path);
		if (kept !== void 0) return kept.note === void 0 ? { patch: kept.patch } : {
			patch: kept.patch,
			note: kept.note
		};
		return {
			patch: [],
			note: pinned.isTrimmed ? "diff no longer kept · trimmed to keep history under the store budget" : "no diff kept for this file"
		};
	}
	const diff = await fileDiff($, path, cwdNow());
	if (diff.patch.length > 0 || diff.note === void 0) return { patch: diff.patch };
	if (NOT_DIFFED.test(diff.note)) return {
		patch: [],
		note: diff.note
	};
	const patch = await editPatches($, path);
	return {
		patch,
		note: missing(patch, (await readWork($)).files.find((f) => f.path === path), diff.note)
	};
}
async function stepOf$1($, id) {
	const log = await readLog($);
	const pinned = await pinnedRecord($);
	const agents = (await readRoster($)).flatMap((a) => a.log ?? []);
	return [
		...log.steps,
		...log.prev?.steps ?? [],
		...pinned?.steps ?? [],
		...agents
	].find((s) => s.id === id);
}
async function detailOf($, id) {
	return (await readDetails($)).find((d) => d.id === id) ?? (await pinnedRecord($))?.details.find((d) => d.id === id);
}
async function openAgent($, agentId) {
	if (view.kind === "agent" && view.id === agentId) {
		view = FIT;
		return;
	}
	if (viewed === agentId) {
		await backToMain($);
		return;
	}
	const { deny } = await $.ui.view({ agentId });
	view = deny === void 0 ? FIT : {
		kind: "agent",
		id: agentId,
		note: `conversation not held · ${deny} · b: back`
	};
}
async function backToMain($) {
	const { deny } = await $.ui.view({});
	if (deny === void 0) view = FIT;
	else await say$1($, deny);
}
async function openRow($, id) {
	if (id.startsWith("agent:")) await openAgent($, id.slice(6));
	else if (id.startsWith("source:")) {
		ring = id;
		await copyNow($);
	} else if (id.startsWith("file:")) {
		const path = id.slice(5);
		view = {
			kind: "diff",
			path,
			...await fileView($, path)
		};
	} else if (id.startsWith("step:")) {
		const stepId = id.slice(5);
		const step = await stepOf$1($, stepId);
		const detail = await detailOf($, stepId);
		view = step !== void 0 && EDIT_KINDS.has(step.kind) && (detail?.patch.length ?? 0) > 0 ? {
			kind: "diff",
			path: step.subject,
			patch: detail?.patch ?? []
		} : {
			kind: "step",
			id: stepId,
			in: view.kind === "all" ? "all" : "fit"
		};
	}
	await redraw($);
}
async function copyText($) {
	if (view.kind === "diff") return view.patch.length > 0 ? view.patch.join("\n") : void 0;
	const at = view.kind === "step" ? `step:${view.id}` : ring;
	if (at?.startsWith("source:") === true) return at.slice(7);
	if (at?.startsWith("file:") === true) {
		const { patch } = await fileView($, at.slice(5));
		return patch.length > 0 ? patch.join("\n") : void 0;
	}
	if (at?.startsWith("step:") !== true) return void 0;
	const detail = await detailOf($, at.slice(5));
	if (detail === void 0) return void 0;
	return view.kind !== "step" && EDIT_TOOLS.has(detail.tool) && detail.patch.length > 0 ? detail.patch.join("\n") : detail.command;
}
async function copyNow($) {
	const text = await copyText($);
	const isCopied = text !== void 0 && (await $.ui.copy({ text: withoutControls(text) })).isCopied;
	const isUrl = view.kind !== "diff" && view.kind !== "step" && ring?.startsWith("source:") === true;
	await say$1($, !isCopied ? "nothing to copy" : isUrl ? URL_COPIED : "copied");
}
const URL_COPIED = "url copied · no key opens a browser";
async function say$1($, note) {
	copied = {
		note,
		at: await $.clock.now()
	};
	$.clock.after(COPIED_MS, () => void redraw($));
}
async function pinFromCommand($, args) {
	const live = (await readLog($)).turnNo;
	const word = args.trim();
	if (word.length === 0) {
		await setPin($, null, live);
		await redraw($);
		return "live · the pane follows the current turn";
	}
	const n = Number(word);
	if (!Number.isInteger(n) || n < 1) return `/steps takes a turn number, 1 to ${live}`;
	if (n === live) {
		await setPin($, null, live);
		await redraw($);
		return `turn ${n} is the live turn · the pane follows it`;
	}
	if (!(await readHistory($)).some((r) => r.turnNo === n)) return `no step log for turn ${n} · ctrl+o shows what the session still has`;
	await setPin($, n, live);
	view = FIT;
	await redraw($);
	return `pinned turn ${n} · l in the pane or /steps for live`;
}
async function stepPin($, step) {
	const live = (await readLog($)).turnNo;
	const pin = await readPin($);
	const at = pin ?? live;
	const kept = (await readHistory($)).map((r) => r.turnNo);
	const target = step < 0 ? kept.findLast((n) => n < at) : kept.find((n) => n > at);
	if (step < 0 && target === void 0) {
		await say$1($, "no earlier turn kept");
		return;
	}
	if (step > 0 && pin === null) return;
	await setPin($, target ?? null, live);
	view = FIT;
}
async function nextFile($, path) {
	const files = (await pinnedRecord($) ?? await readWork($)).files;
	const next = files[files.findIndex((f) => f.path === path) + 1];
	if (next === void 0) await say$1($, "no next file");
	else view = {
		kind: "diff",
		path: next.path,
		...await fileView($, next.path)
	};
}
const TAB_KEYS = {
	"1": "timeline",
	"2": "files",
	"3": "sources",
	"4": "todo",
	"5": "agents"
};
let tab = "timeline";
let isUrlsShown = true;
const tabNow = () => tab;
const urlsShown = () => isUrlsShown;
async function pressKey($, key) {
	const toTab = TAB_KEYS[key];
	if (toTab !== void 0) {
		tab = toTab;
		view = FIT;
	} else if (key === "p") await stepPin($, -1);
	else if (key === "n") await (view.kind === "diff" ? nextFile($, view.path) : stepPin($, 1));
	else if (key === "l") {
		await setPin($, null, 0);
		view = FIT;
	} else if (key === "s") {
		tab = "timeline";
		view = view.kind === "all" ? FIT : { kind: "all" };
	} else if (key === "u") isUrlsShown = !isUrlsShown;
	else if (key === "m") await backToMain($);
	else if (key === "b") view = view.kind === "step" && view.in === "all" ? { kind: "all" } : FIT;
	else if (key === "c") await copyNow($);
	await redraw($);
}
// hooks/shared/look/bits.ts
const dim = (t) => ({
	t,
	color: TOKEN.dim
});
const sp = (n) => ({
	t: " ".repeat(Math.max(0, n)),
	color: TOKEN.dim
});
const kindCell = (kind) => kind.length >= 6 ? `${kind} ` : kind.padEnd(6);
const TONE = {
	dim: TOKEN.machineDim,
	ok: TOKEN.ok,
	err: TOKEN.err,
	bright: TOKEN.textBright,
	accent: TOKEN.accent,
	warn: TOKEN.warn
};
function textCells(columns, isDocked) {
	const want = !isDocked && columns !== void 0 && columns < 110 ? 78 : 86;
	return columns === void 0 ? want : Math.max(20, Math.min(want, columns - 16 - 1));
}
function blockCells(columns, isDocked) {
	const prose = textCells(columns, isDocked);
	return columns === void 0 || !isDocked && columns !== void 0 && columns < 110 ? prose : Math.max(prose, Math.min(140, columns - 16 - 1));
}
const NO_LABEL = {
	t: "",
	color: TOKEN.dim
};
const SPINE = {
	t: GLYPH.spine,
	color: TOKEN.spine
};
const NO_SPINE = {
	t: " ",
	color: TOKEN.spine
};
function spineRow(label, glyph, body) {
	const t = label.t.length > 10 ? label.t.slice(0, 10) : label.t;
	return [
		{
			t: " ".repeat(12 - widthOf(t)),
			color: TOKEN.dim
		},
		...t.length > 0 ? [{
			t,
			color: label.color
		}] : [],
		{
			t: " ",
			color: TOKEN.dim
		},
		glyph,
		...body.length > 0 ? [{
			t: "  ",
			color: TOKEN.dim
		}, ...body] : []
	];
}
const spineOnly = (glyph = SPINE) => spineRow(NO_LABEL, glyph, []);
const rowText = (row) => row.map((p) => p.t).join("");
// hooks/shared/look/wrap.ts
function wrapWords$1(text, width) {
	const room = Math.max(1, width);
	const out = [];
	for (const line of text.split("\n")) {
		let row = "";
		for (const word of line.split(/ +/).filter((w) => w.length > 0)) {
			let w = word;
			while (widthOf(w) > room) {
				if (row.length > 0) {
					out.push(row);
					row = "";
				}
				const chars = Array.from(w);
				let head = "";
				for (const ch of chars) {
					if (widthOf(head + ch) > room) break;
					head += ch;
				}
				out.push(head);
				w = w.slice(head.length);
			}
			if (row.length === 0) row = w;
			else if (widthOf(row) + 1 + widthOf(w) <= room) row += ` ${w}`;
			else {
				out.push(row);
				row = w;
			}
		}
		out.push(row);
	}
	return out;
}
// hooks/cockpit/rows/events.ts
const GAP$2 = "   ";
const atLabel = (ms, color = TOKEN.machineDim) => ms === void 0 ? NO_LABEL : {
	t: duration(ms),
	color
};
const glyph = (t, color) => ({
	t,
	color
});
const word = (t, color) => ({
	t,
	color,
	bold: true
});
function fitted(lead, detail, width) {
	const room = width - lead.reduce((n, p) => n + widthOf(p.t), 0);
	const out = [];
	let used = 0;
	for (const p of detail) {
		if (used >= room) break;
		const t = widthOf(p.t) <= room - used ? p.t : cutTitle(p.t, room - used);
		out.push({
			...p,
			t
		});
		used += widthOf(t);
	}
	return [...lead, ...out];
}
function detailRow(text, width) {
	return spineRow(NO_LABEL, SPINE, [glyph(`${GLYPH.last} `, TOKEN.spine), dim(cutTitle(text, width - 2))]);
}
function blockedRow(at, why, width) {
	return spineRow(atLabel(at), glyph(GLYPH.blocked, TOKEN.warn), fitted([word("BLOCKED", TOKEN.warn), dim(GAP$2)], [dim(why)], width));
}
function deniedRow(at, kind, subject, width) {
	const detail = [{
		t: `${kind} `,
		color: TOKEN.muted
	}, {
		t: subject,
		color: TOKEN.textBright
	}];
	return spineRow(atLabel(at), glyph(GLYPH.denied, TOKEN.err), fitted([word("DENIED", TOKEN.err), dim(GAP$2)], detail, width));
}
function failureRow(title, result, ms, width, at) {
	const tail = [
		{
			t: GAP$2,
			color: TOKEN.dim
		},
		{
			t: result,
			color: TOKEN.err
		},
		...ms === void 0 ? [] : [dim(GAP$2), {
			t: duration(ms),
			color: TOKEN.machineDim
		}]
	];
	const room = width - tail.reduce((n, p) => n + widthOf(p.t), 0);
	return spineRow(atLabel(at), glyph(GLYPH.fail, TOKEN.err), [{
		t: cutTitle(title, Math.max(4, room)),
		color: TOKEN.text
	}, ...tail]);
}
function waitingRow(at, detail, width) {
	return spineRow(atLabel(at, TOKEN.warn), glyph(GLYPH.needs, TOKEN.warn), fitted([word("WAITING", TOKEN.warn), dim(GAP$2)], detail, width));
}
function shippedRow(at, verb, id, rest, width) {
	const detail = [...id.length > 0 ? [{
		t: id,
		color: TOKEN.textBright
	}] : [], ...rest.length > 0 ? [dim(`${id.length > 0 ? " " : ""}${rest}`)] : []];
	return spineRow(atLabel(at), glyph(GLYPH.shipped, TOKEN.accent), fitted([{
		t: verb,
		color: TOKEN.text
	}, dim(GAP$2)], detail, width));
}
function noticeRow(kind, text, width, clock = "") {
	return spineRow(clock.length > 0 ? {
		t: clock,
		color: TOKEN.machine
	} : NO_LABEL, glyph(kind === "notice" ? GLYPH.notice : GLYPH.needs, TOKEN.muted), [{
		t: cutTitle(text, width),
		color: TOKEN.muted
	}]);
}
function taskNoticeRows(text, ms, width) {
	const took = ms === void 0 ? "" : `${GLYPH.sep}${duration(ms)}`;
	const lines = wrapWords$1(text, width);
	const last = lines.at(-1) ?? "";
	const tail = took.length === 0 || widthOf(last) + widthOf(took) <= width ? [] : [took.trimStart()];
	return [...lines, ...tail].map((r, i, all) => spineRow(NO_LABEL, i === 0 ? glyph(GLYPH.notice, TOKEN.muted) : SPINE, [{
		t: r,
		color: TOKEN.muted
	}, ...i === all.length - 1 && tail.length === 0 && took.length > 0 ? [dim(took)] : []]));
}
function sentenceRows(clock, text, width) {
	return wrapWords$1(text, width).map((r, i) => spineRow(i === 0 && clock.length > 0 ? {
		t: clock,
		color: TOKEN.machine
	} : NO_LABEL, SPINE, [{
		t: r,
		color: TOKEN.muted
	}]));
}
function moreParts(more, turnNo) {
	return [dim(`+ ${more} more · /steps ${turnNo}`)];
}
function moreRow(more, turnNo) {
	return spineRow(NO_LABEL, SPINE, moreParts(more, turnNo));
}
function interruptedRows(calls) {
	return calls.some((c) => c.isInterrupted === true) ? [spineRow(NO_LABEL, SPINE, [{
		t: "⎿ Interrupted · What should Claude do instead?",
		color: TOKEN.muted
	}])] : [];
}
function refusalRows(steps, ids, width) {
	return steps.filter((s) => ids.includes(s.id) && !s.isRunning && s.state !== void 0).map((s) => s.state === "blocked" ? blockedRow(s.clock, s.why ?? "", width) : deniedRow(s.clock, s.kind, s.subject, width));
}
function insteadRows(steps, ids, width) {
	const at = steps.findIndex((s) => ids.includes(s.id) || s.calls?.some((c) => ids.includes(c)) === true);
	const before = at > 0 ? steps[at - 1] : void 0;
	const now = steps[at];
	return before?.state === void 0 || now === void 0 ? [] : [detailRow(`instead  ${now.kind} ${now.subject}`, width)];
}
// hooks/cockpit/fallback/events.ts
const DETAIL_MAX = 3;
const DECISIVE = /error|fail|expect|received|assert|exception|panic|not found|no such|cannot|can't|denied|refused|\S+\.\w+:\d+/i;
function decisive(excerpt, said) {
	const lines = excerpt.map((l) => stripTags(l).trim()).filter((l) => /[\p{L}\p{N}]/u.test(l) && !/^(error:\s*)?exit code\b/i.test(l) && !said.includes(l));
	const named = lines.filter((l) => DECISIVE.test(l));
	return (named.length > 0 ? named : lines.slice(-1)).slice(0, DETAIL_MAX);
}
function failureOf(step, excerpt) {
	if (step.isRunning || !isTurnFailure(step)) return void 0;
	return {
		kind: step.kind,
		subject: step.subject,
		result: step.result,
		clock: step.clock,
		lines: decisive(excerpt, [step.subject, step.result])
	};
}
function failureRows(f, width, ms) {
	const title = f.result === f.subject ? f.kind : `${f.kind} ${f.subject}`;
	const first = f.lines[0];
	return [failureRow(title, f.result, ms, width), ...first === void 0 ? [] : [detailRow(first, width)]];
}
// hooks/cockpit/rows/groups.ts
function titleOf$1(text) {
	const line = text.replace(/`([^`\n]*)`/g, "$1").replace(/\*\*([^*\n]+)\*\*/g, "$1").split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";
	return (/^.*?[.!?](?=\s|$)/.exec(line)?.[0] ?? line).replace(/[.!?…:]+$/, "");
}
const PR_TITLE = /(?:--title|-t)(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))/;
function shipTitle(ship, before) {
	const title = /^PR #\d+/.test(ship.result) ? PR_TITLE.exec(ship.subject) : null;
	if (title !== null) return title[1] ?? title[2] ?? title[3];
	return ship.commit?.subject ?? before.findLast((s) => s.commit !== void 0)?.commit?.subject;
}
const paneResult = (result) => result.replace(/^(\d+ of \d+) fail$/, "$1");
function groupsOf(steps, sentences, now, details = new Map()) {
	const all = steps.map((s) => s.step);
	const bySentence = sentences.length === 0 ? steps.map((_, i) => i) : sentences.map((s) => s.at);
	const byLaunch = steps.flatMap((s, i) => s.step.kind === "agent" ? [i, i + 1] : []);
	const isFix = (i) => {
		const s = steps[i]?.step;
		return s !== void 0 && !s.isRunning && !isFailedMark(s) && s.state === void 0 && all.slice(0, i).some((t) => isTurnFailure(t) && fixes(keyOf(s.key), keyOf(t.key)));
	};
	const byFix = steps.flatMap((_, i) => isFix(i) ? [i, i + 1] : []);
	const cuts = [...new Set([
		0,
		...bySentence,
		...byLaunch,
		...byFix
	].filter((at) => at >= 0 && at < steps.length))].toSorted((a, b) => a - b);
	return cuts.flatMap((from, k) => {
		const to = cuts[k + 1] ?? steps.length;
		const own = steps.slice(from, to);
		const first = own[0];
		if (first === void 0) return [];
		const said = sentences.findLast((s) => s.at <= from);
		const open = own.find((s) => isOpen(all, all.indexOf(s.step)));
		const failed = open ?? own.find((s) => isTurnFailure(s.step));
		const blocked = own.find((s) => s.step.state === "blocked");
		const denied = own.find((s) => s.step.state === "denied");
		const running = own.some((s) => s.step.isRunning);
		const launch = own.find((s) => s.step.kind === "agent");
		const shipped = own.findLast((s) => isShipMark(s.step));
		const isCut = own.at(-1)?.step.result === "interrupted";
		const glyph = running ? "live" : failed !== void 0 ? "failed" : blocked !== void 0 ? "blocked" : denied !== void 0 ? "denied" : launch !== void 0 ? "agent" : shipped !== void 0 ? "shipped" : isCut ? "interrupted" : "ok";
		const decisive = failed ?? blocked ?? denied ?? shipped ?? own.at(-1) ?? first;
		const isOwnFix = to - from === 1 && isFix(from);
		const isAfterLaunch = steps[from - 1]?.step.kind === "agent";
		const shipLabel = glyph === "shipped" && shipped !== void 0 ? shipTitle(shipped.step, all.slice(0, all.indexOf(shipped.step) + 1)) : void 0;
		const title = shipLabel !== void 0 ? shipLabel : !isOwnFix && said !== void 0 && (said.at === from || k > 0 && launch === void 0 && !isAfterLaunch) ? titleOf$1(said.text) : decisive.step.kind === "agent" ? `${count$1(decisive.step.calls?.length ?? 1, "agent")} launched` : `${decisive.step.kind} ${decisive.step.subject}`;
		const isStepTitle = title === `${decisive.step.kind} ${decisive.step.subject}` && decisive.step.kind !== "agent";
		const tone = running ? "accent" : failed !== void 0 || blocked === void 0 && denied !== void 0 ? "err" : blocked !== void 0 ? "warn" : "dim";
		const result = running ? own.every((s) => !s.step.isRunning || s.step.background !== void 0) ? "in background" : "running" : launch !== void 0 && failed === void 0 ? count$1(launch.step.calls?.length ?? 1, "agent") : paneResult(decisive.step.result);
		const end = Math.max(...own.map((s) => s.end ?? now));
		const color = running ? TOKEN.accent : failed !== void 0 ? TOKEN.err : blocked !== void 0 ? TOKEN.warn : denied !== void 0 ? TOKEN.err : launch !== void 0 ? TOKEN.agent : shipped !== void 0 ? TOKEN.accent : TOKEN.barDone;
		const detail = failed !== void 0 ? details.get(failed.step.id) : blocked !== void 0 ? blocked.step.why ?? details.get(blocked.step.id) : void 0;
		return [{
			id: first.step.id,
			glyph,
			title,
			...isStepTitle ? { step: {
				kind: decisive.step.kind,
				subject: decisive.step.subject
			} } : {},
			bar: {
				from: first.start,
				to: end,
				color
			},
			result,
			tone,
			...detail === void 0 ? {} : { detail },
			...failed !== void 0 && open === void 0 ? { isFixed: true } : {}
		}];
	});
}
const rowsOf = (g) => 1 + (g.detail === void 0 ? 0 : 1) + (g.agents ?? []).reduce((n, a) => n + 1 + (a.sub === void 0 ? 0 : 1), 0);
const need = (gs) => gs.reduce((n, g) => n + rowsOf(g), 0);
const canFold = (g) => g.glyph !== "live" && g.glyph !== "waiting" && (g.glyph !== "failed" || g.isFixed === true);
function foldGroups(groups, rows, stepsIn) {
	if (need(groups) <= rows) return [...groups];
	const kept = [...groups];
	const folded = [];
	while (kept.length > 0 && need(kept) + 1 > rows) {
		const at = kept.findIndex(canFold);
		if (at < 0) break;
		folded.push(...kept.splice(at, 1));
	}
	if (folded.length === 0) return kept;
	const steps = folded.reduce((n, g) => n + (stepsIn.get(g.id ?? "") ?? 0), 0);
	return [{
		glyph: "folded",
		title: "Earlier work",
		bar: {
			from: Math.min(...folded.map((g) => g.bar?.from ?? 0)),
			to: Math.max(...folded.map((g) => g.bar?.to ?? 0)),
			color: TOKEN.barDone
		},
		result: count$1(steps, "step"),
		tone: "dim"
	}, ...kept];
}
// hooks/cockpit/rows/pane.ts
const partsWidth$2 = (parts) => parts.reduce((n, p) => n + widthOf(p.t), 0);
function fit$1(parts, width) {
	const out = [];
	let used = 0;
	for (const p of parts) {
		if (used >= width) break;
		const t = used + widthOf(p.t) <= width ? p.t : cutTitle(p.t, width - used);
		out.push({
			...p,
			t
		});
		used += widthOf(t);
	}
	return used < width ? [...out, sp(width - used)] : out;
}
const cutRow = (parts, width) => partsWidth$2(parts) > width ? fit$1(parts, width) : [...parts];
function spread(left, right, width) {
	const room = width - partsWidth$2(right);
	return right.find((p) => p.t.length > 0)?.t.startsWith(" ") !== false || partsWidth$2(left) < room ? [...fit$1(left, room), ...right] : [
		...fit$1(left, room - 1),
		sp(1),
		...right
	];
}
function tabRows(active, counts) {
	const labels = [
		["timeline", "TIMELINE"],
		["files", `FILES ${counts.files}`],
		["sources", `SOURCES ${counts.sources}`],
		["todo", `TODO ${counts.todo === void 0 ? "—" : `${counts.todo.done}/${counts.todo.total}`}`],
		["agents", `AGENTS ${counts.agents}`]
	];
	const top = [sp(2)];
	const under = [sp(2)];
	labels.forEach(([tab, label], i) => {
		const isActive = tab === active;
		if (i > 0) {
			top.push(sp(3));
			under.push(sp(3));
		}
		top.push(isActive ? {
			t: label,
			color: TOKEN.textBright,
			bold: true
		} : {
			t: label,
			color: TOKEN.dim
		});
		under.push(isActive ? {
			t: GLYPH.bar.repeat(widthOf(label)),
			color: TOKEN.accent
		} : {
			t: GLYPH.rule.repeat(widthOf(label)),
			color: TOKEN.hairline
		});
	});
	return [top, under];
}
const paneEdge = (glyph, color, width, inset = 1) => [sp(inset), {
	t: glyph.repeat(width - inset - 1),
	color
}];
function inCard(parts, width, bg = TOKEN.paneCard) {
	return [sp(1), ...fit$1([sp(1), ...parts], width - 2).map((p) => ({
		...p,
		bg: p.bg ?? bg
	}))];
}
function paneCard(rows, width) {
	return [
		paneEdge(GLYPH.edgeTop, TOKEN.paneCard, width),
		...rows.map((r) => inCard(r, width)),
		paneEdge(GLYPH.edgeBottom, TOKEN.paneCard, width)
	];
}
const PILL_WORD = {
	done: [
		GLYPH.ok,
		"DONE",
		TOKEN.ok
	],
	live: [
		GLYPH.live,
		"LIVE",
		TOKEN.accent
	],
	failed: [
		GLYPH.fail,
		"FAILED",
		TOKEN.err
	],
	needsYou: [
		GLYPH.needs,
		"NEEDS YOU",
		TOKEN.warn
	],
	plan: [
		GLYPH.agent,
		"PLAN",
		TOKEN.machine
	],
	agent: [
		GLYPH.agent,
		"AGENT",
		TOKEN.agent
	],
	interrupted: [
		GLYPH.interrupted,
		"INTERRUPTED",
		TOKEN.muted
	]
};
function pill(state) {
	const [g, word, color] = PILL_WORD[state];
	const bg = PILL[state];
	return [
		{
			t: GLYPH.pillStart,
			color: bg
		},
		{
			t: ` ${g} ${word} `,
			color,
			bold: true,
			bg
		},
		{
			t: GLYPH.pillEnd,
			color: bg
		}
	];
}
function turnParts(turnNo) {
	return isCommandTurn(turnNo) ? [{
		t: "COMMAND",
		color: TOKEN.muted
	}] : [{
		t: "TURN",
		color: TOKEN.muted
	}, {
		t: ` ${turnNo}`,
		color: TOKEN.textBright,
		bold: true
	}];
}
const statParts = (items) => items.flatMap((s, i) => [
	...i > 0 ? [sp(4)] : [],
	{
		t: s.n === 0 ? "no" : String(s.n),
		color: s.color ?? TOKEN.text
	},
	s.color === void 0 ? dim(` ${s.word}`) : {
		t: ` ${s.word}`,
		color: s.color
	}
]);
function headCard(h, width) {
	const inner = width - 3;
	const timeColor = h.state === "live" ? TOKEN.accent : h.state === "needsYou" ? TOKEN.warn : TOKEN.machineDim;
	const room = inner - widthOf(h.duration) - 1;
	let kept = h.stats;
	while (kept.length > 1 && partsWidth$2(statParts(kept)) > room) kept = kept.slice(0, -1);
	const stats = statParts(kept);
	return paneCard([
		spread([
			...pill(h.state),
			sp(2),
			...h.label === void 0 ? turnParts(h.turnNo) : [{
				t: h.label,
				color: TOKEN.muted
			}]
		], [{
			t: h.range,
			color: TOKEN.machine
		}], inner),
		[{
			t: h.summary,
			color: TOKEN.textBright
		}],
		sparkline(h.spark, h.failedBuckets),
		spread(stats, [{
			t: h.duration,
			color: timeColor
		}], inner)
	], width);
}
const LABEL_AT = 2;
const STATUS_CELLS = 9;
const TRACK_MAX = 28;
const TRACK_FROM = 64;
const TRACK_SHARE = 48;
function columns$1(width) {
	const trackCells = width < TRACK_FROM ? 0 : Math.min(TRACK_MAX, width - TRACK_SHARE);
	const label = width - LABEL_AT - (trackCells > 0 ? trackCells + 2 : 0) - 2 - STATUS_CELLS - 1;
	return {
		label: Math.max(1, label),
		track: trackCells,
		status: STATUS_CELLS
	};
}
const trackAt = (width) => LABEL_AT + columns$1(width).label + 2;
function track(bar, spanMs, cells, nowAt) {
	const halves = cells * 2;
	const h0 = bar === void 0 || spanMs <= 0 ? -1 : Math.floor(bar.from / spanMs * halves);
	const h1 = bar === void 0 || spanMs <= 0 ? -1 : Math.max(h0 + 1, Math.ceil(bar.to / spanMs * halves));
	const on = (h) => h >= h0 && h < h1;
	const out = [];
	for (let c = 0; c < cells; c++) {
		const l = on(2 * c);
		const r = on(2 * c + 1);
		const t = l && r ? GLYPH.bar : r ? GLYPH.barStart : l ? GLYPH.barEnd : c === nowAt ? GLYPH.folded : " ";
		out.push({
			t,
			color: l || r ? bar?.color ?? TOKEN.barDone : TOKEN.spine
		});
	}
	return out;
}
const short = (t) => t.replace(/^(\d\d:\d\d):\d\d$/, "$1");
const TICK_MS = [
	10,
	15,
	30,
	60,
	120,
	300,
	600,
	900,
	1800,
	3600,
	7200
].map((x) => x * 1e3);
const TICK_GAP = 3;
function rulerRows(from, to, width, spanMs = 0) {
	const cells = columns$1(width).track;
	if (cells === 0) return [];
	const every = spanMs > 0 ? TICK_MS.find((e) => e / spanMs * cells >= TICK_GAP) ?? spanMs : 0;
	const marks = new Set([0, cells - 1]);
	if (every > 0) for (let ms = every; ms < spanMs; ms += every) marks.add(Math.min(cells - 1, Math.round(ms / spanMs * cells)));
	const ticks = Array.from({ length: cells }, (_, i) => marks.has(i) ? GLYPH.tick : GLYPH.rule).join("");
	const [left, right] = widthOf(from) + 1 + widthOf(to) <= cells ? [from, to] : [short(from), short(to)];
	const at = trackAt(width);
	return [[
		sp(at),
		{
			t: left,
			color: TOKEN.dim
		},
		sp(cells - widthOf(left) - widthOf(right)),
		{
			t: right,
			color: TOKEN.dim
		}
	], [sp(at), {
		t: ticks,
		color: TOKEN.hairline
	}]];
}
const GROUP_GLYPH = {
	ok: {
		t: GLYPH.ok,
		color: TOKEN.ok
	},
	failed: {
		t: GLYPH.fail,
		color: TOKEN.err
	},
	agent: {
		t: GLYPH.agent,
		color: TOKEN.agent
	},
	shipped: {
		t: GLYPH.shipped,
		color: TOKEN.accent
	},
	blocked: {
		t: GLYPH.blocked,
		color: TOKEN.warn
	},
	denied: {
		t: GLYPH.denied,
		color: TOKEN.err
	},
	waiting: {
		t: GLYPH.needs,
		color: TOKEN.warn
	},
	live: {
		t: GLYPH.live,
		color: TOKEN.accent
	},
	folded: {
		t: GLYPH.folded,
		color: TOKEN.spine
	},
	interrupted: {
		t: GLYPH.interrupted,
		color: TOKEN.muted
	}
};
function selected(row) {
	const rest = [sp(1), ...row.slice(1)];
	return [{
		t: GLYPH.pillStart,
		color: TOKEN.accent,
		bg: TINT.selected
	}, ...rest.map((p) => ({
		...p,
		bg: TINT.selected
	}))];
}
function underRing(row) {
	return row.map((p) => ({
		...p,
		color: p.bg ?? TINT.selected,
		bg: p.color
	}));
}
const RESULT_MAX = 14;
const LABEL_MIN = 8;
function statusCell(glyph, time) {
	return [
		glyph,
		sp(8 - widthOf(time.t)),
		time
	];
}
function gridRow(lead, label, suffix, trackParts, status, width, nowAt, step) {
	const { label: labelCells, track: trackCells } = columns$1(width);
	const room = labelCells - widthOf(lead.map((p) => p.t).join(""));
	const tail = suffix.length === 0 ? "" : ` · ${clipMiddle(suffix, RESULT_MAX)}`;
	const hasTail = tail.length > 0 && room - widthOf(tail) >= LABEL_MIN;
	const space = room - (hasTail ? widthOf(tail) : 0);
	const text = step !== void 0 ? `${step.kind} ${cutSubject(step, space - widthOf(step.kind) - 1)}` : cutTitle(label.t, space);
	const labelParts = fit$1([
		...lead,
		{
			...label,
			t: text
		},
		...hasTail ? [dim(tail)] : []
	], labelCells);
	const trackPart = trackCells === 0 ? [] : [sp(2), ...trackParts ?? track(void 0, 1, trackCells, nowAt)];
	return fit$1([
		sp(LABEL_AT),
		...labelParts,
		...trackPart,
		sp(2),
		...fit$1([...status], STATUS_CELLS),
		sp(1)
	], width);
}
const cutSubject = (s, room) => s.kind === "fetch" || s.kind === "search" ? cutTitle(s.subject, room) : s.kind === "shell" || s.kind === "test" ? cutCommand(s.subject, room) : cutPath(s.subject, room);
const SUB_GLYPH = {
	current: {
		t: GLYPH.current,
		color: TOKEN.accent
	},
	failed: {
		t: GLYPH.fail,
		color: TOKEN.err
	},
	ok: {
		t: GLYPH.ok,
		color: TOKEN.ok
	}
};
const tee = (isLast) => ({
	t: isLast ? `${GLYPH.last}─ ` : `${GLYPH.branch}─ `,
	color: TOKEN.spine
});
const pipe = (isLast) => ({
	t: isLast ? "   " : `${GLYPH.spine}  `,
	color: TOKEN.spine
});
const isNoResult = (r) => /^\d+ steps?$/.test(r) || r === "running" || r === "done" || r === "ok";
const timeColor = (glyph) => glyph === "live" ? TOKEN.accent : glyph === "failed" || glyph === "denied" ? TOKEN.err : glyph === "blocked" || glyph === "waiting" ? TOKEN.warn : TOKEN.machineDim;
function timelineRows(groups, spanMs, width, isLive) {
	const { label: labelCells, track: cells } = columns$1(width);
	const nowAt = isLive && cells > 0 ? cells - 1 : void 0;
	const bar = (b) => cells === 0 ? void 0 : track(b, spanMs, cells, nowAt);
	const rows = [];
	for (const g of groups) {
		const labelColor = g.glyph === "folded" ? TOKEN.dim : TOKEN.text;
		const agents = g.agents ?? [];
		const ends = agents.flatMap((a) => a.bar === void 0 ? [] : [a.bar.to]);
		const groupBar = g.bar === void 0 || ends.length === 0 ? g.bar : {
			...g.bar,
			to: Math.max(g.bar.to, ...ends)
		};
		const glyph = agents.some((a) => a.isRunning) ? "live" : g.glyph;
		const suffix = g.glyph === "folded" || !(isNoResult(g.result) || g.title.includes(g.result)) ? g.result : "";
		const ms = groupBar === void 0 ? 0 : groupBar.to - groupBar.from;
		const status = statusCell(glyph === "folded" ? sp(1) : GROUP_GLYPH[glyph], {
			t: duration(ms),
			color: glyph === "folded" ? TOKEN.dim : timeColor(glyph)
		});
		const lines = g.isSelected === true ? wrapWords$1(g.title, labelCells) : [g.title];
		const fitsWith = widthOf(lines[0] ?? "") + widthOf(` · ${clipMiddle(suffix, RESULT_MAX)}`) <= labelCells;
		const isWhole = g.isSelected === true && (lines.length > 1 || !fitsWith);
		const head = gridRow([], {
			t: lines[0] ?? "",
			color: labelColor
		}, isWhole ? "" : suffix, bar(groupBar), status, width, nowAt, isWhole ? void 0 : g.step);
		rows.push(g.isSelected === true ? selected(head) : head);
		for (const line of lines.slice(1)) rows.push(selected(fit$1([sp(LABEL_AT), {
			t: line,
			color: labelColor
		}], width)));
		if (g.detail !== void 0) {
			const room = labelCells + (cells > 0 ? cells + 2 : 0) - 3;
			rows.push(fit$1([
				sp(LABEL_AT),
				tee(true),
				dim(cutTitle(g.detail, room))
			], width));
		}
		agents.forEach((a, i) => {
			const isLast = i === agents.length - 1;
			const outcome = a.isRunning ? GROUP_GLYPH.live : a.isFailed ? GROUP_GLYPH.failed : GROUP_GLYPH.ok;
			const time = {
				t: a.result,
				color: a.isRunning ? TOKEN.accent : a.isFailed ? TOKEN.err : TOKEN.ok
			};
			const steps = a.steps ?? 0;
			rows.push(gridRow([tee(isLast), {
				t: `${GLYPH.agent} `,
				color: TOKEN.agent
			}], {
				t: a.name,
				color: TOKEN.text
			}, steps > 0 ? count$1(steps, "step") : "", bar(a.bar), statusCell(outcome, time), width, nowAt));
			const s = a.sub;
			if (s === void 0) return;
			const under = pipe(isLast);
			if (s.kind === "reported") {
				rows.push(gridRow([under, tee(true)], {
					t: "reported",
					color: TOKEN.dim
				}, "", bar(void 0), statusCell(SUB_GLYPH[s.glyph], {
					t: clipMiddle(s.result, 7),
					color: TONE[s.tone]
				}), width, nowAt));
				return;
			}
			if (steps > 1) rows.push(gridRow([under, tee(false)], {
				t: `+${count$1(steps - 1, "step")}`,
				color: TOKEN.dim
			}, "", bar(void 0), [], width, nowAt));
			const lead = [
				under,
				tee(true),
				{
					t: kindCell(s.kind),
					color: TOKEN.muted
				}
			];
			const room = labelCells - widthOf(lead.map((p) => p.t).join(""));
			const subject = s.kind === "fetch" ? cutTitle(s.subject, room) : cutCommand(s.subject, room);
			rows.push(gridRow(lead, {
				t: subject,
				color: TOKEN.text
			}, "", bar(void 0), statusCell(SUB_GLYPH[s.glyph], {
				t: clipMiddle(s.result, 7),
				color: TONE[s.tone]
			}), width, nowAt));
		});
	}
	return rows;
}
function drawerRow(parts, width, right = []) {
	const inner = width - 6 - 2;
	const body = right.length > 0 ? spread(parts, [...right, sp(4)], inner) : fit$1(parts, inner);
	return [sp(4), ...[sp(2), ...body].map((p) => ({
		...p,
		bg: p.bg ?? TOKEN.paneCard
	}))];
}
function drawerRows(d, width) {
	const rows = [];
	if (d.kind !== void 0) rows.push(drawerRow([{
		t: d.kind.padEnd(8),
		color: TOKEN.muted
	}, {
		t: d.command ?? "",
		color: TOKEN.text
	}], width, d.exit === void 0 ? [] : [{
		t: d.exit,
		color: TOKEN.machineDim
	}]));
	const lines = (d.lines ?? []).slice(0, 3);
	if (lines.length > 0) {
		rows.push(drawerRow([], width));
		for (const l of lines) rows.push(drawerRow([
			SUB_GLYPH[l.glyph],
			sp(1),
			{
				t: l.name,
				color: TOKEN.text
			},
			sp(2),
			{
				t: l.said,
				color: TOKEN.text
			}
		], width));
	}
	if ((d.said ?? []).length > 0) {
		if (rows.length > 0) rows.push(drawerRow([], width));
		for (const s of d.said ?? []) rows.push(drawerRow(keyed(s), width));
	}
	if ((d.keys ?? []).length > 0) {
		rows.push(drawerRow([], width));
		rows.push(drawerRow(keyParts(d.keys ?? [], 3), width));
	}
	return [
		[sp(4), {
			t: GLYPH.edgeTop.repeat(width - 6),
			color: TOKEN.paneCard
		}],
		...rows,
		[sp(4), {
			t: GLYPH.edgeBottom.repeat(width - 6),
			color: TOKEN.paneCard
		}]
	];
}
const keyed = (s) => {
	const m = /^(\/\S+)(.*)$/.exec(s);
	return m === null ? [{
		t: s,
		color: TOKEN.text
	}] : [{
		t: m[1] ?? "",
		color: TOKEN.machine
	}, {
		t: m[2] ?? "",
		color: TOKEN.dim
	}];
};
function keyParts(keys, gap = 4) {
	return keys.flatMap(([k, a], i) => [
		...i > 0 ? [sp(gap)] : [],
		{
			t: k,
			color: TOKEN.accent
		},
		dim(` ${a}`)
	]);
}
function hintRow(keys, version, width, note) {
	const mark = [
		{
			t: "ghostframe",
			color: TOKEN.wordmark
		},
		{
			t: ` v${version}`.replace(/^ vdev$/, " dev"),
			color: TOKEN.wordmarkVersion
		},
		sp(width - 71)
	];
	const left = (shown) => [
		sp(2),
		...keyParts(shown),
		...note === void 0 ? [] : [sp(shown.length > 0 ? HINT_GAP : 0), {
			t: note,
			color: TOKEN.dim
		}]
	];
	let shown = [...keys];
	while (shown.length > 0 && partsWidth$2(left(shown)) + HINT_GAP > width - partsWidth$2(mark)) shown = shown.slice(0, -1);
	return spread(left(shown), mark, width);
}
const HINT_GAP = 4;
function framed(content, hint, rows) {
	const room = rows - (hint === void 0 ? 0 : 1);
	const body = content.slice(0, Math.max(0, room)).map((r) => [...r]);
	while (body.length < room) body.push([]);
	return hint === void 0 ? body : [...body, [...hint]];
}
// hooks/cockpit/rows/views.ts
function summary(left, right, line, width) {
	return paneCard([spread(left, right, width - 3), [...line]], width);
}
function pathParts$1(path, cells) {
	const { folder, file } = splitPath(cutPath(path, Math.max(1, cells)));
	const name = file.length > 0 ? file : cutPath(splitPath(path).file || path, Math.max(1, cells));
	return [...folder.length > 0 && file.length > 0 ? [dim(folder)] : [], {
		t: name,
		color: TOKEN.textBright
	}];
}
const OUTSIDE_CELLS = 16;
const partsWidth$1 = (parts) => parts.reduce((n, p) => n + widthOf(p.t), 0);
function changeBar(adds, dels, largest) {
	const total = adds + dels;
	const lit = total === 0 ? 0 : Math.max(1, Math.round(5 * total / Math.max(1, largest)));
	const ok = total === 0 ? 0 : Math.round(lit * adds / total);
	return [
		{
			t: GLYPH.change.repeat(ok),
			color: TOKEN.ok
		},
		{
			t: GLYPH.change.repeat(lit - ok),
			color: TOKEN.err
		},
		{
			t: GLYPH.change.repeat(5 - lit),
			color: TOKEN.dim
		}
	].filter((p) => p.t.length > 0);
}
const HUNK$1 = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
function hunkRows(lines, width) {
	const head = HUNK$1.exec(lines[0] ?? "");
	let oldNo = Number(head?.[1] ?? 1);
	let newNo = Number(head?.[3] ?? 1);
	const body = lines.slice(head === null ? 0 : 1).map((l) => {
		const sign = l[0] ?? " ";
		const n = sign === "-" ? oldNo : newNo;
		if (sign !== "+") oldNo++;
		if (sign !== "-") newNo++;
		return [
			{
				t: String(n).padStart(3),
				color: TOKEN.dim
			},
			sp(2),
			{
				t: sign === " " ? " " : sign,
				color: sign === "+" ? TOKEN.ok : sign === "-" ? TOKEN.err : TOKEN.dim
			},
			sp(1),
			{
				t: l.slice(1),
				color: TOKEN.text
			}
		];
	});
	const title = head === null ? [] : [{
		t: `@@ ${head[3] ?? ""},${head[4] ?? "1"} @@`,
		color: TOKEN.machine
	}];
	return drawerRows({}, width).slice(0, 1).concat([spreadIn(title, keyParts([["c", "copy"]]), width), ...body.map((r) => inDrawer(r, width))], drawerRows({}, width).slice(-1));
}
function inDrawer(parts, width) {
	return [sp(4), ...fit$1([sp(2), ...parts], width - 6).map((p) => ({
		...p,
		bg: p.bg ?? TOKEN.paneCard
	}))];
}
function spreadIn(left, right, width) {
	return [sp(4), ...[sp(2), ...spread(left, [...right, sp(4)], width - 8)].map((p) => ({
		...p,
		bg: p.bg ?? TOKEN.paneCard
	}))];
}
function filesView(files, turnNo, width, isOutside = false, more = {}) {
	const adds = files.reduce((n, f) => n + f.adds, 0);
	const dels = files.reduce((n, f) => n + f.dels, 0);
	const largest = Math.max(1, ...files.map((f) => f.adds + f.dels));
	const rows = [...summary([{
		t: count$1(files.length, ["file changed", "files changed"]),
		color: TOKEN.text
	}], [
		...adds > 0 ? [{
			t: `+${adds}`,
			color: TOKEN.ok
		}] : [],
		...adds > 0 && dels > 0 ? [sp(2)] : [],
		...dels > 0 ? [{
			t: `${GLYPH.minus}${dels}`,
			color: TOKEN.err
		}] : []
	], [dim(`${baselineOf(turnNo)}${isOutside ? OUTSIDE : ""}`)], width), []];
	for (const f of files.slice(0, 500)) {
		const right = [...isOffProject(f.path) ? [dim("outside".padStart(OUTSIDE_CELLS))] : [
			{
				t: f.adds > 0 ? `+${f.adds}`.padStart(4) : "    ",
				color: TOKEN.ok
			},
			{
				t: f.dels > 0 ? `${GLYPH.minus}${f.dels}`.padStart(5) : "     ",
				color: TOKEN.err
			},
			sp(2),
			...changeBar(f.adds, f.dels, largest)
		], sp(width - 71)];
		const lead = [
			sp(2),
			f.isAgent ? {
				t: GLYPH.agent,
				color: TOKEN.agent
			} : sp(1),
			sp(1)
		];
		const row = spread([...lead, ...pathParts$1(f.path, width - partsWidth$1(lead) - partsWidth$1(right) - 1)], right, width);
		rows.push(f.isSelected === true ? selected(row) : row);
		if (f.isSelected === true && f.hunk !== void 0) rows.push(...hunkRows(f.hunk, width));
	}
	if (files.length > 500) rows.push([sp(2), dim(`+${(files.length - 500).toLocaleString("en-US")} more files`)]);
	if (more.untracked === "many") rows.push([sp(2), dim("2,000+ untracked")]);
	else if (more.untracked !== void 0 && more.untracked > 0) rows.push([sp(2), dim(`+${more.untracked.toLocaleString("en-US")} more untracked`)]);
	if (more.isReading === true && files.length === 0) rows.push([sp(2), dim("reading changes…")]);
	if (files.some((f) => f.isAgent)) rows.push([], [
		sp(2),
		{
			t: GLYPH.agent,
			color: TOKEN.agent
		},
		dim(" changed by an agent")
	]);
	return rows;
}
const baselineOf = (turnNo) => `${turnName(turnNo)} · against the start of the turn`;
const OUTSIDE = " · changed outside it too";
function countsOf(patch) {
	const rows = patch.filter((l) => !l.startsWith("+++") && !l.startsWith("---"));
	return {
		adds: rows.filter((l) => l.startsWith("+")).length,
		dels: rows.filter((l) => l.startsWith("-")).length
	};
}
function diffView(path, patch, change, turnNo, width, note) {
	const { adds, dels } = change;
	const hunks = patch.filter((l) => l.startsWith("@@")).length;
	const room = width - 2 - 10;
	const counts = [
		...adds > 0 ? [{
			t: `+${adds}`,
			color: TOKEN.ok
		}] : [],
		...dels > 0 ? [{
			t: `${adds > 0 ? " " : ""}${GLYPH.minus}${dels}`,
			color: TOKEN.err
		}] : [],
		dim(`  ·  ${count$1(hunks, "hunk")}`)
	];
	const rows = [spread([sp(2), ...pathParts$1(path, width - 24)], [...counts, sp(width - 71)], width), [sp(2), dim(baselineOf(turnNo))]];
	let oldNo = 0;
	let newNo = 0;
	for (const l of patch) {
		const m = HUNK$1.exec(l);
		if (m !== null) {
			oldNo = Number(m[1]);
			newNo = Number(m[3]);
			rows.push([], [sp(2), {
				t: `@@ ${m[1] ?? ""},${m[2] ?? "1"} @@`,
				color: TOKEN.machine
			}]);
			continue;
		}
		const sign = l[0] ?? " ";
		const gutter = (sign === "+" ? "" : String(oldNo)).padStart(2) + (sign === "-" ? "" : String(newNo)).padStart(4);
		const color = sign === "+" ? TOKEN.ok : sign === "-" ? TOKEN.err : TOKEN.text;
		wrapHard(l.slice(1), room).forEach((c, i) => {
			rows.push([
				sp(2),
				{
					t: i === 0 ? gutter : `${" ".repeat(7)}${GLYPH.wrapped}`.slice(0, 8),
					color: TOKEN.dim
				},
				{
					t: i === 0 ? ` ${sign === " " ? " " : sign === "-" ? GLYPH.minus : "+"} ` : "  ",
					color
				},
				{
					t: c,
					color
				}
			]);
		});
		if (sign !== "+") oldNo++;
		if (sign !== "-") newNo++;
	}
	if (hunks === 0 && note !== void 0) rows.push([], ...wrapHard(note, width - 2).map((c) => [sp(2), dim(c)]));
	return rows;
}
function wrapHard(text, room) {
	const out = [];
	let rest = text;
	while (widthOf(rest) > room) {
		const at = rest.lastIndexOf(" ", room);
		const cut = at > room / 2 ? at + 1 : room;
		out.push(rest.slice(0, cut).trimEnd());
		rest = rest.slice(cut);
	}
	return [...out, rest];
}
function sourcesView(pages, showUrls, width) {
	const failed = pages.filter((p) => /^[45]\d\d$/.test(p.status)).length;
	const cited = pages.filter((p) => p.n !== void 0).length;
	const head = spread([
		{
			t: count$1(pages.length, ["page read", "pages read"]),
			color: TOKEN.text
		},
		sp(3),
		{
			t: `${cited} cited`,
			color: TOKEN.text
		}
	], failed > 0 ? [{
		t: `${failed} failed`,
		color: TOKEN.err
	}] : [], width - 3);
	const rows = [...paneCard(cited > 0 ? [head, [dim("cited pages first, in answer order")]] : [head], width), []];
	for (const p of pages) {
		const isFailed = /^[45]\d\d$/.test(p.status);
		const mark = p.n === void 0 ? dim(GLYPH.uncited) : {
			t: superscript(p.n),
			color: TOKEN.machine
		};
		const row = spread([
			sp(2),
			mark,
			sp(1),
			{
				t: p.host,
				color: TOKEN.machine
			},
			sp(3),
			{
				t: p.title,
				color: TOKEN.text
			}
		], [isFailed ? {
			t: p.status,
			color: TOKEN.err,
			bold: true
		} : dim(p.status), sp(width - 71)], width);
		rows.push(p.isSelected === true ? selected(row) : row);
		if (showUrls) rows.push([sp(6), dim(cutTitle(p.url, width - 7))]);
	}
	return rows;
}
function todoView(items, turnNo, width) {
	const done = items.filter((i) => i.state === "done").length;
	const cells = width - 7;
	const lit = items.length === 0 ? 0 : Math.round(cells * done / items.length);
	const glyph = {
		done: {
			t: GLYPH.ok,
			color: TOKEN.ok
		},
		current: {
			t: GLYPH.current,
			color: TOKEN.accent
		},
		open: {
			t: GLYPH.open,
			color: TOKEN.dim
		}
	};
	const textColor = {
		done: TOKEN.dim,
		current: TOKEN.textBright,
		open: TOKEN.text
	};
	return [
		...paneCard([spread([{
			t: `${done} of ${items.length} done`,
			color: TOKEN.text
		}], [dim(turnName(turnNo))], width - 3), [{
			t: GLYPH.bar.repeat(lit),
			color: TOKEN.ok
		}, {
			t: GLYPH.bar.repeat(cells - lit),
			color: TOKEN.hairline
		}]], width),
		[],
		...items.map((i) => [
			sp(2),
			glyph[i.state],
			sp(2),
			{
				t: cutTitle(i.text, width - 6),
				color: textColor[i.state]
			}
		])
	];
}
function agentsView(agents, launchedAt, width) {
	const running = agents.filter((a) => a.isRunning === true || a.step?.glyph === "current").length;
	const failed = agents.filter((a) => a.isFailed).length;
	const rows = [...summary([{
		t: count$1(agents.length, "agent"),
		color: TOKEN.text
	}, ...running > 0 ? [sp(3), {
		t: `${running} running`,
		color: TOKEN.text
	}] : []], failed > 0 ? [{
		t: `${failed} failed`,
		color: TOKEN.err
	}] : [], [dim(launchedAt.length > 0 ? `launched ${agents.length === 1 ? "" : "together "}at ${launchedAt}` : "launched one by one")], width)];
	for (const a of agents) {
		const right = [
			...a.open > 0 ? [{
				t: `${GLYPH.fail}${a.open}`,
				color: TOKEN.err
			}, sp(2)] : [],
			dim(count$1(a.steps, "step").padStart(7)),
			{
				t: duration(a.ms).padStart(9),
				color: TOKEN.machineDim
			},
			sp(width - 71)
		];
		const head = spread([
			sp(2),
			a.isFailed ? {
				t: GLYPH.fail,
				color: TOKEN.err
			} : {
				t: GLYPH.agent,
				color: TOKEN.agent
			},
			sp(1),
			{
				t: a.name,
				color: TOKEN.text
			},
			...a.from === void 0 ? [] : [dim(` · from turn ${a.from}`)]
		], right, width);
		const s = a.step;
		const sub = s === void 0 ? [] : [spread([
			sp(6),
			s.glyph === "current" ? {
				t: GLYPH.current,
				color: TOKEN.accent
			} : s.glyph === "failed" ? {
				t: GLYPH.fail,
				color: TOKEN.err
			} : {
				t: GLYPH.ok,
				color: TOKEN.ok
			},
			sp(1),
			{
				t: kindCell(s.kind),
				color: TOKEN.muted
			},
			{
				t: s.subject,
				color: TOKEN.text
			}
		], [{
			t: s.state,
			color: TONE[s.tone]
		}, sp(width - 71)], width)];
		rows.push([], a.isSelected === true ? selected(head) : head, ...sub);
	}
	return rows;
}
const stateColor = (state) => /^done\b/.test(state) ? TOKEN.ok : /^failed\b/.test(state) ? TOKEN.err : TOKEN.accent;
function agentHead(name, state, steps, files, turnNo, width) {
	return paneCard([
		spread([
			...pill("agent"),
			sp(2),
			{
				t: name,
				color: TOKEN.textBright
			}
		], [{
			t: state,
			color: stateColor(state)
		}], width - 3),
		[{
			t: "The conversation on the left is this agent’s.",
			color: TOKEN.textBright
		}],
		spread([
			{
				t: String(steps),
				color: TOKEN.text
			},
			dim(steps === 1 ? " step" : " steps"),
			sp(4),
			{
				t: String(files),
				color: TOKEN.text
			},
			dim(files === 1 ? " file" : " files")
		], [dim(`from ${turnName(turnNo)}`)], width - 3)
	], width);
}
const STEP_GLYPH = {
	ok: {
		t: GLYPH.ok,
		color: TOKEN.ok
	},
	failed: {
		t: GLYPH.fail,
		color: TOKEN.err
	},
	agent: {
		t: GLYPH.agent,
		color: TOKEN.agent
	},
	shipped: {
		t: GLYPH.shipped,
		color: TOKEN.accent
	},
	blocked: {
		t: GLYPH.blocked,
		color: TOKEN.warn
	},
	current: {
		t: GLYPH.current,
		color: TOKEN.accent
	},
	waiting: {
		t: GLYPH.needs,
		color: TOKEN.warn
	}
};
function stepRow(s, width) {
	const time = s.ms === void 0 ? "" : duration(s.ms);
	const subjectRoom = width - 11 - 8 - 2 - widthOf(s.result);
	const subject = s.kind === "read" || s.kind === "edit" || s.kind === "write" ? pathParts$1(s.subject, subjectRoom) : [{
		t: cutTitle(s.subject, subjectRoom),
		color: TOKEN.text
	}];
	return spread([
		sp(2),
		STEP_GLYPH[s.glyph],
		sp(1),
		{
			t: s.kind.padEnd(7),
			color: TOKEN.muted
		},
		...subject
	], [
		{
			t: s.result,
			color: TONE[s.tone]
		},
		{
			t: time.padStart(8),
			color: TOKEN.machineDim
		},
		sp(width - 71)
	], width);
}
function allStepsView(turnNo, total, failed, steps, above, width) {
	const rows = [spread([sp(2), {
		t: `ALL STEPS · ${turnLabel(turnNo)}`,
		color: TOKEN.muted,
		bold: true
	}], [
		dim(count$1(total, "step")),
		...failed > 0 ? [dim(` · ${failed} failed`)] : [],
		sp(width - 71)
	], width), []];
	for (const s of steps) {
		const row = stepRow(s, width);
		rows.push(s.isSelected === true ? selected(row) : row);
		if (s.isSelected === true && s.output !== void 0) {
			const o = s.output;
			rows.push(drawerRows({}, width)[0] ?? [], spreadIn([dim(o.head)], keyParts([["c", "copy"]]), width), inDrawer([], width));
			for (const l of o.lines) rows.push(inDrawer([{
				t: l,
				color: TOKEN.text
			}], width));
			if (o.trimmed) rows.push(inDrawer([dim("trimmed to fit the history budget")], width));
			rows.push(drawerRows({}, width).at(-1) ?? []);
		}
	}
	if (above > 0) rows.push([sp(2), dim(`${GLYPH.ellipsis} ${above} more above · ↑ scroll`)]);
	return rows;
}
function pinnedHead(live, pinned, width) {
	const state = live.state ?? "live";
	return paneCard([
		spread([
			...pill(state),
			sp(2),
			...turnParts(live.turnNo),
			sp(3),
			dim(live.said)
		], [{
			t: live.time,
			color: state === "live" ? TOKEN.accent : TOKEN.machineDim
		}], width - 3),
		[],
		spread([
			{
				t: "PINNED",
				color: TOKEN.muted,
				bold: true
			},
			sp(2),
			...turnParts(pinned.turnNo)
		], [{
			t: pinned.range,
			color: TOKEN.machine
		}], width - 3),
		[{
			t: pinned.summary,
			color: TOKEN.textBright
		}]
	], width);
}
function interruptedRow(turnNo, said, clock, width) {
	return spread([
		sp(2),
		...turnParts(turnNo).map((p) => ({
			...p,
			bold: false
		})),
		sp(3),
		{
			t: `${GLYPH.interrupted} INTERRUPTED`,
			color: TOKEN.muted,
			bold: true
		},
		dim(` ${said}`)
	], [{
		t: clock,
		color: TOKEN.machine
	}, sp(width - 71)], width);
}
const INSPECTOR_KEYS = [
	["s", "all"],
	["c", "copy"],
	["p", "previous"],
	["n", "next"],
	["esc", "close"]
];
function inspectorRows(turnNo, total, failed, steps, rows, width, keys = INSPECTOR_KEYS) {
	const inner = width - 4;
	const room = Math.max(0, rows - 6);
	const shown = steps.slice(Math.max(0, steps.length - room));
	const on = (parts) => [sp(2), ...fit$1([sp(1), ...parts], inner).map((p) => ({
		...p,
		bg: p.bg ?? TOKEN.paneCard
	}))];
	const stepLine = (s) => {
		const time = s.ms === void 0 ? "" : duration(s.ms);
		return on(spread([
			STEP_GLYPH[s.glyph],
			sp(1),
			{
				t: s.kind.padEnd(8),
				color: TOKEN.muted
			},
			{
				t: cutTitle(s.subject, inner - 32),
				color: TOKEN.text
			}
		], [
			{
				t: s.result,
				color: TONE[s.tone]
			},
			{
				t: time.padStart(7),
				color: TOKEN.machineDim
			},
			sp(2)
		], inner - 1));
	};
	return [
		[sp(2), {
			t: GLYPH.edgeTop.repeat(inner),
			color: TOKEN.paneCard
		}],
		on(spread([{
			t: `STEPS · ${turnLabel(turnNo)}`,
			color: TOKEN.muted,
			bold: true
		}], [dim(`${count$1(total, "step")}${failed > 0 ? ` · ${failed} failed` : ""}`), sp(1)], inner - 1)),
		on([]),
		...shown.map(stepLine),
		on([]),
		on(keyParts(keys, 3)),
		[sp(2), {
			t: GLYPH.edgeBottom.repeat(inner),
			color: TOKEN.paneCard
		}]
	];
}
// hooks/cockpit/rows/assemble.ts
const plainLines = (rows) => rows.map((parts) => ({ parts: [...parts] }));
const SPARK_TOP = 7;
const SPARK_MAX = 48;
const isBeforeFirstTurn = (shown) => shown.turnNo === 0 && shown.startedAt === null && shown.steps.length === 0;
const hostPath = (url) => url.replace(/^[a-z]+:\/\//i, "").replace(/^www\./, "").replace(/[?#].*$/, "").replace(/\/$/, "");
function shownOf(i) {
	if (i.pinned === void 0 && i.remains === null) return {
		turnNo: 0,
		steps: [],
		startedAt: null,
		durationMs: 0,
		isLive: false,
		isCut: false,
		files: [],
		sources: [],
		cited: []
	};
	const p = i.pinned ?? i.remains ?? void 0;
	if (p !== void 0) return {
		turnNo: p.turnNo,
		...p.label === void 0 ? {} : { label: p.label },
		steps: p.steps,
		startedAt: p.startedAt,
		durationMs: p.durationMs,
		isLive: false,
		isCut: p.last?.state === "interrupted",
		isError: p.last?.isError === true,
		files: p.files,
		sources: p.sources,
		cited: p.cited
	};
	const log = i.log;
	const isLive = log.isTurnRunning;
	const durationMs = isLive && log.segmentStart !== null ? Math.max(0, i.now - log.segmentStart) : log.last?.durationMs ?? 0;
	return {
		turnNo: log.turnNo,
		...log.label === void 0 ? {} : { label: log.label },
		steps: log.steps,
		startedAt: log.startedAt,
		durationMs,
		isLive,
		isCut: !isLive && log.last?.state === "interrupted",
		isError: !isLive && log.last?.isError === true,
		files: i.work.files,
		sources: i.work.sources,
		cited: i.work.cited
	};
}
function timed(steps, details, startedAt) {
	return steps.map((s) => {
		const d = details.find((x) => x.id === s.id);
		const start = d !== void 0 && startedAt !== null ? Math.max(0, d.startAt - startedAt) : s.clock;
		return {
			step: s,
			start,
			end: s.isRunning ? void 0 : s.ranMs !== void 0 ? start + s.ranMs : d?.ms === null || d?.ms === void 0 ? s.clock : start + d.ms
		};
	});
}
function sentencesOf(flow, steps, turns) {
	return flow.flatMap((f, i) => {
		if (f.kind !== "text" || f.turn === null || !turns.has(f.turn) || !isNarrationAt(flow, i)) return [];
		const next = flow.slice(i + 1).find((g) => g.turn === f.turn && g.kind === "tool");
		const at = next === void 0 ? -1 : steps.findIndex((s) => s.id === next.key || s.calls?.includes(next.key) === true);
		return at < 0 ? [] : [{
			text: f.key,
			at
		}];
	});
}
function turnsText(turnNos) {
	const all = [...new Set(turnNos)].toSorted((a, b) => a - b).map(String);
	return all.length === 1 ? `turn ${all[0] ?? ""}` : `turns ${all.slice(0, -1).join(", ")} and ${all.at(-1) ?? ""}`;
}
const isResuming = (i, shown) => i.pinned === void 0 && i.remains === void 0 && !shown.isCut && i.log.isResuming === true;
function headOf(i, shown) {
	const steps = shown.steps;
	const counts = failureCounts(steps);
	const asked = steps.some((s) => s.isRunning && i.log.asking.includes(s.id));
	const planned = steps.some((s) => s.kind === "plan" && s.subject === "plan for review");
	const waiting = i.pinned === void 0 && !shown.isCut ? waitingOn(i.roster, i.log.turnNo) : 0;
	const resumes = !shown.isLive && isResuming(i, shown);
	const isLive = shown.isLive || waiting > 0 || resumes;
	const state = isLive ? asked ? "needsYou" : "live" : shown.isCut ? "interrupted" : counts.open.length > 0 || shown.isError === true ? "failed" : planned ? "plan" : "done";
	const start = shown.startedAt ?? i.now;
	const end = isLive ? void 0 : start + shown.durationMs;
	const range = shown.startedAt === null && !isLive ? "—" : timeRange(start, end, dayWord(start, void 0));
	const times = steps.map((s) => s.clock);
	const buckets = Math.max(1, Math.min(SPARK_MAX, steps.length * 2));
	const failed = new Set(steps.flatMap((s, k) => isOpen(steps, k) ? [Math.min(buckets - 1, Math.floor(s.clock / Math.max(1, shown.durationMs) * buckets))] : []));
	const launched = steps.filter((s) => s.kind === "agent").reduce((n, s) => n + (s.calls?.length ?? 1), 0);
	const stats = [
		{
			n: steps.length,
			word: steps.length === 1 ? "step" : "steps"
		},
		...counts.failed.length - counts.open.length - counts.stray.length > 0 ? [{
			n: counts.failed.length - counts.open.length - counts.stray.length,
			word: "fixed"
		}] : [],
		...counts.open.length > 0 ? [{
			n: counts.open.length,
			word: shown.isLive ? "open" : "still failing"
		}] : [],
		...!shown.isLive && counts.stray.length > 0 ? [{
			n: counts.stray.length,
			word: counts.stray.length === 1 ? "failed step" : "failed steps",
			color: TOKEN.warn
		}] : [],
		...asked ? [{
			n: 1,
			word: "waiting"
		}] : [],
		...steps.some((s) => s.state === "blocked") ? [{
			n: steps.filter((s) => s.state === "blocked").length,
			word: "blocked"
		}] : [],
		...launched > 0 ? [{
			n: launched,
			word: launched === 1 ? "agent" : "agents"
		}] : [],
		...shown.files.length > 0 ? [{
			n: shown.files.length,
			word: shown.files.length === 1 ? "file" : "files"
		}] : []
	];
	const summary = shown.isLive ? i.log.said.length > 0 ? i.log.said : "Working" : waiting > 0 ? `Waiting on ${count$1(waiting, "agent")}` : resumes ? "Working" : i.pinned?.last?.story ?? i.log.last?.story ?? "";
	return {
		state,
		turnNo: shown.turnNo,
		...shown.label === void 0 ? {} : { label: shown.label },
		range,
		summary: summary.replace(/[.!?…]+$/, ""),
		spark: steps.length === 0 ? [0] : levelsOf(times, Math.max(1, shown.durationMs), buckets, SPARK_TOP),
		failedBuckets: failed,
		stats,
		duration: duration(shown.durationMs)
	};
}
function agentBars(launch, roster, startedAt, now) {
	return roster.filter((a) => launch.calls?.includes(a.call) === true).map((a) => {
		const from = startedAt === null ? 0 : a.startedAt - startedAt;
		const to = (a.endedAt ?? now) - (startedAt ?? 0);
		const isRunning = a.state === "running";
		return {
			name: a.name,
			isFailed: a.state === "failed",
			isRunning,
			bar: {
				from,
				to,
				color: TOKEN.agent
			},
			result: duration((a.endedAt ?? now) - a.startedAt),
			steps: a.steps,
			sub: a.kind.length === 0 ? void 0 : {
				glyph: isRunning ? "current" : a.state === "failed" ? "failed" : "ok",
				kind: a.kind,
				subject: a.subject,
				result: isRunning ? "running" : a.state === "failed" ? "stopped" : "done",
				tone: isRunning ? "accent" : a.state === "failed" ? "err" : "dim"
			}
		};
	});
}
function timeline(i, shown, room) {
	const steps = shown.steps;
	if (steps.length === 0) return plainLines(shown.isLive || isBeforeFirstTurn(shown) ? [
		[],
		[],
		[{
			t: "  Steps, files, sources and agents appear here as Claude works.",
			color: TOKEN.dim
		}],
		[{
			t: "  The pane follows the live turn. p shows earlier turns",
			color: TOKEN.dim
		}]
	] : [
		[],
		[{
			t: "  No steps in this turn.",
			color: TOKEN.text
		}],
		[{
			t: "  The timeline fills when Claude reads, runs or edits.",
			color: TOKEN.dim
		}]
	]);
	const turns = new Set([...i.pinned?.turns ?? [], ...i.pinned === void 0 ? engineTurnsOf(i.log) : []]);
	const isWaiting = !shown.isLive && i.pinned === void 0 && !shown.isCut && (waitingOn(i.roster, i.log.turnNo) > 0 || isResuming(i, shown));
	const span = Math.max(1, isWaiting && shown.startedAt !== null ? i.now - shown.startedAt : shown.durationMs);
	const decisive$1 = new Map(i.details.flatMap((d) => d.isFailed && d.excerpt.length > 0 ? (() => {
		const s = steps.find((x) => x.id === d.id);
		const line = decisive(d.excerpt, s === void 0 ? [] : [s.subject, s.result])[0];
		return line === void 0 ? [] : [[d.id, line]];
	})() : []));
	const groups = groupsOf(timed(steps, i.details, shown.startedAt), sentencesOf(i.flow, steps, turns), span, decisive$1).map((g) => {
		const launch = steps.find((s) => s.id === g.id && s.kind === "agent") ?? void 0;
		const agents = launch === void 0 ? [] : agentBars(launch, i.roster, shown.startedAt, i.now);
		return agents.length > 0 ? {
			...g,
			agents
		} : g;
	});
	const members = new Map(groups.map((g, k) => [g.id ?? "", steps.slice(steps.findIndex((s) => s.id === g.id), groups[k + 1] === void 0 ? steps.length : steps.findIndex((s) => s.id === groups[k + 1]?.id))]));
	const decisiveOf = (g) => {
		const own = members.get(g.id ?? "") ?? [];
		return (own.find((s) => isOpen(steps, steps.indexOf(s))) ?? own.find((s) => s.state === "blocked") ?? own.find((s) => s.isRunning && i.log.asking.includes(s.id)) ?? own.at(-1))?.id;
	};
	const sizes = new Map([...members].map(([id, own]) => [id, own.length]));
	const open = i.view.kind === "step" && i.view.in === "fit" ? i.view.id : void 0;
	const fitted = foldGroups(groups, Math.max(3, room - (open === void 0 ? 0 : 6)), sizes);
	const end = shown.startedAt === null ? void 0 : shown.startedAt + span;
	const lines = plainLines(rulerRows(shown.startedAt === null ? "" : rulerTime(shown.startedAt, span), shown.isLive || isWaiting || end === void 0 ? "now" : rulerTime(end, span), i.width, span));
	const isNowShown = (shown.isLive || isWaiting) && i.viewed === void 0 && headOf(i, shown).state === "live";
	for (const g of fitted) {
		const id = decisiveOf(g);
		const isOpenHere = open !== void 0 && (members.get(g.id ?? "") ?? []).some((s) => s.id === open);
		const rows = timelineRows([{
			...g,
			isSelected: isOpenHere
		}], span, i.width, isNowShown);
		lines.push(...rows.map((parts, k) => k === 0 && id !== void 0 ? {
			parts,
			id: `step:${id}`
		} : { parts }));
		if (isOpenHere && open !== void 0) lines.push(...plainLines(drawerOf(g, steps.find((s) => s.id === open), i)));
	}
	return lines;
}
function drawerOf(g, step, i) {
	const d = step === void 0 ? void 0 : i.details.find((x) => x.id === step.id);
	if (step === void 0) return [];
	if (g.glyph === "waiting") return drawerRows({
		kind: step.kind,
		command: step.subject,
		said: [step.kind === "ask" ? "Answer in the card on the left." : "Answer in the dialog on the left."]
	}, i.width);
	const lines = d?.isFailed === true ? d.excerpt.filter((l) => /expect|error|fail/i.test(l)).slice(0, 3).map((l) => ({
		glyph: "failed",
		name: l.trim(),
		said: ""
	})) : [];
	return drawerRows({
		kind: step.kind,
		command: step.subject,
		exit: d?.exit !== void 0 ? `exit ${d.exit}` : isFailedMark(step) || d?.isFailed === true ? paneResult(step.result) : "done",
		lines,
		keys: [["c", "copy output"], ["enter", "full output"]]
	}, i.width);
}
function stepRowOf(s, d, isShown) {
	return {
		glyph: s.isRunning ? "current" : s.state === "blocked" ? "blocked" : isFailedMark(s) ? "failed" : s.kind === "agent" ? "agent" : isShipMark(s) ? "shipped" : "ok",
		kind: s.kind,
		subject: s.subject,
		result: s.isRunning ? "running" : paneResult(s.result),
		tone: s.isRunning ? "accent" : isFailedMark(s) ? "err" : "dim",
		ms: d?.ms ?? void 0,
		isSelected: isShown,
		output: isShown && d !== void 0 ? {
			head: [d.isFailed ? "failed" : "exit 0", ...d.ms === null ? [] : [duration(d.ms)]].join(" · "),
			lines: d.excerpt,
			trimmed: d.lines > d.excerpt.length
		} : void 0
	};
}
function keysOf(i) {
	if (i.viewed !== void 0) return [
		["m", "back to main"],
		["tab", "move"],
		["enter", "open step"]
	];
	if (i.view.kind === "diff") return [
		["b", "back"],
		["c", "copy"],
		["↑↓", "scroll"],
		["n", "next file"]
	];
	if (i.view.kind === "all" || i.view.kind === "step" && i.view.in === "all") return [
		["s", "fit"],
		["enter", "output"],
		["c", "copy"],
		["p n", "turns"]
	];
	if (i.pinned !== void 0 && i.tab === "timeline") return [
		["l", "live"],
		["p", "previous"],
		["n", "next"],
		["s", "all"]
	];
	return {
		timeline: [
			["tab", "move"],
			["enter", "open"],
			["1–5", "tabs"]
		],
		files: [
			["enter", "diff"],
			["c", "copy path"],
			["1", "timeline"]
		],
		sources: [
			["enter", "copy url"],
			["u", i.isUrlsShown ? "hide urls" : "show urls"],
			["c", "copy"],
			["1", "timeline"]
		],
		todo: [["1", "timeline"], ["1–5", "other tabs"]],
		agents: [
			["enter", "open conversation"],
			["tab", "move"],
			["1", "timeline"]
		]
	}[i.tab];
}
function assemblePane(i) {
	const shown = shownOf(i);
	const work = i.work;
	const done = work.todo.filter((t) => t.state === "completed").length;
	const tabs = tabRows(i.viewed !== void 0 ? "agents" : i.tab, {
		files: shown.files.length,
		sources: shown.sources.length,
		todo: work.todo.length === 0 ? void 0 : {
			done,
			total: work.todo.length
		},
		agents: i.roster.filter((a) => a.parent === null).length
	});
	const keys = i.isFocused ? keysOf(i) : [];
	const hint = hintRow(keys, i.version, i.width, i.note);
	const top = plainLines([...tabs, []]);
	let body;
	if (i.view.kind === "diff") {
		const diff = i.view;
		const file = shown.files.find((f) => f.path === diff.path);
		body = plainLines(diffView(diff.path, diff.patch, diff.patch.some((l) => l.startsWith("@@")) ? countsOf(diff.patch) : {
			adds: file?.adds ?? 0,
			dels: file?.dels ?? 0
		}, shown.turnNo, i.width, diff.note));
	} else if (i.viewed !== void 0) {
		const a = i.viewed;
		const steps = a.log ?? [];
		const head = agentHead(a.name, `${a.state} · ${duration((a.endedAt ?? i.now) - a.startedAt)}`, a.steps, 0, shown.turnNo, i.width);
		const ownLog = {
			...i,
			pinned: void 0,
			log: {
				...i.log,
				steps,
				startedAt: a.startedAt,
				segmentStart: a.startedAt,
				isTurnRunning: a.state === "running"
			},
			viewed: a
		};
		body = [...plainLines([...head, []]), ...timeline(ownLog, {
			...shownOf(ownLog),
			steps,
			startedAt: a.startedAt,
			isLive: a.state === "running"
		}, i.rows - 12)];
	} else if (i.view.kind === "all" || i.view.kind === "step" && i.view.in === "all") {
		const open = i.view.kind === "step" ? i.view.id : void 0;
		const rows = shown.steps.map((s) => stepRowOf(s, i.details.find((d) => d.id === s.id), s.id === open));
		const lines = allStepsView(shown.turnNo, shown.steps.length, failureCounts(shown.steps).failed.length, rows, 0, i.width);
		body = [...plainLines(lines.slice(0, 2))];
		let at = 2;
		for (const s of rows) {
			const own = s.isSelected === true && s.output !== void 0 ? 4 + s.output.lines.length + (s.output.trimmed ? 1 : 0) : 1;
			const id = shown.steps[rows.indexOf(s)]?.id;
			body.push(...lines.slice(at, at + own).map((parts, k) => k === 0 && id !== void 0 ? {
				parts,
				id: `step:${id}`
			} : { parts }));
			at += own;
		}
	} else if (i.tab === "files") {
		const files = shown.files;
		const hunkOf = (path) => i.selectedFile?.path === path && i.selectedFile.hunk.length > 0 ? i.selectedFile.hunk : void 0;
		const countOf = (f) => i.diffCounts?.get(f.path) ?? {
			adds: f.adds,
			dels: f.dels
		};
		const isOutside = files.some((f) => {
			const c = i.diffCounts?.get(f.path);
			return c !== void 0 && (c.adds !== f.adds || c.dels !== f.dels);
		});
		const rows = filesView(files.map((f) => ({
			path: f.path,
			adds: countOf(f).adds,
			dels: countOf(f).dels,
			isAgent: f.isAgent === true,
			isSelected: i.selectedFile?.path === f.path,
			hunk: hunkOf(f.path)
		})), shown.turnNo, i.width, isOutside, i.pinned === void 0 && i.remains == null ? {
			untracked: i.work.moreUntracked,
			isReading: i.work.isReading
		} : {});
		const ids = files.slice(0, 500).flatMap((f) => [`file:${f.path}`, ...Array.from({ length: hunkHeight(hunkOf(f.path)) }, () => void 0)]);
		body = [
			...plainLines(rows.slice(0, 5)),
			...rows.slice(5, 5 + ids.length).map((parts, k) => {
				const id = ids[k];
				return id === void 0 ? { parts } : {
					parts,
					id
				};
			}),
			...plainLines(rows.slice(5 + ids.length))
		];
	} else if (i.tab === "sources") {
		const cited = shown.cited.map((c) => c.url);
		const pages = [...shown.sources].toSorted((a, b) => rank(cited, a.url) - rank(cited, b.url));
		const rows = sourcesView(pages.map((p) => ({
			n: cited.includes(p.url) ? cited.indexOf(p.url) + 1 : void 0,
			host: urlHost(p.url) ?? p.url,
			title: p.title.length > 0 ? p.title : hostPath(p.url),
			status: p.status,
			url: p.url
		})), i.isUrlsShown, i.width);
		const per = i.isUrlsShown ? 2 : 1;
		const head = rows.length - pages.length * per;
		body = [...plainLines(rows.slice(0, head)), ...rows.slice(head).map((parts, k) => k % per === 0 ? {
			parts,
			id: `source:${pages[k / per]?.url ?? ""}`
		} : { parts })];
	} else if (i.tab === "todo") body = plainLines(todoView(work.todo.map((t) => ({
		text: t.text,
		state: t.state === "completed" ? "done" : t.state === "in_progress" ? "current" : "open"
	})), shown.turnNo, i.width));
	else if (i.tab === "agents") {
		const mains = i.roster.filter((a) => a.parent === null);
		const first = mains[0];
		const isOneLaunch = [...i.log.steps, ...i.log.prev?.steps ?? []].filter((s) => s.kind === "agent").some((s) => mains.every((a) => (s.calls ?? [s.id]).includes(a.call)));
		const together = first !== void 0 && (isOneLaunch || mains.every((a) => Math.abs(a.startedAt - first.startedAt) < 2e3));
		const rows = agentsView(mains.map((a) => {
			const isRunning = a.state === "running";
			const open = (a.log ?? []).filter((_, k, all) => isOpen(all, k)).length;
			return {
				name: a.name,
				isFailed: a.state === "failed",
				isRunning,
				...a.turnNo !== void 0 && a.turnNo < i.log.turnNo ? { from: a.turnNo } : {},
				open,
				steps: a.steps,
				ms: (a.endedAt ?? i.now) - a.startedAt,
				step: a.kind.length === 0 ? void 0 : {
					glyph: isRunning ? "current" : a.state === "failed" ? "failed" : "ok",
					kind: a.kind,
					subject: a.subject,
					state: isRunning ? "running" : a.state === "failed" ? "stopped" : "done",
					tone: isRunning ? "accent" : a.state === "failed" ? "err" : "dim"
				}
			};
		}), together && first !== void 0 ? clockTime(first.startedAt) : "", i.width);
		const ids = mains.flatMap((a) => [
			void 0,
			`agent:${a.id}`,
			...a.kind.length > 0 ? [void 0] : []
		]);
		body = [...plainLines(rows.slice(0, 4)), ...rows.slice(4).map((parts, k) => {
			const id = ids[k];
			return id === void 0 ? { parts } : {
				parts,
				id
			};
		})];
	} else {
		const head = isBeforeFirstTurn(shown) ? [] : i.pinned !== void 0 ? pinnedHead({
			turnNo: i.log.turnNo,
			state: i.log.isTurnRunning ? "live" : i.log.last?.state === "failed" ? "failed" : "done",
			said: i.log.isTurnRunning ? `running · ${count$1(i.log.steps.length, "step")}` : i.log.last?.story ?? "",
			time: duration(i.log.isTurnRunning && i.log.segmentStart !== null ? i.now - i.log.segmentStart : i.log.last?.durationMs ?? 0)
		}, {
			turnNo: shown.turnNo,
			range: headOf(i, shown).range,
			summary: headOf(i, shown).summary
		}, i.width) : headCard(headOf(i, shown), i.width);
		const cut = i.pinned === void 0 && i.viewed === void 0 ? i.log.cut : void 0;
		const cutRows = cut === void 0 ? [] : [interruptedRow(cut.turnNo, `after ${count$1(cut.steps, "step")}${cut.files > 0 ? ` · ${count$1(cut.files, "file")} changed` : ""}`, cut.startedAt === null ? "" : clockTime(cut.startedAt), i.width), []];
		const earlier = i.pinned === void 0 ? runningFromEarlier(i.roster, i.log.turnNo) : [];
		const earlierRows = earlier.length === 0 ? [] : [[sp(2), dim(`${count$1(earlier.length, "agent")} running · from ${turnsText(earlier.map((a) => a.turnNo ?? 0))}`)]];
		body = [...plainLines([
			...head,
			...earlierRows,
			[],
			...cutRows
		]), ...timeline(i, shown, i.rows - 3 - head.length - earlierRows.length - 4 - cutRows.length)];
	}
	const lines = [...top, ...body];
	const hintLine = { parts: hint };
	return {
		lines: framed(lines.map((l) => l.parts), hintLine.parts, Math.max(i.rows, lines.length + 1)).map((parts, k) => {
			const id = lines[k]?.id;
			const row = cutRow(parts, i.width);
			return id === void 0 ? { parts: row } : {
				parts: row,
				id
			};
		}),
		keys
	};
}
function firstHunk(patch) {
	const from = patch.findIndex((l) => l.startsWith("@@"));
	if (from < 0) return [];
	const next = patch.findIndex((l, k) => k > from && l.startsWith("@@"));
	return patch.slice(from, next < 0 ? patch.length : next);
}
const hunkHeight = (hunk) => hunk === void 0 ? 0 : hunk.length + 2;
const rank = (cited, url) => cited.includes(url) ? cited.indexOf(url) : cited.length;
// hooks/shared/parts.ts
function fitParts(parts, n) {
	const out = [];
	let used = 0;
	for (const p of parts) {
		const room = n - used;
		if (room <= 0) break;
		const w = vw(p.t);
		if (w <= room) {
			out.push(p);
			used += w;
		} else {
			const t = clip(p.t, room);
			out.push({
				...p,
				t
			});
			used += vw(t);
			break;
		}
	}
	if (used < n) out.push({
		t: " ".repeat(n - used),
		color: C.text
	});
	return out;
}
const partsWidth = (parts) => parts.reduce((w, p) => w + vw(p.t), 0);
function sameStyleJoined(parts) {
	const out = [];
	for (const p of parts) {
		const last = out.at(-1);
		if (last !== void 0 && last.color === p.color && last.bold === true === (p.bold === true) && last.bg === p.bg) out[out.length - 1] = {
			...last,
			t: last.t + p.t
		};
		else out.push(p);
	}
	return out;
}
// hooks/cockpit/draw.tsx
function drawRow(ui, row, key) {
	const { Text } = ui;
	if (row.every((p) => p.t.length === 0)) return h(Text, { key }, " ");
	return h(Text, {
		key,
		wrap: "truncate"
	}, sameStyleJoined(row).map((p, j) => h(Text, {
		key: `${j}`,
		color: p.color,
		...p.bold === true ? { weight: "bold" } : {},
		...p.bg === void 0 ? {} : { backgroundColor: p.bg }
	}, showControls(p.t))));
}
function drawRows$1(ui, rows) {
	return rows.map((row, i) => drawRow(ui, row, `row:${i}`));
}
// hooks/cockpit/rows/draw.tsx
const ALL_KEYS = [
	"1",
	"2",
	"3",
	"4",
	"5",
	"s",
	"c",
	"p",
	"n",
	"l",
	"b",
	"u",
	"m"
];
const RING_MOVE_MS = 50;
let rowIds = [];
function ringPastKeys(was) {
	return was !== void 0 && was === rowIds.at(-1) ? rowIds[0] : rowIds.at(-1);
}
function ringMoveOf(ring, ids) {
	return ring === void 0 || ids.length === 0 || ids.includes(ring) ? void 0 : ids[0];
}
async function moveRing($, requestId, key) {
	const moved = await $.ui.focus({
		requestId,
		key
	});
	if (moved.deny !== void 0) {
		$.ui.log(`cockpit: ring not moved to ${key}: ${moved.deny}`, { to: "debug" });
		return;
	}
	noteRing(key);
	await redraw($);
}
const isKeyElement = (element) => element?.startsWith("key-") === true;
function drawPane($, e, lines, only) {
	const ui = $.ui.resolve(e);
	const { Box, Text, Button } = ui;
	const isFocused = e.props.isFocused;
	const ring = isFocused ? ringNow() : void 0;
	rowIds = lines.flatMap((l) => l.id === void 0 ? [] : [l.id]);
	const first = ringMoveOf(ring, rowIds);
	if (first !== void 0) $.clock.after(RING_MOVE_MS, () => void moveRing($, e.requestId, first).catch((error) => $.ui.log(`cockpit: ring not moved to ${first}: ${String(error)}`, { to: "debug" })));
	const body = lines.slice(0, -1).map((l, i) => l.id === void 0 ? drawRow(ui, l.parts, `row:${i}`) : h(Button, {
		key: l.id,
		plain: true,
		onPress: async () => openRow($, l.id ?? "")
	}, drawRow(ui, l.id === ring ? underRing(l.parts[0]?.t === GLYPH.pillStart ? l.parts : selected(l.parts)) : l.parts, `text:${i}`)));
	const isViewing = e.props.view.agentId !== void 0;
	const bound = isFocused ? only ?? ALL_KEYS.filter((k) => k !== "m" || isViewing) : [];
	const hint = h(Box, {
		key: "hint",
		flexDirection: "column"
	}, only === void 0 && drawRow(ui, lines.at(-1)?.parts ?? [], "hint"), bound.length > 0 && h(Box, {
		key: "keys",
		display: "none"
	}, bound.map((k) => h(Button, {
		key: `key-${k}`,
		hotkey: k,
		plain: true,
		onPress: async () => pressKey($, k)
	}, h(Text, null, "")))));
	return h(Box, { flexDirection: "column" }, body, hint);
}
// hooks/cockpit/commands.ts
const ROWS_MAX$1 = 200;
const rows = new Map();
const state = atom({
	plugin: "ghostframe",
	key: "commandRuns"
}, { runs: [] }, { shape: "commandRuns-2" });
async function answered($, command, args, text, isOk, turnNo) {
	const run = {
		id: 0,
		command: `/${command}${args.trim().length > 0 ? ` ${args.trim()}` : ""}`,
		text,
		isOk,
		...turnNo === void 0 ? {} : { turnNo }
	};
	await update($, state, (s) => ({
		...s,
		runs: [...s.runs, {
			...run,
			id: (s.runs.at(-1)?.id ?? 0) + 1
		}].slice(-50)
	}));
	return { text };
}
async function runOf($, row, shown, plugin) {
	const bound = rows.get(row);
	if (bound !== void 0) return bound;
	const text = withoutPrefix(shown, plugin);
	const held = new Set([...rows.values()].map((r) => r.id));
	const run = (await read($, state)).runs.find((r) => r.text.trim() === text && !held.has(r.id));
	if (run === void 0) return void 0;
	rows.set(row, run);
	while (rows.size > ROWS_MAX$1) rows.delete(rows.keys().next().value ?? row);
	return run;
}
const withoutPrefix = (shown, plugin) => shown.trim().replace(new RegExp(`^${plugin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*`), "");
function topEdge(color, width, above) {
	return spineRow(NO_LABEL, SPINE, [{
		t: GLYPH.edgeTop.repeat(width),
		color,
		...above === void 0 ? {} : { bg: above }
	}]);
}
function bottomEdge(color, width) {
	return spineRow(NO_LABEL, SPINE, [{
		t: GLYPH.edgeBottom.repeat(width),
		color
	}]);
}
function cardRow(parts, bg, width, label = NO_LABEL, right = []) {
	const inner = width - 4;
	const rightW = right.reduce((n, p) => n + widthOf(p.t), 0);
	const room = rightW > 0 ? inner - rightW - 1 : inner + 2;
	const kept = [];
	let used = 0;
	for (const p of parts) {
		if (used >= room) break;
		const chars = Array.from(p.t);
		let t = "";
		for (const ch of chars) {
			if (used + widthOf(t + ch) > room) break;
			t += ch;
		}
		kept.push({
			...p,
			t,
			bg: p.bg ?? bg
		});
		used += widthOf(t);
	}
	const gap = inner + 2 - used - rightW - (rightW > 0 ? 2 : 0);
	return spineRow(label, SPINE, [
		{
			t: " ".repeat(2),
			color: TOKEN.dim,
			bg
		},
		...kept,
		{
			t: " ".repeat(Math.max(0, gap)),
			color: TOKEN.dim,
			bg
		},
		...right.map((p) => ({
			...p,
			bg: p.bg ?? bg
		})),
		...rightW > 0 ? [{
			t: " ".repeat(2),
			color: TOKEN.dim,
			bg
		}] : []
	]);
}
// hooks/shared/look/code.ts
const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
function isUnifiedDiff(lines) {
	return lines.some((l) => HUNK.test(l)) && lines.every((l) => l.length === 0 || /^[+\- @\\]/.test(l));
}
function languageOf(lang, path) {
	const word = lang.length > 0 ? lang : /\.([A-Za-z0-9]+)$/.exec(path)?.[1] ?? "";
	return ({
		yml: "YAML",
		yaml: "YAML",
		ts: "TS",
		tsx: "TSX",
		js: "JS",
		jsx: "JSX",
		py: "PY",
		sh: "SH",
		bash: "SH",
		md: "MD"
	}[word.toLowerCase()] ?? word).toUpperCase();
}
function pathParts(path, cells) {
	const { folder, file } = splitPath(cutPath(path, cells));
	return [...folder.length > 0 ? [{
		t: folder,
		color: TOKEN.dim
	}] : [], {
		t: file,
		color: TOKEN.textBright
	}];
}
const COPY = [{
	t: "c",
	color: TOKEN.accent
}, {
	t: " copy",
	color: TOKEN.dim
}];
function head(lang, path, counts, width) {
	const name = [
		...lang.length > 0 ? [{
			t: lang,
			color: TOKEN.machine,
			bold: true
		}] : [],
		...lang.length > 0 && path.length > 0 ? [{
			t: "   ",
			color: TOKEN.dim
		}] : [],
		...path.length > 0 ? pathParts(path, width - 30) : []
	];
	const right = [
		...counts,
		...counts.length > 0 ? [{
			t: "     ",
			color: TOKEN.dim
		}] : [],
		...COPY
	];
	return [
		topEdge(TOKEN.codeHead, width),
		cardRow(name, TOKEN.codeHead, width, void 0, right),
		topEdge(TOKEN.code, width, TOKEN.codeHead)
	];
}
const gutter = (n, cells) => ({
	t: (n === void 0 ? "" : String(n)).padStart(cells),
	color: TOKEN.dim
});
function codeCard(lines, lang, path, width) {
	const body = lines.map((l, i) => cardRow([
		gutter(i + 1, 3),
		{
			t: "  ",
			color: TOKEN.dim
		},
		{
			t: l,
			color: TOKEN.text
		}
	], TOKEN.code, width));
	return [
		...head(languageOf(lang, path), path, [], width),
		...body,
		bottomEdge(TOKEN.code, width)
	];
}
function changedSpan(a, b) {
	let from = 0;
	while (from < a.length && from < b.length && a[from] === b[from]) from++;
	while (from > 0 && /\w/.test(a[from - 1] ?? "")) from--;
	let tail = 0;
	while (tail < a.length - from && tail < b.length - from && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	while (tail > 0 && /\w/.test(a[a.length - tail] ?? "")) tail--;
	return {
		from,
		toA: a.length - tail,
		toB: b.length - tail
	};
}
function changed(text, span, color, word) {
	if (span === void 0 || span.to <= span.from) return [{
		t: text,
		color
	}];
	return [
		{
			t: text.slice(0, span.from),
			color
		},
		{
			t: text.slice(span.from, span.to),
			color,
			bg: word
		},
		{
			t: text.slice(span.to),
			color
		}
	].filter((p) => p.t.length > 0);
}
function diffCard(lines, info, width) {
	const named = /^\+\+\+ (?:b\/)?(.+)$/m.exec(lines.join("\n"))?.[1];
	const path = (info.trim().length > 0 ? info.trim() : named ?? "").replace(/^b\//, "");
	const rows = lines.filter((l) => !/^(?:---|\+\+\+) /.test(l) && !l.startsWith("\\"));
	const adds = rows.filter((l) => l.startsWith("+")).length;
	const dels = rows.filter((l) => l.startsWith("-")).length;
	const counts = [
		...adds > 0 ? [{
			t: `+${adds}`,
			color: TOKEN.ok
		}] : [],
		...adds > 0 && dels > 0 ? [{
			t: " ",
			color: TOKEN.dim
		}] : [],
		...dels > 0 ? [{
			t: `${GLYPH.minus}${dels}`,
			color: TOKEN.err
		}] : []
	];
	const body = [];
	let oldNo = 0;
	let newNo = 0;
	for (let i = 0; i < rows.length; i++) {
		const l = rows[i] ?? "";
		const hunk = HUNK.exec(l);
		if (hunk !== null) {
			oldNo = Number(hunk[1]);
			newNo = Number(hunk[2]);
			continue;
		}
		const sign = l[0] ?? " ";
		const text = l.slice(1);
		const pair = sign === "-" ? rows[i + 1] : sign === "+" ? rows[i - 1] : void 0;
		const other = pair !== void 0 && (pair[0] ?? "") === (sign === "-" ? "+" : "-") ? pair.slice(1) : void 0;
		const span = other === void 0 ? void 0 : sign === "-" ? changedSpan(text, other) : changedSpan(other, text);
		const own = span === void 0 ? void 0 : sign === "-" ? {
			from: span.from,
			to: span.toA
		} : {
			from: span.from,
			to: span.toB
		};
		if (sign === "+") {
			body.push(line(void 0, newNo, "+", changed(text, own, TOKEN.text, TINT.addedWord), TINT.addedLine, width));
			newNo++;
		} else if (sign === "-") {
			body.push(line(oldNo, void 0, GLYPH.minus, changed(text, own, TOKEN.text, TINT.removedWord), TINT.removedLine, width));
			oldNo++;
		} else {
			body.push(line(oldNo, newNo, " ", [{
				t: text,
				color: TOKEN.text
			}], TOKEN.code, width));
			oldNo++;
			newNo++;
		}
	}
	return [
		...head(languageOf("", path), path, counts, width),
		...body,
		bottomEdge(TOKEN.code, width)
	];
}
function line(oldNo, newNo, sign, content, bg, width) {
	const signColor = sign === "+" ? TOKEN.ok : TOKEN.err;
	return cardRow([
		gutter(oldNo, 3),
		gutter(newNo, 4),
		{
			t: "  ",
			color: TOKEN.dim
		},
		{
			t: sign,
			color: signColor
		},
		{
			t: " ",
			color: TOKEN.dim
		},
		...content
	], bg, width);
}
// hooks/cockpit/fallback/capsule.ts
function capsuleOf(all, from, to) {
	const stretch = all.slice(Math.max(0, from), Math.max(0, to));
	if (stretch.every((s) => s.state !== void 0)) return void 0;
	const kinds = new Map();
	for (const s of stretch) if (s.kind !== "agent") kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
	const launches = stretch.filter((s) => s.kind === "agent");
	const failed = stretch.flatMap((s, i) => isTurnFailure(s) ? [Math.max(0, from) + i] : []);
	const isFirst = (i) => {
		const s = all[i];
		return s !== void 0 && !all.some((t, k) => k !== i && isTurnFailure(t) && t.key === s.key && (t.clock < s.clock || t.clock === s.clock && k < i));
	};
	return {
		steps: stretch.length,
		kinds: [...kinds].toSorted((a, b) => b[1] - a[1]),
		agents: launches.reduce((n, s) => n + (s.calls?.length ?? 1), 0),
		agentsFailed: launches.reduce((n, s) => n + (s.failed ?? 0), 0),
		failures: failed.length,
		open: failed.filter((i) => isOpen(all, i)).length,
		unshown: failed.filter((i) => isFirst(i) && !isShownFailure(all, i)).length,
		clock: Math.max(...stretch.map((s) => s.clock))
	};
}
const textAnchor = (key) => `text:${key}`;
const callAnchor = (id) => `call:${id}`;
const footerAnchor = (turn) => `footer:${turn}`;
const isEvent = (s) => !s.isRunning && (isTurnFailure(s) || s.mark === "↗");
function planTurn(flow, facts) {
	const capsules = new Map();
	const events = new Set();
	const mine = new Set(facts.turns);
	const at = (id) => facts.steps.findIndex((s) => s.id === id || s.calls?.includes(id) === true);
	const seen = new Set();
	let pending = [];
	let lastRow = 0;
	const close = (anchor) => {
		if (pending.length === 0) return;
		const from = Math.min(...pending);
		const to = Math.max(...pending) + 1;
		const capsule = capsuleOf(facts.steps.slice(0, to), from, to);
		if (capsule !== void 0) capsules.set(anchor, capsule);
		lastRow = Math.max(lastRow, capsule?.clock ?? 0);
		pending = [];
	};
	const entries = flow.flatMap((f, i) => f.turn !== null && mine.has(f.turn) ? [{
		f,
		i
	}] : []);
	entries.forEach(({ f, i }, k) => {
		if (f.kind === "tool") {
			const index = at(f.key);
			const step = facts.steps[index];
			if (step !== void 0 && !seen.has(index)) {
				seen.add(index);
				const start = facts.startOf(step.id);
				if (start !== void 0 && start - lastRow >= 3e5) close(callAnchor(f.key));
				pending.push(index);
				if (isEvent(step)) {
					events.add(f.key);
					lastRow = Math.max(lastRow, step.clock);
				}
			}
		} else if (!isNarrationAt(flow, i)) close(textAnchor(f.key));
		const next = entries[k + 1];
		if (f.turn !== null && next?.f.turn !== f.turn && facts.silentTurns.has(f.turn)) close(footerAnchor(f.turn));
	});
	return {
		capsules,
		events
	};
}
function isAfterEventAt(flow, index, turn, plan) {
	for (let i = index - 1; i >= 0; i--) {
		const f = flow[i];
		if (f === void 0 || f.turn !== turn) return false;
		if (f.kind === "tool") {
			if (plan.events.has(f.key)) return true;
			if (plan.capsules.has(callAnchor(f.key))) return false;
		} else if (!isNarrationAt(flow, i)) return false;
	}
	return false;
}
// hooks/cockpit/fallback/facts.ts
async function turnView($, turn) {
	const log = await readLog($);
	const receipts = await readReceipts($);
	const flow = await flowNow($);
	const own = receipts.find((r) => r.turn === turn);
	const isLive = log.turn === turn || own?.turnNo === log.turnNo;
	const record = isLive ? void 0 : (await historyNow($)).find((r) => r.turns.includes(turn) || r.turnNo === own?.turnNo);
	if (!isLive && record === void 0) return void 0;
	const turnNo = isLive ? log.turnNo : record?.turnNo ?? 0;
	const mine = receipts.filter((r) => r.turnNo === turnNo);
	const turns = [...new Set([
		...record?.turns ?? [],
		...mine.flatMap((r) => r.turn === null ? [] : [r.turn]),
		...isLive && log.turn !== null ? [log.turn] : []
	])];
	const steps = isLive ? log.steps : record?.steps ?? [];
	const startedAt = isLive ? log.startedAt : record?.startedAt ?? null;
	const kept = await detailsNow($);
	const details = [...kept, ...(record?.details ?? []).filter((d) => !kept.some((k) => k.id === d.id))];
	const startOf = (id) => {
		const d = details.find((x) => x.id === id);
		return d === void 0 || startedAt === null ? void 0 : d.startAt - startedAt;
	};
	return {
		turnNo,
		steps,
		details,
		receipts: mine,
		flow,
		startedAt,
		startOf,
		plan: planTurn(flow, {
			turns,
			steps,
			startOf,
			silentTurns: new Set(mine.flatMap((r) => r.answer === "" && r.turn !== null && r.state !== "interrupted" ? [r.turn] : []))
		})
	};
}
async function turnOfCall($, flow, id) {
	const f = flow.findLast((x) => x.kind === "tool" && x.key === id);
	if (f?.turn !== void 0 && f.turn !== null) return f.turn;
	const log = await readLog($);
	return log.steps.some((s) => s.id === id || s.calls?.includes(id) === true) ? log.turn ?? void 0 : void 0;
}
// hooks/cockpit/rows/left.ts
function receiptFields(c) {
	const named = ["browser", "mcp"].flatMap((k) => (c.kinds[k] ?? 0) > 0 ? [[`${c.kinds[k] ?? 0} ${k}`, 3]] : []);
	const stray = c.stray ?? 0;
	return [
		[c.steps > 0 ? count$1(c.steps, "step") : "no steps", 1],
		...c.isError === true ? [["ended in an error", 0]] : [],
		...c.fixed > 0 ? [[`${c.fixed} fixed`, 0]] : [],
		...c.open > 0 ? [[`${c.open} still failing`, 0]] : [],
		...stray > 0 ? [[
			`${stray} failed ${stray === 1 ? "step" : "steps"}`,
			2.5,
			TOKEN.warn
		]] : [],
		...c.files > 0 ? [[count$1(c.files, "file"), 3]] : [],
		...c.blocked > 0 ? [[`${c.blocked} blocked`, 0]] : [],
		...c.sources > 0 ? [[c.cited > 0 && c.cited < c.sources ? `${count$1(c.sources, "source")}, ${c.cited} cited` : count$1(c.sources, "source"), 4]] : [],
		...c.agents > 0 ? [[count$1(c.agents, "agent"), 2]] : [],
		...named,
		...c.shipped.length > 0 ? [[`${GLYPH.shipped} ${c.shipped}`, 5]] : []
	];
}
function nodeRow(label, glyph, word, levels, fields, width) {
	const lead = widthOf(word.t) + 3 + levels.length + 3;
	let kept = fields;
	while (lead + widthOf(kept.map(([t]) => t).join(" · ")) > width && kept.some(([, r]) => r > 0)) {
		const top = Math.max(...kept.map(([, r]) => r));
		kept = kept.filter(([, r]) => r !== top);
	}
	const joined = [];
	let run = "";
	for (const [i, [t, , color]] of kept.entries()) {
		const sep = i > 0 ? " · " : "";
		if (color === void 0) run += `${sep}${t}`;
		else {
			joined.push(dim(run + sep), {
				t,
				color
			});
			run = "";
		}
	}
	return spineRow({
		t: label,
		color: TOKEN.machineDim
	}, glyph, [
		word,
		dim("   "),
		...trace(levels),
		dim("   "),
		...joined,
		...run.length > 0 ? [dim(run)] : []
	]);
}
function receiptRow(c, width) {
	const [word, glyph] = {
		done: ["DONE", {
			t: GLYPH.ok,
			color: TOKEN.ok
		}],
		failed: ["FAILED", {
			t: GLYPH.fail,
			color: TOKEN.err
		}],
		waiting: ["WAITING", {
			t: GLYPH.needs,
			color: TOKEN.warn
		}]
	}[c.state];
	const color = c.state === "done" ? TOKEN.ok : c.state === "failed" ? TOKEN.err : TOKEN.warn;
	const fields = receiptFields(c);
	const waiting = c.waiting ?? 0;
	return nodeRow(duration(c.durationMs), glyph, {
		t: word,
		color,
		bold: true
	}, c.levels, waiting > 0 ? [...fields, [`${count$1(waiting, "agent")} running`, 0]] : fields, width);
}
function workedRow(c, width) {
	const fields = [
		[c.steps > 0 ? count$1(c.steps, "step") : "no steps", 1],
		...c.agents > 0 ? [[count$1(c.agents, "agent"), 2]] : [],
		...c.fixed > 0 ? [[`${c.fixed} fixed`, 0]] : []
	];
	return nodeRow(duration(c.durationMs), {
		t: GLYPH.agent,
		color: TOKEN.dim
	}, {
		t: "worked",
		color: TOKEN.dim
	}, c.levels, fields, width);
}
function liveRows(live, width) {
	const spin = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"[live.frame % 10] ?? "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"[0] ?? "";
	const tail = [...live.agents > 0 ? [dim("   "), {
		t: GLYPH.agent.repeat(live.agents),
		color: TOKEN.agent
	}] : [], ...live.steps > 0 ? [dim("   "), dim(count$1(live.steps, "step"))] : []];
	const room = width - tail.reduce((n, p) => n + widthOf(p.t), 0);
	return [spineRow(NO_LABEL, {
		t: GLYPH.folded,
		color: TOKEN.spine
	}, []), spineRow({
		t: duration(live.elapsedMs),
		color: TOKEN.accent
	}, {
		t: spin,
		color: TOKEN.accent
	}, [{
		t: cutTitle(live.sentence, Math.max(8, room)),
		color: TOKEN.text
	}, ...tail])];
}
function branchRow(kind, subject, state, isLast, width) {
	const room = width - 2 - 7 - 3 - widthOf(state);
	return spineRow(NO_LABEL, {
		t: isLast ? GLYPH.last : GLYPH.branch,
		color: TOKEN.spine
	}, [
		{
			t: `${GLYPH.current} `,
			color: TOKEN.accent
		},
		{
			t: `${kind.padEnd(6)} `,
			color: TOKEN.muted
		},
		{
			t: cutCommand(subject, Math.max(8, room)),
			color: TOKEN.text
		},
		dim("   "),
		{
			t: state,
			color: TOKEN.accent
		}
	]);
}
function slashOutputRow(clock, ok, command, text) {
	return spineRow({
		t: clock,
		color: TOKEN.machine
	}, ok ? {
		t: GLYPH.ok,
		color: TOKEN.ok
	} : {
		t: GLYPH.fail,
		color: TOKEN.err
	}, [{
		t: command,
		color: TOKEN.machine
	}, ...text.length > 0 ? [dim("   "), {
		t: text,
		color: TOKEN.muted
	}] : []]);
}
const KIND_CELLS = 8;
const TIME_CELLS = 8;
function subjectParts(kind, subject, cells) {
	if (kind === "read" || kind === "edit" || kind === "write") {
		const { folder, file } = splitPath(cutPath(subject, cells));
		return [...folder.length > 0 ? [dim(folder)] : [], {
			t: file,
			color: TOKEN.textBright
		}];
	}
	return [{
		t: kind === "fetch" ? cutUrl(subject, cells) : cutCommand(subject, cells),
		color: TOKEN.text
	}];
}
function stepLineRow(s, width = 86) {
	const RESULT_END = width - TIME_CELLS;
	const room = RESULT_END - KIND_CELLS - widthOf(s.result) - 2;
	const subject = subjectParts(s.kind, s.subject, room);
	const used = KIND_CELLS + subject.reduce((n, p) => n + widthOf(p.t), 0);
	const time = s.ms === void 0 ? "" : duration(s.ms);
	return spineRow(NO_LABEL, NO_SPINE, [
		{
			t: s.kind.padEnd(KIND_CELLS),
			color: TOKEN.muted
		},
		...subject,
		dim(" ".repeat(Math.max(1, RESULT_END - used - widthOf(s.result)))),
		{
			t: s.result,
			color: TONE[s.tone]
		},
		{
			t: time.padStart(TIME_CELLS),
			color: TOKEN.machineDim
		}
	]);
}
function stepsAllRows(clock, command, turnNo, total, shown, width = 86) {
	const more = total - shown.length;
	return [
		slashOutputRow(clock, true, command, ""),
		spineRow(NO_LABEL, SPINE, []),
		spineRow(NO_LABEL, SPINE, [{
			t: `STEPS · ${turnLabel(turnNo)} · ${count$1(total, "step")}`,
			color: TOKEN.muted,
			bold: true
		}]),
		...shown.map((s) => stepLineRow(s, width)),
		...more > 0 ? [spineRow(NO_LABEL, SPINE, [dim(`… ${more} more · ${command} is in your scrollback`)])] : []
	];
}
function failureCard(open, target, failures, next, turnNo, width) {
	const bg = TINT.errCard;
	const blank = cardRow([], bg, width);
	const rows = (failures.length <= 3 ? failures : failures.slice(0, 2)).map((f) => {
		const line = /(:\d+(?::\d+)?)$/.exec(f.where)?.[1] ?? "";
		const where = f.where.slice(0, f.where.length - line.length);
		const room = width - 4 - widthOf(`${GLYPH.fail} `) - widthOf(line) - (f.said.length > 0 ? widthOf(f.said) + 1 : 0);
		const { folder, file } = !/\s/.test(where) ? splitPath(cutPath(where, room)) : {
			folder: "",
			file: cutCommand(where, room)
		};
		return cardRow([
			{
				t: `${GLYPH.fail} `,
				color: TOKEN.err
			},
			...folder.length > 0 ? [dim(folder)] : [],
			{
				t: file,
				color: TOKEN.textBright
			},
			dim(line)
		], bg, width, void 0, [{
			t: f.said,
			color: TOKEN.text
		}]);
	});
	const more = failures.length > 3 ? [cardRow(moreParts(failures.length - 2, turnNo), bg, width)] : [];
	return [
		topEdge(bg, width),
		cardRow([{
			t: `${GLYPH.fail} ${open} still failing`,
			color: TOKEN.err,
			bold: true
		}], bg, width, void 0, target.length > 0 ? [dim(target)] : []),
		blank,
		...rows,
		...more,
		...next.length > 0 ? [blank, cardRow([{
			t: `${GLYPH.next} `,
			color: TOKEN.text
		}, {
			t: `Next: ${next}`,
			color: TOKEN.text
		}], bg, width)] : [],
		bottomEdge(bg, width)
	];
}
// hooks/cockpit/copy.ts
async function messages($) {
	const got = await $.session.messages({ last: 4096 });
	return "deny" in got ? [] : [...got];
}
const firstKey$1 = (t) => t.replace(/\s+/g, " ").trim().slice(0, 100);
async function turnsOf($, turnNo) {
	const log = await readLog($);
	const kept = (await readHistory($)).find((r) => r.turnNo === turnNo)?.turns ?? [];
	const own = (await readReceipts($)).filter((r) => r.turnNo === turnNo).flatMap((r) => r.turn === null ? [] : [r.turn]);
	const live = log.turnNo === turnNo && log.turn !== null ? [log.turn] : [];
	return [...new Set([
		...kept,
		...own,
		...live
	])];
}
async function knownTurns($) {
	const live = (await readLog($)).turnNo;
	return [...new Set([...(await readHistory($)).map((r) => r.turnNo), ...live > 0 ? [live] : []])].toSorted((a, b) => a - b);
}
const span = (ns) => ns.length === 0 ? "none" : ns.length === 1 ? `turn ${ns[0]}` : `turns ${ns[0]} to ${ns.at(-1)}`;
async function turnRows($, turnNo, width) {
	const turns = await turnsOf($, turnNo);
	const first = turns[0];
	const view = first === void 0 ? void 0 : await turnView($, first);
	if (view === void 0) return [];
	const flow = await readFlow($);
	const said = await messages($);
	const mine = new Set(turns);
	const seen = new Set();
	const stepRows = (step) => {
		const detail = view.details.find((d) => d.id === step.id);
		return [stepLineRow(stepLineOf(step, detail?.ms ?? void 0), width), ...detail !== void 0 && detail.patch.length > 0 ? diffCard(detail.patch, step.subject, width) : []];
	};
	if (!flow.some((f) => f.turn !== null && mine.has(f.turn))) return view.steps.flatMap(stepRows);
	return flow.flatMap((f, i) => {
		if (f.turn === null || !mine.has(f.turn)) return [];
		if (f.kind === "text") {
			if (!isNarrationAt(flow, i)) return [];
			const text = said.findLast((m) => m.role === "assistant" && firstKey$1(m.text).includes(f.key.slice(0, 60)))?.text ?? f.key;
			const next = flow.slice(i + 1).find((g) => g.turn === f.turn && g.kind === "tool");
			const at = next === void 0 ? void 0 : view.startOf(next.key);
			return sentenceRows(at === void 0 || view.startedAt === null ? "" : clockTime(view.startedAt + at), text.trim(), width);
		}
		const step = view.steps.find((s) => s.id === f.key || s.calls?.includes(f.key) === true);
		if (step === void 0 || seen.has(step.id)) return [];
		seen.add(step.id);
		return stepRows(step);
	});
}
const frameWidth = (columns) => textCells(columns, false);
async function stepsAllText($, turnNo, columns) {
	const lines = await stepsAllLines($, turnNo);
	const known = await knownTurns($);
	const width = frameWidth(columns);
	if (lines !== void 0 && lines.total > 0) {
		const more = lines.total - lines.shown.length;
		return ok([...lines.shown.map((l) => rowText(stepLineRow(l, width)).trimEnd()), ...more > 0 ? [`… ${more} more`] : []].join("\n"));
	}
	return no(known.includes(turnNo) ? `turn ${turnNo} had no steps` : `no step log for turn ${turnNo} · kept: ${span(known)}`);
}
function codeBlocks(text) {
	const out = [];
	for (const m of text.matchAll(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n[ \t]*\2[ \t]*$/gm)) {
		const lines = (m[3] ?? "").split("\n");
		const indent = Math.min(...lines.filter((l) => l.trim().length > 0).map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0));
		out.push(lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join("\n"));
	}
	return out;
}
function fenceWords(text) {
	return Array.from(text.matchAll(/^[ \t]*(?:`{3,}|~{3,})([^\s`]*)[^\n]*\n[\s\S]*?\n[ \t]*(?:`{3,}|~{3,})[ \t]*$/gm), (m) => (m[1] ?? "").toLowerCase());
}
function linksOf(text) {
	const out = [];
	for (const m of text.matchAll(/\[[^\]]*\]\((https?:\/\/[^\s)]+)\)|<?(https?:\/\/[^\s<>)\]]+)/g)) {
		const url = (m[1] ?? m[2] ?? "").replace(/[.,;:!?'"]+$/, "");
		if (url.length > 0 && !out.includes(url)) out.push(url);
	}
	return out;
}
async function lastAnswer$1($) {
	const said = await messages($);
	const row = (await readReceipts($)).findLast((r) => r.answer !== "")?.answer;
	return ((row === void 0 ? void 0 : said.find((m) => m.uuid === row)) ?? said.findLast((m) => m.role === "assistant" && m.text.trim().length > 0))?.text;
}
const isTyped = (m) => m.role === "user" && m.text.trim().length > 0 && (m.toolResults?.length ?? 0) === 0 && !m.text.trimStart().startsWith("<");
async function turnText($, turnNo) {
	const said = await messages($);
	const row = (await readReceipts($)).findLast((r) => r.turnNo === turnNo && r.answer !== "")?.answer;
	const at = row === void 0 ? -1 : said.findIndex((m) => m.uuid === row);
	if (at < 0) return void 0;
	const prompt = said.slice(0, at).findLast(isTyped)?.text;
	const answer = said[at]?.text ?? "";
	return [...prompt === void 0 ? [] : [`> ${prompt.trim().replace(/\n/g, "\n> ")}`], answer.trim()].join("\n\n");
}
async function diffOf$1($, path) {
	const records = (await readHistory($)).toReversed();
	const matches = (d) => d.path === path || d.path.endsWith(`/${path}`) || path.endsWith(`/${d.path}`);
	return {
		diff: records.flatMap((r) => r.diffs).find(matches),
		known: [...new Set(records.flatMap((r) => r.diffs.filter((d) => d.patch.length > 0).map((d) => d.path)))]
	};
}
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const ok = (text) => ({
	text,
	isOk: true
});
const no = (text) => ({
	text,
	isOk: false
});
async function copyFromCommand($, args, columns) {
	const [form = "", ...rest] = args.trim().split(/\s+/);
	const arg = rest.join(" ");
	const n = Number(arg);
	const isN = Number.isInteger(n) && n >= 1;
	const copy = async (text, said) => {
		const done = await $.ui.copy({ text: withoutControls(text) });
		return done.isCopied ? ok(`Copied ${said}`) : no(`Not copied · ${done.reason}`);
	};
	if (form === "code" || form === "link") {
		const answer = await lastAnswer$1($);
		const all = answer === void 0 ? [] : form === "code" ? codeBlocks(answer) : linksOf(answer);
		const what = form === "code" ? "code block" : "link";
		const has = all.length === 0 ? `the last answer has no ${what}s` : `the last answer has ${all.length}`;
		const hit = isN ? all[n - 1] : void 0;
		if (hit === void 0) return no(`There is no ${what} ${arg.length > 0 ? arg : "given"} · ${has}`);
		const lang = form === "code" ? fenceWords(answer ?? "")[n - 1] ?? "" : "";
		return copy(hit, form === "code" ? [
			`code block ${n}`,
			plural(hit.split("\n").length, "line"),
			...lang.length > 0 ? [lang] : []
		].join(" · ") : `link ${n} · ${hit}`);
	}
	if (form === "steps" || form === "turn") {
		const known = await knownTurns($);
		if (!isN || !known.includes(n)) return no(`no ${form === "steps" ? "step log" : "turn"} ${arg.length > 0 ? arg : "given"} · kept: ${span(known)}`);
		if (form === "steps") {
			const rows = await turnRows($, n, frameWidth(columns));
			return rows.length > 0 ? copy(rows.map((r) => rowText(r).trimEnd()).join("\n"), `the steps of turn ${n} · ${plural(rows.length, "row")}`) : no(`turn ${n} had no steps`);
		}
		const text = await turnText($, n);
		return text === void 0 ? no(`turn ${n} kept no answer to copy`) : copy(text, `turn ${n} · prompt and answer`);
	}
	if (form === "diff") {
		const { diff, known } = await diffOf$1($, arg);
		if (diff === void 0 || diff.patch.length === 0) {
			const list = known.length === 0 ? "no file diffs kept" : `diffs kept for ${known.slice(0, 5).join(", ")}${known.length > 5 ? ` +${known.length - 5}` : ""}`;
			return no(`no diff for ${arg.length > 0 ? arg : "a path"}${diff?.note === void 0 ? "" : ` · ${diff.note}`} · ${list}`);
		}
		const adds = diff.patch.filter((l) => l.startsWith("+")).length;
		const dels = diff.patch.filter((l) => l.startsWith("-")).length;
		return copy(diff.patch.join("\n"), `the diff of ${diff.path} · +${adds} −${dels}`);
	}
}
function stepLineOf(step, ms) {
	const tone = isFailedMark(step) ? "err" : isShipMark(step) ? "bright" : /\bpass\b/.test(step.result) ? "ok" : "dim";
	return {
		kind: step.kind,
		subject: step.subject,
		result: step.result,
		tone,
		ms
	};
}
const STEPS_SHOWN = 20;
async function stepsAllLines($, turnNo) {
	const first = (await turnsOf($, turnNo))[0];
	const view = first === void 0 ? void 0 : await turnView($, first);
	if (view === void 0) return void 0;
	const lines = view.steps.map((s) => stepLineOf(s, view.details.find((d) => d.id === s.id)?.ms ?? void 0));
	return {
		shown: lines.slice(0, STEPS_SHOWN),
		total: lines.length
	};
}
// hooks/cockpit/rows/live.ts
const PAUSE = /rate.?limit|overloaded|retry|retrying/i;
function liveArea(log, roster, todo, now, frame, columns, isFallback, message, hintOf = () => void 0) {
	const width = textCells(columns, !isFallback);
	const elapsed = log.startedAt === null ? 0 : Math.max(0, now - log.startedAt);
	if (log.steps.find((s) => s.isRunning && log.asking.includes(s.id)) !== void 0) return [];
	if (message !== void 0 && message !== null && PAUSE.test(message)) return [waitingRow(elapsed, [{
		t: message,
		color: TOKEN.dim
	}], width)];
	const running = roster.filter((a) => a.state === "running" && a.parent === null).length;
	const steps = log.steps.length + log.dropped;
	if (!log.isTurnRunning && waitingOn(roster, log.turnNo) > 0) return [];
	const rows = liveRows({
		elapsedMs: elapsed,
		frame,
		sentence: log.said.length > 0 ? log.said.replace(/[.!?…:]+$/, "") : steps === 0 ? "Thinking" : "Working",
		agents: running,
		steps
	}, width);
	const stateOf = (id) => {
		const key = hintOf(id);
		return key === void 0 ? "running" : `running · ${key}`;
	};
	if (!isFallback) {
		const hinted = log.steps.filter((s) => s.isRunning && s.kind !== "agent" && hintOf(s.id) !== void 0);
		return [...rows, ...hinted.map((s, i) => branchRow(s.kind, s.subject, stateOf(s.id), i === hinted.length - 1, width))];
	}
	const doing = log.steps.filter((s) => s.isRunning && s.kind !== "agent").map((s) => ({
		kind: s.kind,
		subject: s.subject,
		state: stateOf(s.id)
	}));
	const done = todo.filter((t) => t.state === "completed").length;
	const current = todo.find((t) => t.state === "in_progress");
	const branches = [...doing, ...current === void 0 ? [] : [{
		kind: "todo",
		subject: current.text,
		state: `${done} of ${todo.length}`
	}]];
	return [...rows, ...branches.map((b, i) => branchRow(b.kind, b.subject, b.state, i === branches.length - 1, width))];
}
// hooks/cockpit/rows/receipt.ts
const FLAT = [
	0,
	2,
	0
];
function receiptCounts(r) {
	return {
		state: r.state === "failed" ? "failed" : r.state === "waiting" ? "waiting" : "done",
		durationMs: r.durationMs,
		steps: r.steps,
		fixed: r.fixed,
		open: r.failures - r.fixed - (r.stray ?? 0),
		stray: r.stray ?? 0,
		...r.isError === true ? { isError: true } : {},
		blocked: r.blocked ?? 0,
		files: r.files,
		sources: r.sources ?? 0,
		cited: r.cited ?? 0,
		agents: r.state === "waiting" ? 0 : r.launched ?? 0,
		kinds: r.kinds ?? {},
		shipped: r.shipped ?? r.commit,
		levels: r.levels ?? FLAT,
		...r.state === "waiting" ? { waiting: r.agents } : {}
	};
}
function workedCounts(c, levels = FLAT) {
	return {
		state: "done",
		durationMs: c.clock,
		steps: c.steps,
		fixed: c.failures - c.open,
		open: c.open,
		blocked: 0,
		files: 0,
		sources: 0,
		cited: 0,
		agents: c.agents,
		kinds: Object.fromEntries(c.kinds),
		shipped: "",
		levels
	};
}
// hooks/cockpit/rows/ships.ts
const MERGE = /\bgh\s+pr\s+merge\b(?:\s+(\d+))?/;
function shipEventRows(calls, clockOf, width, commitOf = () => void 0) {
	return calls.flatMap((c) => {
		if (c.isErrored || c.tool !== "Bash" && c.tool !== "PowerShell") return [];
		const command = commandOf$3(c.input);
		const at = c.tool_use_id === void 0 ? void 0 : clockOf(c.tool_use_id);
		const merged = MERGE.exec(command);
		const whole = wholeCommand(c.input);
		if (merged !== null) return [shippedRow(at, "merged", merged[1] === void 0 ? "PR" : `PR #${merged[1]}`, "", width)];
		if (!isShipCommand(whole)) return [];
		const ship = parseShip(c.tool_use_id ?? "", whole, shellText(c.output));
		const commit = ship?.commit ?? (c.tool_use_id === void 0 ? void 0 : commitOf(c.tool_use_id));
		const rows = [];
		if (commit !== void 0) rows.push(shippedRow(at, "committed", commit.sha, commit.subject, width));
		if (ship?.push !== void 0) rows.push(shippedRow(at, "pushed", "", `${ship.push.to} · origin`, width));
		if (ship?.pr !== void 0) rows.push(shippedRow(at, "opened", `PR #${ship.pr.n}`, "", width));
		return rows;
	});
}
// hooks/cockpit/fallback/draw.tsx
const capsuleRows = (c, width, turnNo) => [...c.unshown > 0 ? [moreRow(c.unshown, turnNo)] : [], workedRow(workedCounts(c), width)];
function failureFor(view, id) {
	const at = view.steps.findIndex((s) => s.id === id || s.calls?.includes(id) === true);
	const step = view.steps[at];
	if (step === void 0 || step.isRunning || !isShownFailure(view.steps, at)) return void 0;
	const detail = view.details.find((d) => d.id === id);
	if (detail?.ms === null) return void 0;
	return failureOf(step, detail?.excerpt ?? []);
}
async function drawFallbackCalls($, ui, calls, width) {
	const ids = calls.flatMap((c) => c.tool_use_id === void 0 ? [] : [c.tool_use_id]);
	const flow = await flowNow($);
	const turn = (await Promise.all(ids.map(async (id) => turnOfCall($, flow, id)))).find((t) => t !== void 0);
	const cut = interruptedRows(calls);
	const cutOnly = cut.length === 0 ? h(ui.Box, null) : h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, cut));
	if (turn === void 0) return cutOnly;
	const view = await turnView($, turn);
	if (view === void 0) return cutOnly;
	const capsule = ids.map((id) => view.plan.capsules.get(callAnchor(id))).find((c) => c !== void 0);
	const clockOf = (id) => view.steps.find((s) => s.id === id || s.calls?.includes(id) === true)?.clock;
	const rows = calls.flatMap((c) => {
		const failure = c.tool_use_id === void 0 ? void 0 : failureFor(view, c.tool_use_id);
		const ms = c.tool_use_id === void 0 ? void 0 : view.details.find((d) => d.id === c.tool_use_id)?.ms ?? void 0;
		const id = c.tool_use_id === void 0 ? [] : [c.tool_use_id];
		return [
			...insteadRows(view.steps, id, width),
			...shipEventRows([c], clockOf, width, (k) => view.steps.find((s) => s.id === k)?.commit),
			...refusalRows(view.steps, id, width),
			...failure === void 0 ? [] : failureRows(failure, width, ms)
		];
	});
	const all = [
		...capsule === void 0 ? [] : capsuleRows(capsule, width, view.turnNo),
		...rows,
		...cut
	];
	if (all.length === 0) return h(ui.Box, null);
	const stored = flow.findLastIndex((f) => f.kind === "tool" && f.key === ids[0]);
	const top = isAfterEventAt(flow, stored >= 0 ? stored : flow.length, turn, view.plan) ? 0 : 1;
	return h(ui.Box, {
		flexDirection: "column",
		marginTop: top
	}, drawRows$1(ui, all));
}
async function drawBlockCapsule($, ui, key, turn, width) {
	if (turn === void 0 || turn === null || key === void 0) return {
		capsule: void 0,
		isAfterEvent: false
	};
	const view = await turnView($, turn);
	const capsule = view?.plan.capsules.get(textAnchor(key));
	if (view === void 0 || capsule === void 0) return {
		capsule: void 0,
		isAfterEvent: false
	};
	const at = view.flow.findLastIndex((f) => f.kind === "text" && f.key === key);
	return {
		capsule: h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, capsuleRows(capsule, width, view.turnNo))),
		isAfterEvent: at >= 0 && isAfterEventAt(view.flow, at, turn, view.plan)
	};
}
async function footerCapsule($, turn, width) {
	const view = await turnView($, turn);
	const capsule = view?.plan.capsules.get(footerAnchor(turn));
	return view === void 0 || capsule === void 0 ? [] : capsuleRows(capsule, width, view.turnNo);
}
async function drawAgentFailure($, ui, task, width) {
	const isIt = (a) => a.id === task.id || task.toolUseId !== void 0 && a.call === task.toolUseId;
	const live = (await readRoster($)).find(isIt);
	const record = live === void 0 ? (await keptRecords($)).find((r) => r.roster.some(isIt)) : void 0;
	const agent = live ?? record?.roster.find(isIt);
	if (agent === void 0 || agent.state !== "failed") return void 0;
	const startedAt = record?.startedAt ?? (await readLog($)).startedAt ?? agent.startedAt;
	const failure = {
		kind: "agent",
		subject: agent.name,
		result: agent.subject,
		clock: (agent.endedAt ?? agent.startedAt) - startedAt,
		lines: []
	};
	return h(ui.Box, {
		flexDirection: "column",
		marginTop: 1
	}, drawRows$1(ui, failureRows(failure, width)));
}
// hooks/cockpit/unfolded.ts
let isUnfolded = false;
const unfolded = () => isUnfolded;
function noteUnfolded($, value) {
	if (value === void 0 || value === isUnfolded) return;
	isUnfolded = value;
	$.ui.invalidate("ui.render");
}
// hooks/cockpit/left.tsx
const isQuiet = () => isOn() && docked() && shownAtTurn();
const isFallback = () => isOn() && !docked();
const modeNow = () => isQuiet() ? "docked" : isFallback() ? "fallback" : "full";
const SEAT_MIN = 144;
const rowModes = new Map();
const resumedRows = new Set();
const ROWS_MAX = 2e3;
const drewRows = new Map();
const drewEventRows = (id) => drewRows.has(id);
function noteDrew(ids, rows) {
	if (rows.length > 0) for (const id of ids) remember(drewRows, id, true, ROWS_MAX);
}
function rowMode(site) {
	const row = site.requestId;
	noteColumns(docked() ? void 0 : site.viewport?.columns);
	if (isOn() && unfolded()) return "docked";
	const had = rowModes.get(row);
	if (site.viewport?.isFullscreen !== false) {
		if (beforeStart()) resumedRows.add(row);
		if (resumedRows.has(row) && !seated() && isOn()) return (site.viewport?.columns ?? 0) >= SEAT_MIN ? "docked" : "fallback";
		const now = modeNow();
		if (now === "fallback" || !isOn() || resumedRows.has(row) && !seated()) return now;
		if (had !== void 0 && had !== "fallback") return had;
		remember(rowModes, row, now, ROWS_MAX);
		return now;
	}
	if (!isOn()) return modeNow();
	if (had !== void 0) return had;
	const now = modeNow();
	if (beforeStart()) resumedRows.add(row);
	if (resumedRows.has(row) && !seated()) return now;
	remember(rowModes, row, now, ROWS_MAX);
	return now;
}
const isQuietRow = (row) => rowMode(row) !== "full";
const leftCells = (row) => textCells(row.viewport?.columns, !isFallbackRow(row) && !(isOn() && unfolded()));
const leftBlockCells = (row) => blockCells(row.viewport?.columns, !isFallbackRow(row) && !(isOn() && unfolded()));
const isFallbackRow = (row) => rowMode(row) === "fallback";
const leftKey = (row) => `${isOn()}|${unfolded()}|${rowMode(row)}|${leftCells(row)}|${leftBlockCells(row)}`;
async function readCockpitSource($, source) {
	if (source === "running") await runningTurn($);
	else if (source === "receipts") await readReceipts($);
	else if (source === "stepLog") await readLog($);
	else if (source === "keptNarration") await isKeptNarration($, "");
	else if (source === "history") await keptRecords($);
	else if (source === "historyNow") await historyNow($);
	else if (source === "details") await detailsNow($);
	else return false;
	return true;
}
let columns;
let widthChanges = 0;
const widthTick = () => widthChanges;
function noteColumns(width) {
	if (width === void 0 || width === columns) return;
	columns = width;
	widthChanges += 1;
}
async function receiptsNow($) {
	const live = await readReceipts($);
	return live.length > 0 ? live : storedReceiptList($);
}
function setDocked($, value) {
	if (!setDockedFlag(value)) return;
	$.ui.log(`cockpit: left ${value ? "docked" : "fallback"}`, { to: "debug" });
	$.ui.invalidate("ui.render");
}
async function keptAgents($) {
	return [
		...await readRoster($),
		...await readLaunched($),
		...(await keptRecords($)).flatMap((r) => r.roster)
	];
}
async function isNarrationRow($, row) {
	return isOn() && isKeptNarration($, row);
}
function noteView($, isExpanded) {
	if (isOn()) noteUnfolded($, isExpanded);
}
async function drawUnfoldedCall($, e, width) {
	const p = e.props;
	const turn = await turnOfCall($, await readFlow($), p.tool_use_id);
	const view = turn === void 0 ? void 0 : await turnView($, turn);
	const step = view?.steps.find((s) => s.id === p.tool_use_id || s.calls?.includes(p.tool_use_id) === true);
	if (view === void 0 || step === void 0) return void 0;
	const ui = $.ui.resolve(e);
	if (step.id !== p.tool_use_id) return h(ui.Box, null);
	const detail = view.details.find((d) => d.id === step.id);
	const below = detail !== void 0 && detail.patch.length > 0 ? diffCard(detail.patch, step.subject, width) : [];
	const line = stepLineOf(step, detail?.ms ?? void 0);
	return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, [stepLineRow(line, width), ...below]));
}
async function isUnfoldedResult($, id) {
	if (!isOn() || !unfolded()) return false;
	const turn = await turnOfCall($, await readFlow($), id);
	return (turn === void 0 ? void 0 : await turnView($, turn))?.steps.some((s) => s.id === id || s.calls?.includes(id) === true) === true;
}
async function drawUnfoldedSentence($, e, key, width) {
	if (!isOn() || !unfolded()) return void 0;
	const flow = await readFlow($);
	const at = flow.findLastIndex((f) => f.kind === "text" && f.key === key);
	const f = flow[at];
	const ui = $.ui.resolve(e);
	if (f === void 0 && await isKeptNarration($, e.requestId)) return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, sentenceRows("", e.props.text.trim(), width)));
	if (f === void 0 || f.turn === null || !isNarrationAt(flow, at)) return void 0;
	const view = await turnView($, f.turn);
	const next = flow.slice(at + 1).find((g) => g.turn === f.turn && g.kind === "tool");
	const startAt = next === void 0 ? void 0 : view?.startOf(next.key);
	const clock = startAt === void 0 || view?.startedAt === null || view?.startedAt === void 0 ? "" : clockTime(view.startedAt + startAt);
	return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, sentenceRows(clock, e.props.text.trim(), width)));
}
async function drawQuietCall($, e, width) {
	const ui = $.ui.resolve(e);
	const p = e.props;
	const calls = [{
		tool_use_id: p.tool_use_id,
		tool: p.tool,
		input: p.input,
		output: p.output,
		isErrored: p.isErrored,
		isInterrupted: p.isInterrupted
	}];
	const isFallbackNow = isFallbackRow(e);
	const tail = await noTextReceipt($, ui, [p.tool_use_id], width, isFallbackNow);
	if (isFallbackNow) return withTail(ui, await drawFallbackCalls($, ui, calls, width), tail);
	const log = await readLog($);
	const steps = [...log.steps, ...log.prev?.steps ?? []];
	const rows = [
		...insteadRows(turnOf(log, [p.tool_use_id]), [p.tool_use_id], width),
		...shipEventRows(calls, (id) => steps.find((s) => s.id === id)?.clock, width, (id) => steps.find((s) => s.id === id)?.commit),
		...refusalRows(steps, [p.tool_use_id], width),
		...interruptedRows(calls)
	];
	noteDrew([p.tool_use_id], rows);
	return withTail(ui, h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, rows)), tail);
}
const withTail = (ui, rows, tail) => tail === void 0 ? rows : h(ui.Box, { flexDirection: "column" }, rows, tail);
async function noTextReceipt($, ui, ids, width, isFallbackNow) {
	const receipt = (await receiptsNow($)).findLast((r) => r.answer === "" && r.lastCall !== void 0 && ids.includes(r.lastCall));
	const turn = receipt?.turn;
	if (receipt === void 0 || turn === null || turn === void 0) return void 0;
	if (receipt.state === "interrupted") return void 0;
	const worked = isFallbackNow ? await footerCapsule($, turn, width) : [workedRow(receiptCounts(receipt), width)];
	const rows = receiptRowsOf(receipt, width, isFallbackNow);
	return receiptTree($, ui, receipt.turnNo, turn, [...worked, ...rows.slice(0, -1)], rows.at(-1) ?? []);
}
function receiptRowsOf(r, width, isFallbackNow) {
	const open = r.open.map((f) => ({
		where: `${f.kind} ${f.subject}`,
		said: f.result === f.subject ? "" : f.result
	}));
	const card = isFallbackNow || open.length === 0 ? [] : [...failureCard(open.length, "", open, "", r.turnNo, width), spineOnly()];
	return [
		spineOnly(),
		...card,
		receiptRow(receiptCounts(r), width)
	];
}
function turnOf(log, ids) {
	const has = (steps) => steps.some((s) => ids.includes(s.id) || s.calls?.some((c) => ids.includes(c)) === true);
	return has(log.steps) ? log.steps : log.prev?.steps ?? [];
}
function receiptTree($, ui, turnNo, turn, above, own) {
	const { Box, Button } = ui;
	return h(Box, { flexDirection: "column" }, drawRows$1(ui, above), h(Button, {
		key: `receipt:${turn}`,
		plain: true,
		onPress: () => void pinAndSay($, turnNo)
	}, drawRow(ui, own, "receipt")));
}
async function drawQuietGroup($, e, width) {
	const ui = $.ui.resolve(e);
	const ids = e.props.calls.flatMap((c) => c.tool_use_id === void 0 ? [] : [c.tool_use_id]);
	const isFallbackNow = isFallbackRow(e);
	const tail = await noTextReceipt($, ui, ids, width, isFallbackNow);
	if (isFallbackNow) return withTail(ui, await drawFallbackCalls($, ui, e.props.calls, width), tail);
	const log = await readLog($);
	const steps = [...log.steps, ...log.prev?.steps ?? []];
	const clockOf = (id) => steps.find((s) => s.id === id || s.calls?.includes(id) === true)?.clock;
	const rows = [
		...insteadRows(turnOf(log, ids), ids, width),
		...shipEventRows(e.props.calls, clockOf, width, (id) => steps.find((s) => s.id === id)?.commit),
		...refusalRows(steps, ids, width),
		...interruptedRows(e.props.calls)
	];
	noteDrew(ids, rows);
	return withTail(ui, h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, rows)), tail);
}
async function pinAndSay($, turnNo) {
	$.ui.toast(await pinFromCommand($, String(turnNo)));
}
async function drawTurnReceipt($, e, turn, width, receipts) {
	const receipt = (receipts ?? await receiptsNow($)).findLast((r) => r.turn === turn);
	const rows = receipt === void 0 || receipt.state === "interrupted" ? [] : receiptRowsOf(receipt, width, isFallbackRow(e));
	if (rows.length === 0) return void 0;
	return receiptTree($, $.ui.resolve(e), receipt?.turnNo ?? 0, turn, rows.slice(0, -1), rows.at(-1) ?? []);
}
const endsKeptTurn = (receipts, row) => receipts.some((r) => r.answer === row && r.turn !== null);
async function drawAnswerReceipt($, e, turn, endsTurn, width, list) {
	const own = list.findLast((r) => r.answer === e.requestId);
	const turns = turn === null || !endsTurn ? void 0 : list.findLast((r) => r.turn === turn);
	const receipt = own ?? (turns?.answer === "" ? turns : void 0);
	return receipt?.turn === null || receipt === void 0 ? void 0 : drawTurnReceipt($, e, receipt.turn, width, list);
}
async function drawLive($, e) {
	if (e.viewport === void 0) return void 0;
	const isFallbackNow = isFallback();
	if (!isFallbackNow && !isQuiet()) return void 0;
	const now = await $.clock.now();
	const ui = $.ui.resolve(e);
	const rows = liveArea(await readLog($), await readRoster($), (await readWork($)).todo, now, await readFrame($), e.viewport.columns, isFallbackNow, e.props.message, backgroundKeyOf);
	return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, rows));
}
async function drawAnswerCapsule($, e, key, turn, width) {
	return isFallbackRow(e) ? drawBlockCapsule($, $.ui.resolve(e), key, turn, width) : {
		capsule: void 0,
		isAfterEvent: false
	};
}
function drawQuietFooter($, e) {
	return $.ui.resolve(e).Box({});
}
async function drawAgentNotice($, e, width) {
	const ui = $.ui.resolve(e);
	const task = e.props.origin.kind === "task-notification" ? e.props.task : void 0;
	return (isFallbackRow(e) && task !== void 0 ? await drawAgentFailure($, ui, task, width) : void 0) ?? h(ui.Box, null);
}
function drawTaskNotice($, e, text, ms) {
	const ui = $.ui.resolve(e);
	return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, taskNoticeRows(text, ms, leftCells(e))));
}
const commandClocks = new Map();
async function drawCommandOutput($, e) {
	if (!isOn()) return void 0;
	const run = await runOf($, e.requestId, e.props.text, $.plugin.name);
	if (run === void 0) return void 0;
	const at = commandClocks.get(e.requestId) ?? await $.clock.now();
	remember(commandClocks, e.requestId, at, ROWS_MAX);
	const ui = $.ui.resolve(e);
	const clock = clockTime(at);
	const isOk = run.isOk && !e.props.isErrored;
	const steps = isOk ? run.turnNo ?? NaN : NaN;
	const lines = Number.isInteger(steps) ? await stepsAllLines($, steps) : void 0;
	if (lines !== void 0 && lines.total > 0) return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, [...stepsAllRows(clock, run.command, steps, lines.total, lines.shown, leftCells(e)), spineOnly()]));
	return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, [slashOutputRow(clock, isOk, run.command, run.text), spineOnly()]));
}
const RELOAD_NOTE = /^\s*[\w.@/-]+:? reloaded(?: ·| \()\s*\d+ hooks?\b/;
async function drawNotice($, e) {
	if (!isOn()) return void 0;
	const ui = $.ui.resolve(e);
	if (RELOAD_NOTE.test(e.props.text)) {
		$.ui.log(`cockpit: ${e.props.text.trim()}`, { to: "debug" });
		return h(ui.Box, null);
	}
	const at = commandClocks.get(e.requestId) ?? await $.clock.now();
	remember(commandClocks, e.requestId, at, ROWS_MAX);
	const text = [e.props.text.replace(/\s+/g, " ").trim(), ...e.props.command ? [e.props.command] : []].join(" · ");
	const isWarning = /context|compact/i.test(text) && /%/.test(text);
	return h(ui.Box, { flexDirection: "column" }, drawRows$1(ui, [noticeRow(isWarning ? "warning" : "notice", text, leftCells(e), isWarning ? "" : clockTime(at)), spineOnly()]));
}
let paneBody;
let leftAt;
let askedInline;
let isAsked = false;
let openRows;
let isPaneFocused = false;
const PANE_HINT = "pane · tab moves · enter opens · esc returns to the prompt";
async function openAt($, columns) {
	$.ui.log(`cockpit: seat open at ${columns} columns (body ${paneColumns(columns)})`, { to: "debug" });
	const opened = await $.ui.open({
		id: PANE,
		columns: paneColumns(columns)
	});
	if (opened.isPlaced) {
		pendingBody = paneColumns(columns);
		leftAt = void 0;
		ownCloses = 0;
	}
	return opened;
}
let lastPlacement = "";
function notePlacement($, placement) {
	if (placement === lastPlacement) return;
	lastPlacement = placement;
	$.ui.log(`cockpit: pane drawn ${placement}`, { to: "debug" });
}
let settling;
let isClosedByPerson = false;
let ownCloses = 0;
let pendingBody;
let isStartSeated = false;
function settleOpen($, columns) {
	const tick = widthTick();
	if (settling?.columns === columns && settling.tick === tick) return;
	const mine = {
		columns,
		tick
	};
	settling = mine;
	try {
		$.clock.after(150, () => {
			if (settling !== mine) return;
			settling = void 0;
			if (widthTick() !== tick || (pendingBody ?? paneBody) === paneColumns(columns)) return;
			openAt($, columns).catch((error) => logSeatError($, error));
		});
	} catch (error) {
		settling = void 0;
		logSeatError($, error);
	}
}
async function leaveUnasked($, columns) {
	leftAt = columns;
	settling = void 0;
	pendingBody = void 0;
	paneBody = void 0;
	$.ui.log(`cockpit: seat close at ${columns} columns (not asked)`, { to: "debug" });
	ownCloses += 1;
	await $.ui.close({ id: PANE });
	setDocked($, false);
}
function seatFor($, placement, columns, isFullscreen, body) {
	const isUnasked = placement === "inline" ? askedInline === void 0 : !isAsked;
	if (placement === "dock" || placement === "inline") pendingBody = void 0;
	if (placement === "dock") paneBody = body;
	if (isUnasked && columns < 144 && (placement !== "none" || pendingBody !== void 0)) {
		paneBody = void 0;
		pendingBody = void 0;
		if (leftAt !== columns) leaveUnasked($, columns).catch((error) => logSeatError($, error));
		return "leave";
	}
	if (placement === "inline") return "stay";
	if (placement === "dock") {
		if (paneColumns(columns) !== body) settleOpen($, columns);
		else settling = void 0;
		return "stay";
	}
	if (!isFullscreen || isAsked || isClosedByPerson || !isStartSeated || columns < 144) return "stay";
	if (pendingBody !== void 0 || paneBody === void 0) settleOpen($, columns);
	return "stay";
}
async function seatAtStart($) {
	$.ui.log(`cockpit: seat open at session start (body 72)`, { to: "debug" });
	try {
		const { isPlaced } = await $.ui.open({
			id: PANE,
			columns: 72
		});
		if (isPlaced) {
			pendingBody = 72;
			ownCloses = 0;
		} else {
			ownCloses += 1;
			await $.ui.close({ id: PANE });
		}
		return isPlaced;
	} finally {
		isStartSeated = true;
	}
}
function markStartSeated() {
	isStartSeated = true;
}
function logSeatError($, error) {
	$.ui.log(`cockpit: seat change failed: ${String(error)}`, noticeSink());
}
function registerPane(on) {
	on("ui.close", { id: PANE }, ($, e, next) => {
		try {
			setDocked($, false);
			askedInline = void 0;
			isAsked = false;
			paneBody = void 0;
			if (ownCloses > 0) ownCloses -= 1;
			else isClosedByPerson = true;
			return next(e);
		} finally {
			noteOwnTime($, "ui.close", next.budget);
		}
	});
	on("command.run", { command: PANE }, async ($, e, next) => {
		try {
			if (isDormant()) return { text: dormantText() };
			if (!isOn()) return { text: OFF_NOTE };
			if ((await $.ui.panes()).some((pane) => pane.id === "cockpit" && pane.isPlaced)) {
				isClosedByPerson = true;
				paneBody = void 0;
				await $.ui.close({ id: PANE });
				setDocked($, false);
				return answered($, PANE, e.args, "Pane closed", true);
			}
			const { columns, isFullscreen } = e.presentation;
			askedInline = !isFullscreen || columns < 110 ? "cockpit" : void 0;
			isAsked = true;
			isClosedByPerson = false;
			leftAt = void 0;
			const opened = await openAt($, columns);
			return opened.isPlaced ? answered($, PANE, e.args, `Pane docked · ${columns} columns`, true) : answered($, PANE, e.args, `Pane not placed · ${opened.reason}`, false);
		} finally {
			noteOwnTime($, "command.run", next.budget);
		}
	});
	on("command.run", { command: STEPS }, async ($, e, next) => {
		try {
			if (isDormant()) return { text: dormantText() };
			if (!isOn()) return { text: OFF_NOTE };
			const words = e.args.trim().split(/\s+/);
			if (words.at(-1) === "all") {
				const n = words.length > 1 ? Number(words[0]) : (await readLog($)).turnNo;
				if (!Number.isInteger(n) || n < 1) return answered($, STEPS, e.args, "/steps n all takes a turn number", false);
				const said = await stepsAllText($, n, e.presentation.columns);
				return answered($, STEPS, e.args, said.text, said.isOk, n);
			}
			const text = await pinFromCommand($, e.args);
			const asked = e.args.trim();
			const pin = await readPin($);
			const isPinned = asked.length === 0 || pin === Number(asked) || Number(asked) === (await readLog($)).turnNo;
			if (docked() || !isPinned) return answered($, STEPS, e.args, text, isPinned);
			const { columns, isFullscreen } = e.presentation;
			askedInline = !isFullscreen || columns < 110 ? "steps" : void 0;
			isAsked = true;
			isClosedByPerson = false;
			leftAt = void 0;
			const opened = await $.ui.open({
				id: PANE,
				columns: paneColumns(columns),
				rows: 12,
				focus: true,
				closeOnEscape: true
			});
			paneBody = opened.isPlaced ? paneColumns(columns) : void 0;
			if (opened.isPlaced) ownCloses = 0;
			return opened.isPlaced ? answered($, STEPS, e.args, text, true) : answered($, STEPS, e.args, `${text} · pane not placed · ${opened.reason}`, false);
		} finally {
			noteOwnTime($, "command.run", next.budget);
		}
	});
	on("command.run", { command: "copy" }, async ($, e, next) => {
		try {
			if (!isOn()) return next(e);
			const said = await copyFromCommand($, e.args, e.presentation.columns);
			return said === void 0 ? next(e) : answered($, "copy", e.args, said.text, said.isOk);
		} finally {
			noteOwnTime($, "command.run", next.budget);
		}
	});
	on("ui.focus", async ($, e, next) => {
		try {
			if (e.component === "Pane" && e.requestId === "cockpit") {
				const was = ringNow();
				const past = isKeyElement(e.element) ? ringPastKeys(was) : void 0;
				if (isKeyElement(e.element) && past === void 0) return {};
				const element = past ?? e.element;
				noteRing(element);
				if (was !== element) await redraw($);
				return past === void 0 ? next(e) : next({
					...e,
					element: past
				});
			}
			return next(e);
		} finally {
			noteOwnTime($, "ui.focus", next.budget);
		}
	}).catch((_$, e, next) => next(e));
	on("command.run", { command: "tui" }, async ($, e, next) => {
		try {
			const asked = e.args.trim().toLowerCase();
			const isWanted = asked === "fullscreen" ? true : asked === "classic" || asked === "default" ? false : void 0;
			if (isOn() && isWanted !== void 0 && isWanted !== e.presentation.isFullscreen) await keepSwitch($, {
				isFullscreen: isWanted,
				columns: e.presentation.columns
			});
			return next(e);
		} finally {
			noteOwnTime($, "command.run", next.budget);
		}
	});
	on("ui.render", { component: "PromptHint" }, async ($, e, next) => {
		try {
			await readEnvOnce($);
			if (isOn() && docked() && !(await readLog($)).isTurnRunning) await noteRewind($);
			const notice = isOn() ? await switchNotice($, e.viewport?.isFullscreen, async () => storedTurnCount($)).catch((error) => {
				$.ui.log(`cockpit: /tui note not read: ${String(error)}`, noticeSink());
			}) : void 0;
			if (notice !== void 0) $.ui.log(notice);
			if (isOn() && e.surface === "terminal") {
				noteColumns(docked() ? void 0 : e.viewport?.columns);
				if (!docked() && e.viewport !== void 0) seatFor($, "none", e.viewport.columns, e.viewport.isFullscreen === true);
			}
			if (!isOn() || !isPaneFocused || e.surface !== "terminal") return next(e);
			return next({
				...e,
				props: {
					...e.props,
					hint: PANE_HINT
				}
			});
		} finally {
			noteOwnTime($, "ui.render PromptHint", next.budget);
		}
	});
	on("ui.render", {
		component: "Pane",
		requestId: PANE
	}, async ($, e, next) => {
		try {
			if (!isOn()) return next(e);
			const { Box } = $.ui.resolve(e);
			const { placement, bodyColumns, scroll } = e.props;
			const viewport = e.viewport;
			if (e.surface === "terminal" && viewport !== void 0) {
				const columns = terminalColumns(placement, viewport.columns, bodyColumns);
				const isFullscreen = viewport.isFullscreen === true;
				noteColumns(columns);
				notePlacement($, `${placement} ${columns}`);
				if (placement === "inline") {
					setDocked($, false);
					seatFor($, "inline", columns, isFullscreen);
					if (askedInline === void 0) return h(Box, null);
				} else if (seatFor($, "dock", columns, isFullscreen, bodyColumns) === "leave") {
					setDocked($, false);
					return h(Box, null);
				} else setDocked($, true);
			}
			if (e.props.isFocused !== isPaneFocused) {
				isPaneFocused = e.props.isFocused;
				$.ui.invalidate("ui.render");
			}
			await readSecond($);
			await readViewTick($);
			const view = viewNow(e.props.isFocused);
			const log = await readLog($);
			const roster = await readRoster($);
			const work = await readWork($);
			const isTicking = log.isTurnRunning || roster.some((a) => a.state === "running");
			const isCovered = e.props.isPromptCovered === true;
			const now = isTicking || hasCopied() ? await $.clock.now() : log.last?.endedAt ?? 0;
			if (!isCovered || openRows === void 0) openRows = scroll.bodyRows;
			const pinNo = await readPin($);
			const pinned = pinNo === null ? void 0 : (await readHistory($)).find((r) => r.turnNo === pinNo);
			const rewound = log.isTurnRunning ? new Set() : await noteRewind($);
			const remains = rewound.has(log.turnNo) ? (await readHistory($)).findLast((r) => !rewound.has(r.turnNo)) ?? null : void 0;
			const isInspector = placement === "inline" && askedInline === "steps";
			const fitTo = isCovered ? Math.min(openRows, scroll.bodyRows) : scroll.bodyRows;
			const viewedId = e.props.view.agentId;
			noteViewed(viewedId);
			const details = [...await readDetails($), ...pinned?.details ?? []];
			if (isInspector) {
				const steps = pinned?.steps ?? log.steps;
				const rows = steps.map((s) => ({
					glyph: s.isRunning ? "current" : isFailedMark(s) ? "failed" : "ok",
					kind: s.kind,
					subject: s.subject,
					result: s.isRunning ? "running" : s.result,
					tone: s.isRunning ? "accent" : isFailedMark(s) ? "err" : "dim",
					ms: details.find((d) => d.id === s.id)?.ms ?? void 0
				}));
				const failed = steps.filter(isFailedMark).length;
				const isAll = view.kind === "all";
				const keys = isAll ? [
					["s", "fit"],
					["c", "copy"],
					["b", "back"],
					["esc", "close"]
				] : INSPECTOR_KEYS.map(([k, a]) => [k, a]);
				return drawPane($, e, inspectorRows(pinned?.turnNo ?? log.turnNo, steps.length, failed, rows, isAll ? rows.length + 6 : Math.min(12, fitTo), bodyColumns, keys).map((parts) => ({ parts })).concat([{ parts: [] }]), isAll ? [
					"s",
					"c",
					"b"
				] : [
					"s",
					"c",
					"p",
					"n"
				]);
			}
			const ringed = e.props.isFocused && tabNow() === "files" ? ringNow() : void 0;
			const selectedPath = ringed?.startsWith("file:") === true ? ringed.slice(5) : void 0;
			const selectedPatch = selectedPath === void 0 ? void 0 : (await fileView($, selectedPath)).patch;
			const selectedFile = selectedPath === void 0 || selectedPatch === void 0 ? void 0 : {
				path: selectedPath,
				hunk: firstHunk(selectedPatch)
			};
			const diffCounts = selectedPath !== void 0 && selectedPatch?.some((l) => l.startsWith("@@")) === true ? new Map([[selectedPath, countsOf(selectedPatch)]]) : void 0;
			const viewed = viewedId === void 0 ? view.kind === "agent" ? roster.find((a) => a.id === view.id) : void 0 : roster.find((a) => a.id === viewedId);
			return drawPane($, e, assemblePane({
				width: bodyColumns,
				rows: fitTo,
				now,
				isFocused: e.props.isFocused,
				isCovered,
				log,
				roster,
				work,
				details,
				flow: await readFlow($),
				pinned,
				remains,
				view,
				tab: tabNow(),
				isUrlsShown: urlsShown(),
				viewed,
				version: pluginVersion(),
				selectedFile,
				diffCounts,
				note: copiedNote(now)
			}).lines);
		} finally {
			noteOwnTime($, "ui.render Pane", next.budget);
		}
	});
}
// hooks/cockpit/feature.ts
async function startCockpit($, e) {
	markStarted();
	await checkEngineOnce($);
	await $.command.register({
		name: PANE,
		description: "Open or close the Cockpit pane"
	});
	setEnvSwitch(await envSwitchOf($));
	if (isOn()) await readRewindInterval($);
	await $.command.register({
		name: STEPS,
		description: "Pin a past turn into the Cockpit pane: /steps <n>; /steps alone for live; /steps <n> all prints its steps"
	});
	if (isOn()) await readVersion($);
	try {
		await logSessionStart($);
	} catch (error) {
		$.ui.log(`cockpit: history not restored: ${String(error)}`, noticeSink());
	}
	if (isOn() && e.isInteractive && e.surface === "terminal") seat($).catch((error) => logSeatError($, error));
	else markStartSeated();
}
async function seat($) {
	if (!await seatAtStart($)) return;
	setDockedFlag(true);
	$.ui.invalidate("ui.render");
}
function registerAgents(on) {
	on("agent.spawn", async ($, e, next) => {
		try {
			const started = await next(e);
			if (started.deny === void 0 && started.agentId !== void 0) {
				const name = [
					e.description,
					e.name ?? "",
					e.subagentType
				].find((n) => n.trim().length > 0) ?? "agent";
				const called = [e.name ?? "", e.subagentType].filter((n) => n.trim().length > 0);
				try {
					await logAgentStart($, {
						id: started.agentId,
						call: e.tool_use_id,
						parent: e.parentAgentId ?? null,
						name,
						called,
						isBackground: e.background
					});
				} catch (error) {
					$.ui.log(`cockpit: agent row failed: ${String(error)}`, noticeSink());
				}
			}
			return started;
		} finally {
			noteOwnTime($, "agent.spawn", next.budget);
		}
	}).catch((_$, e, next) => next(e));
	on("agent.report", async ($, e, next) => {
		try {
			const reported = await next(e);
			try {
				await logAgentEnd($, {
					id: e.agentId,
					status: e.status,
					text: e.text
				});
			} catch (error) {
				$.ui.log(`cockpit: agent row failed: ${String(error)}`, noticeSink());
			}
			return reported;
		} finally {
			noteOwnTime($, "agent.report", next.budget);
		}
	}).catch((_$, e, next) => next(e));
}
function registerCockpit(on, options) {
	setOptionOn(options["cockpit"] === true);
	registerPane(on);
	registerBand(on);
	registerBackgroundHint(on);
	registerAgents(on);
	on("session.end", async ($, e, next) => {
		try {
			await flushStore($);
			return await next(e);
		} finally {
			noteOwnTime($, "session.end", next.budget);
		}
	});
}
// hooks/statusline/settings.ts
const WS = /\s/;
function skipWs(s, i) {
	let j = i;
	while (j < s.length && WS.test(s[j] ?? "")) j++;
	return j;
}
function skipString(s, i) {
	let j = i + 1;
	while (j < s.length && s[j] !== "\"") j += s[j] === "\\" ? 2 : 1;
	return j + 1;
}
function skipValue(s, i) {
	if (s[i] === "\"") return skipString(s, i);
	if (s[i] !== "{" && s[i] !== "[") {
		let j = i;
		while (j < s.length && !/[,}\]\s]/.test(s[j] ?? "")) j++;
		return j;
	}
	let depth = 0;
	let j = i;
	while (j < s.length) {
		const c = s[j];
		if (c === "\"") {
			j = skipString(s, j);
			continue;
		}
		if (c === "{" || c === "[") depth++;
		if (c === "}" || c === "]") depth--;
		j++;
		if (depth === 0) return j;
	}
	return j;
}
function spanOf$1(text, key) {
	let i = skipWs(text, 0);
	if (text[i] !== "{") throw new Error("settings.json is not a JSON object");
	i = skipWs(text, i + 1);
	while (i < text.length && text[i] !== "}") {
		const keyStart = i;
		const keyEnd = skipString(text, i);
		const name = JSON.parse(text.slice(keyStart, keyEnd));
		const valueStart = skipWs(text, skipWs(text, keyEnd) + 1);
		const valueEnd = skipValue(text, valueStart);
		if (name === key) return {
			keyStart,
			valueStart,
			valueEnd
		};
		i = skipWs(text, valueEnd);
		if (text[i] === ",") i = skipWs(text, i + 1);
	}
	return null;
}
function indentOf(text) {
	return /\{\s*?\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
}
const valueText = (v, indent) => JSON.stringify(v, null, indent).split("\n").join(`\n${indent}`);
function withStatusLine(text, entry) {
	const parsed = JSON.parse(text);
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("settings.json is not a JSON object");
	const indent = indentOf(text);
	const span = spanOf$1(text, "statusLine");
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const value = (e) => valueText(e, indent).split("\n").join(eol);
	if (span !== null && entry !== null) return text.slice(0, span.valueStart) + value(entry) + text.slice(span.valueEnd);
	if (span !== null) {
		const after = skipWs(text, span.valueEnd);
		if (text[after] === ",") return text.slice(0, span.keyStart) + text.slice(skipWs(text, after + 1));
		return text.slice(0, span.keyStart).replace(/,\s*$/, "") + text.slice(span.valueEnd).replace(/^\s*/, eol);
	}
	if (entry === null) return text;
	const close = text.lastIndexOf("}");
	const head = text.slice(0, close).replace(/\s*$/, "");
	return `${head}${head.endsWith("{") ? "" : ","}${eol}${indent}"statusLine": ${value(entry)}${eol}${text.slice(close)}`;
}
function diffOf(before, after) {
	if (before === after) return "";
	const a = before.split(/\r?\n/);
	const b = after.split(/\r?\n/);
	let top = 0;
	while (top < a.length && top < b.length && a[top] === b[top]) top++;
	let tail = 0;
	while (tail < a.length - top && tail < b.length - top && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	const ctx = 2;
	const from = Math.max(0, top - ctx);
	const out = [`@@ line ${from + 1} @@`];
	for (let i = from; i < top; i++) out.push(`  ${a[i]}`);
	for (let i = top; i < a.length - tail; i++) out.push(`- ${a[i]}`);
	for (let i = top; i < b.length - tail; i++) out.push(`+ ${b[i]}`);
	for (let i = b.length - tail; i < Math.min(b.length, b.length - tail + ctx); i++) out.push(`  ${b[i]}`);
	return out.join("\n");
}
function planOf(text, entry) {
	const next = withStatusLine(text, entry);
	return {
		text: next,
		diff: diffOf(text, next),
		isChange: next !== text
	};
}
function commandOf(script, runtime) {
	const path = script.replaceAll("\\", "/");
	if (!path.includes("'")) return `${runtime} '${path}'`;
	if (!/[$`"!]/.test(path)) return `${runtime} "${path}"`;
	return `${runtime} '${path.replaceAll("'", "'\\''")}'`;
}
const needsBash = (command) => command.includes("'\\''");
const entryOf = (script, runtime) => ({
	type: "command",
	command: commandOf(script, runtime),
	padding: 0,
	refreshInterval: 10
});
// hooks/statusline/command.ts
const COMMAND = "ghostframe-statusline";
const OURS = "/ghostframe/statusline.js";
const CONTROL = /[\u0000-\u001f\u007f]+/g;
const flat = (text) => text.replaceAll(CONTROL, " ").trim();
function say($, text) {
	for (const line of text.split(/\r?\n/)) {
		const notice = line.replaceAll("	", "  ").replaceAll(CONTROL, " ").trimEnd() || " ";
		$.ui.log(notice);
	}
}
const askPerson = ($) => async (question) => {
	try {
		return await $.ui.ask(question, ["Write it", "Cancel"]) === "Write it";
	} catch {
		return false;
	}
};
async function pathsOf($) {
	const home = await $.env.get("USERPROFILE") ?? await $.env.get("HOME");
	const config = await $.env.get("CLAUDE_CONFIG_DIR") ?? (home === void 0 ? void 0 : `${home}/.claude`);
	if (config === void 0) throw new Error("neither CLAUDE_CONFIG_DIR, USERPROFILE nor HOME is set");
	const dir = `${config.replaceAll("\\", "/")}/ghostframe`;
	return {
		config,
		settings: `${config}/settings.json`,
		dir,
		script: `${dir}/statusline.js`,
		previous: `${dir}/statusline-previous.json`
	};
}
const isEntry = (e) => isRecord$3(e) && e["type"] === "command" && typeof e["command"] === "string";
const isOurs = (e) => isRecord$3(e) && typeof e["command"] === "string" && e["command"].includes(OURS);
async function readSettings($, p) {
	return await $.fs.exists(p.settings) ? await $.fs.read(p.settings) : "{}\n";
}
const currentOf = (text) => {
	const s = JSON.parse(text);
	return isRecord$3(s) ? s["statusLine"] ?? null : null;
};
const PREBUILT = "statusline/statusline.js";
const PREBUILT_PACKAGE = "statusline/package.json";
async function versionOf($, program) {
	try {
		const r = await runProgram($, [program, "--version"]);
		return r.exitCode === 0 ? r.stdout.trim() : null;
	} catch {
		return null;
	}
}
async function runtimeOf($) {
	if (await versionOf($, "bun") !== null) return { runtime: "bun" };
	const node = await versionOf($, "node");
	const [major = 0, minor = 0] = (node ?? "").replace(/^v/, "").split(".").map(Number);
	if (major > 22 || major === 22 && minor >= 3) return { runtime: "node" };
	return { missing: node === null ? "neither `bun` nor `node` is on PATH" : `\`bun\` is not on PATH, and \`node\` is ${node}` };
}
const CANCELLED = "Cancelled. Nothing was changed.";
async function writeSettings($, p, text, next) {
	const backup = `${p.dir}/settings.json.bak-${new Date().toISOString().replaceAll(":", "-")}`;
	await $.fs.write(backup, text);
	await $.fs.write(p.settings, next);
	return `Wrote ${p.settings} (backup: ${backup}).`;
}
const isOurPackage = (text) => {
	try {
		const pkg = JSON.parse(text);
		return isRecord$3(pkg) && pkg["type"] === "commonjs" && Object.keys(pkg).length === 1;
	} catch {
		return false;
	}
};
async function install($, confirm) {
	const found = await runtimeOf($);
	if ("missing" in found) return `The status line runs on Bun, or on Node 22.3 or newer, and ${found.missing}. Install Bun (https://bun.sh) or Node (https://nodejs.org), then run /ghostframe-statusline install again.`;
	const prebuilt = `${$.plugin.root}/${PREBUILT}`;
	if (!await $.fs.exists(prebuilt)) return `This copy of ghostframe has no prebuilt status line (${prebuilt}), as in a source checkout: run \`bun tools/dist/build.ts --statusline\` there, then install again.`;
	const p = await pathsOf($);
	const pkg = `${p.dir}/package.json`;
	if (await $.fs.exists(pkg) && !isOurPackage(await $.fs.read(pkg))) return `${pkg} is not one ghostframe wrote, so nothing was changed: move it, then install again.`;
	const text = await readSettings($, p);
	const current = currentOf(text);
	const plan = planOf(text, entryOf(p.script, found.runtime));
	const what = "Installing ghostframe’s status line";
	if (plan.isChange) {
		say($, `${what} changes ${p.settings}:\n${plan.diff}`);
		if (!await confirm(`${what}: copy ${p.script}, run by ${found.runtime}, and write this change to your user settings? A backup is kept.`)) return CANCELLED;
	} else if (!await confirm(`settings.json already runs ghostframe’s status line. Copy ${p.script} again?`)) return CANCELLED;
	await $.fs.write(p.script, await $.fs.read(prebuilt));
	await $.fs.write(`${p.script}.map`, await $.fs.read(`${prebuilt}.map`));
	await $.fs.write(`${p.dir}/package.json`, await $.fs.read(`${$.plugin.root}/${PREBUILT_PACKAGE}`));
	if (!plan.isChange) return `Copied ${p.script}. settings.json already runs it; nothing else changed.`;
	if (!isOurs(current)) await $.fs.write(p.previous, `${JSON.stringify({ statusLine: current }, null, 2)}\n`);
	return [
		await writeSettings($, p, text, plan.text),
		`Copied ${p.script}, run by ${found.runtime}.`,
		"Project settings (.claude/settings.json) can also set statusLine, and win over user settings."
	].join(" ");
}
async function uninstall($, confirm) {
	const p = await pathsOf($);
	const text = await readSettings($, p);
	if (!isOurs(currentOf(text))) return "ghostframe’s status line is not in your user settings; nothing to undo.";
	let previous = null;
	if (await $.fs.exists(p.previous)) {
		const kept = JSON.parse(await $.fs.read(p.previous));
		const entry = isRecord$3(kept) ? kept["statusLine"] : null;
		previous = isEntry(entry) ? entry : null;
	}
	const plan = planOf(text, previous);
	const what = previous === null ? "Removing ghostframe’s status line" : "Restoring your previous status line";
	if (!plan.isChange) return "Nothing to change.";
	say($, `${what} changes ${p.settings}:\n${plan.diff}`);
	if (!await confirm(`${what}: write this change to your user settings? A backup is kept.`)) return CANCELLED;
	const current = currentOf(text);
	return `${await writeSettings($, p, text, plan.text)} ${await removeInstalled($, p, isEntry(current) ? current.command : "")}`.trim();
}
const REMOVE = "for (const f of process.argv.slice(1)) require(\"node:fs\").rmSync(f, { force: true })";
async function removeInstalled($, p, command) {
	const pkg = `${p.dir}/package.json`;
	const files = [p.script, `${p.script}.map`];
	const found = [];
	for (const f of files) if (await $.fs.exists(f)) found.push(f);
	if (await $.fs.exists(pkg) && isOurPackage(await $.fs.read(pkg))) found.push(pkg);
	if (found.length === 0) return "";
	const named = command.split(" ")[0];
	const rt = named === "bun" || named === "node" ? { runtime: named } : await runtimeOf($);
	const leave = `It left ${found.join(", ")} in place: remove them by hand.`;
	if ("missing" in rt) return `${leave} (${rt.missing})`;
	try {
		const r = await runProgram($, [
			rt.runtime,
			"-e",
			REMOVE,
			...found
		]);
		return r.exitCode === 0 ? `Removed ${found.join(", ")}.` : `${leave} (${rt.runtime} exited ${r.exitCode}: ${r.stderr.trim()})`;
	} catch (error) {
		return `${leave} (${String(error)})`;
	}
}
async function status($) {
	const p = await pathsOf($);
	const current = currentOf(await readSettings($, p));
	const built = await $.fs.exists(p.script);
	if (isOurs(current)) {
		const installed = `ghostframe’s status line is installed: ${JSON.stringify(current)}${built ? "" : ` (but ${p.script} is missing: run install again)`}`;
		return isEntry(current) && needsBash(current.command) && (await $.session.info()).platform === "windows" ? `${installed}. Its path holds a ' with $, \`, " or !, so it needs Git Bash: PowerShell cannot run it.` : installed;
	}
	return current === null ? "No status line is set in your user settings." : `Your user settings run another status line: ${JSON.stringify(current)}`;
}
async function runStatusline($, args, confirm = askPerson($)) {
	const verb = args.trim().split(/\s+/)[0] ?? "";
	try {
		if (verb === "install") return flat(await install($, confirm));
		if (verb === "uninstall") return flat(await uninstall($, confirm));
		if (verb === "status" || verb === "") return flat(await status($));
		return flat(`Unknown option "${verb}". Use: /${COMMAND} install | uninstall | status`);
	} catch (error) {
		return flat(`${verb} stopped, settings.json unchanged: ${String(error)}`);
	}
}
const SPEC = {
	name: COMMAND,
	description: "Install, remove or check ghostframe’s status line in your user settings",
	argumentHint: "install | uninstall | status",
	isTerminalOnly: true
};
function registerStatusline(on) {
	on("session.start", { surface: "terminal" }, async ($, e, next) => {
		try {
			await $.command.register(SPEC);
			return next(e);
		} finally {
			noteOwnTime($, "session.start", next.budget);
		}
	});
	on("command.run", { command: COMMAND }, async ($, e, next) => {
		try {
			return { text: await runStatusline($, e.args) };
		} finally {
			noteOwnTime($, "command.run ghostframe-statusline", next.budget);
		}
	});
}
// hooks/transcript/frame.ts
function frameLines(width, title, meta, rows) {
	return [
		frameTop(width, title, meta),
		...rows.map((r) => frameRow(width, r)),
		frameBottom(width)
	];
}
function frameRow(width, parts) {
	return [
		{
			t: `${G.vEdge} `,
			color: C.hairline
		},
		...fitParts(parts, width - 4),
		{
			t: ` ${G.vEdge}`,
			color: C.hairline
		}
	];
}
function frameBottom(width, meta) {
	const fill = width - 4 - vw(meta?.t ?? "");
	if (meta === void 0 || meta.t.length === 0 || fill < 2) return [
		{
			t: G.cross,
			color: C.ruleStrong
		},
		{
			t: G.hEdge.repeat(width - 2),
			color: C.hairline
		},
		{
			t: G.cross,
			color: C.ruleStrong
		}
	];
	return [
		{
			t: G.cross,
			color: C.ruleStrong
		},
		{
			t: `${G.hEdge.repeat(fill)} `,
			color: C.hairline
		},
		meta,
		{
			t: " ",
			color: C.hairline
		},
		{
			t: G.cross,
			color: C.ruleStrong
		}
	];
}
const LABEL = {
	text: C.accent,
	bracket: C.dim
};
function frameLabel(title, inner = []) {
	return [
		{
			t: "[ ",
			color: LABEL.bracket
		},
		{
			t: title,
			color: LABEL.text
		},
		...inner,
		{
			t: " ]",
			color: LABEL.bracket
		}
	];
}
function frameTop(width, title, meta) {
	const layout = (m) => {
		const fixed = 12 + vw(m);
		const t = clip(title, width - fixed - 2);
		return {
			m,
			t,
			fill: width - fixed - vw(t)
		};
	};
	const first = layout(meta?.t ?? "");
	const { m, t, fill } = first.fill >= 2 && vw(first.t) >= Math.min(4, vw(title)) ? first : layout("");
	return [
		{
			t: G.cross,
			color: C.ruleStrong
		},
		{
			t: `${G.hEdge.repeat(2)} `,
			color: C.hairline
		},
		...frameLabel(t),
		{
			t: ` ${G.hEdge.repeat(fill)} `,
			color: C.hairline
		},
		{
			t: m,
			color: meta?.color ?? C.muted
		},
		{
			t: " ",
			color: C.hairline
		},
		{
			t: G.cross,
			color: C.ruleStrong
		}
	];
}
// hooks/transcript/browser.ts
function browserTool(tool) {
	const m = mcpName(tool);
	if (m === void 0) return void 0;
	const [server, name] = m;
	if (/playwright/i.test(server)) return {
		engine: "playwright",
		action: name.replace(/^browser_/, "")
	};
	if (/chrome/i.test(server)) return {
		engine: "chrome",
		action: name.replace(/^browser_/, "")
	};
	if (/browser|puppeteer/i.test(server) || name.startsWith("browser_")) return {
		engine: server.replace(/^plugin_[^_]+_/, ""),
		action: name.replace(/^browser_/, "")
	};
}
const s = (v) => typeof v === "string" && v.trim().length > 0 ? v.trim() : void 0;
const isRecord$1 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const obj$1 = (v) => isRecord$1(v) ? v : {};
const VERBS = [
	[/^navigate_back$|^go_back$/, "back"],
	[/^navigate$|^goto$|^open$/, "goto"],
	[/^click$|^left_click$|^double_click$|^right_click$|^triple_click$/, "click"],
	[/^type$|^fill(_form)?$|^form_input$/, "fill"],
	[/^press(_key)?$|^key$/, "press"],
	[/^hover$/, "hover"],
	[/^select(_option)?$/, "select"],
	[/screenshot|^capture/, "capture"],
	[/^evaluate$|javascript|^run_code$|^eval$/, "eval"],
	[/^wait(_for)?$/, "wait"],
	[/^verify_|^expect/, "expect"],
	[/^snapshot$|^read_page$|^get_page_text$|^find$/, "read"],
	[/^tabs?(_|$)/, "tab"],
	[/^resize/, "resize"],
	[/console/, "console"],
	[/network/, "network"],
	[/^scroll/, "scroll"],
	[/^drag/, "drag"],
	[/upload/, "upload"],
	[/dialog/, "dialog"],
	[/^close$/, "close"]
];
function actionOf(b, input) {
	const a = s(obj$1(input)["action"]);
	return b.action === "computer" && a !== void 0 ? a : b.action;
}
function browserVerb(b, input) {
	const a = actionOf(b, input);
	return VERBS.find(([re]) => re.test(a))?.[1] ?? clip(a.replace(/_/g, " "), 8);
}
function browserTarget(b, input) {
	const i = obj$1(input);
	const verb = browserVerb(b, input);
	const what = s(i["element"]) ?? s(i["ref"]) ?? s(i["selector"]) ?? s(i["query"]);
	switch (verb) {
		case "goto": {
			const url = s(i["url"]);
			if (url === void 0) return "page";
			const [host, path] = splitUrl(url);
			return path.length > 0 ? path : host;
		}
		case "fill": {
			const text = s(i["text"]) ?? s(i["value"]);
			const fields = Array.isArray(i["fields"]) ? i["fields"].length : void 0;
			if (fields !== void 0) return `${fields} ${fields === 1 ? "field" : "fields"}`;
			return [what, text === void 0 ? void 0 : `"${text}"`].filter((x) => x !== void 0).join("  ›  ") || "field";
		}
		case "press": return s(i["key"]) ?? s(i["text"]) ?? "key";
		case "select": {
			const values = Array.isArray(i["values"]) ? i["values"].filter((v) => typeof v === "string") : [];
			return [what, values.length > 0 ? values.join(", ") : void 0].filter((x) => x !== void 0).join("  ›  ") || "option";
		}
		case "capture": return s(i["filename"]) ?? "screenshot";
		case "wait": return s(i["text"]) ?? s(i["textGone"]) ?? (typeof i["time"] === "number" ? `${i["time"]}s` : "page");
		case "expect": return [what, s(i["text"]) ?? s(i["value"])].filter((x) => x !== void 0).join("  ") || actionOf(b, input).replace(/^verify_/, "").replace(/_/g, " ");
		case "eval": return (s(i["function"]) ?? s(i["code"]) ?? s(i["text"]) ?? "script").replace(/\s+/g, " ");
		case "tab": return s(i["action"]) ?? actionOf(b, input).replace(/_/g, " ");
		case "resize": return typeof i["width"] === "number" && typeof i["height"] === "number" ? `${i["width"]}×${i["height"]}` : "window";
		default: return what ?? (Array.isArray(i["coordinate"]) ? i["coordinate"].join(", ") : actionOf(b, input).replace(/_/g, " "));
	}
}
const browserUrl = (b, input) => browserVerb(b, input) === "goto" ? s(obj$1(input)["url"]) : void 0;
const browserTop = (width, engine) => frameTop(width, "BROWSER", {
	t: engine,
	color: C.muted
});
const browserBottom = (width, actions) => frameBottom(width, {
	t: `${actions} ${actions === 1 ? "action" : "actions"}`,
	color: C.muted
});
function urlBar(width, url, dot, time) {
	const inner = width - 4;
	const [host, path] = splitUrl(url);
	const right = time.length > 0 ? `   ${time}` : "";
	const room = Math.max(4, inner - 4 - vw(right));
	const h = clip(host, room);
	const p = clip(path, Math.max(0, room - vw(h)));
	const gap = Math.max(0, inner - 4 - vw(h) - vw(p) - vw(right));
	return frameRow(width, [
		{
			t: "┃ ",
			color: C.hairline
		},
		{
			...dot,
			t: `${dot.t} `
		},
		{
			t: h,
			color: C.textBright
		},
		{
			t: p,
			color: C.muted
		},
		{
			t: " ".repeat(gap),
			color: C.text
		},
		{
			t: right,
			color: C.muted
		}
	]);
}
const isBrowserItem = (f) => f?.kind === "tool" && f.tool !== void 0 && browserTool(f.tool) !== void 0;
function openRunBefore(flow, at, turn) {
	let n = 0;
	for (let i = Math.min(at, flow.length) - 1; i >= 0; i--) {
		const f = flow[i];
		if (f === void 0 || f.turn !== turn || !isBrowserItem(f)) break;
		n++;
	}
	return n;
}
// hooks/shared/time.ts
function fmtDuration(ms) {
	if (!Number.isFinite(ms) || ms < 0) return "";
	if (ms < 1e4) {
		const s = ms / 1e3;
		return s < 1 ? `${s.toFixed(1)}s` : `${Math.round(s)}s`;
	}
	const s = Math.round(ms / 1e3);
	if (s < 60) return `${s}s`;
	if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
	return `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
}
function fmtTokens(n) {
	if (!Number.isFinite(n) || n < 0) return "";
	return `${n < 1e3 ? `${Math.round(n)}` : n < 1e6 ? `${trim1(n / 1e3)}k` : `${trim1(n / 1e6)}M`} tokens`;
}
const trim1 = (x) => x.toFixed(1).replace(/\.0$/, "");
function fmtClock(ms) {
	const d = new Date(ms);
	return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
// hooks/transcript/live.ts
const NO_CAPS = {
	skills: [],
	hooks: [],
	mcp: [],
	thoughtMs: 0
};
const NO_TALLY = {
	skills: [],
	hooks: 0,
	agents: 0,
	sources: [],
	browser: 0,
	files: [],
	tests: 0,
	shipped: 0
};
const THOUGHT_MIN_MS = 1e3;
const skillName = (s) => s.split(":").pop() ?? s;
const addTo = (list, x) => list.includes(x) ? [...list] : [...list, x];
const withSkill = (c, s) => ({
	...c,
	skills: addTo(c.skills, skillName(s))
});
const withHook = (c, h) => ({
	...c,
	hooks: addTo(c.hooks, h)
});
const withMcp = (c, server) => ({
	...c,
	mcp: addTo(c.mcp, server)
});
const hasCaps = (c) => c.skills.length > 0 || c.hooks.length > 0 || c.mcp.length > 0 || c.thoughtMs >= THOUGHT_MIN_MS;
const isObject = (v) => typeof v === "object" && v !== null;
function hookOutcome(event, result) {
	if (!isObject(result)) return void 0;
	const r = result;
	if (typeof r["block"] === "string" || r["preventContinuation"] === true) return `${event} blocked`;
	if (typeof r["deny"] === "string" || r["permissionDecision"] === "deny") return `${event} denied`;
	if (r["suppressOriginalPrompt"] === true || r["updatedInput"] !== void 0 || r["updatedToolOutput"] !== void 0 || r["updatedMCPToolOutput"] !== void 0) return `${event} rewrote`;
}
const fit = (parts, width) => partsWidth(parts) <= width ? parts : fitParts(parts, width).filter((p) => p.t.trim().length > 0);
function capsLine(c, width) {
	const thought = c.thoughtMs >= THOUGHT_MIN_MS ? fmtDuration(c.thoughtMs) : "";
	const groups = [
		...c.skills.length > 0 ? [[c.skills.length > 1 ? "skills" : "skill", c.skills.join(", ")]] : [],
		...c.hooks.length > 0 ? [[c.hooks.length > 1 ? "hooks" : "hook", c.hooks.join(", ")]] : [],
		...c.mcp.length > 0 ? [["mcp", c.mcp.join(", ")]] : []
	];
	if (groups.length === 0) return thought.length === 0 ? void 0 : fit([
		{
			t: `thought for ${thought}`,
			color: C.dim
		},
		{
			t: " · ",
			color: C.dim
		},
		{
			t: "ctrl+o to read",
			color: C.muted
		}
	], width);
	const parts = [];
	for (const [kind, names] of [...groups, ...thought.length > 0 ? [["thought", thought]] : []]) {
		if (parts.length > 0) parts.push({
			t: " · ",
			color: C.dim
		});
		parts.push({
			t: kind,
			color: C.muted
		}, {
			t: ` ${names}`,
			color: C.dim
		});
	}
	return fit(parts, width);
}
const isRun = (t) => t.skills.length > 0 || t.agents > 0 || t.sources.length > 0 || t.browser > 0 || t.tests > 0 || t.shipped > 0;
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function tallyText(t) {
	if (!isRun(t)) return "";
	return [
		t.skills.length > 0 ? count(t.skills.length, "skill", "skills") : "",
		t.hooks > 0 ? count(t.hooks, "hook", "hooks") : "",
		t.agents > 0 ? count(t.agents, "agent", "agents") : "",
		t.sources.length > 0 ? count(t.sources.length, "source", "sources") : "",
		t.browser > 0 ? count(t.browser, "browser action", "browser actions") : "",
		t.files.length > 0 ? count(t.files.length, "file changed", "files changed") : ""
	].filter((x) => x.length > 0).join(" · ");
}
function spinnerWord(mode) {
	switch (mode) {
		case "thinking": return "thinking";
		case "responding": return "writing";
		case "tool-input":
		case "tool-use": return "running";
		case "requesting": return "waiting";
		default: return;
	}
}
// hooks/transcript/figure/fence.ts
const OPEN = /^```\s*$/;
const TOP = /^\+-+ \[ (.+?) \] -+\+$/;
const BOTTOM = /^\+-+\+$/;
const ROW = /^\|(.*)\|$/;
const isBareFence = (line) => OPEN.test(line);
const isFigureTop = (line) => line !== void 0 && TOP.test(line.trimEnd());
function parseFigure(body, closed, whole) {
	const lines = (closed || whole ? body : body.slice(0, -1)).map((l) => l.trimEnd());
	const title = TOP.exec(lines[0] ?? "")?.[1]?.trim();
	if (title === void 0 || title.length === 0) return void 0;
	const rows = [];
	let ended = false;
	for (const line of lines.slice(1)) {
		if (ended) {
			if (line.length > 0) return void 0;
			continue;
		}
		if (BOTTOM.test(line)) {
			ended = true;
			continue;
		}
		const m = ROW.exec(line);
		if (m === null) return void 0;
		rows.push((m[1] ?? "").replace(/^ /, "").trimEnd());
	}
	if (closed && !ended) return void 0;
	const first = rows.findIndex((r) => r.length > 0);
	const kept = first < 0 ? [] : rows.slice(first);
	let last = kept.length;
	while (last > 0 && (kept[last - 1] ?? "").length === 0) last--;
	return {
		kind: "figure",
		title,
		rows: kept.slice(0, last),
		closed,
		source: Math.max(0, vw(lines[0] ?? "") - 3)
	};
}
// hooks/transcript/prose.ts
function spanOf(r, base, quiet = false) {
	switch (r.s) {
		case "code": return {
			t: ` ${r.t} `,
			color: quiet ? C.muted : C.textBright,
			bg: C.surface
		};
		case "bold": return {
			t: r.t,
			color: quiet ? base : C.textBright,
			bold: true
		};
		case "italic": return {
			t: r.t,
			color: base,
			italic: true
		};
		case "cite": return {
			t: r.t,
			color: C.link
		};
		case "label": return {
			t: r.t,
			color: C.muted
		};
		default: return {
			t: r.t,
			color: base
		};
	}
}
const TIGHT = /^[,.;:)!?]/;
function drawnText(runs, i) {
	const r = runs[i];
	if (r === void 0) return "";
	if (r.s !== "code") return r.t;
	const after = runs[i + 1];
	return after !== void 0 && after.s !== "code" && TIGHT.test(after.t) ? ` ${r.t}` : ` ${r.t} `;
}
const drawnWidth = (runs) => runs.reduce((n, _, i) => n + vw(drawnText(runs, i)), 0);
function spansOf(runs, base, quiet = false) {
	return runs.map((r, i) => ({
		...spanOf(r, base, quiet),
		t: drawnText(runs, i)
	}));
}
const NOT_SIMPLE_INLINE = /\[|\]|<|>|https?:\/\/|www\.|~~|\\|\$\$/;
const backtickRuns = (s) => [...s.matchAll(/`+/g)].map((m) => [m.index, m.index + m[0].length]);
function nextCode(s, runs, from) {
	let lo = 0;
	let hi = runs.length;
	while (lo < hi) {
		const mid = lo + hi >> 1;
		if ((runs[mid]?.[1] ?? 0) <= from) lo = mid + 1;
		else hi = mid;
	}
	const open = runs[lo];
	const close = runs[lo + 1];
	if (open === void 0 || close === void 0) return void 0;
	const k = Math.min(open[1] - Math.max(open[0], from), close[1] - close[0]);
	return {
		start: open[1] - k,
		end: close[0] + k,
		run: s.slice(open[1] - k, open[1]),
		body: s.slice(open[1], close[0])
	};
}
function splitCode(s) {
	const runs = backtickRuns(s);
	const out = [];
	let last = 0;
	for (let c = nextCode(s, runs, 0); c !== void 0; c = nextCode(s, runs, c.end)) {
		out.push(s.slice(last, c.start), s.slice(c.start, c.end), c.run);
		last = c.end;
	}
	out.push(s.slice(last));
	return out;
}
const withoutCode = (s) => splitCode(s).filter((_, i) => i % 3 === 0).join("");
const EMPHASIS = /\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])/g;
function parseInline(s) {
	if (NOT_SIMPLE_INLINE.test(withoutCode(s))) return;
	const runs = [];
	const ticks = backtickRuns(s);
	const re = new RegExp(EMPHASIS);
	let last = 0;
	let code = nextCode(s, ticks, 0);
	let mark = re.exec(s);
	for (;;) {
		if (code !== void 0 && code.start < last) code = nextCode(s, ticks, last);
		if (mark !== null && mark.index < last) {
			re.lastIndex = last;
			mark = re.exec(s);
		}
		const isCode = code !== void 0 && (mark === null || code.start <= mark.index);
		const start = isCode ? code?.start ?? 0 : mark?.index;
		if (start === void 0) break;
		if (start > last) runs.push({
			t: s.slice(last, start),
			s: "plain"
		});
		if (isCode && code !== void 0) {
			runs.push({
				t: code.body.trim(),
				s: "code"
			});
			last = code.end;
		} else if (mark !== null) {
			if (mark[1] !== void 0 || mark[2] !== void 0) runs.push({
				t: mark[1] ?? mark[2] ?? "",
				s: "bold"
			});
			else runs.push({
				t: mark[3] ?? mark[4] ?? "",
				s: "italic"
			});
			last = mark.index + mark[0].length;
		}
	}
	if (last < s.length) runs.push({
		t: s.slice(last),
		s: "plain"
	});
	if (runs.some((r) => r.s !== "code" && /[`*]|(^|\W)_|_(\W|$)/.test(r.t))) return;
	return runs;
}
function toWords(runs) {
	const words = [];
	let cur = [];
	for (const r of runs) {
		if (r.s === "code") {
			cur.push(r);
			continue;
		}
		for (const piece of r.t.split(/( +)/)) {
			if (piece.length === 0) continue;
			if (/^ +$/.test(piece)) {
				if (cur.length > 0) {
					words.push(cur);
					cur = [];
				}
			} else cur.push({
				t: piece,
				s: r.s
			});
		}
	}
	if (cur.length > 0) words.push(cur);
	return words;
}
const runWidth = (r) => r.s === "code" ? vw(r.t) + 2 : vw(r.t);
const wordWidth = (w) => w.reduce((n, r) => n + runWidth(r), 0);
function breakWord$1(word, width) {
	if (wordWidth(word) <= width) return [word];
	const pieces = [[]];
	let used = 0;
	for (const r of word) {
		const pad = runWidth({
			...r,
			t: ""
		});
		let t = "";
		for (const g of graphemesOf(r.t)) {
			if ((used > 0 || t.length > 0) && used + pad + vw(t + g) > width) {
				if (t.length > 0) pieces[pieces.length - 1]?.push({
					...r,
					t
				});
				pieces.push([]);
				used = 0;
				t = "";
			}
			t += g;
		}
		if (t.length > 0) {
			pieces[pieces.length - 1]?.push({
				...r,
				t
			});
			used += pad + vw(t);
		}
	}
	return pieces.filter((p) => p.length > 0);
}
function greedy(words, width) {
	const lines = [];
	let line = [];
	let used = 0;
	for (const w of words.flatMap((word) => breakWord$1(word, width))) {
		const ww = wordWidth(w);
		if (line.length > 0 && used + 1 + ww > width) {
			lines.push(line);
			line = [];
			used = 0;
		}
		used += (line.length > 0 ? 1 : 0) + ww;
		line.push(w);
	}
	if (line.length > 0) lines.push(line);
	return lines;
}
function wrapWords(words, width) {
	const base = greedy(words, width);
	if (base.length < 2 || (base[base.length - 1]?.length ?? 0) > 1) return base;
	const floor = Math.floor(width * .8);
	for (let w = width - 1; w >= floor; w--) {
		const tryLines = greedy(words, w);
		if (tryLines.length === base.length && (tryLines[tryLines.length - 1]?.length ?? 0) > 1) return tryLines;
	}
	return base;
}
function wrapPlain(text, width) {
	const out = [];
	for (const rawLine of text.replace(/\r\n?/g, "\n").replace(/\t/g, "  ").split("\n")) {
		const indent = /^ */.exec(rawLine)?.[0] ?? "";
		const body = rawLine.slice(indent.length);
		if (body.length === 0) {
			out.push("");
			continue;
		}
		const room = Math.max(1, width - vw(indent));
		let line = "";
		for (const word of body.split(/ +/)) for (const part of hardBreak(word, room)) if (line.length === 0) line = part;
		else if (vw(line) + 1 + vw(part) <= room) line += ` ${part}`;
		else {
			out.push(indent + line);
			line = part;
		}
		out.push(indent + line);
	}
	return out;
}
function hardBreak(word, room) {
	if (vw(word) <= room) return [word];
	const parts = [];
	let cur = "";
	let w = 0;
	for (const ch of graphemesOf(word)) {
		const cw = cellWidth(ch);
		if (w + cw > room) {
			parts.push(cur);
			cur = "";
			w = 0;
		}
		cur += ch;
		w += cw;
	}
	if (cur.length > 0) parts.push(cur);
	return parts;
}
// hooks/transcript/research/cites.ts
const LINK$1 = /\[([^[\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)/g;
const MARK$1 = /[\uE000-\uE0FF]/;
const REPO_REF = /(?<![\w.-])([\w.-]+\/[\w.-]+#\d+)\s*\((https?:\/\/[^\s()]+)\)/g;
const PAREN_URL = /(?<!\s)\s*\((https?:\/\/[^\s()]+)\)/g;
const AUTOLINK = /<(https?:\/\/[^\s<>]+)>/g;
const BARE_URL = /https?:\/\/[^\s<>()[\]`]+/g;
function trailEnd(raw) {
	let end = raw.length;
	while (end > 0 && ".,;:!?'\"".includes(raw[end - 1] ?? "")) end--;
	return end;
}
const numberOf = (numbering, url) => {
	const had = numbering.get(url);
	if (had !== void 0) return had;
	const n = numbering.size + 1;
	numbering.set(url, n);
	return n;
};
function parseCited(text, numbering) {
	if (/!\[/.test(withoutCode(text))) return void 0;
	if (MARK$1.test(text)) return void 0;
	const links = [];
	const mark = (title, url) => {
		links.push({
			title: title.replace(/[*_`]/g, "").trim(),
			url
		});
		return String.fromCharCode(57344 + links.length - 1);
	};
	const marked = splitCode(text).map((piece, i) => {
		if (i % 3 === 2) return "";
		if (i % 3 === 1) return piece;
		return piece.replace(LINK$1, (_, label, url) => `${label}${mark(label, url)}`).replace(REPO_REF, (_, ref, url) => `${ref}${mark(ref, url)}`).replace(PAREN_URL, (_, url) => mark(sourceLabel(url), url)).replace(AUTOLINK, (_, url) => `${sourceLabel(url)}${mark(sourceLabel(url), url)}`).replace(BARE_URL, (raw) => {
			const url = raw.slice(0, trailEnd(raw));
			return `${sourceLabel(url)}${mark(sourceLabel(url), url)}${raw.slice(url.length)}`;
		});
	}).join("");
	if (links.length === 0 || links.length > 255) return void 0;
	const runs = parseInline(marked);
	if (runs === void 0 || runs.some((r) => r.s === "code" && MARK$1.test(r.t))) return void 0;
	const pieces = [];
	for (const r of runs) for (const piece of r.t.split(/([\uE000-\uE0FF])/)) {
		if (piece.length === 0) continue;
		if (MARK$1.test(piece)) {
			const link = links[piece.charCodeAt(0) - 57344];
			if (link === void 0) return void 0;
			pieces.push({ link });
		} else pieces.push({
			t: piece,
			s: r.s
		});
	}
	const out = [];
	const cites = [];
	for (const p of pieces) {
		if (!("link" in p)) {
			out.push(p);
			continue;
		}
		const n = numberOf(numbering, p.link.url);
		out.push({
			t: sup(n),
			s: "cite"
		});
		if (!cites.some((c) => c.n === n)) cites.push({
			n,
			url: p.link.url,
			title: p.link.title
		});
	}
	return {
		runs: out,
		cites
	};
}
const isCited = (text) => parseCited(text, new Map()) !== void 0;
function cutOpenLink(s) {
	const at = s.lastIndexOf("[");
	if (at < 0) return s;
	const rest = s.slice(at);
	if (!/^\[[^\]]*$|^\[[^\]]*\]$|^\[[^\]]*\]\([^)]*$/.test(rest)) return s;
	return s.slice(0, at).replace(/\s*\($/, "").trimEnd();
}
// hooks/transcript/research/sourcelist.ts
const SOURCES_LABEL = /^\s{0,3}(?:#{1,6}\s+)?(?:\*\*|__)?sources?:?(?:\*\*|__)?:?\s*$/i;
const SOURCE_ITEM = /^\s{0,3}(?:[-*+]|\d+[.)])\s+\[([^[\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)\s*(?:[-–—:·]\s*.*)?$/;
const isSourcesLabel = (line) => SOURCES_LABEL.test(line);
function sourceItems(lines, labelled) {
	const body = lines.length > 0 && isSourcesLabel(lines[0] ?? "") ? lines.slice(1) : labelled ? lines : void 0;
	if (body === void 0 || body.length === 0) return void 0;
	const items = [];
	for (const l of body) {
		const m = SOURCE_ITEM.exec(l);
		if (m === null) return void 0;
		items.push({
			title: (m[1] ?? "").replace(/[*_`]/g, "").trim(),
			url: m[2] ?? ""
		});
	}
	return items;
}
function pendingSourceItems(lines, labelled) {
	const body = lines.length > 0 && isSourcesLabel(lines[0] ?? "") ? lines.slice(1) : labelled ? lines : void 0;
	if (body === void 0) return void 0;
	const last = body[body.length - 1];
	const whole = last !== void 0 && SOURCE_ITEM.test(last) ? body : body.slice(0, -1);
	if (whole.length < body.length && !/^\s{0,3}(?:[-*+]|\d+[.)])(\s|$)/.test(last ?? "")) return void 0;
	return whole.length === 0 ? [] : sourceItems(whole, true);
}
const isSourcesLabelPrefix = (line) => /^\s{0,3}(?:#{1,6}\s+)?(?:\*\*|__)?s(?:o(?:u(?:r(?:c(?:e(?:s)?)?)?)?)?)?:?(?:\*\*|__)?:?\s*$/i.test(line);
// hooks/transcript/table/parse.ts
const SEP_CELL = /^\s*:?-+:?\s*$/;
const NUMBER = /^[−+-]?[$€£¥]?\d[\d,]*(\.\d+)?\s*(%|[a-zA-Zµ]{1,3})?$/;
const MARK = /^(✓|✗|—|-|–|yes|no)?$/i;
const DATE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$|^\d{1,2}:\d{2}(\s?[AP]M)?$/i;
const PATH = /^[~.]?[\w.@~-]*[\\/][^\s]*$|^[\w.-]+\.[a-z0-9]{1,5}$/i;
const plain = (c) => c.runs.map((r) => r.t).join("").trim();
const words = (s) => s.length === 0 ? 0 : s.split(/\s+/).length;
const isSeparator = (line) => line.includes("|") && splitRow(line).every((c) => SEP_CELL.test(c));
function splitRow(line) {
	let s = line.trim();
	if (s.startsWith("|")) s = s.slice(1);
	if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
	return s.split(/(?<!\\)\|/).map((c) => c.trim());
}
const BARE_CELL = /^<?(https?:\/\/[^\s<>]+?)>?$/;
const LINK_CELL = /^\[([^[\]\n]+)\]\((https?:\/\/[^\s()]+)\)$/;
function urlCell(text) {
	const link = LINK_CELL.exec(text);
	if (link !== null) return [{
		t: sourceLabel(link[2] ?? ""),
		s: "label"
	}];
	const bare = BARE_CELL.exec(text);
	return bare === null ? void 0 : [{
		t: sourceLabel(bare[1] ?? ""),
		s: "label"
	}];
}
const isPathCell = (c) => c.runs.length === 1 && PATH.test(c.runs[0]?.t ?? "");
function parseTable(lines) {
	const [head, sep, ...body] = lines;
	if (head === void 0 || sep === void 0 || !isSeparator(sep)) return;
	const header = splitRow(head);
	const seps = splitRow(sep);
	if (header.length === 0 || seps.length !== header.length) return;
	const rows = [];
	const local = new Map();
	const links = [];
	for (const line of body) {
		const raw = splitRow(line);
		if (raw.length > header.length) return;
		const row = [];
		for (let i = 0; i < header.length; i++) {
			const text = (raw[i] ?? "").replace(/\\\|/g, "|");
			if (text.length === 0) {
				row.push({
					runs: [{
						t: "—",
						s: "plain"
					}],
					empty: true
				});
				continue;
			}
			const runs = urlCell(text) ?? parseInline(text) ?? citedCell(text, local, links);
			if (runs === void 0) return;
			row.push({
				runs,
				empty: false
			});
		}
		rows.push(row);
	}
	const headerText = [];
	for (const h of header) {
		const runs = parseInline(h.replace(/\\\|/g, "|"));
		if (runs === void 0) return;
		headerText.push(runs.map((r) => r.t).join(""));
	}
	const columns = header.map((_, i) => rows.map((r) => r[i]).filter((c) => c !== void 0 && !c.empty));
	const align = seps.map((s, i) => {
		const t = s.trim();
		const cells = columns[i] ?? [];
		if (t.startsWith(":") && t.endsWith(":")) return "center";
		if (t.endsWith(":")) return "right";
		if (cells.length > 0 && cells.every((c) => NUMBER.test(plain(c)))) return "right";
		if (cells.length > 0 && cells.every((c) => MARK.test(plain(c)))) return "center";
		return "left";
	});
	return {
		header: headerText,
		rows,
		align,
		kind: columns.map((cells, i) => {
			if (align[i] !== "left" || cells.length === 0) return "fixed";
			if (cells.every((c) => DATE.test(plain(c)) || isPathCell(c))) return "fixed";
			const spaced = cells.filter((c) => plain(c).includes(" "));
			return cells.some((c) => words(plain(c)) >= 4) || spaced.some((c) => vw(plain(c)) > 24) ? "prose" : "fixed";
		}),
		nameFirst: align[0] === "left",
		...links.length > 0 ? { links } : {}
	};
}
function citedCell(text, local, links) {
	const c = parseCited(text, local);
	if (c === void 0) return void 0;
	for (const x of c.cites) if (links[x.n - 1] === void 0) links[x.n - 1] = {
		url: x.url,
		title: x.title
	};
	return c.runs;
}
function numberTable(t, numbering) {
	const links = t.links ?? [];
	if (links.length === 0) return {
		table: t,
		cites: []
	};
	const toGlobal = links.map((l) => {
		const had = numbering.get(l.url);
		if (had !== void 0) return had;
		const n = numbering.size + 1;
		numbering.set(l.url, n);
		return n;
	});
	const SUPS = new Map(links.map((_, i) => [sup(i + 1), sup(toGlobal[i] ?? i + 1)]));
	const rows = t.rows.map((r) => r.map((c) => c.runs.some((x) => x.s === "cite") ? {
		...c,
		runs: c.runs.map((x) => x.s === "cite" ? {
			...x,
			t: SUPS.get(x.t) ?? x.t
		} : x)
	} : c));
	const cites = links.map((l, i) => ({
		n: toGlobal[i] ?? i + 1,
		url: l.url,
		title: l.title
	}));
	return {
		table: {
			...t,
			rows
		},
		cites
	};
}
// hooks/transcript/blocks/heading.ts
const HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;
const headingText = (raw) => {
	const t = raw.trimEnd();
	let end = t.length;
	while (end > 0 && t[end - 1] === "#") end--;
	return end === 0 || t[end - 1] === " " || t[end - 1] === "	" ? t.slice(0, end).trimEnd() : t;
};
// hooks/transcript/blocks/lists.ts
const ITEM = /^( *)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const NOT_LIST = /^\s*(```|~~~|\||>)|<\/?[a-z][^>]*>|\t/i;
const TITLE_MAX = 60;
const PLAIN_TITLE_MAX = 40;
const inlineOk = (t) => t.length === 0 || parseInline(t) !== void 0 || isCited(t);
function titleOf(line) {
	const t = line.trim();
	const head = HEADING.exec(t)?.[1];
	const headText = head === void 0 ? void 0 : headingText(head);
	const bold = /^(?:\*\*|__)([^*_]+?)(?:\*\*|__):?$/.exec(t)?.[1];
	const plain = /[.!?]$/.test(t) || t.length > PLAIN_TITLE_MAX ? void 0 : t;
	const raw = (headText ?? bold ?? plain)?.replace(/:$/, "").trim();
	if (raw === void 0 || raw.length === 0 || raw.length > TITLE_MAX) return void 0;
	const runs = parseInline(raw);
	return runs === void 0 || runs.some((r) => r.s === "code") ? void 0 : runs.map((r) => r.t).join("");
}
function parseList$1(lines, atEnd) {
	if (lines.length === 0 || lines.some((l) => NOT_LIST.test(l))) return void 0;
	const first = lines[0] ?? "";
	const hasTitle = !ITEM.test(first);
	const title = hasTitle ? titleOf(first) : void 0;
	if (hasTitle && (title === void 0 || lines.length < 2 || !ITEM.test(lines[1] ?? ""))) return void 0;
	const items = [];
	const indents = [];
	for (const line of lines.slice(hasTitle ? 1 : 0)) {
		const m = ITEM.exec(line);
		if (m === null) {
			const last = items[items.length - 1];
			if (last === void 0) return void 0;
			last.text = `${last.text} ${line.trim()}`.trim();
			continue;
		}
		const indent = (m[1] ?? "").length;
		while (indents.length > 1 && indent < (indents[indents.length - 1] ?? 0)) indents.pop();
		if (indents.length === 0 || indent >= (indents[indents.length - 1] ?? 0) + 2) indents.push(indent);
		const mark = m[2] ?? "-";
		items.push({
			depth: indents.length - 1,
			marker: /\d/.test(mark) ? `${mark.slice(0, -1)}.` : "·",
			text: (m[3] ?? "").trim()
		});
	}
	if (items.length === 0) return void 0;
	for (const [i, it] of items.entries()) {
		if (inlineOk(it.text)) continue;
		if (atEnd && i === items.length - 1) it.loose = true;
		else return void 0;
	}
	return {
		...title !== void 0 ? { title } : {},
		items
	};
}
// hooks/transcript/blocks/split.ts
const FENCE$1 = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
function fenceAfter(open, line) {
	const m = FENCE$1.exec(line);
	const run = m?.[1] ?? "";
	if (m === null) return open;
	if (open === void 0) return run.startsWith("`") && (m[2] ?? "").includes("`") ? void 0 : {
		ch: run.charAt(0),
		n: run.length
	};
	return run.charAt(0) === open.ch && run.length >= open.n && (m[2] ?? "").trim().length === 0 ? void 0 : open;
}
const NOT_SIMPLE = /^\s{0,3}([-*+]\s|\d+[.)]\s|>|\||<|(-{3,}|\*{3,}|_{3,})\s*$)|^\s{4,}|\t/;
function splitBlocks(text, isPartial = false) {
	const whole = /\n[ \t]*$/.test(text.replace(/\r\n?/g, "\n"));
	const raw = [];
	let cur = [];
	let fence;
	for (const line of text.replace(/\r\n?/g, "\n").trimEnd().split("\n")) {
		fence = fenceAfter(fence, line);
		if (fence === void 0 && line.trim().length === 0) {
			if (cur.length > 0) {
				raw.push(cur);
				cur = [];
			}
			continue;
		}
		cur.push(line);
	}
	if (cur.length > 0) raw.push(cur);
	const out = [];
	raw.forEach((lines, i) => classify(lines, out, i === raw.length - 1, whole, isPartial));
	return out;
}
function classify(lines, out, atEnd, whole = true, isPartial = false) {
	if (lines.length === 0) return;
	{
		const at = lines.findIndex((l, i) => isBareFence(l) && isFigureTop(lines[i + 1]));
		if (at >= 0) {
			const close = lines.findIndex((l, i) => i > at && isBareFence(l));
			const fence = close < 0 ? lines.slice(at) : lines.slice(at, close + 1);
			const rest = close < 0 ? [] : lines.slice(close + 1);
			const fig = parseFigure(fence.slice(1, close < 0 ? void 0 : -1), close >= 0, !(atEnd && close < 0) || whole);
			classify(lines.slice(0, at), out, false);
			if (fig !== void 0) out.push(fig);
			else {
				const last = out[out.length - 1];
				const md = fence.join("\n");
				if (last?.kind === "markdown") last.text += `\n\n${md}`;
				else out.push({
					kind: "markdown",
					text: md
				});
			}
			classify(rest, out, atEnd, whole, isPartial);
			return;
		}
	}
	if (isPartial && atEnd && lines.length <= 2 && /^\s*\|/.test(lines[0] ?? "")) {
		const sep = lines[1];
		const columns = splitRow(lines[0] ?? "").length;
		if (sep === void 0 || /^\s*\|?[\s:|-]*$/.test(sep) && (!isSeparator(sep) || splitRow(sep).length < columns || !sep.trimEnd().endsWith("|"))) return;
	}
	{
		let fence;
		const inFence = lines.map((l) => {
			const was = fence;
			fence = fenceAfter(fence, l);
			return was !== void 0 || FENCE$1.test(l);
		});
		const start = lines.findIndex((l, i) => !inFence[i] && !inFence[i + 1] && l.includes("|") && isSeparator(lines[i + 1] ?? ""));
		if (start >= 0) {
			let end = start + 2;
			while (end < lines.length && !inFence[end] && (lines[end] ?? "").includes("|")) end++;
			classify(lines.slice(0, start), out, false);
			const tableLines = lines.slice(start, end);
			const lastLine = tableLines[tableLines.length - 1] ?? "";
			const partial = atEnd && end === lines.length && tableLines.length > 2 && !lastLine.trimEnd().endsWith("|");
			let table = parseTable(tableLines);
			let settled;
			if (partial) {
				const done = tableLines.slice(0, -1);
				settled = parseTable(done);
				if (isPartial && table === void 0 && settled !== void 0) table = parseTable([...done, cutOpenLink(lastLine)]) ?? parseTable([...done, cutOpenLink(lastLine).replace(/[*_`]/g, "")]) ?? settled;
			}
			out.push(table ? {
				kind: "table",
				table,
				partial,
				...settled !== void 0 ? { settled } : {}
			} : {
				kind: "wide",
				text: tableLines.join("\n")
			});
			classify(lines.slice(end), out, atEnd, true, isPartial);
			return;
		}
	}
	const head = lines.length === 1 ? HEADING.exec(lines[0] ?? "") : null;
	if (head) {
		const runs = parseInline(headingText(head[1] ?? ""));
		if (runs !== void 0) {
			out.push({
				kind: "heading",
				text: runs.map((r) => r.t).join("")
			});
			return;
		}
	}
	if (isPartial && atEnd && lines.length === 1 && isSourcesLabelPrefix(lines[0] ?? "")) return;
	if (isPartial && atEnd && lines.length > 1 && isSourcesLabel(lines[0] ?? "")) {
		const pending = sourceItems(lines, false) ?? pendingSourceItems(lines, false);
		if (pending !== void 0) {
			out.push({
				kind: "sources",
				items: pending
			});
			return;
		}
	}
	const simple = lines.every((l) => !NOT_SIMPLE.test(l) && !FENCE$1.test(l) && !HEADING.test(l));
	if (isPartial && atEnd && simple) {
		const tail = lines[lines.length - 1] ?? "";
		const cut = cutOpenLink(tail);
		if (cut !== tail) {
			classify([...lines.slice(0, -1), ...cut.length > 0 ? [cut] : []], out, atEnd, whole, isPartial);
			return;
		}
	}
	const runs = simple ? parseInline(lines.map((l) => l.trim()).join(" ")) : void 0;
	if (runs !== void 0 && runs.length > 0) {
		out.push({
			kind: "para",
			runs
		});
		return;
	}
	const joined = lines.map((l) => l.trim()).join(" ");
	if (simple && isCited(joined)) {
		out.push({
			kind: "cited",
			text: joined
		});
		return;
	}
	const prev = out[out.length - 1];
	const labelAbove = prev?.kind === "heading" && isSourcesLabel(prev.text) || prev?.kind === "para" && isSourcesLabel(prev.runs.map((r) => r.t).join(""));
	const items = sourceItems(lines, labelAbove) ?? (isPartial && atEnd ? pendingSourceItems(lines, labelAbove) : void 0);
	if (items !== void 0) {
		if (labelAbove) out.pop();
		out.push({
			kind: "sources",
			items
		});
		return;
	}
	const list = parseList$1(lines, atEnd);
	if (list !== void 0) {
		out.push({
			kind: "list",
			...list
		});
		return;
	}
	const last = out[out.length - 1];
	const md = lines.join("\n");
	if (last?.kind === "markdown") last.text += `\n\n${md}`;
	else out.push({
		kind: "markdown",
		text: md
	});
}
// hooks/transcript/citations.ts
const turnCites = (list, turn, before = list.length) => {
	const out = [];
	for (const f of list.slice(0, before)) {
		if (f.turn !== turn || f.kind !== "text") continue;
		for (const c of f.cites ?? []) {
			const at = out.findIndex((x) => x.url === c.url);
			const had = out[at];
			if (had === void 0) out.push({ ...c });
			else out[at] = {
				...had,
				...c.listed === true ? {
					title: c.title,
					listed: true
				} : {},
				...c.marked === true ? { marked: true } : {}
			};
		}
	}
	return out;
};
function citationsOf(blocks, earlier = []) {
	const numbering = new Map();
	const byNumber = new Map();
	const touched = new Set();
	const note = (c, how, mine = true) => {
		const had = byNumber.get(c.n);
		const listed = how.listed === true || had?.listed === true;
		const marked = how.marked === true || had?.marked === true;
		const title = had === void 0 || how.listed === true && had.listed !== true ? c.title : had.title;
		if (mine) touched.add(c.n);
		byNumber.set(c.n, {
			n: c.n,
			url: c.url,
			title,
			...listed ? { listed } : {},
			...marked ? { marked } : {}
		});
	};
	const listedOnly = new Map();
	for (const c of earlier) {
		if (c.marked !== true) {
			listedOnly.set(c.url, c);
			continue;
		}
		if (!numbering.has(c.url)) numbering.set(c.url, numbering.size + 1);
		note({
			n: numbering.get(c.url) ?? 0,
			url: c.url,
			title: c.title
		}, c, false);
	}
	const earlierNumbers = numbering.size;
	const cited = new Map();
	const lists = new Map();
	const tables = new Map();
	for (const b of blocks) if (b.kind === "cited") {
		const c = parseCited(b.text, numbering);
		if (c !== void 0) cited.set(b, {
			...c,
			byTitle: false
		});
		for (const x of c?.cites ?? []) note(x, { marked: true });
	} else if (b.kind === "table") {
		const whole = numberTable(b.table, numbering);
		const settled = b.settled === void 0 ? void 0 : numberTable(b.settled, new Map(numbering)).table;
		if (whole.cites.length > 0) {
			tables.set(b, {
				block: {
					...b,
					table: whole.table,
					...settled !== void 0 ? { settled } : {}
				},
				cites: whole.cites
			});
			for (const x of whole.cites) note(x, { marked: true });
		}
	} else if (b.kind === "list") {
		const cites = [];
		const items = b.items.map((it) => {
			if (it.loose === true) return {
				...it,
				runs: [{
					t: it.text.replace(/[*_`[\]<>]/g, ""),
					s: "plain"
				}],
				cites: []
			};
			const c = parseCited(it.text, numbering);
			for (const x of c?.cites ?? []) {
				if (!cites.some((y) => y.n === x.n)) cites.push(x);
				note(x, { marked: true });
			}
			return {
				...it,
				runs: c?.runs ?? parseInline(it.text) ?? [{
					t: it.text,
					s: "plain"
				}],
				cites: c?.cites ?? []
			};
		});
		lists.set(b, {
			title: b.title,
			items,
			cites
		});
	}
	const ownListed = [];
	for (const b of blocks) {
		if (b.kind !== "sources") continue;
		const cites = [];
		const unmarked = [];
		for (const it of b.items) {
			const n = numbering.get(it.url);
			if (n === void 0) {
				const entry = {
					url: it.url,
					title: it.title,
					listed: true
				};
				if (!listedOnly.has(it.url)) listedOnly.set(it.url, entry);
				if (!ownListed.some((x) => x.url === it.url)) ownListed.push(entry);
				if (!unmarked.some((x) => x.url === it.url)) unmarked.push(entry);
			} else if (!cites.some((c) => c.n === n)) {
				cites.push({
					n,
					url: it.url,
					title: it.title
				});
				note({
					n,
					url: it.url,
					title: it.title
				}, { listed: true });
			}
		}
		cited.set(b, {
			cites,
			byTitle: true,
			unmarked
		});
	}
	for (const url of numbering.keys()) listedOnly.delete(url);
	const sorted = [...byNumber.values()].toSorted((a, b) => a.n - b.n);
	const sources = sorted.map(({ n, url, title }) => ({
		n,
		url,
		title
	}));
	return {
		cited,
		lists,
		tables,
		sources,
		own: [...sorted.filter((c) => touched.has(c.n)).map(({ n: _, ...c }) => c), ...ownListed.filter((c) => listedOnly.has(c.url))],
		all: [...sorted.map(({ n: _, ...c }) => c), ...listedOnly.values()],
		mine: sources.filter((c) => touched.has(c.n) && c.n > earlierNumbers),
		mineListed: ownListed.filter((c) => listedOnly.has(c.url) && !earlier.some((x) => x.url === c.url)),
		listsHere: ownListed.length > 0
	};
}
const MEMO_MAX = 2e3;
const MEMO_CHARS = 1e6;
const blockMemo = new Map();
const citeMemo = new Map();
function blocksOf(text) {
	const blocks = blockMemo.get(text) ?? splitBlocks(text);
	rememberText(blockMemo, text, blocks, MEMO_CHARS);
	return blocks;
}
function citationsFor(request, blocks, earlier) {
	const key = `${request}␟${JSON.stringify(earlier)}`;
	const had = citeMemo.get(key);
	const out = had !== void 0 && had.blocks === blocks ? had.out : citationsOf(blocks, earlier);
	remember(citeMemo, key, {
		blocks,
		out
	}, MEMO_MAX);
	return out;
}
// hooks/transcript/rows/inline.ts
function inline(text, color) {
	const out = [];
	const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[(\d+)\]|\[([^\]]+)\]\([^)]+\)/g;
	let at = 0;
	for (const m of text.matchAll(re)) {
		if (m.index > at) out.push({
			t: text.slice(at, m.index),
			color
		});
		if (m[1] !== void 0) out.push({
			t: m[1],
			color: TOKEN.textBright
		});
		else if (m[2] !== void 0) out.push(...inline(m[2], color).map((p) => ({
			...p,
			bold: true
		})));
		else if (m[3] !== void 0) out.push({
			t: `[${m[3]}]`,
			color: TOKEN.machine
		});
		else out.push(...inline(m[4] ?? "", color));
		at = m.index + m[0].length;
	}
	if (at < text.length) out.push({
		t: text.slice(at),
		color
	});
	return out;
}
// hooks/transcript/rows/tables.ts
const cellsOf = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
const NUMERIC = /^[−+-]?[$€£¥]?\d[\d.,]*\s*(%|[a-zA-Zµ]{1,3})?$/;
const GAP$1 = 3;
function cellParts(text) {
	const m = new RegExp(`^([${GLYPH.ok}${GLYPH.fail}\\u2717])\\s+(.*)$`, "u").exec(text);
	if (m === null) return inline(text, TOKEN.text);
	const isOk = m[1] === GLYPH.ok;
	return [{
		t: `${isOk ? GLYPH.ok : GLYPH.fail} `,
		color: isOk ? TOKEN.ok : TOKEN.err
	}, ...inline(m[2] ?? "", TOKEN.text)];
}
const shownWidth = (parts) => parts.reduce((n, p) => n + widthOf(p.t), 0);
const zebra = (i) => i % 2 === 0 ? TOKEN.code : TINT.zebra;
function cutTo(parts, cells) {
	if (shownWidth(parts) <= cells) return [...parts];
	const out = [];
	let used = 0;
	for (const p of parts) {
		let t = "";
		for (const ch of Array.from(p.t)) {
			if (used + widthOf(t + ch) > cells - 1) break;
			t += ch;
		}
		out.push({
			...p,
			t
		});
		used += widthOf(t);
		if (t.length < p.t.length) break;
	}
	const last = out.at(-1);
	return last === void 0 ? [] : [...out.slice(0, -1), {
		...last,
		t: `${last.t}${GLYPH.ellipsis}`
	}];
}
function tableCard(lines, width) {
	const header = cellsOf(lines[0] ?? "");
	const rows = lines.slice(2).map(cellsOf);
	const inner = width - 4;
	const cols = header.length;
	const headParts = header.map((h) => inline(h, TOKEN.muted).map((p) => ({
		...p,
		bold: true
	})));
	const bodyParts = rows.map((r) => header.map((_, c) => cellParts(r[c] ?? "")));
	const widths = header.map((_, c) => Math.max(shownWidth(headParts[c] ?? []), ...bodyParts.map((r) => shownWidth(r[c] ?? []))));
	const numeric = header.map((_, c) => rows.length > 0 && rows.every((r) => NUMERIC.test(r[c] ?? "")));
	const boxes = widths.map((w, c) => c === 0 && numeric[c] !== true && cols > 1 ? Math.max(w, Math.ceil(inner / 3) - GAP$1) : w);
	const floor = cols > 1 ? Math.min(widths[cols - 1] ?? 0, Math.ceil(inner / 3)) : inner;
	const spent = (k = cols) => boxes.slice(0, k - 1).reduce((n, b) => n + b + GAP$1, 0);
	while (inner - spent() < floor) {
		const widest = boxes.slice(0, -1).reduce((w, b, c) => b > (boxes[w] ?? 0) ? c : w, 0);
		if ((boxes[widest] ?? 0) <= 3) break;
		boxes[widest] = (boxes[widest] ?? 0) - 1;
	}
	let shown = cols;
	while (shown > 1 && inner - spent(shown) < Math.max(1, Math.min(3, widths[shown - 1] ?? 0))) shown--;
	const rest = Math.max(1, inner - spent(shown));
	const lay = (cells, color) => cells.slice(0, shown).flatMap((parts, c) => {
		const box = c === shown - 1 ? rest : boxes[c] ?? 0;
		const cut = cutTo(parts, box);
		const fill = {
			t: " ".repeat(Math.max(0, box - shownWidth(cut))),
			color
		};
		const gap = c < shown - 1 ? [{
			t: " ".repeat(GAP$1),
			color
		}] : [];
		return numeric[c] === true ? [
			fill,
			...cut,
			...gap
		] : [
			...cut,
			fill,
			...gap
		];
	});
	const head = cardRow(lay(headParts, TOKEN.muted), TOKEN.codeHead, width);
	const body = bodyParts.map((r, i) => cardRow(lay(r, TOKEN.text), zebra(i), width));
	const hidden = cols - shown;
	return [
		head,
		...body,
		bottomEdge(zebra(Math.max(0, rows.length - 1)), width),
		...hidden > 0 ? [spineRow(NO_LABEL, SPINE, [{
			t: `${count$1(hidden, "column")} hidden`,
			color: TOKEN.dim
		}])] : []
	];
}
function noteCard(text, width) {
	return [
		topEdge(TOKEN.code, width),
		cardRow([
			{
				t: `${GLYPH.note} NOTE`,
				color: TOKEN.machine,
				bold: true
			},
			{
				t: "   ",
				color: TOKEN.dim
			},
			...inline(text, TOKEN.text)
		], TOKEN.code, width),
		bottomEdge(TOKEN.code, width)
	];
}
// hooks/transcript/rows/markdown.ts
function breakWord(word, room) {
	if (widthOf(word.t.trimEnd()) <= room) return [word];
	const out = [];
	let t = "";
	for (const g of graphemesOf(word.t)) {
		if (t.length > 0 && g !== " " && widthOf(t + g) > room) {
			out.push({
				...word,
				t
			});
			t = "";
		}
		t += g;
	}
	return t.length > 0 ? [...out, {
		...word,
		t
	}] : out;
}
function wrapParts(parts, width) {
	const words = parts.flatMap((p) => p.t.split(/(?<= )/).flatMap((t) => breakWord({
		...p,
		t
	}, Math.max(1, width))));
	const rows = [[]];
	let used = 0;
	for (const w of words) {
		const bare = w.t.trimEnd();
		if (used > 0 && used + widthOf(bare) > width) {
			const row = rows.at(-1) ?? [];
			const last = row.at(-1);
			if (last !== void 0) row[row.length - 1] = {
				...last,
				t: last.t.trimEnd()
			};
			rows.push([]);
			used = 0;
		}
		rows.at(-1)?.push(w);
		used += widthOf(w.t);
	}
	return rows.map((r) => r.filter((p) => p.t.length > 0));
}
const onSpine = (parts) => spineRow(NO_LABEL, SPINE, parts);
function paragraph(text, width, hasLead, indent = 0) {
	const lead = hasLead ? /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? "" : "";
	return splitParts([...inline(lead, TOKEN.textBright), ...inline(text.slice(lead.length), TOKEN.text)]).flatMap((line) => wrapParts(line, width - indent).map((r) => [...indent > 0 ? [{
		t: " ".repeat(indent),
		color: TOKEN.dim
	}] : [], ...r]));
}
function splitParts(parts) {
	const lines = [[]];
	for (const p of parts) p.t.split("\n").forEach((t, i) => {
		if (i > 0) lines.push([]);
		if (t.length > 0) lines.at(-1)?.push({
			...p,
			t: i > 0 ? t.trimStart() : t
		});
	});
	return lines;
}
const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)\s*(.*)$/;
const HEADING_LINE = /^(#{1,6})\s+(.*)$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const TASK = /^\[([ xX])\]\s+/;
const QUOTE = /^>\s?(.*)$/;
const NOTE = /^(?:\*\*)?Note(?::(?:\*\*)?|\*\*:)\s+(.*)$/i;
function answerRows(text, ctx) {
	const key = `${ctx.width}|${ctx.blockWidth ?? ""}|${ctx.hasLead}|${text}`;
	const had = laidOut$1.get(key);
	if (had !== void 0) return had;
	const rows = layOut(text, ctx);
	rememberText(laidOut$1, key, rows, LAID_OUT_CHARS$1);
	return rows;
}
const LAID_OUT_CHARS$1 = 1e6;
const laidOut$1 = new Map();
function layOut(text, ctx) {
	const lines = text.replace(/\r\n?/g, "\n").trimEnd().split("\n");
	const out = [];
	let hasLead = ctx.hasLead;
	let i = 0;
	const blank = () => {
		if (out.length > 0 && !isBlank(out.at(-1))) out.push(spineOnly());
	};
	while (i < lines.length) {
		const line = lines[i] ?? "";
		if (line.trim().length === 0) {
			blank();
			i++;
			continue;
		}
		const fence = FENCE.exec(line);
		if (fence !== null) {
			const close = lines.findIndex((l, k) => k > i && l.trim().startsWith(fence[1] ?? "```"));
			const body = lines.slice(i + 1, close < 0 ? lines.length : close);
			const lang = fence[2] ?? "";
			const info = fence[3] ?? "";
			const wide = ctx.blockWidth ?? ctx.width;
			out.push(...lang === "diff" || isUnifiedDiff(body) ? diffCard(body, info, wide) : codeCard(body, lang, info, wide));
			i = close < 0 ? lines.length : close + 1;
			continue;
		}
		if (line.includes("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
			const end = lines.findIndex((l, k) => k > i && !l.includes("|"));
			const table = lines.slice(i, end < 0 ? lines.length : end);
			out.push(...tableCard(table, ctx.blockWidth ?? ctx.width));
			i = end < 0 ? lines.length : end;
			continue;
		}
		const heading = HEADING_LINE.exec(line);
		if (heading !== null) {
			out.push(onSpine([{
				t: `${heading[1] ?? ""} `,
				color: TOKEN.dim
			}, ...inline(heading[2] ?? "", TOKEN.textBright).map((p) => ({
				...p,
				bold: true
			}))]));
			hasLead = false;
			i++;
			continue;
		}
		const note = NOTE.exec(line);
		if (note !== null) {
			const said = [note[1] ?? ""];
			for (i++; i < lines.length && (lines[i] ?? "").trim().length > 0 && !startsBlock(lines[i] ?? "", lines[i + 1]); i++) said.push((lines[i] ?? "").trim());
			out.push(...noteCard(said.join(" "), ctx.width));
			continue;
		}
		const bullet = BULLET.exec(line) ?? NUMBERED.exec(line);
		if (bullet !== null) {
			const isNumbered = NUMBERED.test(line);
			const depth = Math.floor((bullet[1] ?? "").length / 2);
			const item = (isNumbered ? bullet[3] : bullet[2]) ?? "";
			const mark = isNumbered ? {
				t: bullet[2] ?? "",
				color: TOKEN.machine
			} : {
				t: GLYPH.bullet,
				color: TOKEN.machine
			};
			const task = TASK.exec(item);
			const body = task === null ? inline(item, TOKEN.text) : [taskMark(task[1] ?? " "), ...inline(item.slice(task[0].length), TOKEN.text)];
			const indent = depth * 5;
			const lead = widthOf(mark.t) + 2;
			wrapParts(body, ctx.width - indent - lead).forEach((r, k) => out.push(onSpine([
				{
					t: " ".repeat(indent),
					color: TOKEN.dim
				},
				k === 0 ? mark : {
					t: " ".repeat(widthOf(mark.t)),
					color: TOKEN.dim
				},
				{
					t: "  ",
					color: TOKEN.dim
				},
				...r
			])));
			hasLead = false;
			i++;
			continue;
		}
		if (QUOTE.exec(line) !== null) {
			while (i < lines.length && QUOTE.test(lines[i] ?? "")) {
				const said = QUOTE.exec(lines[i] ?? "")?.[1] ?? "";
				for (const r of wrapParts(inline(said, TOKEN.text), ctx.width - 2)) out.push(onSpine([{
					t: `${GLYPH.quote} `,
					color: TOKEN.machine
				}, ...r]));
				i++;
			}
			continue;
		}
		const start = i;
		while (i < lines.length && (lines[i] ?? "").trim().length > 0 && (i === start || !startsBlock(lines[i] ?? "", lines[i + 1]))) i++;
		const para = lines.slice(start, i).join("\n");
		const parts = TASK.test(para) ? taskLine(para) : void 0;
		out.push(...(parts === void 0 ? paragraph(para, ctx.width, hasLead) : wrapParts(parts, ctx.width)).map(onSpine));
		hasLead = false;
	}
	return out;
}
const taskMark = (mark) => mark === " " ? {
	t: "[ ] ",
	color: TOKEN.dim
} : {
	t: "[x] ",
	color: TOKEN.ok
};
function taskLine(text) {
	return text.split(/(\[[ xX]\] )/).flatMap((piece) => TASK.test(piece) ? [taskMark(piece[1] ?? " ")] : inline(piece, TOKEN.text));
}
function startsBlock(line, next) {
	return FENCE.test(line) || HEADING_LINE.test(line) || BULLET.test(line) || NUMBERED.test(line) || QUOTE.test(line) || line.includes("|") && /^\s*\|?\s*:?-{2,}/.test(next ?? "");
}
const isBlank = (row) => row !== void 0 && row.map((p) => p.t).join("").trimEnd() === spineOnly().map((p) => p.t).join("");
const FOOTNOTE_LINE = /^\s*\[\^?(\d+)\]:?\s+(?:\S.*?\s[—–-]\s+)?[*_`<]*(https?:\/\/[^\s*_`>]+)[*_`>]*(?:\s+"[^"]*")?\s*$/;
function claudeFootnotes(text) {
	const had = footnoted.get(text);
	if (had !== void 0) return had;
	const split = splitFootnotes(text);
	rememberText(footnoted, text, split, LAID_OUT_CHARS$1);
	return split;
}
const footnoted = new Map();
function splitFootnotes(text) {
	const notes = [];
	const kept = text.split("\n").filter((line) => {
		const m = FOOTNOTE_LINE.exec(line);
		if (m === null) return true;
		notes.push({
			n: Number(m[1]),
			url: m[2] ?? ""
		});
		return false;
	});
	return notes.length === 0 ? {
		body: text,
		notes
	} : {
		body: kept.join("\n").trimEnd(),
		notes: notes.toSorted((a, b) => a.n - b.n)
	};
}
const FOOTNOTE_CELLS = 31;
function footnoteRows(notes, width) {
	const label = (f) => f.url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^www\./, "").replace(/\/$/, "");
	const full = (f) => widthOf(`[${f.n}] ${label(f)}`);
	const entry = (f, cells) => [{
		t: `[${f.n}]`,
		color: TOKEN.machine
	}, {
		t: ` ${clipMiddle(label(f), Math.max(1, cells - widthOf(`[${f.n}] `)))}`,
		color: TOKEN.link
	}];
	const rows = [];
	for (let k = 0; k < notes.length; k += 2) {
		const [a, b] = notes.slice(k, k + 2);
		if (a === void 0) break;
		if (b === void 0) {
			rows.push(onSpine(entry(a, width)));
			continue;
		}
		const second = Math.min(full(b), Math.max(Math.floor((width - 3) / 2), width - 3 - full(a)));
		const first = Math.min(full(a), width - 3 - second);
		const gap = Math.max(3, Math.min(FOOTNOTE_CELLS - first, width - first - second));
		rows.push(onSpine([
			...entry(a, first),
			{
				t: " ".repeat(gap),
				color: TOKEN.dim
			},
			...entry(b, second)
		]));
	}
	return rows;
}
// hooks/transcript/ledger/flow.ts
const firstKey = (t) => {
	for (let n = 256;; n *= 4) {
		const k = t.slice(0, n).replace(/\s+/g, " ").trim();
		if (k.length > 100 || n >= t.length) return k.slice(0, 100);
	}
};
const sameKey = (x, k) => k.length > 0 && (x === k || k.length >= 20 && x.startsWith(k) || x.length >= 20 && k.startsWith(x));
const inTurn = (entry, turn) => entry === void 0 || turn === void 0 || entry === turn;
const textAt = (list, key) => list.findLastIndex((f) => f.kind === "text" && sameKey(f.key, key));
const isQuietOpenerAt = (list, at) => {
	const turn = list[at]?.turn;
	return list.findIndex((f, i) => f.turn === turn && f.kind === "text" && !isNarrationAt(list, i)) === at;
};
const isTurnOpener = (list, text, turn) => {
	const k = firstKey(text);
	return list.some((x) => inTurn(x.turn, turn) && sameKey(x.key, k));
};
const flowPlace = (list, find, live, turn) => {
	for (let i = list.length - 1; i >= 0; i--) {
		const f = list[i];
		if (f !== void 0 && find(f)) return {
			at: i,
			turn: f.turn
		};
	}
	return live ? {
		at: list.length,
		turn
	} : void 0;
};
const browserOpenAbove = (list, place) => place === void 0 ? 0 : openRunBefore(list, place.at, place.turn);
const WEB_TOOLS = new Set(["WebSearch", "WebFetch"]);
const isWebTool = (tool) => tool !== void 0 && WEB_TOOLS.has(tool);
const isBrowserTool = (tool) => tool !== void 0 && browserTool(tool) !== void 0;
const afterNarration = (list, place) => {
	const prev = place !== void 0 && place.at > 0 ? list[place.at - 1] : void 0;
	return prev !== void 0 && prev.kind === "text" && prev.turn === place?.turn;
};
// hooks/transcript/ledger/state.ts
const prompts = atom({
	plugin: "ghostframe",
	key: "prompts"
}, [], { shape: "prompts-1" });
const pendingAfter = atom({
	plugin: "ghostframe",
	key: "pendingAfter"
}, null, { shape: "pendingAfter-1" });
const closes = atom({
	plugin: "ghostframe",
	key: "closes"
}, [], { shape: "closes-1" });
const caps = atom({
	plugin: "ghostframe",
	key: "caps"
}, NO_CAPS, { shape: "caps-1" });
const openers = atom({
	plugin: "ghostframe",
	key: "openers"
}, [], { shape: "openers-2" });
const tally = atom({
	plugin: "ghostframe",
	key: "tally"
}, NO_TALLY, { shape: "tally-1" });
const testRuns = atom({
	plugin: "ghostframe",
	key: "testRuns"
}, [], { shape: "testRuns-1" });
const ships = atom({
	plugin: "ghostframe",
	key: "ships"
}, [], { shape: "ships-1" });
const steps = atom({
	plugin: "ghostframe",
	key: "steps"
}, [], { shape: "steps-1" });
const stepsIndex = atom({
	plugin: "ghostframe",
	key: "stepsIndex"
}, null, { shape: "stepsIndex-1" });
const STEPS_CHUNK = {
	plugin: "ghostframe",
	key: "stepsChunk"
};
const currentTurn = atom({
	plugin: "ghostframe",
	key: "turn"
}, null, { shape: "turn-1" });
const firstTexts = atom({
	plugin: "ghostframe",
	key: "firstTexts"
}, [], { shape: "firstTexts-2" });
const awaitingFirst = atom({
	plugin: "ghostframe",
	key: "awaitingFirst"
}, false, { shape: "awaitingFirst-1" });
const firstTools = atom({
	plugin: "ghostframe",
	key: "firstTools"
}, [], { shape: "firstTools-1" });
const streaming = atom({
	plugin: "ghostframe",
	key: "streaming"
}, false, { shape: "streaming-1" });
const asked = atom({
	plugin: "ghostframe",
	key: "asked"
}, [], { shape: "asked-1" });
const taskNotices = atom({
	plugin: "ghostframe",
	key: "taskNotices"
}, [], { shape: "taskNotices-1" });
async function noteTaskNotice($, notice) {
	await update($, taskNotices, (list) => [...list.filter((n) => n.id !== notice.id), notice].slice(-200));
}
async function readTaskNotice($, id) {
	return (await read($, taskNotices)).find((n) => n.id === id);
}
const PROMPTS_KEY = "prompts:";
const isStamp = (p) => typeof p === "object" && p !== null && "text" in p && typeof p.text === "string" && "at" in p && typeof p.at === "number";
const isStamps = (v) => Array.isArray(v) && v.every(isStamp);
const STAMP_TEXT_MAX = 200;
const stampText = (text) => redactSecrets(text.trim().slice(0, 1e3)).slice(0, STAMP_TEXT_MAX);
const isSameText = (a, b) => stampText(a) === stampText(b);
async function keepPrompts($, list) {
	await $.store.set(`${PROMPTS_KEY}${await $.session.id()}`, list.map((p) => ({
		...p,
		text: redactSecrets(p.text)
	})));
}
async function storedPrompts($) {
	const kept = await $.store.get(`${PROMPTS_KEY}${await $.session.id()}`);
	return isStamps(kept) ? kept : [];
}
async function restorePrompts($) {
	const kept = await storedPrompts($);
	let isResume = false;
	await update($, prompts, (list) => {
		isResume = list.length === 0 && kept.length > 0;
		return isResume ? kept : list;
	});
	if (isResume) await notePending($, "resume");
}
async function notePending($, after) {
	await update($, pendingAfter, () => after);
}
async function takePending($) {
	let taken = null;
	await update($, pendingAfter, (held) => {
		taken = held;
		return null;
	});
	return taken ?? void 0;
}
async function readPrompts($) {
	return read($, prompts);
}
async function updatePrompts($, change) {
	return update($, prompts, change);
}
async function readCloses($) {
	return read($, closes);
}
async function updateCloses($, change) {
	return update($, closes, change);
}
async function updateCaps($, change) {
	return update($, caps, change);
}
async function updateOpeners($, change) {
	return update($, openers, change);
}
async function readTally($) {
	return read($, tally);
}
async function updateTally($, change) {
	return update($, tally, change);
}
async function readTestRuns($) {
	return read($, testRuns);
}
async function updateTestRuns($, change) {
	return update($, testRuns, change);
}
async function readShips($) {
	return read($, ships);
}
async function updateShips($, change) {
	return update($, ships, change);
}
async function readSteps($) {
	await read($, stepsTick);
	if (heldSteps.value === void 0) await loadHeld(heldSteps, loadSteps($));
	return [...heldValue(heldSteps), ...stamping.values()];
}
const stamping = new Map();
const heldSteps = {};
const stepsTick = atom({
	plugin: "ghostframe",
	key: "stepsTick"
}, 0, { shape: "stepsTick-1" });
let stepsWritten = nothingWritten();
let isWholeToClear = false;
async function loadSteps($) {
	const [index, whole] = await Promise.all([read($, stepsIndex), read($, steps)]);
	if (index === null) {
		stepsWritten = nothingWritten();
		isWholeToClear = whole.length > 0;
		return whole;
	}
	const chunks = await Promise.all(chunksOf(index).map(async (c) => read($, atom({
		...STEPS_CHUNK,
		id: String(c)
	}, [], { shape: "stepsChunk-1" }))));
	try {
		const joined = joinChunks(index, chunks);
		stepsWritten = joined.written;
		return joined.list;
	} catch (error) {
		$.ui.log(`cockpit: step stamps not read back, started again: ${String(error)}`, { to: "debug" });
		stepsWritten = nothingWritten(index.base);
		return [];
	}
}
async function writeSteps($, was, now) {
	const writes = chunkWrites(stepsWritten, was, now);
	const isClearing = isWholeToClear;
	isWholeToClear = false;
	try {
		await Promise.all([
			...writes.chunks.map(async ([c, items]) => $.state.set({
				...STEPS_CHUNK,
				id: String(c)
			}, {
				shape: "stepsChunk-1",
				value: [...items]
			})),
			...writes.index === void 0 ? [] : [$.state.set({
				plugin: "ghostframe",
				key: "stepsIndex"
			}, {
				shape: "stepsIndex-1",
				value: writes.index
			})],
			...isClearing ? [$.state.set({
				plugin: "ghostframe",
				key: "steps"
			}, {
				shape: "steps-1",
				value: []
			})] : []
		]);
	} catch (error) {
		stepsWritten = nothingWritten(stepsWritten.base);
		isWholeToClear = isClearing;
		throw error;
	}
}
async function stampStart($, stamp) {
	stamping.set(stamp.id, stamp);
	await $.state.set({
		plugin: "ghostframe",
		key: "stepsTick"
	}, {
		shape: "stepsTick-1",
		value: nextTick(heldSteps)
	});
}
async function stampEnd($, id, end, max) {
	const start = stamping.get(id);
	stamping.delete(id);
	if (end === null || start === void 0) return;
	if (heldSteps.value === void 0) await loadHeld(heldSteps, loadSteps($));
	const stamp = {
		...start,
		...end
	};
	await writeSteps($, heldValue(heldSteps), changeHeld(heldSteps, (list) => {
		const after = list.findLastIndex((s) => s.at <= stamp.at) + 1;
		return capTurns([
			...list.slice(0, after),
			stamp,
			...list.slice(after)
		], max, stamp.turn);
	}));
	await $.state.set({
		plugin: "ghostframe",
		key: "stepsTick"
	}, {
		shape: "stepsTick-1",
		value: nextTick(heldSteps)
	});
}
async function readTurn($) {
	const turn = await read($, currentTurn);
	noteRead("turn", turn);
	return turn;
}
async function updateTurn($, change) {
	return update($, currentTurn, change);
}
async function readFirstTexts($) {
	const list = await read($, firstTexts);
	noteRead("firstTexts", JSON.stringify(list));
	return list;
}
async function updateFirstTexts($, change) {
	return update($, firstTexts, change);
}
async function readAwaitingFirst($) {
	return read($, awaitingFirst);
}
async function updateAwaitingFirst($, change) {
	return update($, awaitingFirst, change);
}
async function readFirstTools($) {
	return read($, firstTools);
}
async function updateFirstTools($, change) {
	return update($, firstTools, change);
}
async function readStreaming($) {
	const is = await read($, streaming);
	noteRead("streaming", is);
	return is;
}
async function updateStreaming($, change) {
	return update($, streaming, change);
}
async function readAsked($) {
	return read($, asked);
}
async function updateAsked($, change) {
	return update($, asked, change);
}
async function readOpeners($) {
	const list = await read($, openers);
	noteRead("openers", JSON.stringify(list));
	return list;
}
async function openerThought($, match) {
	return (await readOpeners($)).toReversed().find(match)?.caps.thoughtMs ?? 0;
}
async function openerCaps($, match, width) {
	const found = (await readOpeners($)).toReversed().find(match);
	return found === void 0 ? void 0 : capsLine(found.caps, width);
}
// hooks/transcript/ledger/session.ts
const FLOW_MAX = 600;
const OPENERS_MAX = 300;
let cwd;
function sessionCwd() {
	return cwd;
}
let isCompactingNow = false;
function isCompacting() {
	return isCompactingNow;
}
const startRows = new Set();
function isStartRow(row, isTurnRunning) {
	if (cwd === void 0 && !isTurnRunning) startRows.add(row);
	return startRows.has(row);
}
async function noteFlow($, content, row) {
	const turn = await readTurn($);
	const items = [];
	const links = [];
	const earlier = turnCites(await flowNow($), turn);
	const footnotes = [];
	for (const b of content) if (b.type === "text" && typeof b.text === "string" && b.text.trim().length > 0) {
		const { own } = citationsOf(splitBlocks(b.text), earlier);
		items.push({
			turn,
			kind: "text",
			key: firstKey(b.text),
			...row === void 0 ? {} : { row },
			...own.length > 0 ? { cites: own } : {}
		});
		earlier.push(...own.filter((c) => !earlier.some((x) => x.url === c.url)));
		links.push(...own.map((c) => c.url));
		footnotes.push(...claudeFootnotes(b.text).notes.map((f) => ({
			url: f.url,
			title: ""
		})));
	} else if (b.type === "tool_use" && typeof b.id === "string" && typeof b.name === "string") {
		const isLaunch = (b.name === "Agent" || b.name === "Task") && isObject$1(b.input) && b.input["run_in_background"] === true;
		items.push({
			turn,
			kind: "tool",
			key: b.id,
			tool: b.name,
			...isLaunch ? { launch: true } : {}
		});
	}
	if (items.length > 0) await updateFlow($, (list) => capTurns([...list, ...items], FLOW_MAX, turn));
	if (links.length > 0) await updateTally($, (t) => ({
		...t,
		sources: [...new Set([...t.sources, ...links])]
	}));
	if (footnotes.length > 0) await logCited($, footnotes);
}
const THOUGHT_ALWAYS_MS = 1e4;
async function snapshotCaps($, key, turn, content, opensOnTool) {
	let c = NO_CAPS;
	await updateCaps($, (held) => {
		c = held;
		return NO_CAPS;
	});
	if (!(opensOnTool || content.some((b) => b.type === "tool_use")) && c.thoughtMs < THOUGHT_ALWAYS_MS) c = {
		...c,
		thoughtMs: 0
	};
	for (const b of content) {
		if (b.type !== "tool_use" || typeof b.name !== "string") continue;
		const skill = b.name === "Skill" && isObject$1(b.input) ? b.input["skill"] : void 0;
		const server = mcpName(b.name)?.[0];
		if (typeof skill === "string") c = withSkill(c, skill);
		if (server !== void 0) c = withMcp(c, server.replace(/^claude_ai_/, ""));
	}
	const snapped = c;
	if (hasCaps(snapped)) await updateOpeners($, (list) => capTurns([...list, {
		key,
		turn,
		caps: snapped
	}], OPENERS_MAX, turn));
}
const INJECTED = /^\s*<(command-|local-command|system-reminder|task-notification|bash-|user-prompt-submit-hook)/;
const RELOADED = /^\s*([\w.@/-]+): reloaded \((\d+) hooks?\b[^)]*\)\s*$/;
function reloadNote(message) {
	const c = message.content;
	const first = Array.isArray(c) && c.length === 1 ? c[0] : void 0;
	const block = isObject$1(first) ? first : void 0;
	const text = typeof c === "string" ? c : block?.["type"] === "text" && typeof block["text"] === "string" ? block["text"] : void 0;
	const m = text === void 0 ? null : RELOADED.exec(text);
	if (m === null) return void 0;
	const n = Number(m[2]);
	const short = `${m[1]} reloaded · ${n} ${n === 1 ? "hook" : "hooks"}`;
	return {
		...message,
		content: typeof c === "string" ? short : [{
			...block,
			text: short
		}]
	};
}
let lastAnswer;
function answerRowOf(turn) {
	return lastAnswer?.turn === turn ? lastAnswer.row : "";
}
async function notePromptRow($, content, row) {
	const said = content.flatMap((b) => b.type === "text" && typeof b.text === "string" ? [b.text] : []).join("\n");
	let isNoted = false;
	const list = await updatePrompts($, (l) => {
		const i = l.findLastIndex((p) => p.row === void 0 && p.text.trim().length > 0 && said.includes(p.text.trim()));
		isNoted = i >= 0;
		return isNoted ? l.with(i, {
			...l[i],
			row
		}) : l;
	});
	if (isNoted) await keepPrompts($, list);
	$.ui.log(`prompt row ${row} ${isNoted ? "noted" : "matched no stamp"}`, { to: "debug" });
}
async function noteSteer($, content, row) {
	const said = content.flatMap((b) => b.type === "text" && typeof b.text === "string" ? [b.text] : []).join("\n");
	const now = await $.clock.now();
	const startedAt = (await readLog($)).startedAt ?? now;
	let isNoted = false;
	const list = await updatePrompts($, (l) => {
		const i = l.findLastIndex((p) => p.over !== void 0 && p.row === void 0 && p.text.trim().length > 0 && said.includes(p.text.trim()));
		isNoted = i >= 0;
		return isNoted ? l.with(i, {
			...l[i],
			row,
			steerMs: Math.max(0, now - startedAt)
		}) : l;
	});
	if (isNoted) await keepPrompts($, list);
}
function registerSession(on) {
	on("session.start", async ($, e, next) => {
		try {
			forgetHeld();
			cwd = e.cwd;
			try {
				const found = await $.session.messages();
				if (Array.isArray(found)) {
					const keys = [];
					let waiting = false;
					const tools = [];
					for (const m of found) if (m.role === "user" && m.text.trim().length > 0 && !INJECTED.test(m.text) && (m.toolResults ?? []).length === 0) waiting = true;
					else if (m.role === "assistant" && waiting && m.text.trim().length > 0) {
						keys.push(firstKey(m.text));
						waiting = false;
					} else if (m.role === "assistant" && waiting && m.toolUses.length > 0) {
						tools.push(m.toolUses[0]?.tool_use_id ?? "");
						waiting = false;
					}
					await updateFirstTexts($, (list) => [...[...new Set(keys)].filter((k) => !list.some((x) => x.key === k)).map((k) => ({ key: k })), ...list].slice(-500));
					await updateFirstTools($, (list) => [...new Set([...tools.filter((t) => t.length > 0), ...list])].slice(-500));
				}
			} catch {}
			try {
				await restorePrompts($);
			} catch (error) {
				const notice = `prompt times not restored: ${String(error)}`;
				$.ui.log(notice, noticeSink());
			}
			await startCockpit($, e);
			try {
				await seedTurnNo($, Math.max(0, ...(await readPrompts($)).map((p) => p.turnNo ?? 0)));
			} catch (error) {
				const notice = `turn number not carried on from the stamps: ${String(error)}`;
				$.ui.log(notice, noticeSink());
			}
			return next(e);
		} finally {
			noteOwnTime($, "session.start", next.budget);
		}
	});
	on("session.append", async ($, e, next) => {
		try {
			const shortened = reloadNote(e.message);
			if (shortened !== void 0) return next({
				...e,
				message: shortened
			});
			try {
				if (e.agentId === void 0 && e.door === "response") {
					if (e.message.content.some((b) => b.type === "text" && typeof b["text"] === "string" && b["text"].trim().length > 0)) lastAnswer = {
						turn: await readTurn($),
						row: e.uuid
					};
					await noteFlow($, e.message.content, e.uuid);
					await logSaid($, e.message.content);
				}
				if (e.agentId === void 0 && e.door === "prompt" && e.message.isMeta !== true && isOn()) await notePromptRow($, e.message.content, e.uuid);
				if (e.agentId === void 0 && e.door === "delivery" && isOn()) await noteSteer($, e.message.content, e.uuid);
				if (e.agentId === void 0 && (e.door === "prompt" || e.door === "command")) await updateAwaitingFirst($, () => true);
				else if (e.agentId === void 0 && e.door === "response" && await readAwaitingFirst($)) {
					const opener = e.message.content.find((b) => b.type === "text" && typeof b["text"] === "string" && b["text"].trim().length > 0 || b.type === "tool_use");
					const turn = await readTurn($);
					if (opener?.type === "text" && typeof opener["text"] === "string") {
						const key = firstKey(opener["text"]);
						await snapshotCaps($, key, turn, e.message.content, false);
						await updateFirstTexts($, (list) => [...list, {
							key,
							turn
						}].slice(-500));
						await updateAwaitingFirst($, () => false);
					} else if (opener?.type === "tool_use" && typeof opener["id"] === "string") {
						const id = opener["id"];
						await snapshotCaps($, id, turn, e.message.content, true);
						await updateFirstTools($, (list) => [...list, id].slice(-500));
						await updateAwaitingFirst($, () => false);
					}
				}
			} catch {}
			return next(e);
		} finally {
			noteOwnTime($, "session.append", next.budget);
		}
	}).catch((_$, e, next) => next(e));
	on("session.compact", async ($, e, next) => {
		const isMain = e.agentId === void 0 && e.trigger !== "precompute";
		try {
			if (isMain) isCompactingNow = true;
			const done = await next(e);
			if (isMain && !("skip" in done && typeof done.skip === "string")) {
				try {
					await notePending($, "compact");
				} catch (error) {
					const notice = `compaction not noted for the turn rule: ${String(error)}`;
					$.ui.log(notice, noticeSink());
				}
				try {
					await logCompacted($);
				} catch (error) {
					const notice = `compaction not noted in the pane's history: ${String(error)}`;
					$.ui.log(notice, noticeSink());
				}
			}
			return done;
		} finally {
			if (isMain) isCompactingNow = false;
			noteOwnTime($, "session.compact", next.budget);
		}
	});
}
// hooks/transcript/ledger/calls.ts
const STEPS_MAX = 400;
async function afterCall($, e, ran) {
	if (ran.deny !== void 0) return;
	const tool = e.tool;
	const str = (k) => {
		const v = Reflect.get(e, k);
		return typeof v === "string" ? v : void 0;
	};
	const path = str("file_path") ?? str("notebook_path");
	const isShell = tool === "Bash" || tool === "PowerShell";
	const command = isShell ? str("command") ?? "" : "";
	const out = shellText(ran.result);
	const text = out.trim().length > 0 ? out : ran.text ?? "";
	const runner = isShell ? runnerOf(command) : void 0;
	const counts = runner === void 0 ? void 0 : parseTests(text);
	const ship = isShell && isShipCommand(command) ? parseShip(e.tool_use_id, command, text) : void 0;
	const skill = tool === "Skill" ? str("skill") : void 0;
	await updateTally($, (t) => ({
		...t,
		agents: t.agents + (tool === "Agent" || tool === "Task" ? 1 : 0),
		browser: t.browser + (browserTool(tool) !== void 0 ? 1 : 0),
		files: [
			"Edit",
			"MultiEdit",
			"Write",
			"NotebookEdit"
		].includes(tool) && path !== void 0 && !t.files.includes(path) ? [...t.files, path] : t.files,
		skills: skill !== void 0 && !t.skills.includes(skillName(skill)) ? [...t.skills, skillName(skill)] : t.skills,
		tests: t.tests + (counts !== void 0 ? 1 : 0),
		shipped: t.shipped + (ship !== void 0 ? 1 : 0)
	}));
	const turn = runner !== void 0 || ship !== void 0 ? await readTurn($) : null;
	if (runner !== void 0 && counts !== void 0) await updateTestRuns($, (list) => [...list, {
		id: e.tool_use_id,
		turn,
		runner,
		...counts
	}].slice(-100));
	if (ship !== void 0) await updateShips($, (list) => [...list, {
		...ship,
		turn
	}].slice(-100));
}
async function unasked($, id) {
	if ((await readAsked($)).includes(id)) await updateAsked($, (list) => list.filter((x) => x !== id));
	await logUnask($, id);
}
let stops = 0;
const wasCut = (before, ran) => stops !== before && ran !== void 0 && (ran.isError === true || ran.deny !== void 0);
function registerCalls(on) {
	on("session.stop", async ($, e, next) => {
		try {
			stops++;
			return await next(e);
		} finally {
			noteOwnTime($, "session.stop", next.budget);
		}
	});
	on("tool.call", async ($, e, next) => {
		const stopsBefore = stops;
		try {
			if (e.agentId !== void 0) {
				const agentId = e.agentId;
				try {
					await logAgentStep($, agentId, e, sessionCwd());
				} catch (error) {
					$.ui.log(`cockpit: agent step failed: ${String(error)}`, noticeSink());
				}
				let done;
				try {
					done = await next(e);
					return done;
				} finally {
					try {
						await logAgentStepEnd($, agentId, e, done, sessionCwd());
					} catch (error) {
						$.ui.log(`cockpit: agent step failed: ${String(error)}`, noticeSink());
					}
				}
			}
			const id = e.tool_use_id;
			const now = async () => {
				try {
					return await $.clock.now();
				} catch {
					return;
				}
			};
			const at = await now();
			try {
				await stampStart($, {
					id,
					turn: await readTurn($),
					at: at ?? 0,
					ms: null,
					tool: e.tool
				});
			} catch {}
			try {
				await logStepStart($, e, at ?? 0, sessionCwd());
			} catch {}
			let ran;
			try {
				ran = await next(e);
				try {
					await afterCall($, e, ran);
				} catch {}
				return ran;
			} finally {
				const end = await now();
				const when = at ?? end;
				const ms = at !== void 0 && end !== void 0 ? end - at : 0;
				const ok = ran !== void 0 && ran.isError !== true && ran.deny === void 0;
				try {
					await stampEnd($, id, when === void 0 ? null : {
						at: when,
						ms,
						ok
					}, STEPS_MAX);
					if ((await readAsked($)).includes(id)) await updateAsked($, (list) => list.filter((x) => x !== id));
				} catch {}
				try {
					await logStepEnd($, e, ran !== void 0 && wasCut(stopsBefore, ran) ? {
						...ran,
						isCut: true
					} : ran, end ?? when ?? 0, sessionCwd());
				} catch {}
			}
		} finally {
			noteOwnTime($, "tool.call", next.budget);
		}
	}).catch((_$, e, next) => next(e));
	on("tool.check", async ($, e, next) => {
		try {
			const verdict = await next(e);
			try {
				const id = e.tool_use_id;
				if (e.agentId === void 0 && id !== void 0 && e.approver === "person" && verdict.decision === "ask") {
					await updateAsked($, (list) => [...list.filter((x) => x !== id), id].slice(-100));
					await logAsk($, id);
				}
				if (e.agentId === void 0 && id !== void 0 && verdict.decision === "deny") {
					logBlocked(id, verdict);
					await unasked($, id);
				}
			} catch {}
			return verdict;
		} finally {
			noteOwnTime($, "tool.check", next.budget);
		}
	}).catch((_$, e, next) => next(e));
	on("tool.judge", async ($, e, next) => {
		try {
			const isMain = e.agentId === void 0 && e.approver === "person";
			try {
				if (isMain) await unasked($, e.tool_use_id);
			} catch {}
			const verdict = await next(e);
			try {
				if (isMain && verdict.decision === "ask") {
					await updateAsked($, (list) => [...list.filter((x) => x !== e.tool_use_id), e.tool_use_id].slice(-100));
					await logAsk($, e.tool_use_id);
				}
			} catch {}
			return verdict;
		} finally {
			noteOwnTime($, "tool.judge", next.budget);
		}
	}).catch((_$, e, next) => next(e));
}
// hooks/transcript/ledger/capabilities.ts
async function noteHook($, event, result, agentId) {
	const said = agentId === void 0 ? hookOutcome(event, result) : void 0;
	if (said === void 0) return;
	await updateCaps($, (c) => withHook(c, said));
	await updateTally($, (t) => ({
		...t,
		hooks: t.hooks + 1
	}));
}
function registerCapabilities(on) {
	on("skill.prompt", async ($, e, next) => {
		try {
			const r = await next(e);
			try {
				await updateCaps($, (c) => withSkill(c, e.skill));
				await updateTally($, (t) => t.skills.includes(skillName(e.skill)) ? t : {
					...t,
					skills: [...t.skills, skillName(e.skill)]
				});
			} catch {}
			return r;
		} finally {
			noteOwnTime($, "skill.prompt", next.budget);
		}
	});
	on("classic.UserPromptSubmit", async ($, e, next) => {
		try {
			const r = await next(e);
			try {
				await noteHook($, "UserPromptSubmit", r, void 0);
			} catch {}
			return r;
		} finally {
			noteOwnTime($, "classic.UserPromptSubmit", next.budget);
		}
	});
	on("classic.PreToolUse", async ($, e, next) => {
		try {
			const r = await next(e);
			try {
				await noteHook($, "PreToolUse", r, "agentId" in e ? e["agentId"] : void 0);
			} catch {}
			return r;
		} finally {
			noteOwnTime($, "classic.PreToolUse", next.budget);
		}
	});
	on("classic.PostToolUse", async ($, e, next) => {
		try {
			const r = await next(e);
			try {
				await noteHook($, "PostToolUse", r, e.agent_id);
			} catch {}
			return r;
		} finally {
			noteOwnTime($, "classic.PostToolUse", next.budget);
		}
	});
}
// hooks/transcript/ledger/turns.ts
let lastSubmitted;
let unclaimedSubmit;
let pendingCommand;
const COMMAND_TURN = /^\s*<command-(?:message|name)>/;
let pendingReport;
let lastClosed;
function lastSubmittedAt() {
	return lastSubmitted;
}
function lastClosedTurn() {
	return lastClosed;
}
const isQueuedStart = (s) => s.over !== void 0 && s.steerMs === void 0 && s.turnNo === void 0 && (s.row !== void 0 || s.over === lastClosed);
function isPendingStart(s) {
	return s.turnNo === void 0 && (s.at === unclaimedSubmit || isQueuedStart(s));
}
async function isGone($, row) {
	const after = await $.session.messages({ after: row });
	return !Array.isArray(after);
}
async function numberTurn($, isIt) {
	const turnNo = (await readLog($)).turnNo;
	const list = await readPrompts($);
	const i = list.findLastIndex(isIt);
	const prev = list.slice(0, Math.max(0, i)).findLast((s) => s.row !== void 0 && s.turnNo !== void 0)?.row;
	const after = await takePending($) ?? (prev !== void 0 && await isGone($, prev) ? "rewind" : void 0);
	await keepPrompts($, await updatePrompts($, (l) => {
		const at = l.findLastIndex(isIt);
		return at < 0 ? l : l.with(at, {
			...l[at],
			turnNo,
			...after === void 0 ? {} : { after }
		});
	}));
}
function backgroundEndOf(text) {
	const call = /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(text)?.[1]?.trim();
	const summary = /<summary>([\s\S]*?)<\/summary>/.exec(text)?.[1] ?? "";
	if (call === void 0 || !/^Background command\b/.test(summary.trim())) return void 0;
	const code = /exit code (-?\d+)/.exec(summary)?.[1];
	return {
		call,
		exit: code === void 0 ? null : Number(code)
	};
}
function taskNoticeOf(text) {
	const tag = (name) => new RegExp(String.raw`<${name}>([\s\S]*?)</${name}>`).exec(text)?.[1]?.trim();
	const id = tag("task-id");
	const took = tag("duration_ms");
	const ms = took === void 0 ? NaN : Number(took);
	return id === void 0 ? void 0 : {
		id,
		text: tag("summary") ?? "",
		...Number.isFinite(ms) ? { durationMs: ms } : {}
	};
}
function registerTurns(on) {
	on("turn.start", async ($, e, next) => {
		try {
			if (e.agentId === void 0) {
				await updateTurn($, () => e.turnId);
				await updateStreaming($, () => true);
				const command = unclaimedSubmit === void 0 && pendingCommand !== void 0 && COMMAND_TURN.test(e.text) ? pendingCommand : void 0;
				const report = unclaimedSubmit === void 0 && command === void 0 ? pendingReport : void 0;
				pendingCommand = void 0;
				pendingReport = void 0;
				if (command !== void 0) {
					await updatePrompts($, (l) => [...l, {
						text: command.text,
						at: command.at
					}].slice(-100));
					unclaimedSubmit = command.at;
				}
				const submitted = unclaimedSubmit;
				const queued = submitted === void 0 ? (await readPrompts($)).find((s) => isQueuedStart(s) && isSameText(s.text, e.text)) : void 0;
				const start = submitted ?? queued?.at;
				const isIt = (s) => queued === void 0 ? s.at === submitted && s.over === void 0 : s.at === queued.at && s.over === queued.over && s.text === queued.text;
				try {
					await logTurnStart($, e.turnId, start, sessionCwd(), command !== void 0, report);
				} catch {}
				try {
					if (start !== void 0 && isOn()) await numberTurn($, isIt);
				} catch (error) {
					const notice = `turn rule not numbered: ${String(error)}`;
					$.ui.log(notice, noticeSink());
				}
				unclaimedSubmit = void 0;
			}
			return next(e);
		} finally {
			noteOwnTime($, "turn.start", next.budget);
		}
	});
	on("prompt.submit", async ($, e, next) => {
		try {
			const isTyped = e.origin.kind === "composer" || e.origin.kind === "bridge";
			const task = e.origin.kind === "task-notification" ? taskNoticeOf(e.text) : void 0;
			if (task !== void 0) await noteTaskNotice($, task);
			if ((e.origin.kind === "task-notification" || e.origin.kind === "peer") && e.turnId === void 0) try {
				await logResuming($);
			} catch {}
			if (e.origin.kind === "task-notification" && e.turnId === void 0) pendingReport = /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(e.text)?.[1]?.trim();
			const ended = task === void 0 ? void 0 : backgroundEndOf(e.text);
			if (ended !== void 0 && task !== void 0) await logBackgroundEnd($, ended.call, ended.exit, task.durationMs);
			if (isTyped && !e.isMeta && e.command !== void 0 && e.turnId === void 0) pendingCommand = {
				at: await $.clock.now(),
				text: stampText(e.text)
			};
			if (isTyped && !e.isMeta && e.command === void 0 && e.text.trim().length > 0) {
				pendingCommand = void 0;
				const at = await $.clock.now();
				const list = await updatePrompts($, (l) => [...l, {
					text: stampText(e.text),
					at,
					...e.turnId === void 0 ? {} : { over: e.turnId }
				}].slice(-100));
				if (e.turnId === void 0) {
					lastSubmitted = at;
					unclaimedSubmit = at;
				}
				try {
					await keepPrompts($, list);
				} catch (error) {
					const notice = `prompt times not kept for a resume: ${String(error)}`;
					$.ui.log(notice, noticeSink());
				}
			}
			return next(e);
		} finally {
			noteOwnTime($, "prompt.submit", next.budget);
		}
	}).catch((_$, e, next) => next(e));
	on("turn.complete", async ($, e, next) => {
		try {
			if (e.agentId === void 0) {
				lastClosed = e.turnId;
				try {
					const [, used, flow] = await Promise.all([
						updateStreaming($, () => false),
						readTally($),
						flowNow($)
					]);
					const browser = openRunBefore(flow, Number.MAX_SAFE_INTEGER, e.turnId);
					await updateCloses($, (list) => [...list, {
						durationMs: e.durationMs,
						tokens: e.usage?.output_tokens ?? null,
						tally: tallyText(used),
						browser,
						turn: e.turnId
					}].slice(-500));
				} finally {
					await Promise.all([
						updateTally($, () => NO_TALLY),
						updateCaps($, () => NO_CAPS),
						updateAwaitingFirst($, () => false)
					]);
					try {
						await logTurnEnd($, e.durationMs, e.isAborted, answerRowOf(e.turnId), e.reason === "error", e.turnId);
					} catch {}
				}
			}
			return next(e);
		} finally {
			noteOwnTime($, "turn.complete", next.budget);
		}
	});
	on("turn.step", async function* ($, e, next) {
		try {
			const stream = next(e);
			if (e.agentId !== void 0) return yield* stream;
			let since;
			try {
				await logMode($, "request");
			} catch {}
			for await (const chunk of stream) {
				try {
					await logMode($, chunk.kind);
					if (chunk.kind === "thinking" && since === void 0) since = await $.clock.now();
					else if (since !== void 0 && chunk.kind !== "thinking" && chunk.kind !== "engine") {
						const ms = await $.clock.now() - since;
						since = void 0;
						await updateCaps($, (c) => ({
							...c,
							thoughtMs: c.thoughtMs + ms
						}));
					}
				} catch {
					since = void 0;
				}
				yield chunk;
			}
			return await stream.result;
		} finally {
			noteOwnTime($, "turn.step", next.budget);
		}
	});
}
// hooks/transcript/ledger/feature.ts
function registerLedger(on) {
	registerSession(on);
	registerCalls(on);
	registerTurns(on);
	registerCapabilities(on);
}
// hooks/transcript/sites/agents.tsx
function registerAgentRows(on) {
	on("ui.render", { component: "AgentRow" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			if (e.surface !== "terminal" || !(isQuiet() || isFallback() && await runningTurn($) !== void 0)) return next(e);
			return next({
				...e,
				props: {
					...e.props,
					isHidden: true
				}
			});
		} finally {
			noteOwnTime($, "ui.render AgentRow", next.budget);
		}
	});
}
// hooks/shared/rule.tsx
function Rule(ui, left, right, width) {
	const { Box, Text } = ui;
	return h(Box, {
		flexDirection: "row",
		flexWrap: "nowrap",
		width: width ?? "100%",
		height: 1
	}, h(Box, { flexShrink: 0 }, h(Text, { color: C.ruleStrong }, G.cross)), left !== void 0 && left.text.length > 0 && h(Box, { flexShrink: 0 }, h(Text, { color: C.hairline }, G.hEdge.repeat(13)), h(Text, { color: left.color }, ` ${left.text} `)), h(Box, {
		flexGrow: 1,
		flexShrink: 1,
		minWidth: 0,
		height: 1,
		overflow: "hidden"
	}, h(Text, {
		color: C.hairline,
		wrap: "wrap"
	}, G.hEdge.repeat(600))), right !== void 0 && right.text.length > 0 && h(Box, { flexShrink: 0 }, h(Text, { color: right.color }, ` ${right.text} `), h(Text, { color: C.hairline }, G.hEdge.repeat(2))), h(Box, { flexShrink: 0 }, h(Text, { color: C.ruleStrong }, G.cross)));
}
// hooks/transcript/claim.ts
const CLAIMS_MAX = 500;
function claim(claims, row, fits, idOf, latest) {
	const held = claims.get(row);
	const kept = held === void 0 ? void 0 : fits.find((t) => idOf(t) === held);
	if (kept !== void 0) return kept;
	const taken = new Set([...claims.entries()].filter(([r]) => r !== row).map(([, id]) => id));
	const free = fits.filter((t) => {
		const id = idOf(t);
		return id !== void 0 && !taken.has(id);
	});
	const pick = free.find((t) => idOf(t) === latest) ?? free[0];
	const id = pick === void 0 ? void 0 : idOf(pick);
	if (id !== void 0) remember(claims, row, id, CLAIMS_MAX);
	return pick;
}
// hooks/transcript/draw/cell.tsx
const cell = (ui, lay, label, body, marginTop = 0, key) => {
	const { Box, Text } = ui;
	const text = label?.text ?? "";
	const content = h(Box, {
		flexDirection: "column",
		width: lay.width,
		flexShrink: 1,
		minWidth: 0
	}, body);
	if (lay.narrow) return h(Box, {
		...key !== void 0 ? { key } : {},
		flexDirection: "column",
		marginTop
	}, text.length > 0 && h(Text, { color: label?.color ?? C.accent }, text), h(Box, {
		flexDirection: "row",
		flexWrap: "nowrap",
		paddingLeft: lay.gutter
	}, content));
	return h(Box, {
		...key !== void 0 ? { key } : {},
		flexDirection: "row",
		flexWrap: "nowrap",
		marginTop
	}, h(Box, {
		width: lay.gutter,
		flexShrink: 0
	}, h(Text, { color: label?.color ?? C.accent }, text)), content);
};
const claude = (shown) => shown ? {
	text: "claude",
	color: C.accent
} : void 0;
// hooks/transcript/draw/parts.tsx
const drawParts = (ui, parts, key, isJoined = false) => {
	const { Text } = ui;
	return h(Text, {
		key,
		wrap: "truncate"
	}, parts.length === 0 ? " " : (isJoined ? sameStyleJoined(parts) : parts).map((p, i) => h(Text, {
		key: `${i}`,
		color: p.color,
		...p.bold ? { weight: "bold" } : {},
		...p.bg === void 0 ? {} : { backgroundColor: p.bg }
	}, p.t)));
};
const drawRows = (ui, lines, key) => {
	const { Box } = ui;
	return h(Box, {
		key,
		flexDirection: "column"
	}, lines.map((l, i) => drawParts(ui, l, `${key}${i}`, true)));
};
const drawFrame = (ui, lines) => {
	const { Box } = ui;
	return h(Box, {
		flexDirection: "column",
		marginTop: 1,
		marginBottom: 1
	}, lines.map((l, i) => drawParts(ui, l, `f${i}`)));
};
// hooks/transcript/research/labels.ts
const SLUG_LABEL = /^(.+?) · (.+)$/;
function cutSlug(label, n) {
	const m = SLUG_LABEL.exec(label);
	if (m === null) return void 0;
	const head = `${m[1]} · `;
	const room = n - vw(head);
	if (room < 3) return void 0;
	let slug = "";
	for (const ch of m[2] ?? "") {
		if (vw(slug + ch) > room) break;
		slug += ch;
	}
	const rest = (m[2] ?? "").slice(slug.length);
	if (rest.length > 0 && !/^[-_]/.test(rest)) {
		const at = Math.max(slug.lastIndexOf("-"), slug.lastIndexOf("_"));
		if (at > 0) slug = slug.slice(0, at);
	}
	slug = slug.replace(/[-_.]+$/, "");
	return slug.length > 0 ? head + slug : void 0;
}
function cutLabel(label, n) {
	const slug = cutSlug(label, n);
	if (slug !== void 0) return slug;
	let out = "";
	for (const ch of label) {
		if (vw(out + ch) > n) break;
		out += ch;
	}
	return out;
}
function clipLabel(label, n) {
	if (vw(label) <= n) return label;
	const slug = cutSlug(label, n - 1);
	return slug === void 0 ? clipMiddle(label, n) : `${slug}…`;
}
const GENERIC_TITLE = /^(post|page|here|link|docs|release notes|article|blog|source)$/i;
function sourceTitles(all) {
	const counts = all.reduce((m, x) => m.set(titleKey(x.title), (m.get(titleKey(x.title)) ?? 0) + 1), new Map());
	return all.map((c) => titled(c, (counts.get(titleKey(c.title)) ?? 0) > 1));
}
const titleKey = (title) => title.trim().toLowerCase();
function titled(c, repeated) {
	const title = c.title.trim();
	const key = title.toLowerCase();
	const label = sourceLabel(c.url);
	const host = label.split(" · ")[0] ?? label;
	const short = label.split(" · ").pop() ?? label;
	return (GENERIC_TITLE.test(title) || key.replace(/^www\./, "") === host.toLowerCase() || repeated) && short.toLowerCase() !== key ? `${title} · ${short}` : title;
}
// hooks/transcript/activity/steps.ts
function taskStatus(input) {
	switch (obj$2(input)?.["status"]) {
		case "completed": return [{
			text: "done",
			color: C.ok
		}];
		case "in_progress": return [{
			text: "in progress",
			color: C.accent
		}];
		case "pending": return [{
			text: "open",
			color: C.muted
		}];
		case "deleted": return [{
			text: "deleted",
			color: C.muted
		}];
		default: return;
	}
}
function planTitle(output) {
	return s$1(obj$2(output)?.["plan"])?.split("\n").map((l) => l.replace(/^#{1,6}\s+/, "").replace(/\*\*|__|`/g, "").trim()).find((l) => l.length > 0);
}
const shellOut = (output) => {
	if (typeof output === "string") return output;
	const o = obj$2(output);
	return o === void 0 ? "" : [o["stdout"], o["stderr"]].filter((x) => typeof x === "string").join("\n");
};
function testResult(output) {
	const c = parseTests(shellOut(output));
	if (c === void 0) return void 0;
	return c.failed > 0 ? [{
		text: `${c.failed} fail`,
		color: C.err
	}] : [{
		text: `${c.passed} pass`,
		color: C.ok
	}];
}
function shipResult(command, output) {
	const text = stripNoise(shellOut(output));
	const pr = /\bgh\s+pr\s+create\b/.test(command) ? /https:\/\/\S+\/pull\/(\d+)/.exec(text)?.[1] : void 0;
	if (pr !== void 0) return [{
		text: `PR #${pr}`,
		color: C.ok
	}];
	const sha = GIT_COMMIT.test(command) ? COMMIT_HEAD.exec(text)?.[1] : void 0;
	return sha === void 0 ? void 0 : [{
		text: "committed",
		color: C.ok
	}, {
		text: sha.slice(0, 7),
		color: C.muted
	}];
}
function stepOf(tool, input, output, f, cwd, d = describe(tool, input, cwd)) {
	if (d === void 0) return void 0;
	if (f.isAsking === true && !f.isRunning && !f.isErrored && !f.isInterrupted && output === void 0) return {
		...d,
		dot: {
			text: G.ask,
			color: C.warn
		},
		result: [{
			text: "needs you",
			color: C.warn
		}],
		detail: "waiting for you"
	};
	if (f.isRunning) return {
		...d,
		dot: {
			text: G.running,
			color: C.accent
		},
		result: [{
			text: "running",
			color: C.accent
		}]
	};
	if (f.isInterrupted) return {
		...d,
		dot: {
			text: G.interrupted,
			color: C.muted
		},
		result: [{
			text: "interrupted",
			color: C.warn
		}]
	};
	if (f.isErrored) {
		const text = typeof output === "string" ? output : "";
		if (DENIED.test(text)) return {
			...d,
			dot: {
				text: G.denied,
				color: C.err
			},
			result: [{
				text: "denied",
				color: C.err
			}]
		};
		const shell = tool === "Bash" || tool === "PowerShell";
		const code = /exit code[:\s]+(\d+)/i.exec(text)?.[1];
		const detail = firstErrorLine(text);
		const summary = shell && d.verb === "test" ? testResult(text) : void 0;
		return {
			...d,
			dot: {
				text: G.done,
				color: C.err
			},
			result: summary ?? [{
				text: shell && code !== void 0 ? `exit ${code}` : "failed",
				color: C.err
			}],
			...detail.length > 0 ? { detail } : {}
		};
	}
	const target = tool === "ExitPlanMode" ? planTitle(output) ?? d.target : d.target;
	const result = (tool === "Bash" || tool === "PowerShell" ? d.verb === "test" ? testResult(output) : shipResult(s$1(obj$2(input)?.["command"]) ?? "", output) : void 0) ?? (tool === "TaskUpdate" ? taskStatus(input) : resultOf(tool, output)) ?? [{
		text: "ok",
		color: C.ok
	}];
	return {
		...d,
		target,
		dot: {
			text: G.done,
			color: C.ok
		},
		result
	};
}
// hooks/transcript/activity/row.ts
const timeCellOf = (time) => time.length === 0 ? "" : `   ${pad(time, Math.max(6, vw(time)), "right")}`;
function layoutStep(step, time, width) {
	const result = step.result.map((r) => r.text).join(" ");
	const roomWith = (t) => width - 10 - vw(result) - vw(timeCellOf(t)) - 2;
	const shown = time.length > 0 && roomWith(time) < 16 ? "" : time;
	const timeCell = timeCellOf(shown);
	const room = Math.max(4, roomWith(shown));
	const target = step.isLabel === true ? clipLabel(step.target, room) : step.isPath ? clipPath(step.target, room) : clip(step.target, room);
	const gap = Math.max(2, width - 10 - vw(target) - vw(result) - vw(timeCell));
	return {
		verb: pad(step.verb, 8),
		target,
		gap: " ".repeat(gap),
		timeCell,
		detail: step.detail !== void 0 ? clip(step.detail, Math.max(4, width - 10)) : void 0
	};
}
function stepParts(step, time, width) {
	const l = layoutStep(step, time, width);
	const row = [
		{
			t: `${step.dot.text} `,
			color: step.dot.color
		},
		{
			t: l.verb,
			color: C.muted
		},
		{
			t: l.target,
			color: step.targetColor ?? C.textBright
		},
		{
			t: l.gap,
			color: C.text
		},
		...step.result.flatMap((r, i) => [...i > 0 ? [{
			t: " ",
			color: C.text
		}] : [], {
			t: r.text,
			color: r.color
		}]),
		{
			t: l.timeCell,
			color: C.muted
		}
	];
	return l.detail === void 0 ? [row] : [row, [{
		t: G.hang,
		color: C.dim
	}, {
		t: `${" ".repeat(8)}${l.detail}`,
		color: C.dim
	}]];
}
// hooks/transcript/draw/step.tsx
const drawStep = (ui, step, time, width, key) => {
	const { Box, Text } = ui;
	const l = layoutStep(step, time, width);
	return h(Box, {
		key,
		flexDirection: "column"
	}, h(Text, { wrap: "truncate" }, h(Text, { color: step.dot.color }, `${step.dot.text} `), h(Text, { color: C.muted }, l.verb), h(Text, { color: step.targetColor ?? C.textBright }, l.target), h(Text, null, l.gap), step.result.flatMap((r, i) => [...i > 0 ? [h(Text, { key: `rs${i}` }, " ")] : [], h(Text, {
		key: `r${i}`,
		color: r.color
	}, r.text)]), h(Text, { color: C.muted }, l.timeCell)), l.detail !== void 0 && h(Text, { wrap: "truncate" }, h(Text, { color: C.dim }, G.hang), h(Text, { color: C.dim }, `${" ".repeat(8)}${l.detail}`)));
};
const drawActivityRule = (ui, label) => {
	const { Box, Text } = ui;
	return h(Box, {
		flexDirection: "row",
		flexWrap: "nowrap",
		width: "100%",
		height: 1,
		marginBottom: 1
	}, h(Box, { flexShrink: 0 }, h(Text, { color: C.muted }, "activity ")), h(Box, {
		flexGrow: 1,
		flexShrink: 1,
		minWidth: 0,
		height: 1,
		overflow: "hidden"
	}, h(Text, {
		color: C.hairline,
		wrap: "wrap"
	}, G.hEdge.repeat(600))), label.length > 0 && h(Box, { flexShrink: 0 }, h(Text, { color: C.muted }, ` ${label}`)));
};
const stepTime = (list, id) => {
	const ms = list.find((s) => s.id === id)?.ms;
	return ms === null || ms === void 0 ? "" : fmtDuration(ms);
};
// hooks/transcript/draw/grid.tsx
const inGrid = (ui, head, lay, body, label = false, extra = {}) => {
	const { Box } = ui;
	const closing = (extra.close ?? 0) > 0;
	return h(Box, { flexDirection: "column" }, closing && closeRow(ui, lay, extra.close ?? 0), cell(ui, lay, claude(label), [
		...extra.caps !== void 0 ? [h(Box, {
			key: "caps",
			marginBottom: 1
		}, drawParts(ui, extra.caps, "caps"))] : [],
		...head !== void 0 ? [h(Box, { key: "head" }, drawActivityRule(ui, head))] : [],
		h(Box, {
			key: "body",
			flexDirection: "column"
		}, body)
	], head !== void 0 || label || closing || extra.gap === true ? 1 : 0));
};
const closeRow = (ui, lay, actions) => {
	const { Box } = ui;
	return h(Box, {
		flexDirection: "row",
		flexWrap: "nowrap",
		paddingLeft: lay.gutter
	}, h(Box, {
		width: lay.width,
		flexShrink: 1,
		minWidth: 0
	}, drawParts(ui, browserBottom(lay.width, actions), "close")));
};
const engineInGutter = (ui, node, head, lay, label, extra = {}) => {
	const { Box, Text } = ui;
	const closing = (extra.close ?? 0) > 0;
	const capsFirst = label && extra.caps !== void 0;
	const onHead = head !== void 0 || capsFirst || label && lay.narrow;
	return h(Box, { flexDirection: "column" }, closing && closeRow(ui, lay, extra.close ?? 0), h(Box, {
		flexDirection: "column",
		marginTop: onHead || label || closing || extra.gap === true ? 1 : 0
	}, onHead && cell(ui, lay, claude(label), [...capsFirst ? [h(Box, {
		key: "caps",
		marginBottom: head !== void 0 ? 1 : 0
	}, drawParts(ui, extra.caps ?? [], "caps"))] : [], ...head !== void 0 ? [h(Box, { key: "head" }, drawActivityRule(ui, head))] : []]), label && !onHead ? h(Box, {
		flexDirection: "row",
		flexWrap: "nowrap"
	}, h(Box, { flexShrink: 0 }, h(Text, { color: C.accent }, pad("claude", lay.gutter))), h(Box, {
		flexDirection: "column",
		flexGrow: 1,
		flexShrink: 1
	}, node)) : h(Box, {
		flexDirection: "column",
		paddingLeft: lay.gutter
	}, node)));
};
// hooks/transcript/notices.ts
const unmark = (s) => s.replace(/\*\*|__|`/g, "").trim();
function commandNotice(command, args, text, width) {
	const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
	if (lines.length !== 1 || command.length === 0) return void 0;
	const body = unmark(lines[0] ?? "");
	const parts = command === "compact" ? [
		{
			t: "↻  ",
			color: C.dim
		},
		{
			t: "context compacted",
			color: C.muted
		},
		{
			t: ` · ${body}`,
			color: C.dim
		}
	] : [
		{
			t: "/  ",
			color: C.dim
		},
		{
			t: `/${command}${args.trim().length > 0 ? ` ${args.trim()}` : ""}`,
			color: C.muted
		},
		{
			t: ` · ${body}`,
			color: C.dim
		}
	];
	return partsWidth(parts) <= width ? parts : fitParts(parts, width);
}
// hooks/transcript/sites/chrome.tsx
const WARNING = /paused|warn|limit|low|error|fail|denied|stale/i;
const SAME_TURN_MS = 250;
const footerClaims = new Map();
const claimClose = (row, durationMs, list) => claim(footerClaims, row, list.filter((c) => Math.abs(c.durationMs - durationMs) <= SAME_TURN_MS), (c) => c.turn, lastClosedTurn());
function registerChrome(on) {
	on("ui.render", { component: "SessionMode" }, ($, e, next) => {
		try {
			if (isDormant()) return next(e);
			if (e.surface !== "terminal") return next(e);
			const modes = e.props.modes;
			if (modes.length === 0) return next(e);
			const { Box, Text } = $.ui.resolve(e);
			return h(Box, null, modes.map((mode, i) => h(Box, { key: `m${i}` }, i > 0 && h(Text, { color: C.rule }, "   │   "), h(Text, { color: WARNING.test(mode) ? C.warn : C.text }, mode))));
		} finally {
			noteOwnTime($, "ui.render SessionMode", next.budget);
		}
	});
	on("ui.render", { component: "TurnDuration" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			if (e.surface === "terminal") noteView($, e.props.isExpanded);
			if (e.surface !== "terminal" || e.props.isExpanded) return next(e);
			if (isQuietRow(e)) return drawQuietFooter($, e);
			if (e.props.waitingFor) return next(e);
			const took = fmtDuration(e.props.durationMs);
			if (took.length === 0) return next(e);
			const mine = claimClose(e.requestId, e.props.durationMs, await readCloses($));
			const label = [
				took,
				mine?.tokens === null || mine?.tokens === void 0 ? "" : fmtTokens(mine.tokens),
				mine?.tally ?? ""
			].filter((x) => x.length > 0).join(G.sep);
			const ui = $.ui.resolve(e);
			const { Box } = ui;
			const lay = layout(e.viewport?.columns);
			const rule = h(Box, { marginTop: 1 }, Rule(ui, void 0, {
				text: label,
				color: C.muted
			}, ruleWidth(lay)));
			if (mine === void 0 || mine.browser === 0 || lay === void 0) return rule;
			return h(Box, { flexDirection: "column" }, closeRow(ui, lay, mine.browser), rule);
		} finally {
			noteOwnTime($, "ui.render TurnDuration", next.budget);
		}
	});
	on("ui.render", { component: "Spinner" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			const live = e.surface === "terminal" ? await drawLive($, e) : void 0;
			if (live !== void 0) return live;
			const word = spinnerWord(e.props.mode);
			if (e.surface !== "terminal" || e.props.message !== null || word === void 0) return next(e);
			return next({
				...e,
				props: {
					...e.props,
					word,
					suffix: ""
				}
			});
		} finally {
			noteOwnTime($, "ui.render Spinner", next.budget);
		}
	});
	on("ui.render", { component: "CommandOutput" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			const drawn = e.surface === "terminal" && e.props.text.trim().length > 0 ? await drawCommandOutput($, e) : void 0;
			if (drawn !== void 0) return drawn;
			if (e.surface !== "terminal" || e.props.isErrored || e.props.text.trim().length === 0) return next(e);
			const ui = $.ui.resolve(e);
			const { Box, Text, Markdown } = ui;
			const lay = layout(e.viewport?.columns);
			const notice = lay === void 0 ? void 0 : commandNotice(e.props.command, e.props.args, e.props.text, lay.width);
			if (notice !== void 0 && lay !== void 0) return h(Box, { paddingLeft: lay.gutter }, drawParts(ui, notice, "notice"));
			return h(Box, null, h(Text, { color: C.muted }, "› "), h(Box, { flexShrink: 1 }, h(Markdown, {
				text: e.props.text,
				dimColor: true
			})));
		} finally {
			noteOwnTime($, "ui.render CommandOutput", next.budget);
		}
	});
	on("ui.render", { component: "InfoNotice" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			if (e.surface !== "terminal") return next(e);
			const drawn = await drawNotice($, e);
			if (drawn !== void 0) return drawn;
			const ui = $.ui.resolve(e);
			const { Box, Text } = ui;
			const lay = layout(e.viewport?.columns);
			if (lay !== void 0) {
				const text = e.props.text.replace(/\s+/g, " ").trim();
				const parts = [
					{
						t: "› ",
						color: C.dim
					},
					{
						t: text,
						color: C.muted
					},
					...e.props.command ? [{
						t: ` · ${e.props.command}`,
						color: C.dim
					}] : []
				];
				return h(Box, { paddingLeft: lay.gutter }, drawParts(ui, partsWidth(parts) <= lay.width ? parts : fitParts(parts, lay.width), "info"));
			}
			return h(Box, null, h(Text, { color: C.muted }, "› "), h(Box, { flexShrink: 1 }, h(Text, { color: C.muted }, e.props.command ? `${e.props.text} ${e.props.command}` : e.props.text)));
		} finally {
			noteOwnTime($, "ui.render InfoNotice", next.budget);
		}
	});
}
// hooks/transcript/rows/turn.ts
const AFTER = {
	resume: "RESUMED",
	compact: "AFTER COMPACT",
	rewind: "AFTER REWIND"
};
function turnHeader(h, width) {
	const tail = [...h.after === void 0 ? [] : [AFTER[h.after]], ...h.day !== void 0 && h.day.length > 0 ? [h.day] : []];
	const label = [
		{
			t: "TURN",
			color: TOKEN.muted
		},
		...h.turnNo === void 0 ? [] : [{
			t: ` ${h.turnNo}`,
			color: TOKEN.textBright,
			bold: true
		}],
		...tail.length > 0 ? [{
			t: ` · ${tail.join(" · ")}`,
			color: TOKEN.machine,
			bold: true
		}] : []
	];
	const used = label.reduce((n, p) => n + widthOf(p.t), 0);
	return spineRow(h.at === void 0 ? NO_LABEL : {
		t: clockTime(h.at),
		color: TOKEN.machine
	}, {
		t: GLYPH.turn,
		color: h.isLive ? TOKEN.accent : TOKEN.spine
	}, [
		...label,
		{
			t: "  ",
			color: TOKEN.hairline
		},
		{
			t: GLYPH.rule.repeat(Math.max(1, width - used - 2)),
			color: TOKEN.hairline
		}
	]);
}
const MESSAGE_GLYPH = {
	typed: {
		t: GLYPH.you,
		color: TOKEN.accent
	},
	added: {
		t: GLYPH.added,
		color: TOKEN.muted
	},
	queued: {
		t: GLYPH.queued,
		color: TOKEN.muted
	},
	toAgent: {
		t: GLYPH.toAgent,
		color: TOKEN.muted
	}
};
const PASTE = /<pasted_content(?: id="([^"]*)")?>\n?([\s\S]*?)\n?<\/pasted_content(?: id="\1")?>/g;
function pasteShown(text, isExpanded) {
	let n = 0;
	return text.replace(PASTE, (_, _id, body) => {
		n++;
		return isExpanded ? body : pasteLabel(n, body);
	}).trim();
}
function pasteLabel(n, body) {
	const breaks = body.split("\n").length - 1;
	return `[Pasted text #${n}${breaks === 0 ? "" : ` +${breaks} lines`}]`;
}
function pasteText(text, isExpanded, isPreviewOn) {
	if (isExpanded || !isPreviewOn) return pasteShown(text, isExpanded);
	let n = 0;
	return text.replaceAll("", "").replaceAll("", "").replace(PASTE, (whole, _id, body, at, all) => {
		n++;
		const lines = body.replaceAll("	", "  ").split("\n");
		const shown = lines.flatMap((l, i) => l.trim() === "" ? [] : [i]).slice(0, 2);
		if (shown.length === 0 || looksSecret(body)) return pasteLabel(n, body);
		const hidden = lines.findLastIndex((l) => l.trim() !== "") - (shown.at(-1) ?? 0);
		const rows = [...shown.map((i) => `${lines[i] ?? ""}`), ...hidden > 0 ? [`+${hidden} line${hidden === 1 ? "" : "s"}`] : []];
		const before = at === 0 || all[at - 1] === "\n" ? "" : "\n";
		const after = at + whole.length >= all.length || all[at + whole.length] === "\n" ? "" : "\n";
		return `${before}${rows.join("\n")}${after}`;
	}).trim();
}
function pasteRowParts(row, room) {
	if (row.startsWith("")) return [{
		t: ` ${GLYPH.quote}`,
		color: TOKEN.dim
	}, {
		t: ` ${cutTitle(row.slice(1), room - 2)}`,
		color: TOKEN.textBright
	}];
	return row.startsWith("") ? [{
		t: `   ${row.slice(1)}`,
		color: TOKEN.muted
	}] : void 0;
}
function messageCard(text, kind, width, at) {
	const room = width - 4 - 2 - (kind === "added" || kind === "queued" ? 8 : 0);
	const rows = text.trim().split("\n").flatMap((line) => line.startsWith("") || line.startsWith("") ? [line] : wrapWords$1(line, room));
	const label = kind === "toAgent" ? {
		t: "from main",
		color: TOKEN.dim
	} : at !== void 0 && kind !== "typed" ? {
		t: clockTime(at),
		color: TOKEN.machine
	} : NO_LABEL;
	const right = kind === "added" ? [{
		t: "added",
		color: TOKEN.muted
	}] : kind === "queued" ? [{
		t: "QUEUED",
		color: TOKEN.muted,
		bold: true
	}] : [];
	const body = rows.map((r, i) => cardRow([i === 0 ? MESSAGE_GLYPH[kind] : {
		t: " ",
		color: TOKEN.dim
	}, ...pasteRowParts(r, room) ?? [{
		t: ` ${r}`,
		color: TOKEN.textBright
	}]], TOKEN.surface, width, i === 0 ? label : NO_LABEL, i === 0 ? right : []));
	return [
		topEdge(TOKEN.surface, width),
		...body,
		bottomEdge(TOKEN.surface, width)
	];
}
function thoughtRow(ms) {
	return spineRow({
		t: duration(ms),
		color: TOKEN.machineDim
	}, {
		t: GLYPH.thought,
		color: TOKEN.muted
	}, [
		{
			t: "thought",
			color: TOKEN.muted
		},
		{
			t: "   ",
			color: TOKEN.dim
		},
		...trace(THOUGHT_LEVELS),
		{
			t: "   ",
			color: TOKEN.dim
		},
		{
			t: "ctrl+o",
			color: TOKEN.accent
		},
		{
			t: " expand",
			color: TOKEN.dim
		}
	]);
}
// hooks/transcript/sites/prompt.tsx
const PLACEHOLDER = "placeholder";
const promptClaims = new Map();
const claimPrompt = (row, text, list) => claim(row === PLACEHOLDER ? new Map(promptClaims) : promptClaims, row, list.filter((p) => isSameText(p.text, text)), (p) => p.at, lastSubmittedAt());
const firstDrawnLive = new Map();
function liveAtFirstDraw(turnNo, at, isLiveNow) {
	if (turnNo === void 0 || at === void 0) return isLiveNow;
	const key = `${turnNo}@${at}`;
	const kept = firstDrawnLive.get(key) ?? isLiveNow;
	firstDrawnLive.set(key, kept);
	return kept;
}
async function promptOpening($, row, text) {
	const live = await readPrompts($);
	const list = live.length > 0 || sessionCwd() !== void 0 ? live : await storedPrompts($);
	const waiting = list.findLast((p) => p.over !== void 0 && p.row === void 0 && isSameText(p.text, text));
	const typed = list.filter((p) => p.over === void 0 || p.row !== void 0);
	const stamp = list.find((p) => p.row === row) ?? waiting ?? claimPrompt(row, text, row === PLACEHOLDER ? typed : typed.filter((p) => p.row === void 0));
	if (stamp?.over !== void 0 && stamp.turnNo === void 0 && !isPendingStart(stamp)) return {
		kind: stamp.steerMs === void 0 ? "queued" : "added",
		at: stamp.at
	};
	if (stamp === void 0 && isCompacting()) return {
		kind: "queued",
		at: void 0
	};
	const log = stamp?.turnNo !== void 0 && firstDrawnLive.has(`${stamp.turnNo}@${stamp.at}`) ? void 0 : await readLog($);
	const turnNo = stamp === void 0 || log === void 0 ? stamp?.turnNo : stamp.turnNo ?? (log.startedAt === stamp.at ? log.turnNo : isPendingStart(stamp) ? typedAfter(log.turnNo) : void 0);
	const prev = stamp === void 0 ? void 0 : list.slice(0, Math.max(0, list.indexOf(stamp))).findLast((p) => p.over === void 0 || p.turnNo !== void 0);
	const isLiveNow = log !== void 0 && (log.isTurnRunning && turnNo === log.turnNo || stamp !== void 0 && isPendingStart(stamp));
	const isLive = liveAtFirstDraw(turnNo, stamp?.at, isLiveNow);
	return {
		kind: "typed",
		header: {
			at: stamp?.at,
			turnNo,
			after: stamp?.after,
			day: stamp === void 0 ? "" : dayWord(stamp.at, prev?.at),
			isLive
		}
	};
}
function openingRows(o, text, width) {
	const key = `${JSON.stringify(o)}|${width}|${text}`;
	const had = laidOut.get(key);
	if (had !== void 0) return had;
	const rows = o.kind === "typed" ? [
		turnHeader(o.header, width),
		...messageCard(text, "typed", width),
		spineOnly()
	] : [...messageCard(text, o.kind, width, o.at), spineOnly()];
	rememberText(laidOut, key, rows, LAID_OUT_CHARS);
	return rows;
}
const LAID_OUT_CHARS = 1e6;
const laidOut = new Map();
const noticeRows = new Map();
const NOTICE_ROWS_MAX = 200;
function isFirstNoticeRow(taskId, row) {
	const first = noticeRows.get(taskId) ?? row;
	remember(noticeRows, taskId, first, NOTICE_ROWS_MAX);
	return first === row;
}
function durationLabel(ms) {
	const s = Math.max(0, Math.round(ms / 1e3));
	return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}
async function isAgentRow($, p) {
	const id = p.origin.kind === "task-notification" ? p.task?.id : void 0;
	const from = p.origin.kind === "peer" ? p.from?.name : void 0;
	if (id === void 0 && from === void 0) return false;
	const task = p.origin.kind === "task-notification" ? p.task : void 0;
	const isIt = (a) => a.id === id || task?.toolUseId !== void 0 && a.call === task.toolUseId || from !== void 0 && (a.name === from || a.called?.includes(from) === true);
	if ((await keptAgents($)).some(isIt)) return true;
	try {
		return (await $.agent.list()).some((a) => a.id === id || from !== void 0 && (a.name === from || a.type === from || a.description === from));
	} catch (error) {
		const notice = `agent list unavailable: ${String(error)}`;
		$.ui.log(notice, noticeSink());
		return false;
	}
}
function registerPrompt(on, options) {
	const isPreviewOn = options["pastePreview"] !== false;
	on("ui.render", { component: "UserMessage" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			if (e.surface !== "terminal" || e.props.text.length === 0) return next(e);
			if (e.props.origin.kind === "composer" && isQuietRow(e)) {
				const ui = $.ui.resolve(e);
				const o = await promptOpening($, e.requestId, e.props.text);
				const rows = openingRows(o, pasteText(e.props.text, e.props.isExpanded, isPreviewOn), textCells(e.viewport?.columns, !isFallbackRow(e)));
				return h(ui.Box, {
					flexDirection: "column",
					marginTop: o.kind === "typed" ? 1 : 0
				}, drawRows(ui, rows, "prompt"));
			}
			if (e.props.isExpanded) return next(e);
			const { Box, Text } = $.ui.resolve(e);
			if (isQuietRow(e) && await isAgentRow($, e.props)) return drawAgentNotice($, e, leftCells(e));
			const taskId = e.props.origin.kind === "task-notification" ? e.props.task?.id : void 0;
			if (taskId !== void 0 && !isFirstNoticeRow(taskId, e.requestId)) return h(Box, null);
			const newest = taskId === void 0 ? void 0 : await readTaskNotice($, taskId);
			const said = newest !== void 0 && newest.text.length > 0 ? newest.text : e.props.text.split("\n")[0] ?? "";
			const took = newest?.durationMs ?? e.props.task?.durationMs;
			if (e.props.origin.kind === "task-notification" && isOn()) return drawTaskNotice($, e, said, took);
			if (e.props.origin.kind === "task-notification") {
				const launched = /launched|started/i.test(said);
				const ms = took;
				return h(Box, { flexWrap: "nowrap" }, h(Box, { flexShrink: 0 }, h(Text, { color: launched ? C.accent : C.muted }, "◇ ")), h(Box, {
					flexShrink: 1,
					minWidth: 0
				}, h(Text, {
					color: C.text,
					wrap: "truncate-end"
				}, said)), ms !== void 0 && h(Box, { flexShrink: 0 }, h(Text, { color: C.muted }, ` · ${durationLabel(ms)}`)));
			}
			const lay = layout(e.viewport?.columns);
			if (e.props.origin.kind !== "composer" || lay === void 0) return next(e);
			const width = lay.width;
			const ui = $.ui.resolve(e);
			const claimed = claimPrompt(e.requestId, e.props.text, await readPrompts($));
			const rule = Rule(ui, claimed ? {
				text: fmtClock(claimed.at),
				color: C.muted
			} : void 0, void 0, ruleWidth(lay));
			const rows = pasteText(e.props.text, false, isPreviewOn).split("\n").flatMap((line) => line.startsWith("") || line.startsWith("") ? [line] : wrapPlain(line, width - 2));
			const shown = (row, i) => row.startsWith("") ? [h(Text, {
				key: `${i}.mark`,
				color: C.dim
			}, ` ${GLYPH.quote}`), h(Text, {
				key: `${i}.text`,
				color: C.textBright
			}, ` ${cutTitle(row.slice(1), width - 4)}`)] : row.startsWith("") ? h(Text, {
				key: `${i}.text`,
				color: C.muted
			}, `   ${row.slice(1)}`) : h(Text, {
				key: `${i}.text`,
				color: C.textBright
			}, ` ${row}`);
			return h(Box, { flexDirection: "column" }, h(Box, { marginTop: 1 }, rule), cell(ui, lay, {
				text: "you",
				color: C.text
			}, h(Text, { wrap: "wrap" }, rows.flatMap((row, i) => [
				...i > 0 ? ["\n"] : [],
				h(Text, {
					key: `${i}.rail`,
					color: C.accent
				}, G.rail),
				shown(row, i)
			])), 1));
		} finally {
			noteOwnTime($, "ui.render UserMessage", next.budget);
		}
	});
}
// hooks/transcript/research/sources.ts
function sourcesFrame(cites, width, listed = []) {
	const inner = width - 4;
	const all = [...cites, ...listed.map((l) => ({
		n: 0,
		url: l.url,
		title: l.title
	}))];
	const noW = cites.reduce((w, c) => Math.max(w, String(c.n).length), 1);
	const titles = sourceTitles(all);
	const titleW = Math.min(titles.reduce((w, t) => Math.max(w, vw(t)), 8), Math.floor(inner * .4));
	const urlW = Math.max(6, inner - noW - 2 - titleW - 2);
	const rows = all.map((c, i) => [
		c.n > 0 ? {
			t: `${pad(String(c.n), noW, "right")}  `,
			color: C.link
		} : {
			t: `${pad("·", noW, "right")}  `,
			color: C.dim
		},
		{
			t: `${pad(titles[i] ?? c.title, titleW)}  `,
			color: c.n > 0 ? C.textBright : C.muted
		},
		{
			t: clipLabel(sourceLabel(c.url), urlW),
			color: C.muted,
			href: c.url
		}
	]);
	return frameLines(width, "SOURCES", {
		t: [cites.length > 0 ? `${cites.length} cited` : "", listed.length > 0 ? `${listed.length} listed` : ""].filter((x) => x.length > 0).join(G.sep),
		color: C.muted
	}, rows);
}
// hooks/transcript/figure/tone.ts
const BOX = /[─-╿]/;
const BARS = /[█▃▄▅▆▇]/;
function isBarAt(chars, i) {
	let j = i + 1;
	while (chars[j] === "=" || chars[j] === "-") j++;
	return j > i + 1 && chars[j] === "]";
}
function toneRow(line) {
	const chars = graphemesOf(line);
	const hasBlocks = /[█▃▄▅▆▇▒]/.test(line);
	const parts = [];
	let inBar = false;
	const colorAt = (i) => {
		const ch = chars[i] ?? "";
		const prev = chars[i - 1];
		const next = chars[i + 1];
		if (ch === "[" && isBarAt(chars, i)) {
			inBar = true;
			return C.hairline;
		}
		if (inBar) {
			if (ch === "]") {
				inBar = false;
				return C.hairline;
			}
			return ch === "=" ? C.text : C.hairline;
		}
		if (BOX.test(ch) || ch === "|") return C.hairline;
		if (i === 0 && next === " " && ch === "+") return C.ok;
		if (i === 0 && next === " " && ch === "-" && /\w/.test(chars[2] ?? "")) return C.err;
		if (ch === "+") return C.hairline;
		if (ch === "-" && (prev === "-" || next === "-")) return C.hairline;
		switch (ch) {
			case "●":
			case "✓": return C.ok;
			case "✗":
			case "✕": return C.err;
			case "○":
			case "→": return C.muted;
			case "▾": return C.accent;
			case "–":
			case "░": return C.dim;
			case "▒": return C.warn;
			case "·": return hasBlocks ? C.err : C.dim;
			default: return BARS.test(ch) ? C.text : C.text;
		}
	};
	chars.forEach((ch, i) => {
		const color = colorAt(i);
		const last = parts[parts.length - 1];
		if (last !== void 0 && last.color === color) last.t += ch;
		else parts.push({
			t: ch,
			color
		});
	});
	return parts;
}
// hooks/transcript/figure/list.ts
const MARK_STEP = /^(\d{1,2})( {2,})(\S.*)$/;
const MARK_TIME = /^([●○◐◌▾✓✗✕•·])( {2,})(\S.*)$/u;
const STATELESS = new Set(["•", "·"]);
const LINK = /^│\s*$/;
const DESC = /^ {2,}\S/;
const DIRECTIVE = /^(repeat|back):\s*(.*)$/i;
const RANGE = /^(\d{1,2})\s*[-–]\s*(\d{1,2})\s*(.*)$/;
const JUMP = /^(\d{1,2})\s*(?:->|→)\s*(\d{1,2})\s*(.*)$/;
const DONE = new Set(["●", "✓"]);
function parseList(rows, closed) {
	const items = [];
	let kind;
	let repeat;
	let back;
	for (const row of rows) {
		const d = DIRECTIVE.exec(row);
		if (d !== null) {
			const m = ((d[1] ?? "").toLowerCase() === "repeat" ? RANGE : JUMP).exec((d[2] ?? "").trim());
			if (m === null) return void 0;
			const loop = {
				from: Number(m[1]),
				to: Number(m[2]),
				label: (m[3] ?? "").trim(),
				early: items.length === 0
			};
			if ((d[1] ?? "").toLowerCase() === "repeat") {
				if (repeat !== void 0 || loop.from > loop.to) return void 0;
				repeat = loop;
			} else {
				if (back !== void 0 || loop.to >= loop.from) return void 0;
				back = loop;
			}
			continue;
		}
		const step = MARK_STEP.exec(row);
		const time = step === null ? MARK_TIME.exec(row) : null;
		const mark = step ?? time;
		if (mark !== null) {
			const k = step !== null ? "steps" : "timeline";
			if (kind !== void 0 && kind !== k) return void 0;
			kind = k;
			const prev = items[items.length - 1];
			if (prev !== void 0) prev.next = true;
			items.push({
				mark: mark[1] ?? "",
				gap: mark[2] ?? "",
				title: mark[3] ?? "",
				desc: [],
				next: false
			});
			continue;
		}
		const cur = items[items.length - 1];
		if (row.length === 0) continue;
		if (cur === void 0) return void 0;
		if (LINK.test(row)) {
			cur.next = true;
			continue;
		}
		if (DESC.test(row)) {
			cur.desc.push(row.slice(1));
			continue;
		}
		return;
	}
	if (kind === void 0) return !closed && (repeat !== void 0 || back !== void 0) ? {
		kind: "steps",
		items,
		repeat,
		back
	} : void 0;
	if (kind === "timeline" && (repeat !== void 0 || back !== void 0)) return void 0;
	if (closed) {
		const nums = new Set(items.map((i) => Number(i.mark)));
		const ok = (l) => l === void 0 || nums.has(l.from) && nums.has(l.to);
		if (!ok(repeat) || !ok(back)) return void 0;
	}
	return {
		kind,
		items,
		repeat,
		back
	};
}
function countOf(list) {
	const n = list.items.length;
	if (list.kind === "steps") return `${n} ${n === 1 ? "step" : "steps"}`;
	const marks = list.items.map((i) => i.mark);
	if (marks.every((m) => STATELESS.has(m))) return `${n} ${n === 1 ? "item" : "items"}`;
	return `${marks.filter((m) => DONE.has(m)).length} of ${n} done`;
}
const BRACKET_MIN = 12;
function listLines$1(list, inner, narrow, closed) {
	const { items, repeat, back } = list;
	const index = (n) => items.findIndex((i) => Number(i.mark) === n);
	const maxCol = repeat === void 0 ? 0 : inner - 2 - vw(repeat.label);
	const bracket = repeat !== void 0 && repeat.early && !narrow && maxCol >= BRACKET_MIN ? repeat : void 0;
	const spaced = items.some((i) => i.desc.length > 0);
	let drawable = items.filter((i) => closed || i.next).length;
	if (bracket !== void 0 && !closed) {
		const to = index(bracket.to);
		const from = index(bracket.from);
		if (to < 0 || !(items[to]?.next ?? false)) drawable = Math.min(drawable, from < 0 ? drawable : from);
	}
	const out = [];
	let cut = false;
	items.slice(0, drawable).forEach((it, i) => {
		const last = closed && i === items.length - 1;
		const spine = {
			t: last ? " " : G.spine,
			color: C.rule
		};
		const jump = back !== void 0 && back.early && Number(it.mark) === back.from;
		const title = [
			...spaced ? [] : [{
				t: `${G.spine} `,
				color: C.rule
			}],
			{
				t: it.mark,
				color: list.kind === "steps" ? C.text : toneRow(it.mark)[0]?.color ?? C.text
			},
			{
				t: it.gap,
				color: C.text
			},
			...toneRow(it.title),
			...jump ? [{
				t: `  ↩ ${back.label.length > 0 ? back.label : "back"} to ${back.to}`,
				color: C.dim
			}] : []
		];
		out.push({
			parts: title,
			item: i,
			tail: false
		});
		for (const d of it.desc) {
			const lead = /^ */.exec(d)?.[0] ?? "";
			out.push({
				parts: [
					spine,
					{
						t: lead,
						color: C.text
					},
					...toneRow(d.slice(lead.length))
				],
				item: i,
				tail: false
			});
		}
		if (spaced && !last) out.push({
			parts: [spine],
			item: i,
			tail: true
		});
	});
	const span = bracket === void 0 ? [] : out.map((r, k) => ({
		r,
		k
	})).filter(({ r }) => {
		const n = Number(items[r.item]?.mark);
		return n >= bracket.from && n <= bracket.to && !(r.tail && n === bracket.to);
	}).map(({ k }) => k);
	const top = span[0] ?? -1;
	const h = span.length;
	const widest = Math.max(0, ...span.map((k) => partsWidth(out[k]?.parts ?? [])));
	const col = Math.min(widest + 2, maxCol);
	const mid = Math.floor((h - 1) / 2);
	const rows = out.map((r, k) => {
		const inSpan = bracket !== void 0 && k >= top && k < top + h;
		const wide = partsWidth(r.parts) > (inSpan ? col - 1 : inner);
		cut ||= wide;
		if (!inSpan || bracket === void 0) return r.parts;
		const at = k - top;
		const glyph = h === 1 ? "]" : at === 0 ? "┐" : at === h - 1 ? "┘" : at === mid ? "┤" : G.spine;
		return [
			...fitParts(r.parts, col),
			{
				t: glyph,
				color: C.rule
			},
			...at === mid ? [{
				t: ` ${bracket.label}`,
				color: C.dim
			}] : []
		];
	});
	const notes = [];
	if (repeat !== void 0 && bracket === void 0) notes.push([{
		t: `↺ ${repeat.from}–${repeat.to} repeat${repeat.label.length > 0 ? ` ${repeat.label}` : ""}`,
		color: C.dim
	}]);
	if (back !== void 0 && !back.early) notes.push([{
		t: `↩ ${back.from} ${back.label.length > 0 ? back.label : "back"} to ${back.to}`,
		color: C.dim
	}]);
	return {
		rows,
		notes,
		cut
	};
}
// hooks/transcript/figure/draw.ts
const WIDER_NOTE = "wider than window · ctrl+o";
function figureLines(f, width, narrow = false) {
	const inner = width - 4;
	const list = parseList(f.rows, f.closed);
	if (list !== void 0) {
		const { rows, notes, cut } = listLines$1(list, inner, narrow, f.closed);
		return [
			frameTop(width, f.title, f.closed ? {
				t: countOf(list),
				color: C.muted
			} : void 0),
			...rows.map((r) => frameRow(width, r)),
			...f.closed ? [frameBottom(width, cut ? {
				t: WIDER_NOTE,
				color: C.dim
			} : void 0), ...notes.map((n) => fitParts(n, width))] : []
		];
	}
	const wider = f.rows.some((r) => vw(r) > inner);
	return [
		frameTop(width, f.title, void 0),
		...f.rows.map((r) => frameRow(width, toneRow(vw(r) > inner ? clip(r, inner) : r))),
		...f.closed ? [frameBottom(width, wider ? {
			t: WIDER_NOTE,
			color: C.dim
		} : void 0)] : []
	];
}
// hooks/transcript/research/footnotes.ts
const NOTE_LEAD = `${G.hEdge.repeat(4)} `;
const NOTE_GAP = "   ";
const NOTE_MIN = 12;
function footnoteLines(cites, width, byTitle = false) {
	const lead = vw(NOTE_LEAD);
	const perLine = Math.max(1, Math.floor((width - lead + vw(NOTE_GAP)) / (NOTE_MIN + vw(NOTE_GAP))));
	const lines = [];
	const titles = byTitle ? sourceTitles(cites) : [];
	for (let at = 0; at < cites.length; at += perLine) {
		const chunk = cites.slice(at, at + perLine);
		const share = Math.floor((width - lead - vw(NOTE_GAP) * (chunk.length - 1)) / chunk.length);
		const parts = [{
			t: at === 0 ? NOTE_LEAD : " ".repeat(lead),
			color: C.hairline
		}];
		chunk.forEach((c, i) => {
			const title = titles[at + i] ?? c.title;
			const mark = c.n > 0 ? `${sup(c.n)} ` : "· ";
			const text = byTitle ? clip(title, Math.max(1, share - vw(mark))) : clipLabel(sourceLabel(c.url), Math.max(1, share - vw(mark)));
			if (i > 0) parts.push({
				t: NOTE_GAP,
				color: C.dim
			});
			parts.push({
				t: mark,
				color: c.n > 0 ? C.link : C.dim
			}, {
				t: text,
				color: C.muted,
				href: c.url
			});
		});
		lines.push(parts);
	}
	return lines;
}
const MIN_FIXED = 8;
const MIN_PROSE = 12;
const MAX_WORD_FLOOR = 24;
const SHORT_NUMBER = /^[−+-]?\d[\d,.]*%?$/;
function cellWords(runs) {
	const runWords = toWords(runs);
	const out = [];
	for (let i = 0; i < runWords.length; i++) {
		const word = runWords[i] ?? [];
		const next = runWords[i + 1];
		const text = word.map((r) => r.t).join("");
		if (next !== void 0 && word.every((r) => r.s === "plain") && text.length <= 4 && SHORT_NUMBER.test(text)) {
			out.push([
				...word,
				{
					t: " ",
					s: "plain"
				},
				...next
			]);
			i++;
		} else out.push(word);
	}
	return out;
}
const cellsWidth = (runs) => drawnWidth(runs);
function highestFit(lo, hi, fits) {
	let a = lo;
	let b = hi;
	while (a < b) {
		const mid = Math.ceil((a + b) / 2);
		if (fits(mid)) a = mid;
		else b = mid - 1;
	}
	return a;
}
function clipWidest(widths, fixedIdx, floorOf, excess) {
	const taken = (level) => fixedIdx.reduce((s, i) => s + Math.max(0, (widths[i] ?? 0) - Math.max(level, floorOf(i))), 0);
	const top = Math.max(0, ...fixedIdx.map((i) => widths[i] ?? 0));
	if (excess <= 0) return 0;
	if (taken(0) <= excess) {
		const all = taken(0);
		for (const i of fixedIdx) widths[i] = Math.min(widths[i] ?? 0, floorOf(i));
		return all;
	}
	const level = top - highestFit(0, top, (l) => taken(top - l) <= excess);
	let left = excess - taken(level);
	for (const i of fixedIdx) {
		const w = Math.min(widths[i] ?? 0, Math.max(level, floorOf(i)));
		widths[i] = w === level && floorOf(i) < level && left > 0 ? w - 1 : w;
		if (w === level && floorOf(i) < level && left > 0) left--;
	}
	return excess;
}
function layoutTable(t, room) {
	const natural = t.header.map((h, i) => Math.max(vw(h), ...t.rows.map((r) => cellsWidth(r[i]?.runs ?? [])), 1));
	const longest = t.header.map((_, i) => Math.max(1, ...t.rows.flatMap((r) => cellWords(r[i]?.runs ?? []).map((word) => word.reduce((n, x) => n + runWidth(x), 0)))));
	const least = natural.map((n, i) => t.kind[i] === "prose" ? Math.min(n, Math.max(MIN_PROSE, Math.min(longest[i] ?? 1, MAX_WORD_FLOOR))) : Math.min(n, MIN_FIXED));
	let first = natural.length;
	let need = least.reduce((a, b) => a + b, 0);
	while (first > 1 && need + 3 * (first - 1) > room) {
		need -= least[first - 1] ?? 0;
		first--;
	}
	for (let cols = first; cols >= 1; cols--) {
		const nat = natural.slice(0, cols);
		const kinds = t.kind.slice(0, cols);
		const proseIdx = kinds.flatMap((k, i) => k === "prose" ? [i] : []);
		const fixedIdx = kinds.flatMap((k, i) => k === "fixed" ? [i] : []);
		const widths = [...nat];
		const avail = room - 3 * (cols - 1);
		const floorOf = (i) => Math.min(nat[i] ?? 1, Math.max(MIN_PROSE, Math.min(longest[i] ?? 1, MAX_WORD_FLOOR)));
		const proseFloor = proseIdx.reduce((s, i) => s + floorOf(i), 0);
		let fixedSum = fixedIdx.reduce((s, i) => s + (nat[i] ?? 0), 0);
		fixedSum -= clipWidest(widths, fixedIdx, (i) => Math.min(nat[i] ?? 1, MIN_FIXED), fixedSum + proseFloor - avail);
		if (fixedSum + proseFloor > avail) {
			if (cols === 1) return {
				widths: [Math.max(1, room)],
				hidden: natural.length - 1
			};
			continue;
		}
		let left = avail - fixedSum;
		const proseNat = proseIdx.map((i) => nat[i] ?? 1);
		if (proseNat.reduce((a, b) => a + b, 0) > left) {
			const level = highestFit(1, Math.max(...proseNat), (l) => proseIdx.reduce((s, i, k) => s + Math.max(Math.min(proseNat[k] ?? 1, l), floorOf(i)), 0) <= left);
			proseIdx.forEach((i, k) => {
				widths[i] = Math.max(Math.min(proseNat[k] ?? 1, level), floorOf(i));
			});
			left -= proseIdx.reduce((s, i) => s + (widths[i] ?? 0), 0);
			for (const i of proseIdx.toSorted((a, b) => (nat[b] ?? 0) - (nat[a] ?? 0))) {
				if (left <= 0) break;
				const extra = Math.min(left, (nat[i] ?? 0) - (widths[i] ?? 0));
				if (extra > 0) {
					widths[i] = (widths[i] ?? 0) + extra;
					left -= extra;
				}
			}
		}
		return {
			widths,
			hidden: natural.length - cols
		};
	}
	return {
		widths: [Math.max(1, room)],
		hidden: natural.length - 1
	};
}
function streamLayout(b, room, live, held, isOffScreen, mayReflow = true) {
	const t = b.table;
	const fixed = (f) => ({
		table: {
			...t,
			align: f.align,
			kind: f.kind,
			nameFirst: f.align[0] === "left"
		},
		layout: {
			widths: f.widths,
			hidden: f.hidden
		},
		airy: false
	});
	if (!live) return held !== void 0 && (isOffScreen || !mayReflow) ? {
		drawn: fixed(held),
		hold: held
	} : {
		drawn: {
			table: t,
			layout: layoutTable(t, room),
			airy: true
		},
		hold: void 0
	};
	if (held !== void 0) return {
		drawn: fixed(held),
		hold: held
	};
	const basis = b.partial ? b.settled : t;
	if (basis !== void 0 && basis.rows.length > 0) {
		const f = {
			...layoutTable(basis, room),
			align: basis.align,
			kind: basis.kind
		};
		return {
			drawn: fixed(f),
			hold: f
		};
	}
	return {
		drawn: {
			table: t,
			layout: layoutTable(t, room),
			airy: false
		},
		hold: void 0
	};
}
function clipRuns(runs, n, force = false) {
	if (!force && cellsWidth(runs) <= n) return runs;
	const target = n - 1;
	const out = [];
	let used = 0;
	for (const r of runs) {
		const w = runWidth(r);
		if (used + w <= target) {
			out.push(r);
			used += w;
			continue;
		}
		const room = target - used - (r.s === "code" ? 2 : 0);
		if (room >= 1) out.push({
			t: r.s === "code" ? cut(r.t, room) : r.s === "label" ? cutLabel(r.t, room) : cutWords(r.t, room),
			s: r.s
		});
		break;
	}
	const last = out[out.length - 1];
	if (last !== void 0 && last.s !== "code") {
		const t = last.t.replace(/[\s.,;:!?·—–\-/]+$/u, "");
		if (t.length > 0) out[out.length - 1] = {
			...last,
			t
		};
		else out.pop();
	}
	out.push({
		t: "…",
		s: "plain"
	});
	return out;
}
function cut(s, n) {
	let out = "";
	let w = 0;
	for (const ch of graphemesOf(s)) {
		if (w + cellWidth(ch) > n) break;
		out += ch;
		w += cellWidth(ch);
	}
	return out;
}
function cellLines(cell, width, kind) {
	if (kind === "fixed" || cell.empty) {
		const only = cell.runs[0];
		if (isPathCell(cell) && only !== void 0) {
			const inner = only.s === "code" ? width - 2 : width;
			return [[{
				t: clipMiddle(only.t, Math.max(1, inner)),
				s: only.s
			}]];
		}
		return [clipRuns(cell.runs, width)];
	}
	const lines = wrapWords(cellWords(cell.runs), width).map((line) => line.flatMap((word, wi) => wi > 0 ? [{
		t: " ",
		s: "plain"
	}, ...word] : word));
	if (lines.length <= 4) return lines.map((l) => clipRuns(l, width));
	const kept = lines.slice(0, 3).map((l) => clipRuns(l, width));
	const rest = lines.slice(3).flatMap((l, i) => i > 0 ? [{
		t: " ",
		s: "plain"
	}, ...l] : l);
	return [...kept, clipRuns(rest, width, true)];
}
function cellAlign(cell, column) {
	if (cell === void 0 || cell.empty) return column;
	const text = plain(cell);
	if (MARK.test(text)) return column;
	if (NUMBER.test(text)) return "right";
	return "left";
}
function headerAlign(t, ci) {
	const column = t.align[ci] ?? "left";
	if (column !== "left") return column;
	const cells = t.rows.map((r) => r[ci]).filter((c) => c !== void 0 && !c.empty);
	const numbers = cells.filter((c) => NUMBER.test(plain(c))).length;
	return cells.length > 0 && numbers * 2 > cells.length ? "right" : column;
}
function padding(runs, width, align) {
	const gap = Math.max(0, width - cellsWidth(runs));
	if (align === "right") return [gap, 0];
	if (align === "center") return [Math.floor(gap / 2), gap - Math.floor(gap / 2)];
	return [0, gap];
}
// hooks/transcript/sites/reply/lines.tsx
const drawLines = ({ Box, Text }, lines, lineKey, gap) => h(Box, {
	key: lineKey,
	marginTop: gap
}, h(Text, { wrap: "wrap" }, lines.flatMap((line, li) => [...li > 0 ? ["\n"] : [], ...line.map((s, k) => h(Text, {
	key: `${li}.${k}`,
	color: s.color,
	...s.bg !== void 0 ? { backgroundColor: s.bg } : {},
	...s.bold ? { weight: "bold" } : {},
	...s.italic === true ? { italic: true } : {}
}, s.t))])));
const runsLine = ({ base, quiet }, line, room) => spansOf(clipRuns(line.flatMap((word, wi) => wi > 0 ? [{
	t: " ",
	s: "plain"
}, ...word] : word), room), base, quiet);
const listLines = (prose, p) => {
	const { width, quiet } = prose;
	return [...p.title !== void 0 ? [[{
		t: clip(p.title, width),
		color: quiet ? C.dim : C.textBright,
		bold: true
	}]] : [], ...p.items.flatMap((it, ii) => {
		const before = p.items.slice(0, ii).toReversed().find((x) => x.depth === 0);
		const switched = it.depth === 0 && before !== void 0 && before.marker === "·" !== (it.marker === "·");
		const lead = " ".repeat(it.depth * 2);
		const hang = vw(lead) + vw(it.marker) + 1;
		const room = Math.max(8, width - hang);
		const rows = it.runs.length === 0 ? [[]] : wrapWords(toWords(it.runs), room);
		return [...switched ? [[]] : [], ...rows.map((row, ri) => [{
			t: ri === 0 ? `${lead}${it.marker} ` : " ".repeat(hang),
			color: C.muted
		}, ...runsLine(prose, row, room)])];
	})];
};
const listGroups = (p) => {
	const groups = [];
	for (const it of p.items) {
		const last = groups[groups.length - 1];
		const head = last?.items.find((x) => x.depth === 0);
		if (last !== void 0 && (it.depth > 0 || head === void 0 || head.marker === "·" === (it.marker === "·")) && last !== void 0) last.items.push(it);
		else groups.push({
			title: groups.length === 0 ? p.title : void 0,
			items: [it],
			cites: []
		});
	}
	for (const g of groups) for (const c of g.items.flatMap((x) => x.cites)) if (!g.cites.some((y) => y.n === c.n)) g.cites.push(c);
	return groups;
};
// hooks/transcript/sites/reply/tables.tsx
const frozen = new Map();
const FROZEN_MAX = 2e3;
const tableLines = ({ table: t, layout: tableLayout, airy: mayAir }) => {
	const { widths, hidden } = tableLayout;
	const total = widths.reduce((a, b) => a + b, 0) + 3 * (widths.length - 1);
	const rowLines = (cells, isHeader) => {
		const per = widths.map((w, ci) => {
			const drawnCell = cells[ci] ?? {
				runs: [],
				color: C.text,
				empty: true
			};
			return cellLines({
				runs: drawnCell.runs,
				empty: drawnCell.empty
			}, w, isHeader ? "fixed" : t.kind[ci] ?? "fixed");
		});
		const height = Math.max(1, ...per.map((p) => p.length));
		return Array.from({ length: height }, (_, li) => widths.flatMap((w, ci) => {
			const drawnCell = cells[ci];
			const runs = per[ci]?.[li] ?? [];
			const column = t.align[ci] ?? "left";
			const [l, r] = padding(runs, w, isHeader ? headerAlign(t, ci) : cellAlign(drawnCell, column));
			const tail = ci < widths.length - 1 ? r + 3 : 0;
			const base = drawnCell?.empty ? C.dim : drawnCell?.color ?? C.text;
			return [
				...l > 0 ? [{
					t: " ".repeat(l),
					color: C.text
				}] : [],
				...spansOf(runs, base),
				...tail > 0 ? [{
					t: " ".repeat(tail),
					color: C.text
				}] : []
			];
		}));
	};
	const header = rowLines(t.header.map((h) => ({
		runs: [{
			t: h,
			s: "plain"
		}],
		color: C.muted,
		empty: false
	})), true);
	const body = t.rows.map((cells) => rowLines(cells.map((c, ci) => ({
		...c,
		color: ci === 0 && t.nameFirst ? C.textBright : C.text
	})), false));
	const wraps = body.map((r) => r.length > 1);
	const anyWraps = wraps.some((w) => w);
	const gapBefore = (ri) => ri > 0 && (mayAir ? anyWraps : wraps[ri] === true || wraps[ri - 1] === true);
	return [
		...header,
		[{
			t: "─".repeat(total),
			color: C.hairline
		}],
		...body.flatMap((r, ri) => gapBefore(ri) ? [[], ...r] : r),
		...hidden > 0 ? [[{
			t: `${hidden} ${hidden === 1 ? "column" : "columns"} hidden`,
			color: C.dim
		}]] : []
	];
};
function tableDraws(blocks, message, width, live, isOffScreen, tables) {
	let tableNo = 0;
	const plans = blocks.flatMap((b) => {
		if (b.kind !== "table") return [];
		const tableKey = `${message}|${tableNo++}|${width}|${b.table.header.join("␟")}`;
		return [{
			b,
			src: tables.get(b)?.block ?? b,
			key: tableKey,
			held: frozen.get(tableKey)
		}];
	});
	const decide = (mayReflow) => new Map(plans.map((p) => [p.b, {
		key: p.key,
		...streamLayout(p.src, width, live, p.held, isOffScreen, mayReflow)
	}]));
	const drawsOf = (m) => new Map([...m].map(([b, r]) => [b, r.drawn]));
	const decided = decide(false);
	for (const { key: tableKey, hold } of decided.values()) if (hold === void 0) frozen.delete(tableKey);
	else remember(frozen, tableKey, hold, FROZEN_MAX);
	return drawsOf(decided);
}
// hooks/transcript/sites/reply/blocks.tsx
function drawBlock(reply, b, blockKey, gap) {
	const { ui, lay, width, quiet, framed, tableDraws } = reply;
	const { cited, lists, tables } = reply.citations;
	const { Box, Markdown } = ui;
	const notesShown = (_key, n) => n > 0 && !framed;
	switch (b.kind) {
		case "table": {
			const drawn = tableDraws.get(b);
			if (drawn === void 0) return null;
			const lines = tableLines(drawn);
			const shown = new Set(lines.flatMap((l) => l.map((sp) => sp.t).join("").match(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g) ?? []));
			const notes = (tables.get(b)?.cites ?? []).filter((c) => shown.has(sup(c.n)));
			if (notes.length === 0) return drawLines(ui, lines, blockKey, gap);
			return h(Box, {
				key: blockKey,
				marginTop: gap,
				flexDirection: "column"
			}, drawLines(ui, lines, `${blockKey}-t`, 0), notesShown(blockKey, notes.length) && drawRows(ui, footnoteLines(notes, width), `${blockKey}-n`));
		}
		case "heading": return drawLines(ui, [[{
			t: clip(b.text, width),
			color: quiet ? C.dim : C.textBright,
			bold: true
		}]], blockKey, gap);
		case "para": return drawLines(ui, wrapWords(toWords(b.runs), width).map((line) => runsLine(reply, line, width)), blockKey, gap);
		case "figure": return h(Box, {
			key: blockKey,
			marginTop: gap,
			flexDirection: "column"
		}, drawRows(ui, figureLines(b, width, lay.narrow), `${blockKey}-f`));
		case "markdown": return h(Box, {
			key: blockKey,
			marginTop: gap,
			flexDirection: "column"
		}, h(Markdown, {
			text: b.text,
			dimColor: quiet
		}));
		case "list": {
			const p = lists.get(b);
			if (p === void 0) return null;
			return h(Box, {
				key: blockKey,
				marginTop: gap,
				flexDirection: "column"
			}, listGroups(p).map((g, gi) => h(Box, {
				key: `${blockKey}-g${gi}`,
				marginTop: gi > 0 ? 1 : 0,
				flexDirection: "column"
			}, drawLines(ui, listLines(reply, g), `${blockKey}-g${gi}-l`, 0), notesShown(`${blockKey}-g${gi}`, g.cites.length) && drawRows(ui, footnoteLines(g.cites, width), `${blockKey}-g${gi}-n`))));
		}
		case "cited":
		case "sources": {
			const c = cited.get(b);
			if (c === void 0) return b.kind === "cited" ? h(Box, {
				key: blockKey,
				marginTop: gap,
				flexDirection: "column"
			}, h(Markdown, {
				text: b.text,
				dimColor: quiet
			})) : null;
			const body = c.runs === void 0 ? [] : wrapWords(toWords(c.runs), width).map((line) => runsLine(reply, line, width));
			if (b.kind === "sources") {
				const rest = c.unmarked ?? [];
				if (framed || rest.length === 0) return null;
				return h(Box, {
					key: blockKey,
					marginTop: gap,
					flexDirection: "column"
				}, drawRows(ui, footnoteLines(rest.map((r) => ({
					n: 0,
					url: r.url,
					title: r.title
				})), width, true), `${blockKey}-n`));
			}
			return h(Box, {
				key: blockKey,
				marginTop: gap,
				flexDirection: "column"
			}, body.length > 0 && drawLines(ui, body, `${blockKey}-p`, 0), notesShown(blockKey, c.cites.length) && drawRows(ui, footnoteLines(c.cites, width, c.byTitle), `${blockKey}-n`));
		}
		default: return null;
	}
}
// hooks/transcript/activity/rule.ts
const wallOf = (steps) => steps.reduce((m, x) => Math.max(m, x.at + (x.ms ?? 0)), -1e400) - steps.reduce((m, x) => Math.min(m, x.at), 1e400);
function activityHead(list, id) {
	const me = list.find((x) => x.id === id);
	if (me === void 0 || me.turn === null) return void 0;
	const mine = list.filter((x) => x.turn === me.turn);
	if (mine[0]?.id !== id) return void 0;
	const n = mine.length;
	const count = `${n} ${n === 1 ? "step" : "steps"}`;
	if (mine.some((x) => x.ms === null)) return count;
	return `${count} · ${fmtDuration(wallOf(mine))}`;
}
const NOUNS = [
	[
		/^Read$/,
		"read",
		"reads"
	],
	[
		/^(Edit|MultiEdit|NotebookEdit)$/,
		"edit",
		"edits"
	],
	[
		/^Write$/,
		"write",
		"writes"
	],
	[
		/^(Bash|PowerShell)$/,
		"command",
		"commands"
	],
	[
		/^(Grep|Glob|WebSearch)$/,
		"search",
		"searches"
	],
	[
		/^WebFetch$/,
		"fetch",
		"fetches"
	],
	[
		/^(Agent|Task)$/,
		"agent",
		"agents"
	],
	[
		/^mcp__/,
		"mcp call",
		"mcp calls"
	]
];
function foldSummary(tools) {
	const counts = new Map();
	for (const t of tools) {
		const [, one, many] = NOUNS.find(([re]) => re.test(t ?? "")) ?? [
			/./,
			"other",
			"other"
		];
		const c = counts.get(one) ?? {
			n: 0,
			one,
			many
		};
		c.n++;
		counts.set(one, c);
	}
	return [...counts.values()].toSorted((a, b) => b.n - a.n).slice(0, 3).map((c) => `${c.n} ${c.n === 1 ? c.one : c.many}`).join(", ");
}
function foldOf(list, id, isBrowser) {
	const me = list.find((x) => x.id === id);
	if (me === void 0 || me.ms === null || me.turn === null) return void 0;
	const mine = list.filter((x) => x.turn === me.turn);
	if (mine.filter((x) => x.ms !== null).length <= 8) return void 0;
	const folded = [];
	for (const x of mine.slice(0, Math.max(0, mine.length - 5))) {
		if (x.ms === null || isBrowser(x.tool)) break;
		folded.push(x);
	}
	if (folded.length < 2 || !folded.some((x) => x.id === id)) return void 0;
	const wall = wallOf(folded);
	return {
		isAnchor: folded[0]?.id === id,
		count: folded.length,
		summary: foldSummary(folded.map((x) => x.tool)),
		failed: folded.filter((x) => x.ok === false).length,
		wall
	};
}
function foldRow(fold, width) {
	const result = fold.failed > 0 ? {
		text: `${fold.failed} fail`,
		color: C.err
	} : {
		text: "ok",
		color: C.ok
	};
	const took = fmtDuration(fold.wall);
	const roomWith = (cell) => width - 2 - vw(result.text) - vw(cell) - 2;
	const timeCell = roomWith(timeCellOf(took)) < 16 ? "" : timeCellOf(took);
	const room = Math.max(4, roomWith(timeCell));
	const text = clip(`${fold.count} earlier steps${fold.summary.length > 0 ? ` · ${fold.summary}` : ""}`, room);
	const gap = Math.max(2, width - 2 - vw(text) - vw(result.text) - vw(timeCell));
	return [
		{
			t: "◦ ",
			color: C.dim
		},
		{
			t: text,
			color: C.dim
		},
		{
			t: " ".repeat(gap),
			color: C.text
		},
		{
			t: result.text,
			color: result.color
		},
		{
			t: timeCell,
			color: C.muted
		}
	];
}
// hooks/transcript/activity/diff.ts
function diffTop(width, path, parts, meta) {
	const fixed = 12 + (parts.length > 0 ? 3 + vw(parts.map((p) => p.text).join(" ")) : 0) + vw(meta);
	const title = clipPath(path, Math.max(4, width - fixed - 2));
	const fill = Math.max(2, width - fixed - vw(title));
	return {
		title,
		fill,
		total: fixed + vw(title) + fill
	};
}
function diffRows(output) {
	const o = obj$2(output);
	const path = s$1(o?.["filePath"]);
	const patch = o?.["structuredPatch"];
	if (o === void 0 || path === void 0 || !Array.isArray(patch)) return void 0;
	const rows = [];
	if (patch.length === 0) {
		const content = s$1(o["content"]);
		if (content === void 0) return void 0;
		content.replace(/\n$/, "").split("\n").forEach((t, k) => rows.push({
			kind: "add",
			no: k + 1,
			text: t
		}));
		return {
			path,
			rows,
			adds: rows.length,
			dels: 0
		};
	}
	let adds = 0;
	let dels = 0;
	patch.forEach((h, hi) => {
		const hunk = obj$2(h);
		const lines = hunk?.["lines"];
		let oldNo = num(hunk?.["oldStart"]) ?? 0;
		let newNo = num(hunk?.["newStart"]) ?? 0;
		if (!Array.isArray(lines)) return;
		if (hi > 0) rows.push({
			kind: "gap",
			no: void 0,
			text: ""
		});
		for (const l of lines) {
			if (typeof l !== "string") continue;
			const body = l.slice(1);
			if (l.startsWith("+")) {
				rows.push({
					kind: "add",
					no: newNo++,
					text: body
				});
				adds++;
			} else if (l.startsWith("-")) {
				rows.push({
					kind: "del",
					no: oldNo++,
					text: body
				});
				dels++;
			} else if (l.startsWith("\\")) continue;
			else {
				rows.push({
					kind: "ctx",
					no: newNo++,
					text: body
				});
				oldNo++;
			}
		}
	});
	return rows.length > 0 ? {
		path,
		rows,
		adds,
		dels
	} : void 0;
}
// hooks/transcript/draw/diff.tsx
const drawDiff = (ui, diff, width) => {
	const { Box, Text } = ui;
	const inner = width - 4;
	const shown = diff.rows.length > 12 ? diff.rows.slice(0, 11) : diff.rows;
	const more = diff.rows.length - shown.length;
	const noW = Math.max(2, ...diff.rows.map((r) => String(r.no ?? "").length));
	const meta = `${diff.rows.filter((r) => r.kind !== "gap").length} lines`;
	const parts = changeParts(diff.adds, diff.dels);
	const { title, fill } = diffTop(width, relPath(diff.path, sessionCwd()), parts, meta);
	const edge = (body, k) => h(Text, {
		key: k,
		wrap: "truncate"
	}, h(Text, { color: C.hairline }, `${G.vEdge} `), body, h(Text, { color: C.hairline }, ` ${G.vEdge}`));
	return h(Box, {
		flexDirection: "column",
		marginTop: 1,
		marginBottom: 1
	}, h(Text, { wrap: "truncate" }, h(Text, { color: C.ruleStrong }, G.cross), h(Text, { color: C.hairline }, `${G.hEdge.repeat(2)} `), frameLabel(title, [...parts.length > 0 ? [{
		t: " · ",
		color: C.muted
	}] : [], ...parts.flatMap((p, i) => [...i > 0 ? [{
		t: " ",
		color: C.text
	}] : [], {
		t: p.text,
		color: p.color
	}])]).map((p, i) => h(Text, {
		key: `l${i}`,
		color: p.color
	}, p.t)), h(Text, { color: C.hairline }, ` ${G.hEdge.repeat(fill)} `), h(Text, { color: C.muted }, meta), h(Text, { color: C.hairline }, " "), h(Text, { color: C.ruleStrong }, G.cross)), shown.map((r, i) => {
		if (r.kind === "gap") return edge(h(Text, { color: C.dim }, pad(`${" ".repeat(noW)}   ⋯`, inner)), `d${i}`);
		const sign = r.kind === "add" ? "+" : r.kind === "del" ? "−" : " ";
		const color = r.kind === "add" ? C.add : r.kind === "del" ? C.del : C.text;
		const body = pad(r.text.replace(/\t/g, "  "), inner - noW - 3);
		return edge([
			h(Text, {
				key: "n",
				color: C.muted
			}, pad(String(r.no ?? ""), noW, "right")),
			h(Text, {
				key: "s",
				color
			}, ` ${sign} `),
			h(Text, {
				key: "b",
				color
			}, body)
		], `d${i}`);
	}), more > 0 && edge([h(Text, {
		key: "m",
		color: C.dim
	}, `${G.hEdge.repeat(2)} ${more} more lines ${G.hEdge.repeat(2)}  `), h(Text, {
		key: "k",
		color: C.muted
	}, pad("ctrl+o", inner - vw(`${G.hEdge.repeat(2)} ${more} more lines ${G.hEdge.repeat(2)}  `)))], "more"), h(Text, { wrap: "truncate" }, h(Text, { color: C.ruleStrong }, G.cross), h(Text, { color: C.hairline }, G.hEdge.repeat(width - 2)), h(Text, { color: C.ruleStrong }, G.cross)));
};
// hooks/transcript/outcome.ts
function previousRun(runs, id) {
	const i = runs.findIndex((r) => r.id === id);
	if (i <= 0) return void 0;
	const me = runs[i];
	return runs.slice(0, i).toReversed().find((r) => r.runner === me?.runner);
}
function testsFrame(width, run, prev, ms) {
	const inner = width - 4;
	const total = run.passed + run.failed + run.skipped;
	const shown = [
		{
			n: run.passed,
			label: "passed",
			color: C.textBright
		},
		{
			n: run.failed,
			label: "failed",
			color: C.err
		},
		{
			n: run.skipped,
			label: "skipped",
			color: C.textBright
		}
	].filter((c, i) => c.n > 0 || i === 0 && total === 0);
	const counts = shown.flatMap((c, i) => [{
		t: String(c.n),
		color: c.color,
		bold: true
	}, {
		t: ` ${c.label}${i < shown.length - 1 ? "    " : ""}`,
		color: C.muted
	}]);
	const share = (n) => total === 0 ? 0 : Math.round(inner * n / total);
	const red = run.failed > 0 ? Math.max(1, share(run.failed)) : 0;
	const green = Math.min(inner - red, share(run.passed));
	const rail = [
		{
			t: "━".repeat(green),
			color: C.ok
		},
		{
			t: "━".repeat(red),
			color: C.err
		},
		{
			t: "─".repeat(Math.max(0, inner - green - red)),
			color: C.hairline
		}
	];
	const same = prev !== void 0 && prev.passed === run.passed && prev.failed === run.failed && prev.skipped === run.skipped;
	const delta = prev === void 0 || same ? [] : [[{
		t: `was ${prev.passed} passed${prev.failed > 0 ? ` · ${prev.failed} failing` : ""}${prev.skipped > 0 ? ` · ${prev.skipped} skipped` : ""}`,
		color: C.dim
	}]];
	const took = ms === null ? "" : fmtDuration(ms);
	const foot = [{
		t: run.runner,
		color: C.muted
	}, {
		t: took.length > 0 ? pad(took, Math.max(0, inner - vw(run.runner)), "right") : "",
		color: C.muted
	}];
	return frameLines(width, "TESTS", run.failed > 0 ? {
		t: `${run.failed} failing`,
		color: C.err
	} : {
		t: "all passing",
		color: C.ok
	}, [
		counts,
		rail,
		...delta,
		foot
	]);
}
const turnIn = (stepList) => (x) => x.turn ?? stepList.find((s) => s.id === x.id)?.turn ?? null;
function cardCalls(stepList, runs, shipList) {
	const turnOf = turnIn(stepList);
	const lastPerTurn = (list) => {
		const out = new Map();
		for (const x of list) out.set(turnOf(x) ?? `solo:${x.id}`, x.id);
		return [...out.values()];
	};
	return new Set([...lastPerTurn(runs), ...lastPerTurn(shipList)]);
}
function mergeShips(stepList, shipList, id) {
	const turnOf = turnIn(stepList);
	const upTo = shipList.slice(0, shipList.findIndex((x) => x.id === id) + 1);
	const me = upTo[upTo.length - 1];
	const turn = me === void 0 ? null : turnOf(me);
	const mine = turn === null ? upTo.filter((x) => x.id === id) : upTo.filter((x) => turnOf(x) === turn);
	if (mine.length === 0) return void 0;
	const last = (k) => mine.toReversed().find((x) => x[k] !== void 0)?.[k];
	const commit = last("commit");
	const push = last("push");
	const pr = last("pr");
	return {
		id,
		...commit ? { commit } : {},
		...push ? { push } : {},
		...pr ? { pr } : {}
	};
}
const LABEL_W = 8;
const label = (t) => ({
	t: pad(t, LABEL_W),
	color: C.muted
});
function shippedFrame(width, ship) {
	const inner = width - 4;
	const rows = [];
	if (ship.commit !== void 0) {
		const c = ship.commit;
		rows.push([
			label("commit"),
			{
				t: c.sha,
				color: C.accent
			},
			{
				t: `  ${c.subject}`,
				color: C.textBright
			}
		]);
		const change = changeParts(c.adds, c.dels);
		if (change.length > 0 || c.files > 0) rows.push([
			label("change"),
			...change.flatMap((p, i) => [...i > 0 ? [{
				t: " ",
				color: C.text
			}] : [], {
				t: p.text,
				color: p.color
			}]),
			...c.files > 0 ? [{
				t: `${change.length > 0 ? " · " : ""}${c.files} ${c.files === 1 ? "file" : "files"}`,
				color: C.muted
			}] : []
		]);
	}
	if (ship.push !== void 0) rows.push([label("push"), {
		t: `${ship.push.from} → ${ship.push.to}`,
		color: C.text
	}]);
	if (ship.pr !== void 0) {
		const p = ship.pr;
		const branches = p.head !== void 0 || p.base !== void 0 ? `  ${p.head ?? "this branch"} → ${p.base ?? "default"}` : "";
		rows.push([
			label("pr"),
			{
				t: `#${p.n}`,
				color: C.textBright
			},
			{
				t: branches,
				color: C.text
			}
		]);
		rows.push([{
			t: " ".repeat(LABEL_W),
			color: C.text
		}, {
			t: clipLabel(sourceLabel(p.url), inner - LABEL_W),
			color: C.muted,
			href: p.url
		}]);
	}
	return frameLines(width, "SHIPPED", {
		t: ship.pr !== void 0 ? "PR open" : ship.push !== void 0 ? "pushed" : "committed",
		color: C.ok
	}, rows);
}
// hooks/transcript/states.ts
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v) => isRecord(v) ? v : void 0;
function planLine(width, output, path) {
	const o = obj(output);
	if (o === void 0 || o["awaitingLeaderApproval"] === true) return void 0;
	const file = typeof o["filePath"] === "string" && o["filePath"].trim().length > 0 ? path(o["filePath"]) : void 0;
	if (file === void 0) return void 0;
	const head = "plan approved · ";
	return [{
		t: `${head}${clipPathTail(file, Math.max(4, width - vw(head)))}`,
		color: C.dim
	}];
}
function clipPathTail(p, n) {
	if (vw(p) <= n) return p;
	const parts = p.split("/");
	let tail = parts[parts.length - 1] ?? p;
	for (let i = parts.length - 2; i >= 0; i--) {
		const next = `${parts[i]}/${tail}`;
		if (vw(`…/${next}`) > n) break;
		tail = next;
	}
	return vw(`…/${tail}`) <= n ? `…/${tail}` : clip(tail, n);
}
function todosOf(output) {
	const list = obj(output)?.["newTodos"];
	if (!Array.isArray(list) || list.length === 0) return void 0;
	const out = [];
	for (const t of list) {
		const o = obj(t);
		const content = o?.["content"];
		const status = o?.["status"];
		if (typeof content !== "string" || status !== "pending" && status !== "in_progress" && status !== "completed") return void 0;
		out.push({
			content: content.replace(/\s+/g, " ").trim(),
			status
		});
	}
	return out;
}
const LIVE = "in progress";
function tasksFrame(width, output) {
	const todos = todosOf(output);
	if (todos === void 0) return void 0;
	const inner = width - 4;
	const done = todos.filter((t) => t.status === "completed").length;
	const rows = todos.map((t) => {
		if (t.status === "completed") return [{
			t: "[x]  ",
			color: C.ok
		}, {
			t: t.content,
			color: C.text
		}];
		if (t.status === "in_progress") {
			const room = Math.max(4, inner - 5 - vw(LIVE) - 2);
			const text = clip(t.content, room);
			return [
				{
					t: "[>]  ",
					color: C.accent
				},
				{
					t: pad(text, room),
					color: C.textBright
				},
				{
					t: `  ${LIVE}`,
					color: C.muted
				}
			];
		}
		return [{
			t: "[ ]  ",
			color: C.muted
		}, {
			t: t.content,
			color: C.textBright
		}];
	});
	const label = pad(`${Math.round(done / todos.length * 100)}%`, 4, "right");
	const rail = Math.max(4, inner - vw(label) - 3);
	const fill = Math.round(rail * done / todos.length);
	return frameLines(width, "TASKS", {
		t: `${done} / ${todos.length}`,
		color: C.muted
	}, [
		...rows,
		[],
		[
			{
				t: "━".repeat(fill),
				color: C.accent
			},
			{
				t: "─".repeat(rail - fill),
				color: C.hairline
			},
			{
				t: `   ${label}`,
				color: C.muted
			}
		]
	]);
}
// hooks/transcript/sites/tools/quiet.ts
const strip = (v) => typeof v === "string" ? stripNoise(v) : v;
function quietOutput(tool, output) {
	if (tool !== "Bash" && tool !== "PowerShell" || !isObject$1(output)) return output;
	const o = output;
	if (strip(o["stdout"]) === o["stdout"] && strip(o["stderr"]) === o["stderr"]) return output;
	return {
		...o,
		stdout: strip(o["stdout"]),
		stderr: strip(o["stderr"])
	};
}
const quietEvent = (e) => {
	const output = quietOutput(e.props.tool, e.props.output);
	return output === e.props.output ? e : {
		...e,
		props: {
			...e.props,
			output
		}
	};
};
// hooks/transcript/sites/tools/result.tsx
const OWN = new Set([
	"Read",
	"Edit",
	"MultiEdit",
	"NotebookEdit",
	"Write",
	"Bash",
	"PowerShell",
	"Grep",
	"Glob",
	"WebFetch",
	"WebSearch",
	"Agent",
	"Task",
	"TodoWrite",
	"Skill",
	"AskUserQuestion",
	"ExitPlanMode",
	"EnterPlanMode",
	"TaskCreate",
	"TaskUpdate"
]);
const OWN_RESULT = (tool) => OWN.has(tool) || mcpName(tool) !== void 0;
const cardLines = new Map();
const CARDS_MAX = 300;
const framedCalls = new Map();
const FRAMED_MAX = 2e3;
function isFramed(id) {
	return framedCalls.has(id);
}
function frozenCard(key, ready, make) {
	const held = cardLines.get(key);
	if (held !== void 0) return held;
	const lines = make();
	if (ready) remember(cardLines, key, lines, CARDS_MAX);
	return lines;
}
function registerToolResult(on) {
	on("ui.render", { component: "ToolResult" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			const lay = layout(e.viewport?.columns);
			const width = lay?.width;
			const { tool, output, isErrored } = e.props;
			const quiet = () => quietEvent(e);
			if (e.surface === "terminal" && e.props.isExpanded === true && await isUnfoldedResult($, e.props.tool_use_id)) return $.ui.resolve(e).Box({});
			if (e.surface !== "terminal" || e.props.isExpanded || lay === void 0 || width === void 0) return next(quiet());
			if (isQuietRow(e)) return $.ui.resolve(e).Box({});
			const ui = $.ui.resolve(e);
			const { Box } = ui;
			const engine = async () => engineInGutter(ui, await next(quiet()), void 0, lay, false);
			if (foldOf(await readSteps($), e.props.tool_use_id, isBrowserTool) !== void 0) return h(Box, null);
			if (!OWN_RESULT(tool)) return engine();
			if (tool === "Bash" || tool === "PowerShell") {
				const id = e.props.tool_use_id;
				const stepList = await readSteps($);
				const runs = await readTestRuns($);
				const shipList = await readShips($);
				const shows = cardCalls(stepList, runs, shipList).has(id);
				const run = shows ? runs.find((r) => r.id === id) : void 0;
				const ship = shows && shipList.some((x) => x.id === id) ? mergeShips(stepList, shipList, id) : void 0;
				if (run === void 0 && ship === void 0) framedCalls.delete(id);
				if (run !== void 0 || ship !== void 0) {
					const ms = stepList.find((x) => x.id === id)?.ms ?? null;
					const cards = frozenCard(`${id}|${width}`, ms !== null, () => [...run !== void 0 ? [testsFrame(width, run, previousRun(runs, id), ms)] : [], ...ship !== void 0 ? [shippedFrame(width, ship)] : []]);
					remember(framedCalls, id, true, FRAMED_MAX);
					return inGrid(ui, void 0, lay, cards.map((l, i) => h(Box, { key: `card${i}` }, drawFrame(ui, l))));
				}
			}
			if (isErrored) return h(Box, null);
			if (tool === "Edit" || tool === "MultiEdit" || tool === "Write") {
				const diff = typeof output === "object" && output !== null && output.type === "create" ? diffRows(output) : void 0;
				return diff !== void 0 && diff.rows.length < 12 ? inGrid(ui, void 0, lay, drawDiff(ui, diff, width)) : h(Box, null);
			}
			if (tool === "Bash" || tool === "PowerShell") {
				const o = isObject$1(output) ? output : void 0;
				if (o === void 0 || o["isImage"] === true || o["backgroundTaskId"] !== void 0 || o["persistedOutputPath"] !== void 0 || o["rawOutputPath"] !== void 0 || o["structuredContent"] !== void 0) return engine();
				return h(Box, null);
			}
			if (tool === "ExitPlanMode") {
				const line = planLine(width, output, (p) => relPath(p, sessionCwd()));
				return line === void 0 ? engine() : inGrid(ui, void 0, lay, drawParts(ui, line, "plan"));
			}
			if (tool === "TodoWrite") {
				const lines = tasksFrame(width, output);
				if (lines === void 0) return engine();
				remember(framedCalls, e.props.tool_use_id, true, FRAMED_MAX);
				return inGrid(ui, void 0, lay, drawFrame(ui, lines));
			}
			return h(Box, null);
		} finally {
			noteOwnTime($, "ui.render ToolResult", next.budget);
		}
	});
}
// hooks/transcript/sites/reply/message.ts
const replyGaps = new Map();
const drawnMessages = new Map();
const sameMessage = new Map();
const messageOf = (request, key, turn) => {
	const had = sameMessage.get(request);
	if (had !== void 0) return had;
	let owner = request;
	for (const [r, m] of drawnMessages) if (r !== request && m.turn === turn && sameKey(m.key, key)) owner = sameMessage.get(r) ?? r;
	remember(sameMessage, request, owner, 2e3);
	return owner;
};
const GAPS_MAX = 2e3;
function drawnAs(request, drawn) {
	remember(drawnMessages, request, drawn, 2e3);
}
function replyGap(message, prev, turn) {
	const held = replyGaps.get(message);
	const gap = held ?? (prev !== void 0 && prev.kind === "tool" && prev.turn === turn && isFramed(prev.key) ? 0 : 1);
	if (held === void 0) remember(replyGaps, message, gap, GAPS_MAX);
	return gap;
}
// hooks/transcript/sites/reply/narration.ts
async function isHiddenNarration($, text, row, quietFlow, running) {
	const key = `${row}␟${running ?? ""}␟${text}`;
	const known = scanned.get(quietFlow)?.get(key);
	if (known !== void 0) return known;
	const at = textAt(quietFlow, firstKey(text.replace(/…$/, "")));
	const block = quietFlow[at];
	const nextTool = block === void 0 ? void 0 : quietFlow.slice(at + 1).find((f) => f.turn === block.turn && f.kind === "tool");
	const isStart = isStartRow(row, running !== void 0);
	const isUndecided = running !== void 0 && !isStart && (block === void 0 || block.turn === running) && !ASKS_THE_PERSON.has(nextTool?.tool ?? "");
	if (at >= 0) {
		const is = isNarrationAt(quietFlow, at) || isUndecided;
		const answers = scanned.get(quietFlow) ?? new Map();
		answers.set(key, is);
		scanned.set(quietFlow, answers);
		return is;
	}
	return isUndecided || await isNarrationRow($, row);
}
const scanned = new WeakMap();
// hooks/transcript/sites/reply/summary.tsx
async function drawSummary($, e, lay) {
	const width = lay.width;
	const sui = $.ui.resolve(e);
	const { Text } = sui;
	const plain = e.props.text.replace(/\s+/g, " ").trim();
	const rows = wrapPlain(plain, width);
	const key = plain.replace(/…$/, "").trim();
	const label = e.props.isFirstOfReply && key.length >= 20 && isTurnOpener(await readFirstTexts($), key, void 0) ? "claude" : "";
	return cell(sui, lay, claude(label.length > 0), h(Text, {
		color: C.dim,
		wrap: "wrap"
	}, rows.join("\n")), 1);
}
// hooks/transcript/sites/reply/reply.tsx
const THOUGHT_SHOWN_MS = 1e3;
function registerReply(on) {
	on("ui.render", { component: "AssistantMessage" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			if (isOn() && e.props.isSummary === true) return $.ui.resolve(e).Box({});
			const lay = layout(e.viewport?.columns);
			if (e.surface !== "terminal" || e.props.text.trim().length === 0 || lay === void 0) return next(e);
			const key = keptKey(e);
			const kept = keptRows.get(key);
			if (kept !== void 0 && await isUnchanged($, kept)) {
				if (kept.drawn !== void 0) drawnAs(e.requestId, kept.drawn);
				return kept.tree;
			}
			const noted = {};
			const trace = openTrace();
			let tree;
			try {
				tree = await drawReply($, e, lay, noted);
			} finally {
				closeTrace(trace);
			}
			if (tree === void 0) return next(e);
			if (!trace.isSpoilt) rememberText(keptRows, key, {
				tree,
				versions: [...trace.versions],
				...noted
			}, KEPT_CHARS);
			return tree;
		} finally {
			noteOwnTime($, "ui.render AssistantMessage", next.budget);
		}
	});
}
const keptRows = new Map();
const KEPT_CHARS = 1e6;
const keptKey = (e) => [
	e.requestId,
	e.viewport?.columns,
	e.viewport?.isFullscreen,
	leftKey(e),
	e.props.isFirstOfReply,
	e.props.isSummary,
	e.props.onScreen === null,
	e.props.text
].join("␟");
async function isUnchanged($, kept) {
	const trace = openTrace();
	try {
		await Promise.all(kept.versions.map(([source]) => readSource($, source)));
	} finally {
		closeTrace(trace);
	}
	return !trace.isSpoilt && kept.versions.every(([source, version]) => trace.versions.has(source) && Object.is(trace.versions.get(source), version));
}
async function readSource($, source) {
	if (source === "flow") await readFlow($);
	else if (source === "flowNow") await flowNow($);
	else if (source === "streaming") await readStreaming($);
	else if (source === "turn") await readTurn($);
	else if (source === "firstTexts") await readFirstTexts($);
	else if (source === "openers") await readOpeners($);
	else if (!await readCockpitSource($, source)) throw new Error(`reply: no reader for ${source}`);
}
async function drawReply($, e, lay, noted) {
	const sentence = await drawUnfoldedSentence($, e, firstKey(e.props.text), leftCells(e));
	if (sentence !== void 0) return sentence;
	const [blocksSoFar, live, turnNow, running] = await Promise.all([
		readFlow($),
		readStreaming($),
		readTurn($),
		runningTurn($)
	]);
	if (isQuietRow(e) && await isHiddenNarration($, e.props.text, e.requestId, blocksSoFar, running)) {
		const { Box } = $.ui.resolve(e);
		return h(Box, null);
	}
	const width = lay.width;
	if (e.props.isSummary === true) return drawSummary($, e, lay);
	const blocks = blocksOf(e.props.text);
	if (blocks.length === 0) return;
	const ui = $.ui.resolve(e);
	const { Box, Text, Markdown } = ui;
	const isOffScreen = e.props.onScreen === null;
	const key = firstKey(e.props.text);
	const isLiveBlock = live && !isStartRow(e.requestId, live);
	const place = flowPlace(blocksSoFar, (f) => f.kind === "text" && f.key === key, false, turnNow) ?? flowPlace(blocksSoFar, (f) => f.kind === "text" && (!isLiveBlock || f.turn === turnNow) && sameKey(f.key, key), isLiveBlock, turnNow);
	const message = messageOf(e.requestId, key, place?.turn ?? null);
	noted.drawn = {
		key,
		turn: place?.turn ?? null
	};
	drawnAs(e.requestId, noted.drawn);
	const earlier = place === void 0 ? [] : turnCites(blocksSoFar, place.turn, place.at);
	const citations = citationsFor(e.requestId, blocks, earlier);
	const { cited, lists, tables, mine, mineListed, listsHere } = citations;
	const framed = place !== void 0 && blocksSoFar.slice(0, place.at).some((f) => f.turn === place.turn && f.kind === "tool" && isWebTool(f.tool));
	const citesHere = listsHere || [
		...cited.values(),
		...lists.values(),
		...tables.values()
	].some((x) => x.cites.length > 0);
	const drawsFrame = framed && citesHere && mine.length + mineListed.length > 0;
	const quiet = place !== void 0 && blocksSoFar.slice(place.at + 1).some((f) => f.turn === place.turn && f.kind === "tool");
	const reply = {
		ui,
		lay,
		width,
		quiet,
		base: quiet ? C.dim : C.text,
		framed,
		citations,
		tableDraws: tableDraws(blocks, message, width, live, isOffScreen, tables)
	};
	const segments = [];
	for (const b of blocks) {
		const last = segments[segments.length - 1];
		if (b.kind === "wide") segments.push({
			wide: true,
			text: b.text
		});
		else if (last !== void 0 && !last.wide) last.blocks.push(b);
		else segments.push({
			wide: false,
			blocks: [b]
		});
	}
	const isQuietLeft = isQuietRow(e);
	const receipts = isQuietLeft ? await receiptsNow($) : [];
	const isOpener = isQuietLeft ? place === void 0 ? endsKeptTurn(receipts, e.requestId) : isQuietOpenerAt(blocksSoFar, place.at) : e.props.isFirstOfReply && isTurnOpener(await readFirstTexts($), e.props.text, place?.turn);
	const capsRow = isOpener && !isQuietLeft ? await openerCaps($, (o) => inTurn(o.turn, place?.turn) && sameKey(o.key, key), width) : void 0;
	const label = isOpener && capsRow === void 0 ? "claude" : "";
	const opensWide = segments[0]?.wide === true;
	const above = browserOpenAbove(blocksSoFar, place);
	const prev = place !== void 0 && place.at > 0 ? blocksSoFar[place.at - 1] : void 0;
	const gap = replyGap(message, prev, place?.turn);
	const opening = isQuietLeft ? await drawAnswerCapsule($, e, place === void 0 ? void 0 : blocksSoFar[place.at]?.key, place?.turn, leftCells(e)) : void 0;
	const capsule = opening?.capsule;
	const endsTurn = place !== void 0 && !blocksSoFar.slice(place.at + 1).some((f) => f.turn === place.turn && f.kind === "text");
	const receipt = isQuietLeft ? await drawAnswerReceipt($, e, place?.turn ?? null, endsTurn, leftCells(e), receipts) : void 0;
	if (isQuietLeft) {
		const cells = leftCells(e);
		const thought = isOpener ? await openerThought($, (o) => inTurn(o.turn, place?.turn)) : 0;
		const { body, notes } = claudeFootnotes(e.props.text);
		const isLaunchAbove = prev?.kind === "tool" && prev.turn === place?.turn && prev.launch === true;
		const rows = [
			...thought >= THOUGHT_SHOWN_MS ? [
				...isLaunchAbove ? [spineOnly()] : [],
				thoughtRow(thought),
				spineOnly()
			] : [],
			...prev?.kind === "tool" && prev.turn === place?.turn && thought < THOUGHT_SHOWN_MS && (drewEventRows(prev.key) || isLaunchAbove) ? [spineOnly()] : [],
			...answerRows(body, {
				width: cells,
				hasLead: isOpener,
				blockWidth: leftBlockCells(e)
			}),
			...notes.length > 0 ? [spineOnly(), ...footnoteRows(notes, cells)] : [],
			...receipt === void 0 ? [spineOnly()] : []
		];
		return h(Box, { flexDirection: "column" }, capsule !== void 0 && capsule, capsule !== void 0 && drawRows(ui, [spineOnly()], "gap"), drawRows(ui, rows, "answer"), receipt);
	}
	return h(Box, { flexDirection: "column" }, above > 0 && closeRow(ui, lay, above), h(Box, {
		flexDirection: "column",
		marginTop: opening?.isAfterEvent === true ? 0 : gap
	}, capsule !== void 0 && h(Box, { marginBottom: 1 }, capsule), capsRow !== void 0 && h(Box, { marginBottom: 1 }, cell(ui, lay, claude(true), drawParts(ui, capsRow, "caps"))), (opensWide || lay.narrow) && label.length > 0 && h(Text, { color: C.accent }, label), segments.map((seg, si) => seg.wide ? h(Box, {
		key: `seg-${si}`,
		marginTop: si > 0 || opensWide && label.length > 0 ? 1 : 0,
		width: "100%"
	}, h(Markdown, { text: seg.text })) : cell(ui, lay, claude(si === 0 && label.length > 0 && !lay.narrow), seg.blocks.map((b, i) => drawBlock(reply, b, `blk-${si}-${i}`, i > 0 ? 1 : 0)), si > 0 ? 1 : 0, `seg-${si}`)), drawsFrame && cell(ui, lay, void 0, drawRows(ui, sourcesFrame(mine, width, mineListed), "sources"), blocks.every((b) => b.kind === "sources") ? 0 : 1, "sources")), receipt);
}
// hooks/transcript/sites/tools/group.tsx
function registerToolGroup(on) {
	on("ui.render", { component: "ToolGroup" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			const lay = layout(e.viewport?.columns);
			const width = lay?.width;
			if (e.surface === "terminal") noteView($, e.props.isExpanded);
			if (e.surface !== "terminal" || e.props.isExpanded || lay === void 0 || width === void 0) return next(e);
			if (isQuietRow(e)) return drawQuietGroup($, e, leftCells(e));
			const asking = await readAsked($);
			const rows = e.props.isCallsOnly === true ? e.props.calls.map((c) => stepOf(c.tool, c.input, c.output, {
				...c,
				isAsking: c.tool_use_id !== void 0 && asking.includes(c.tool_use_id)
			}, sessionCwd())) : [];
			const list = await readSteps($);
			const first = e.props.calls[0]?.tool_use_id;
			const opensTurn = first !== void 0 && (await readFirstTools($)).includes(first);
			const blocks = await readFlow($);
			const place = first === void 0 ? void 0 : flowPlace(blocks, (f) => f.kind === "tool" && f.key === first, await readStreaming($), await readTurn($));
			const extra = {
				close: browserOpenAbove(blocks, place),
				caps: opensTurn ? await openerCaps($, (o) => o.key === first, width) : void 0,
				gap: afterNarration(blocks, place)
			};
			const ui = $.ui.resolve(e);
			const folds = e.props.calls.map((c) => foldOf(list, c.tool_use_id, isBrowserTool));
			const readable = rows.length > 0 && rows.every((r) => r !== void 0);
			if (folds.some((f) => f !== void 0) && (readable || folds.every((f) => f !== void 0))) {
				const anchor = folds.find((f) => f?.isAnchor === true);
				const kept = rows.flatMap((r, i) => folds[i] !== void 0 || r === void 0 ? [] : [drawStep(ui, r, stepTime(list, e.props.calls[i]?.tool_use_id), width, `step-${i}`)]);
				if (anchor === void 0 && kept.length === 0) return ui.Box({});
				return inGrid(ui, anchor === void 0 ? void 0 : activityHead(list, first), lay, [...anchor === void 0 ? [] : [drawParts(ui, foldRow(anchor, width), "fold")], ...kept], opensTurn && anchor !== void 0, extra);
			}
			if (rows.length === 0 || rows.some((r) => r === void 0)) return engineInGutter(ui, await next(e), activityHead(list, first), lay, opensTurn, extra);
			return inGrid(ui, activityHead(list, first), lay, rows.map((r, i) => r === void 0 ? null : drawStep(ui, r, stepTime(list, e.props.calls[i]?.tool_use_id), width, `step-${i}`)), opensTurn, extra);
		} finally {
			noteOwnTime($, "ui.render ToolGroup", next.budget);
		}
	});
}
// hooks/transcript/sites/tools/use.tsx
function registerToolUse(on) {
	on("ui.render", { component: "ToolUse" }, async ($, e, next) => {
		try {
			if (await dormantFor($)) return next(e);
			await readEnvOnce($);
			const lay = layout(e.viewport?.columns);
			const width = lay?.width;
			const quiet = () => quietEvent(e);
			if (e.surface === "terminal") noteView($, e.props.isExpanded);
			if (e.surface === "terminal" && e.props.isExpanded === true && lay !== void 0 && width !== void 0) {
				const unfolded = await drawUnfoldedCall($, e, leftCells(e));
				if (unfolded !== void 0) return unfolded;
			}
			if (e.surface !== "terminal" || e.props.isExpanded || lay === void 0 || width === void 0) return next(quiet());
			const p = e.props;
			if (isQuietRow(e)) return drawQuietCall($, e, leftCells(e));
			const isAsking = (await readAsked($)).includes(p.tool_use_id);
			const browser = browserTool(p.tool);
			const step = stepOf(p.tool, p.input, p.output, {
				...p,
				isAsking
			}, sessionCwd(), browser === void 0 ? void 0 : {
				verb: browserVerb(browser, p.input),
				target: browserTarget(browser, p.input),
				isPath: false
			});
			const list = await readSteps($);
			const opensTurn = (await readFirstTools($)).includes(p.tool_use_id);
			const blocks = await readFlow($);
			const place = flowPlace(blocks, (f) => f.kind === "tool" && f.key === p.tool_use_id, await readStreaming($), await readTurn($));
			const above = browserOpenAbove(blocks, place);
			const capsRow = opensTurn ? await openerCaps($, (o) => o.key === p.tool_use_id, width) : void 0;
			const ui = $.ui.resolve(e);
			const head = activityHead(list, p.tool_use_id);
			const time = stepTime(list, p.tool_use_id);
			const fold = foldOf(list, p.tool_use_id, isBrowserTool);
			const gap = afterNarration(blocks, place);
			if (fold !== void 0) return fold.isAnchor ? inGrid(ui, head, lay, drawParts(ui, foldRow(fold, width), "fold"), opensTurn, {
				close: above,
				caps: capsRow,
				gap
			}) : ui.Box({});
			if (step === void 0) return engineInGutter(ui, await next(quiet()), head, lay, opensTurn, {
				close: above,
				caps: capsRow,
				gap
			});
			if (browser !== void 0 && place !== void 0) {
				const opens = above === 0;
				const url = browserUrl(browser, p.input);
				const lines = [
					...opens ? [browserTop(width, browser.engine)] : [],
					...url !== void 0 ? [urlBar(width, url, {
						t: step.dot.text,
						color: step.dot.color
					}, time)] : [],
					...stepParts(step, time, width - 4).map((r) => frameRow(width, r))
				];
				return inGrid(ui, head, lay, drawRows(ui, lines, "browser"), opensTurn, {
					caps: capsRow,
					gap: opens && head === void 0 && !opensTurn || gap
				});
			}
			return inGrid(ui, head, lay, drawStep(ui, step, time, width, "step"), opensTurn, {
				close: above,
				caps: capsRow,
				gap
			});
		} finally {
			noteOwnTime($, "ui.render ToolUse", next.budget);
		}
	});
}
// hooks/register.tsx
const register = (on, options) => {
	registerCockpit(on, options);
	registerLedger(on);
	registerPrompt(on, options);
	registerReply(on);
	registerToolUse(on);
	registerToolGroup(on);
	registerToolResult(on);
	registerChrome(on);
	registerAgentRows(on);
	registerStatusline(on);
};
export { register };

//# sourceMappingURL=register.js.map