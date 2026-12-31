"""Summary points shown in active recall: check them against the source text, then build the site file. No AI.

  python tools/build_points.py upsc-vision-aug-26 [SOURCE_TEXT_FOLDER]

Reads  tools/data/points/<slug>.txt   "# <topic id> <title>" then one point per line
Writes public/points/<slug>.json      {topic id: [points]}
With a folder of source .txt files it lists every number and name in the points that the source does not contain.
Stops if a topic is missing, unknown, has too few, too many or too long points, or if a source is named.
"""
import json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
slug = sys.argv[1]
topics = {t["id"]: t["title"] for t in json.loads((ROOT / f"public/subjects/{slug}.json").read_text("utf-8"))["topics"]}
pts, cur, bad = {}, None, []
for line in (ROOT / f"tools/data/points/{slug}.txt").read_text("utf-8").splitlines():
    if line.startswith("# "):
        cur = line.split()[1]
        if cur in pts: bad.append(f"twice: {line}")
        pts[cur] = []
    elif line.strip(): pts[cur].append(line.strip())
bad += [f"no points: {topics[i]}" for i in topics if i not in pts] + [f"unknown topic id: {i}" for i in pts if i not in topics]
for i, l in pts.items():
    if not 3 <= len(l) <= 6: bad.append(f"{len(l)} points: {topics.get(i)}")
    bad += [f"too long ({len(p)}): {p}" for p in l if len(p) > 230]
    bad += [f"names a source or uses a dash: {p}" for p in l if re.search(r"vision ?ias|magazine|the source|—", p, re.I)]
if bad: sys.exit("\n".join(bad))
if len(sys.argv) > 2:
    norm = lambda s: re.sub(r"(?<=\d),(?=\d)", "", s).lower().replace("’", "'")
    raw = norm(" ".join(f.read_text("utf-8") for f in sorted(Path(sys.argv[2]).glob("*.txt"))))
    nums, flat = set(re.findall(r"\d+(?:\.\d+)?", raw)), re.sub(r"[^a-z0-9]", "", raw)
    for i, l in pts.items():
        for p in l:
            miss = [n for n in re.findall(r"\d+(?:\.\d+)?", norm(p)) if n not in nums]
            miss += [w for w in re.findall(r"(?<![.:] )(?<!^)\b[A-Z][\w'-]+", p) if re.sub(r"[^a-z0-9]", "", w.lower().removesuffix("'s")) not in flat]
            if miss: print("CHECK", miss, "|", topics[i], "|", p)
(ROOT / "public/points").mkdir(exist_ok=True)
(ROOT / f"public/points/{slug}.json").write_text(json.dumps(pts, ensure_ascii=False, separators=(",", ":")), "utf-8")
print(len(pts), "topics,", sum(map(len, pts.values())), "points written")
