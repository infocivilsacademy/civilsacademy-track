#!/usr/bin/env python3
"""Import a contents JSON (month > section > topic titles) as Current Affairs months for the tracker.

Usage:
  python import_contents.py <contents.json> --exam UPSC --source Vision [--category "Current Affairs"]

Accepted shapes (topics may be strings or {"title": ...}):
  {"January 2026": {"Polity": ["t1", "t2"], ...}, ...}
  {"months": [{"month": "January 2026", "sections": [{"name": "Polity", "topics": [...]}]}]}
  [{"month": ..., "sections": [...]}]
Each month becomes one entry (slug <exam>-<source>-<mon>-<year>); each topic gets its subject from
subject_map.json (section name if no match). Re-running keeps students' ticks (ids hash the title).
"""
import hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "public", "subjects")


def hid(*p):
    return hashlib.sha1("|".join(x.lower().strip() for x in p).encode()).hexdigest()[:10]


def months(data):
    if isinstance(data, dict) and "months" in data:
        data = data["months"]
    if isinstance(data, dict):
        for m, secs in data.items():
            yield m, (secs.items() if isinstance(secs, dict) else [(s.get("name") or s.get("section"), s.get("topics", [])) for s in secs])
    else:
        for m in data:
            secs = m.get("sections", [])
            yield m.get("month") or m.get("title"), (secs.items() if isinstance(secs, dict) else [(s.get("name") or s.get("section") or s.get("title"), s.get("topics", [])) for s in secs])


def main():
    a = sys.argv[1:]
    opt = {"--exam": "UPSC", "--source": "Vision", "--category": "Current Affairs"}
    for k in opt:
        if k in a:
            i = a.index(k); opt[k] = a[i + 1]; del a[i:i + 2]
    data = json.load(open(a[0], encoding="utf-8"))
    smap = {k: v for k, v in json.load(open(os.path.join(HERE, "subject_map.json"), encoding="utf-8")).items() if not k.startswith("_")}
    subj = lambda sec: next((v for k, v in smap.items() if k in (sec or "").lower()), (sec or "General").strip().title())
    cat_path = os.path.join(ROOT, "index.json")
    cat = json.load(open(cat_path, encoding="utf-8")) if os.path.exists(cat_path) else []
    for month, secs in months(data):
        m = re.match(r"([A-Za-z]{3})[A-Za-z]*\.?\s*'?(\d{2,4})", month or "")
        slug = "-".join(x for x in [opt["--exam"].lower(), re.sub(r"\W+", "", opt["--source"].lower()), m.group(1).lower() if m else re.sub(r"\W+", "-", month.lower()), m.group(2)[-2:] if m else ""] if x)
        FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
        if m:
            month = next((f for f in FULL if f.lower().startswith(m.group(1).lower())), m.group(1)) + " " + (m.group(2) if len(m.group(2)) == 4 else "20" + m.group(2))
        topics, seen = [], set()
        for sec, items in secs:
            for t in items:
                title = (t.get("title") if isinstance(t, dict) else str(t)).strip()
                if not title or title.lower() in seen:
                    continue
                seen.add(title.lower())
                topics.append({"id": hid(title), "title": title, "subject": subj(sec)})
        out = {"slug": slug, "title": month.strip(), "exam": opt["--exam"], "category": opt["--category"],
               "subject": opt["--source"] + " monthly", "source": opt["--source"], "topics": topics, "count": len(topics)}
        json.dump(out, open(os.path.join(ROOT, slug + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        cat = [c for c in cat if c["slug"] != slug]
        cat.append({k: out[k] for k in ("slug", "exam", "category", "subject", "source", "title")} | {"topics": len(topics), "count": len(topics)})
        print(f"{slug}: {len(topics)} topics")
    json.dump(cat, open(cat_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
