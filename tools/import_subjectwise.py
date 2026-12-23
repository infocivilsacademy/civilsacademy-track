#!/usr/bin/env python3
"""Import a source whose PDFs are per subject and cover several months (e.g. Sarrthi IAS) into Current Affairs.
It appears only in the "Subject wise" view, where students choose Vision IAS / this source / Combined.

Usage: python tools/import_subjectwise.py tools/data/sarrthi.json --source "Sarrthi IAS" [--exam UPSC]

Input: {"<Subject>": {"<Issue, e.g. July & August 2026>": ["topic", {"title": "topic", "vision": "aug-26: Vision title"}, ...]}}
"vision" marks a topic that Vision IAS already covers in any month, even inside a wider article (search the magazine text, not
only titles). Give a list when several months cover it. The site shows it as "[Vision - August]"; it shares the first one's
checkbox, is left out of the additional topics in Combined and is not counted twice. Identical titles are linked by themselves;
similar ones are printed for you to check.
Subject names go through subject_map.json so they land on the same subject as Vision (Polity -> Polity & Governance).
To add a subject or an issue, add it to that file and run the same command. Writes one entry per subject + issue.
Re-running keeps students' ticks (ids hash the title; do not rename an issue or topic once it is live).
"""
import argparse, datetime, difflib, glob, hashlib, json, os, re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "subjects")
slugify = lambda t: re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")

ap = argparse.ArgumentParser()
ap.add_argument("file")
ap.add_argument("--source", required=True)
ap.add_argument("--exam", default="UPSC")
a = ap.parse_args()

data = json.load(open(a.file, encoding="utf-8"))
smap = {k: v for k, v in json.load(open(os.path.join(ROOT, "..", "..", "tools", "subject_map.json"), encoding="utf-8")).items() if not k.startswith("_")}
subj = lambda s: next((v for k, v in smap.items() if k in s.lower()), s)
main = {}  # (month key, lower title) -> [slug, id] of every Vision topic
for p in glob.glob(os.path.join(ROOT, f"{a.exam.lower()}-vision-*.json")):
    d = json.load(open(p, encoding="utf-8"))
    for t in d["topics"]:
        main[d["slug"].split("-vision-")[1], t["title"].lower()] = [d["slug"], t["id"]]


def months(keys):
    """Month names in calendar order, e.g. "February, August"."""
    return ", ".join(m.strftime("%B") for m in sorted({datetime.datetime.strptime(k[0], "%b-%y") for k in keys}))


def topic(t):
    title, ref = (t["title"].strip(), t.get("vision")) if isinstance(t, dict) else (t.strip(), None)
    out = {"id": hashlib.sha1(title.lower().encode()).hexdigest()[:10], "title": title}
    if ref:
        keys = [tuple(x.strip().lower() for x in r.split(":", 1)) for r in ([ref] if isinstance(ref, str) else ref)]
        for key in keys:
            if key not in main:
                raise SystemExit(f"No Vision topic for: {': '.join(key)}")
        out["same"], out["in"] = main[keys[0]], months(keys)
    else:
        keys = [k for k in main if k[1] == title.lower()]
        if keys:
            out["same"], out["in"] = main[keys[0]], months(keys)
        else:
            near = [f"{m}: {n}" for m, n in main if difflib.SequenceMatcher(None, n, title.lower()).ratio() > 0.72]
            if near:
                print(f"  check: {title}  ~  {' / '.join(near)}")
    return out


cat_path = os.path.join(ROOT, "index.json")
cat = json.load(open(cat_path, encoding="utf-8"))
for subject, issues in data.items():
    for issue, titles in issues.items():
        topics = list({t["id"]: t for t in map(topic, titles)}.values())
        extra = sum("same" not in t for t in topics)
        head = {"slug": slugify(f"{a.exam} {a.source} {subject} {issue}"), "exam": a.exam, "category": "Current Affairs",
                "subject": subj(subject), "source": a.source, "subjectOnly": True, "title": issue}
        with open(os.path.join(ROOT, head["slug"] + ".json"), "w", encoding="utf-8") as f:
            json.dump(head | {"topics": topics, "count": len(topics)}, f, ensure_ascii=False, separators=(",", ":"))
        entry = head | {"topics": len(topics), "count": extra}  # count = topics not already in Vision
        at = next((i for i, c in enumerate(cat) if c["slug"] == head["slug"]), None)
        if at is None:
            cat.append(entry)
        else:
            cat[at] = entry
        print(f"{head['slug']}: {len(topics)} topics, {extra} not in Vision")
with open(cat_path, "w", encoding="utf-8") as f:
    json.dump(cat, f, ensure_ascii=False, indent=1)
