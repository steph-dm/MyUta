import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const FORBIDDEN_NAME_RE =
  /(?:^|\/)(?:\.env(?:\.(?!example$)[^/]+)?|study\.sqlite(?:-(?:wal|shm))?|[^/]+\.sqlite3?|deepgram\.bin|pair_key\.bin|id_key\.bin|opensubtitles\.bin|settings\.json|[^/]+\.har|[^/]+\.(?:pem|key|pfx|dpapi))$/i;

const SECRET_PATTERNS = [
  ["private key block", /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ["AWS access key ID", /\bAKIA[0-9A-Z]{16}\b/],
  ["Anthropic API key", /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ["hardcoded API key", /\b(?:DEEPGRAM|OPENSUBTITLES|ANTHROPIC|YOUTUBE)_API_KEY\s*=\s*['"]?[A-Za-z0-9_-]{16,}/],
];

const ACTION_USES_RE = /^\s*-?\s*uses:\s*([^\s#]+)/;
const PINNED_ACTION_RE = /^(?:\.\/|[^@]+@[0-9a-f]{40})$/;
const TEXT_EXTS = new Set([
  ".py", ".pyw", ".qml", ".js", ".mjs", ".cjs", ".ts", ".tsx",
  ".go", ".json", ".yml", ".yaml", ".md", ".txt", ".toml", ".ini",
  ".html", ".css", ".sh", ".ps1", ".cpp", ".h",
]);

function loadPolicy(root) {
  const p = path.join(root, ".agents", "repo-policy.json");
  if (fs.existsSync(p)) {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }
  return {
    ciWorkflowsDir: ".github/workflows",
    requireShaPinnedActions: true,
    forbiddenTrackedPrefixes: ["library/", ".local/"],
  };
}

export function scanRepo(root) {
  const policy = loadPolicy(root);
  const prefixes = (policy.forbiddenTrackedPrefixes || []).map((p) => p.replace(/\\/g, "/").toLowerCase());
  const wfDir = (policy.ciWorkflowsDir || ".github/workflows").replace(/\\/g, "/").replace(/\/+$/, "") + "/";
  const requirePin = policy.requireShaPinnedActions !== false;

  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root })
    .toString("utf8")
    .split("\0")
    .filter(Boolean);

  const errors = [];
  for (const rel of tracked) {
    const norm = rel.replace(/\\/g, "/");
    const low = norm.toLowerCase();
    if (prefixes.some((pref) => low.startsWith(pref))) {
      errors.push(`forbidden tracked directory prefix: ${norm}`);
    }
    if (FORBIDDEN_NAME_RE.test(low)) {
      errors.push(`forbidden private/secret file tracked: ${norm}`);
    }
    const full = path.join(root, norm);
    const ext = path.extname(norm).toLowerCase();
    if (!fs.existsSync(full) || !TEXT_EXTS.has(ext)) continue;
    if (fs.statSync(full).size > 2_000_000) continue;
    if (norm.endsWith("scripts/check_hygiene.py") || norm.endsWith("scripts/check_hygiene.mjs")) continue;

    let text;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    for (const [label, rx] of SECRET_PATTERNS) {
      const m = rx.exec(text);
      if (m) {
        const line = text.slice(0, m.index).split("\n").length;
        errors.push(`${norm}:${line}: potential secret leak (${label})`);
      }
    }
    if (requirePin && norm.startsWith(wfDir) && (ext === ".yml" || ext === ".yaml")) {
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const m = ACTION_USES_RE.exec(lines[i]);
        if (m && !PINNED_ACTION_RE.test(m[1])) {
          errors.push(`${norm}:${i + 1}: GitHub Action not pinned to 40-char SHA: ${m[1]}`);
        }
      }
    }
  }
  return { errors, count: tracked.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : defaultRoot;
  const { errors, count } = scanRepo(root);
  if (errors.length) {
    for (const e of errors) console.error(`repo-hygiene(js) FAIL: ${e}`);
    process.exit(1);
  }
  console.log(`repo-hygiene(js): OK (${count} tracked files checked)`);
}
