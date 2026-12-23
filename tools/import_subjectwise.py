#!/usr/bin/env python3
"""Import a source whose PDFs are per subject and cover several months (e.g. Sarrthi IAS) into Current Affairs.
It gets its own block under Current Affairs, one card per subject, and stays out of the month-wise view.

Usage: python tools/import_subjectwise.py tools/data/sarrthi.json --source "Sarrthi IAS" [--exam UPSC]

Input: {"<Subject>": {"<Issue, e.g. July & August 2026>": ["topic", ...]}}
To add a subject or an issue, add it to that file and run the same command. Writes one entry per subject + issue.
Re-running keeps students' ticks (ids hash the title; do not rename an issue or topic once it is live).
"""
import argparse, hashlib, json, os, re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "subjects")
slugify = lambda t: re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")

ap = argparse.ArgumentParser()
ap.add_argument("file")
ap.add_argument("--source", required=True)
ap.add_argument("--exam", default="UPSC")
a = ap.parse_args()

data = json.load(open(a.file, encoding="utf-8"))
cat_path = os.path.join(ROOT, "index.json")
cat = json.load(open(cat_path, encoding="utf-8"))
for subject, issues in data.items():
    for issue, titles in issues.items():
        titles = list(dict.fromkeys(t.strip() for t in titles if t.strip()))
        topics = [{"id": hashlib.sha1(t.lower().encode()).hexdigest()[:10], "title": t} for t in titles]
        head = {"slug": slugify(f"{a.exam} {a.source} {subject} {issue}"), "exam": a.exam, "category": "Current Affairs",
                "subject": subject, "source": a.source, "subjectOnly": True, "title": issue}
        with open(os.path.join(ROOT, head["slug"] + ".json"), "w", encoding="utf-8") as f:
            json.dump(head | {"topics": topics, "count": len(topics)}, f, ensure_ascii=False, separators=(",", ":"))
        entry = head | {"topics": len(topics), "count": len(topics)}
        at = next((i for i, c in enumerate(cat) if c["slug"] == head["slug"]), None)
        if at is None:
            cat.append(entry)
        else:
            cat[at] = entry
        print(f"{head['slug']}: {len(topics)} topics")
with open(cat_path, "w", encoding="utf-8") as f:
    json.dump(cat, f, ensure_ascii=False, indent=1)
