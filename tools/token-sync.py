#!/usr/bin/env python3
"""Send this computer's Claude Code token use to the Token Vault (no AI calls, so it costs nothing).

Reads the session logs Claude Code keeps under ~/.claude/projects, adds up the real `usage` numbers
of every reply per hour, worker and model, and posts them to the station's log_usage tool.
Each hour has a fixed key, so running it again just updates the hour that is still growing.
It also records each "usage limit" hit it finds in the logs.

Usage:  python3 tools/token-sync.py [--hours 6] [--all]
Needs:  BRAIN_URL (default https://brain-xi-lilac.vercel.app) and BRAIN_API_KEY in the environment,
        or a file at $BRAIN_SECRETS (default /var/tmp/brain-secrets.txt) with a line "BRAIN_API_KEY <key>".
"""
import glob, json, os, re, sys, time, urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone

ROOT = os.path.expanduser("~/.claude/projects")
CREW = ["Yume", "Daichi", "Hikari", "Sora", "Hayate", "Kanon", "Tetsu", "Kiyomi", "Ren", "Ryuuji", "Kura"]
JOBS = {  # helper job descriptions -> crew member who owns that kind of work
    "hero hands": "Hikari", "hero gear": "Hikari", "armour tiers": "Hikari", "villagers and monsters": "Hikari",
    "grim world": "Sora", "ui: design system and hud": "Yume", "ui: panels and menus": "Yume",
    "author hero combat animations": "Hayate", "build hero classes and skills": "Tetsu",
    "art director review": "Kiyomi", "ui review and play-test": "Kiyomi", "research ": "Kiyomi",
    "station redesign": "Yume", "rebuild 3d lab": "Hikari", "re-rig": "Hikari",
}


def who_for(desc: str) -> str:
    d = (desc or "").lower()
    for name in CREW:
        if d.startswith(name.lower()):
            return name
    for k, v in JOBS.items():
        if d.startswith(k):
            return v
    return "Helpers"


def key_from_env():
    k = os.environ.get("BRAIN_API_KEY")
    if k:
        return k
    path = os.environ.get("BRAIN_SECRETS", "/var/tmp/brain-secrets.txt")
    try:
        for line in open(path):
            parts = line.split()
            if len(parts) >= 2 and parts[0] == "BRAIN_API_KEY":
                return parts[1]
    except OSError:
        pass
    return None


def logs():
    """(path, worker) for every main session log and every helper log."""
    out = []
    for main in glob.glob(os.path.join(ROOT, "*", "*.jsonl")):
        out.append((main, "Commander"))
    for meta in glob.glob(os.path.join(ROOT, "**", "agent-*.meta.json"), recursive=True):
        try:
            desc = json.load(open(meta)).get("description", "")
        except (OSError, ValueError):
            desc = ""
        out.append((meta[: -len(".meta.json")] + ".jsonl", who_for(desc)))
    return out


def main():
    hours = 6
    if "--hours" in sys.argv:
        hours = int(sys.argv[sys.argv.index("--hours") + 1])
    since = None if "--all" in sys.argv else (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H")
    buckets = defaultdict(lambda: dict(inputTokens=0, outputTokens=0, cacheRead=0, cacheWrite=0, calls=0))
    limits = {}
    for path, who in logs():
        if not os.path.exists(path):
            continue
        seen = set()
        with open(path, errors="replace") as f:
            for line in f:
                if '"usage"' not in line and "5-hour limit" not in line:
                    continue
                try:
                    j = json.loads(line)
                except ValueError:
                    continue
                ts = j.get("timestamp") or ""
                if "5-hour limit" in line and who == "Commander":
                    m = re.search(r"resets ([0-9:]+\s?[ap]m) \(UTC\)", line)
                    if m and ts and m.group(1) not in limits:
                        limits[m.group(1)] = ts
                msg = j.get("message")
                if not isinstance(msg, dict) or not msg.get("usage"):
                    continue
                model = msg.get("model") or ""
                if model.startswith("<") or not ts:
                    continue
                mid = msg.get("id") or j.get("uuid")
                if mid in seen:
                    continue
                seen.add(mid)
                hour = ts[:13]
                if since and hour < since:
                    continue
                u = msg["usage"]
                b = buckets[(hour, who, model)]
                b["inputTokens"] += u.get("input_tokens") or 0
                b["outputTokens"] += u.get("output_tokens") or 0
                b["cacheRead"] += u.get("cache_read_input_tokens") or 0
                b["cacheWrite"] += u.get("cache_creation_input_tokens") or 0
                b["calls"] += 1
    rows = [dict(key=f"cc:{h}:{w}:{m}", at=f"{h}:30:00.000Z", source="claude-code", who=w, model=m, **v) for (h, w, m), v in buckets.items()]
    for reset, ts in limits.items():
        rows.append(dict(key=f"limit:{ts[:16]}", at=ts, source="limit", who="Claude Code", note=f"resets {reset} UTC"))
    if not rows:
        print("nothing new")
        return
    key = key_from_env()
    if not key:
        sys.exit("No BRAIN_API_KEY found.")
    url = os.environ.get("BRAIN_URL", "https://brain-xi-lilac.vercel.app") + "/api/mcp"
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "log_usage", "arguments": {"rows": rows}}}).encode()
    req = urllib.request.Request(url, data=body, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                text = r.read().decode()
            print(json.loads(text)["result"]["content"][0]["text"], f"({len(rows)} rows)")
            return
        except Exception as e:  # network hiccup: wait and retry
            if attempt == 2:
                sys.exit(f"sync failed: {e}")
            time.sleep(3 * (attempt + 1))


if __name__ == "__main__":
    main()
