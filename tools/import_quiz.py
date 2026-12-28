#!/usr/bin/env python3
"""Import a question-bank index {"<Quiz name>": {"<Subject>": ["Topic [N Questions]", ...]}} as a tracker category.

Usage: python import_quiz.py <quiz-index.json> --exam UPSC --category "History"
One entry per subject (slug <exam>-history-<subject>; quiz name in the file is NOT shown on the site), topics in file order, each with its question count.
"""
import hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "public", "subjects")
hid = lambda *p: hashlib.sha1("|".join(x.lower().strip() for x in p).encode()).hexdigest()[:10]

a = sys.argv[1:]
opt = {"--exam": "UPSC", "--category": "History", "--title": "All chapters"}
for k in opt:
    if k in a:
        i = a.index(k); opt[k] = a[i + 1]; del a[i:i + 2]
data = json.load(open(a[0], encoding="utf-8"))
cat_path = os.path.join(ROOT, "index.json")
cat = json.load(open(cat_path, encoding="utf-8"))
for quiz, subs in data.items():
    for subj, items in subs.items():
        topics = []
        for t in items:
            m = re.match(r"(.*?)\s*\[(\d+)\s*Questions?\]\s*$", t, re.I)
            title, q = (m.group(1).strip(), int(m.group(2))) if m else (t.strip(), 0)
            topics.append({"id": hid(subj, title), "title": title, "q": q})
        slug = f"{opt['--exam'].lower()}-{re.sub(r'[^a-z0-9]+', '-', opt['--category'].lower()).strip('-')}-{re.sub(r'[^a-z0-9]+', '-', subj.lower()).strip('-')}"
        if opt["--title"] != "All chapters":  # monthly set: its own file, so the next month does not replace it
            slug += "-" + re.sub(r"[^a-z0-9]+", "-", opt["--title"].lower()).strip("-")
        qs = sum(t["q"] for t in topics)
        out = {"slug": slug, "title": opt["--title"], "exam": opt["--exam"], "category": opt["--category"], "subject": subj,
               "source": "", "topics": topics, "count": len(topics), "questions": qs}
        json.dump(out, open(os.path.join(ROOT, slug + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        cat = [c for c in cat if c["slug"] != slug]
        cat.append({k: out[k] for k in ("slug", "exam", "category", "subject", "source", "title", "count", "questions")} | {"topics": len(topics)})
        print(f"{slug}: {len(topics)} topics, {qs} questions")
json.dump(cat, open(cat_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
