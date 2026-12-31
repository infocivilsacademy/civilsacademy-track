"""One private page to read a month's summary points before they go live. No AI.
  python tools/review_points.py upsc-vision-aug-26 OUT.html"""
import html, json, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
slug, out = sys.argv[1:3]
d = json.loads((R / f"public/subjects/{slug}.json").read_text("utf-8")); p = json.loads((R / f"public/points/{slug}.json").read_text("utf-8"))
e, by = html.escape, {}
for t in d["topics"]: by.setdefault(t["subject"], []).append(t)
nav = "".join(f'<a href="#s{i}">{e(s)} ({len(l)})</a>' for i, (s, l) in enumerate(by.items()))
body = "".join(f'<h2 id="s{i}">{e(s)}</h2>' + "".join(f'<section><h3>{e(t["title"])}</h3><ul>{"".join(f"<li>{e(x)}</li>" for x in p[t["id"]])}</ul></section>' for t in l) for i, (s, l) in enumerate(by.items()))
Path(out).write_text(f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(d['title'])} summary points</title><meta name="claude:search" content="A reading list of short current affairs summary points for UPSC Prelims, grouped by subject and topic, for review before they go on a study tracker."><style>
:root{{color-scheme:light dark;--bg:#f6f1e6;--ink:#1d2433;--soft:#5f6372;--gold:#8f6c2f;--line:rgba(29,36,51,.18)}}
@media(prefers-color-scheme:dark){{:root:not([data-theme=light]){{--bg:#1c1b18;--ink:#ece6d8;--soft:#a9a395;--gold:#d2ae6a;--line:rgba(236,230,216,.18)}}}}
:root[data-theme=dark]{{--bg:#1c1b18;--ink:#ece6d8;--soft:#a9a395;--gold:#d2ae6a;--line:rgba(236,230,216,.18)}}
body{{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 Georgia,serif}}main{{max-width:760px;margin:auto;padding:28px 18px 60px}}
h1{{font-size:32px;line-height:1.15;margin:0 0 6px}}h2{{font-size:24px;color:var(--gold);margin:38px 0 4px;scroll-margin-top:12px}}h3{{font-size:19px;margin:0 0 4px}}
p{{color:var(--soft);margin:0 0 14px}}nav{{display:flex;flex-wrap:wrap;gap:4px 16px}}nav a{{color:inherit;padding:6px 0}}section{{border-top:1px solid var(--line);padding:14px 0}}
ul{{margin:0;padding-left:20px}}li{{margin:4px 0;overflow-wrap:anywhere}}</style></head><body><main><h1>{e(d['title'])} summary points</h1>
<p>{len(p)} topics, {sum(map(len, p.values()))} points</p><nav>{nav}</nav>{body}</main></body></html>""", "utf-8")
