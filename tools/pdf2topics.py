#!/usr/bin/env python3
"""Turn a current-affairs PDF (Civils Academy layout) into a topic checklist for the Civils Academy Tracker.
Only topic titles are kept, one checkbox per topic; no sub-headings, notes or pictures.

Usage:
  python pdf2topics.py <file.pdf> <slug> "<Month title>" --exam UPSC --category "Current Affairs" --subject "International Relations"
  Optional: --category "Current Affairs" (default) or e.g. "Static Syllabus"; --source Vision|PIB (shown as a tag)
  Levels on the site: Exam (UPSC / BPSC) > Category > Subject > Month (one PDF) > Topic checkbox.

Writes:
  public/subjects/<slug>.json        topic tree (topics > sections > items with checkbox ids)
  public/subjects/index.json         catalog (entry added or replaced)

Layout rules (detected by indent, so new PDFs of the same design need no changes):
  smallest body indent      -> topic title          (e.g. BRICS)
  larger font (15pt)        -> section              (Why in the news? / For prelims / For mains)
  next indent, ends with :  -> checkbox item        (e.g. Key Outcomes of the 18th BRICS Summit:)
  deeper indents            -> bullets (levels 1..3)
  small font blocks, images -> cropped as pictures  (tables, maps)
Item ids are derived from the topic + heading text, so re-running keeps student progress.
"""
import hashlib, json, os, re, sys
import pymupdf

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "subjects")
END = re.compile(r"[.:\]”\"?]\s*$")


def hid(*parts):
    return hashlib.sha1("|".join(p.lower().strip() for p in parts).encode()).hexdigest()[:10]


