"""Policy-driven zero-dependency repository hygiene, secret-leak, and SHA-pin guard."""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
POLICY_PATH = REPO_ROOT / ".agents" / "repo-policy.json"

FORBIDDEN_NAME_RE = re.compile(
    r"(?:^|/)(?:"
    r"\.env(?:\.(?!example$)[^/]+)?|"
    r"study\.sqlite(?:-(?:wal|shm))?|"
    r"[^/]+\.sqlite3?|"
    r"deepgram\.bin|"
    r"pair_key\.bin|"
    r"id_key\.bin|"
    r"opensubtitles\.bin|"
    r"settings\.json|"
    r"[^/]+\.har|"
    r"[^/]+\.(?:pem|key|pfx|dpapi)"
    r")$",
    re.IGNORECASE,
)

SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("private key block", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b")),
    ("AWS access key ID", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Anthropic API key", re.compile(r"\bsk-ant-[A-Za-z0-9_\-]{20,}\b")),
    ("hardcoded API key", re.compile(r"\b(?:DEEPGRAM|OPENSUBTITLES|ANTHROPIC|YOUTUBE)_API_KEY\s*=\s*['\"]?[A-Za-z0-9_\-]{16,}")),
)

ACTION_USES_RE = re.compile(r"^\s*-?\s*uses:\s*([^\s#]+)")
PINNED_ACTION_RE = re.compile(r"^(?:\./|[^@]+@[0-9a-f]{40})$")
TEXT_EXTS = {
    ".py", ".pyw", ".qml", ".js", ".mjs", ".cjs", ".ts", ".tsx",
    ".go", ".json", ".yml", ".yaml", ".md", ".txt", ".toml", ".ini",
    ".html", ".css", ".sh", ".ps1", ".cpp", ".h",
}


def load_policy(root: Path) -> dict:
    p = root / ".agents" / "repo-policy.json"
    if p.is_file():
        return json.loads(p.read_text(encoding="utf-8"))
    return {
        "ciWorkflowsDir": ".github/workflows",
        "requireShaPinnedActions": True,
        "forbiddenTrackedPrefixes": ["library/", ".local/"],
    }


def git_tracked_files(root: Path) -> list[str]:
    proc = subprocess.run(
        ["git", "ls-files", "-z"],
        cwd=str(root),
        capture_output=True,
        check=True,
    )
    raw = proc.stdout.decode("utf-8", errors="surrogateescape")
    return [f for f in raw.split("\0") if f]


def scan_repo(root: Path) -> tuple[list[str], int]:
    policy = load_policy(root)
    prefixes = tuple(p.replace("\\", "/").lower() for p in (policy.get("forbiddenTrackedPrefixes") or []))
    wf_dir = (policy.get("ciWorkflowsDir") or ".github/workflows").replace("\\", "/").rstrip("/") + "/"
    require_pin = bool(policy.get("requireShaPinnedActions", True))

    tracked = git_tracked_files(root)
    errors: list[str] = []
    for rel in tracked:
        norm = rel.replace("\\", "/")
        low = norm.lower()
        if any(low.startswith(pref) for pref in prefixes):
            errors.append(f"forbidden tracked directory prefix: {norm}")
        if FORBIDDEN_NAME_RE.search(low):
            errors.append(f"forbidden private/secret file tracked: {norm}")

        p = root / norm
        if not p.is_file() or p.suffix.lower() not in TEXT_EXTS:
            continue
        if p.stat().st_size > 2_000_000:
            continue
        if norm.endswith(("scripts/check_hygiene.py", "scripts/check_hygiene.mjs")):
            continue
        try:
            txt = p.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        for label, rx in SECRET_PATTERNS:
            m = rx.search(txt)
            if m:
                line = txt.count("\n", 0, m.start()) + 1
                errors.append(f"{norm}:{line}: potential secret leak ({label})")

        if require_pin and norm.startswith(wf_dir) and p.suffix.lower() in (".yml", ".yaml"):
            for idx, line in enumerate(txt.splitlines(), start=1):
                m = ACTION_USES_RE.match(line)
                if m and not PINNED_ACTION_RE.match(m.group(1)):
                    errors.append(f"{norm}:{idx}: GitHub Action not pinned to 40-char SHA: {m.group(1)}")
    return errors, len(tracked)


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    root = Path(args[0]).resolve() if args else REPO_ROOT
    errors, count = scan_repo(root)
    if errors:
        for e in errors:
            sys.stderr.write(f"repo-hygiene(py) FAIL: {e}\n")
        return 1
    print(f"repo-hygiene(py): OK ({count} tracked files checked)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
