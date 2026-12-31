# Civils Academy Tracker: setup (about 15 minutes, one time, free)

Site: track.civilsacademy.com. Google sign-in + per-student progress in Firebase (free Spark plan),
pages on Cloudflare Pages (free, unlimited bandwidth). Expected yearly cost: 0 (domain already owned).

## Sir does once (Google sign-in in about 10 minutes)
1. **Create project**: console.firebase.google.com > Add project > name `civilsacademy-track` > Analytics off > Create.
2. **Turn on Google sign-in**: Build > Authentication > Get started > Sign-in method > Google > Enable >
   pick support email > Save.
3. **Allow our address**: Authentication > Settings > Authorized domains > Add domain:
   `track.civilsacademy.com` and `civilsacademy-track.pages.dev` (localhost is there already).
4. **Database**: Build > Firestore Database > Create database > region `asia-south1 (Mumbai)` > production mode.
   Rules tab: paste all of `firestore.rules` > Publish.
5. **Get the 4 values**: Project settings (gear) > General > Your apps > `</>` Web > nickname `tracker` >
   Register (no hosting). Send Claude `apiKey, authDomain, projectId, appId` (they are public, not secret).
   Claude puts them in `public/config.js` (the only file that changes) and tests sign-in.
6. **Put it online**: Cloudflare dashboard > Workers & Pages > Create > Pages > Upload assets >
   project `civilsacademy-track` > upload the `public` folder. Then Custom domains > `track.civilsacademy.com`
   (automatic if the domain is on Cloudflare; otherwise add the CNAME `track` -> `civilsacademy-track.pages.dev`
   at your DNS provider).
7. In Appx, point the "Track" button to https://track.civilsacademy.com

## Add a new month or subject (levels: Exam > Category > Subject > Month/PDF > Topic checkbox) (no coding, ~1 minute)
```
pip install pymupdf
python tools/pdf2topics.py "Polity October 2026.pdf" upsc-polity-oct-2026 "October 2026" --exam UPSC --category "Current Affairs" --subject "Polity" --source Vision
```
Then re-upload `public` (or `npx wrangler pages deploy public --project-name civilsacademy-track`).
Re-running the same PDF keeps students' ticks (ids come from topic + heading text).
Works for PDFs in the same Civils Academy layout (topic title > Why in the news / For prelims / For mains > headings ending in ":").

### Subject-wise sources (e.g. Sarrthi IAS)
PDFs that cover one subject over several months appear only under "Subject wise", where students pick Vision IAS, Sarrthi IAS or Combined.
Combined = all Vision topics + "Additional topics from Sarrthi IAS" (those Vision does not have). Mark every topic Vision covers in any month (search the full magazines, not only titles) with `"vision": "aug-26: <Vision title>"`, or a list for several months; it then shows `[Vision - August]` and leaves the additional list. A new angle is a new topic: if Vision only touches the area, leave it unmarked so it stays additional.
Add the subject or issue to `tools/data/sarrthi.json`, then run:
```
python tools/import_subjectwise.py tools/data/sarrthi.json --source "Sarrthi IAS"
```

## Data
- Firestore `progress/{uid}`: `{ "<subject>": { "<item id>": timestamp } }`
- Firestore `users/{uid}`: name, email, photo, lastSeen (student list for the academy)
- Free tier: 20k writes and 50k reads a day, about 2,000 to 4,000 active students a day before any bill.

## Summary points in active recall (one month at a time)

1. Write `tools/data/points/<slug>.txt`: a line `# <topic id> <title>`, then 3 to 6 points, one per line, in our own words and with no source named.
2. `python tools/build_points.py <slug> <folder with the source .txt files>` lists numbers and names that the source does not contain, then writes `public/points/<slug>.json`.
3. `python tools/review_points.py <slug> OUT.html` makes one page to read before it goes live.
4. Add the slug to `pointsFor` in `public/config.js`.