SMALL = {"a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "vs", "with"}


def nice(t):
    """ALL-CAPS topic titles to title case; acronyms in brackets and one-word titles stay."""
    if not t.isupper() or " " not in t:
        return t
    out = []
    for i, w in enumerate(t.split(" ")):
        if w.startswith("(") or w.startswith("["):
            out.append(w)
        else:
            w2 = "–".join(p[:1] + p[1:].lower() for p in w.split("–"))
            out.append(w2.lower() if i and w2.lower() in SMALL else w2)
    return " ".join(out).replace("’S ", "’s ")


def clean(t):
    t = t.replace(" ", " ")
    t = re.sub(r"\s+", " ", t).strip()
    return re.sub(r"^[•●▪■◦\-–]\s*", "", t)


def lines_of(doc):
    """Yield (page_no, kind, x, size, text, bbox, bold) in reading order; kind: text|img."""
    for pno, page in enumerate(doc):
        H = page.rect.height
        for b in page.get_text("dict")["blocks"]:
            if b["type"] == 1:
                yield pno, "img", b["bbox"][0], 0, "", b["bbox"], False
                continue
            for l in b.get("lines", []):
                spans = [s for s in l["spans"] if s["text"].strip()]
                if not spans:
                    continue
                size = round(spans[0]["size"], 1)
                if size < 8 or l["bbox"][1] > H - 40:  # footer / page number
                    continue
                text = "".join(s["text"] for s in l["spans"])
                bold = "bold" in spans[0]["font"].lower() or bool(spans[0]["flags"] & 16)
                yield pno, "text", round(l["bbox"][0]), size, text, l["bbox"], bold


def main():
    args = sys.argv[1:]
    opt = {"--exam": "UPSC", "--category": "Current Affairs", "--subject": "General", "--source": ""}
    for k in opt:
        if k in args:
            i = args.index(k); opt[k] = args[i + 1]; del args[i:i + 2]
    exam, cat_, subj, track = opt["--exam"], opt["--category"], opt["--subject"], opt["--source"]
    pdf, slug = args[0], args[1]
    doc = pymupdf.open(pdf)
    title = args[2] if len(args) > 2 else (doc.metadata.get("title") or slug)
    rows = list(lines_of(doc))

    body = [r for r in rows if r[1] == "text" and r[3] >= 11.5 and r[3] < 14]
    xs = sorted({r[2] for r in body if sum(1 for q in body if q[2] == r[2]) >= 5})
    big = max((r[3] for r in rows if r[1] == "text"), default=0)
    sec_size = sorted({r[3] for r in rows if r[1] == "text" and 14 <= r[3] < big})
    sec_size = sec_size[0] if sec_size else None
    topic_x, head_x = xs[0], xs[1]
    bullet_x = xs[2:]
    small = [r for r in rows if r[1] == "text" and r[3] < 11.5]

    imgdir = os.path.join(ROOT, slug)
    if os.path.isdir(imgdir):  # old picture crops from the content version
        for f in os.listdir(imgdir):
            os.remove(os.path.join(imgdir, f))
        os.rmdir(imgdir)
    nimg = [0]

    def crop(pno, rect):
        return ""  # tracker only: no pictures
        nimg[0] += 1
        name = f"{nimg[0]:02d}.jpg"
        pix = doc[pno].get_pixmap(clip=pymupdf.Rect(rect) + (-4, -4, 4, 4), dpi=150)
        pix.save(os.path.join(imgdir, name), jpg_quality=80)
        return f"{slug}/{name}"

    topics, topic, section, item = [], None, None, None
    buf = None  # pending head-level text block: {"text","page"}
    last_bullet, last_x, small_run = None, None, None

    def new_section(name):
        nonlocal section, item
        section = {"name": name, "news": "", "items": []}
        topic["sections"].append(section); item = None

    def ensure_item():
        nonlocal item
        if item is None:
            if section is None or section["name"].lower().startswith("why in"):
                new_section("Notes")
            item = {"id": hid(topic["title"], section["name"], "notes"), "title": "Key points", "body": []}
            section["items"].append(item)
        return item

    def flush_buf():
        nonlocal buf, item, last_bullet
        if not buf:
            return
        t = clean(buf)
        buf = None
        m = re.match(r"why in the news\??\s*:?\s*(.*)", t, re.I)
        in_news = section and section["name"].lower().startswith("why in") and not section.get("closed")
        if m or (in_news and not t.endswith(":")):
            if not in_news:
                new_section("Why in the news?")
                section["closed"] = bool(m)  # inline "Why in the news?:" is one paragraph
            section["news"] = (section["news"] + " " + (m.group(1) if m else t)).strip()
            return
        if section is None or section["name"].lower().startswith("why in"):
            new_section("Notes")
        if t.endswith(":"):
            item = {"id": hid(topic["title"], t), "title": t.rstrip(":").strip(), "body": []}
            section["items"].append(item)
        else:
            ensure_item()["body"].append({"t": t, "l": 0})
        last_bullet = None

    def flush_small():
        nonlocal small_run
        if small_run:
            pno, r = small_run
            ensure_item()["body"].append({"img": crop(pno, r)})
        small_run = None

    for pno, kind, x, size, text, bbox, bold in rows:
        if kind == "text" and size < 11.5:
            flush_buf()
            if small_run and small_run[0] == pno:
                small_run = (pno, pymupdf.Rect(small_run[1]) | pymupdf.Rect(bbox))
            else:
                flush_small(); small_run = (pno, pymupdf.Rect(bbox))
            continue
        flush_small()
        if kind == "img":
            flush_buf()
            if topic:
                ensure_item()["body"].append({"img": crop(pno, bbox)})
            continue
        if size >= big - 0.1:
            continue  # cover title
        t = text.strip()
        if sec_size and abs(size - sec_size) < 0.2:
            flush_buf()
            if topic:
                new_section(clean(t))
            continue
        if abs(x - topic_x) <= 3:
            flush_buf()
            topic = {"id": hid(clean(t)), "title": clean(t), "sections": [], "page": pno + 1}
            topics.append(topic); section = item = last_bullet = None
            continue
        if topic is None:
            continue
        if abs(x - head_x) <= 3:
            if buf and END.search(buf) and not buf.endswith(":"):
                flush_buf()
            buf = (buf + " " + t) if buf else t
            if t.endswith(":") and not buf.lower().startswith("why in the news"):
                flush_buf()
            continue
        flush_buf()
        level = 1 + min(range(len(bullet_x)), key=lambda i: abs(bullet_x[i] - x)) if bullet_x else 1
        body = ensure_item()["body"]
        cont = (last_bullet is not None and last_x is not None and x > last_x
                and not END.search(last_bullet["t"]))  # wrapped line of a numbered point
        start_new = not cont and (last_bullet is None or last_bullet.get("l") != level or last_x != x
                                  or END.search(last_bullet["t"]))
        if start_new:
            last_bullet = {"t": clean(t), "l": level}
            body.append(last_bullet)
        else:
            last_bullet["t"] = clean(last_bullet["t"] + " " + t)
        if not cont:
            last_x = x
    flush_buf(); flush_small()

    # topics with no checkbox item get one so every topic counts
    for tp in topics:
        tp["sections"] = [s for s in tp["sections"] if s["items"] or s["news"]]
        named = sum(1 for s in tp["sections"] for i in s["items"] if i["title"] != "Key points")
        for s in tp["sections"]:
            s.pop("closed", None); s.pop("news", None)
            if named:
                s["items"] = [i for i in s["items"] if i["title"] != "Key points"]
            for i in s["items"]:
                i.pop("body", None)
                if i["title"] == "Key points":
                    i["title"] = "Revise this topic"
        tp["sections"] = [s for s in tp["sections"] if s["items"]]
        if not any(s["items"] for s in tp["sections"]):
            tp["sections"] = [{"name": "Notes", "items": [{"id": hid(tp["title"], "read"), "title": "Revise this topic"}]}]

    # one checkbox per topic (Sir 2026-12-15): sub-headings are not shown
    topics = [{"id": tp["id"], "title": nice(tp["title"])} for tp in topics]
    out = {"slug": slug, "title": title, "exam": exam, "category": cat_, "subject": subj, "source": track, "topics": topics,
           "count": len(topics)}
    with open(os.path.join(ROOT, slug + ".json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))

    cat_path = os.path.join(ROOT, "index.json")
    cat = json.load(open(cat_path, encoding="utf-8")) if os.path.exists(cat_path) else []
    cat = [c for c in cat if c["slug"] != slug]
    cat.append({"slug": slug, "exam": exam, "category": cat_, "subject": subj, "source": track, "title": title, "topics": len(topics), "count": out["count"]})
    with open(cat_path, "w", encoding="utf-8") as f:
        json.dump(cat, f, ensure_ascii=False, indent=1)
    print(f"{slug}: {len(topics)} topics (one checkbox each)")


if __name__ == "__main__":
    main()
