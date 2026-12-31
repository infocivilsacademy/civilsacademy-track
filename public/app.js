{
const C = window.LEARN_CONFIG || {};
const FB_V = "13.4.0";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LS = "learn-progress-v1";
let catalog = [], subjects = {}, done = {}, user = null, fb = null, filter = "all";
const DK = "learn-dream-v1";
let dream = { exam: "UPSC" };
try { const x = (JSON.parse(localStorage.getItem(DK)) || {}).exam; if ((C.exams || []).includes(x)) dream.exam = x; } catch {}  // reopen on the exam last chosen
let shownP = 0;  // where the walker currently stands, for the walk animation

// ---------- storage: browser copy always, Firestore when signed in ----------
function lsLoad(){ try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } }
function lsSave(){ try { localStorage.setItem(LS, JSON.stringify(done)); } catch {} }
done = lsLoad();

async function initFirebase(){
  if (!C.firebase || !C.firebase.apiKey) return;
  try {
    const base = `https://www.gstatic.com/firebasejs/${FB_V}/`;
    const [app, auth, fs] = await Promise.all(["firebase-app.js","firebase-auth.js","firebase-firestore.js"].map(f => import(base + f)));
    const a = app.initializeApp(C.firebase);
    fb = { auth: auth.getAuth(a), db: fs.getFirestore(a), A: auth, F: fs };
    auth.onAuthStateChanged(fb.auth, onUser);
    finishEmailLink();
  } catch (e) { console.warn("Firebase not loaded, preview mode", e); fb = null; renderWho(); }
}

async function onUser(u){
  user = u; renderWho();
  if (!u) return;
  const { F, db } = fb;
  const ref = F.doc(db, "progress", u.uid);
  try {
    const snap = await F.getDoc(ref);
    const remote = snap.exists() ? snap.data() : {};
    // merge: anything ticked on this device before sign-in is kept
    const merged = {};
    for (const src of [remote, done]) for (const s in src) if (src[s] && typeof src[s] === "object") {
      merged[s] = Object.assign(merged[s] || {}, src[s]);
    }
    // a recall done later on another device wins over this device's older copy
    const R = remote, D = done;
    for (const k in R._rcl || {}) if (D._rcl?.[k] && R._rcl[k][3] > D._rcl[k][3]) { merged._rcl[k] = R._rcl[k]; if (R._pts?.[k]) merged._pts[k] = R._pts[k]; }
    for (const k in R._rev || {}) if (R._rev[k].length > (D._rev?.[k] || []).length) merged._rev[k] = R._rev[k];
    done = merged; lsSave();
    await F.setDoc(ref, done);
    const us = await F.getDoc(F.doc(db, "users", u.uid));
    if (us.exists() && us.data().target) { target = +us.data().target; localStorage.setItem(TK, target); }
    if (us.exists() && us.data().revTarget) { revTarget = +us.data().revTarget; localStorage.setItem(RK, revTarget); }
    if (C.askContact && !(us.exists() && us.data().optionalContact) && !localStorage.getItem("learn-contact-skip-" + u.uid)) askContact(u);
    F.setDoc(F.doc(db, "users", u.uid), { name: u.displayName || "", email: u.email || "", photo: u.photoURL || "", dream, lastSeen: F.serverTimestamp() }, { merge: true });
  } catch (e) { console.warn(e); toast("Could not load saved progress. Showing this device's copy."); }
  render();
}

function askContact(u){
  if ($("#cbox")) return;
  document.body.insertAdjacentHTML("beforeend", `<div class="cbox" id="cbox" role="dialog" aria-label="Daily study plan">
    <b>Get your daily study plan on WhatsApp or Telegram</b>
    <input id="cval" placeholder="WhatsApp number or Telegram @username" autocomplete="tel">
    <small>Optional. Used only to send you study plans.</small>
    <div><button id="csave" class="primary">Save</button> <button id="cskip">Skip</button></div></div>`);
  const close = () => { localStorage.setItem("learn-contact-skip-" + u.uid, "1"); $("#cbox")?.remove(); };
  $("#cskip").onclick = close;
  $("#csave").onclick = async () => { const v = $("#cval").value.trim(); if (!v) return close();
    try { await fb.F.setDoc(fb.F.doc(fb.db, "users", u.uid), { optionalContact: v.slice(0, 60) }, { merge: true }); toast("Saved. Watch for your study plan."); } catch (e) { console.warn(e); toast("Could not save. Try again later."); }
    close(); };
}

async function googleIn(){
  try { await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider()); return true; }
  catch (e) { if (e.code !== "auth/popup-closed-by-user") toast("Sign-in failed: " + (e.code || e.message)); return false; }
}
/* sign-in box: Google, or a sign-in link sent by email (no password) */
const EK = "learn-email-for-signin";
function signIn(){
  if (!fb) { toast("Preview mode: progress is saved in this browser only."); return Promise.resolve(false); }
  $("#sbox")?.remove();
  return new Promise(res => {
    document.body.insertAdjacentHTML("beforeend", `<div class="cbox sbox" id="sbox" role="dialog" aria-label="Sign in">
      <b>Sign in to save your progress</b>
      <button id="sg" class="primary">Continue with Google</button>
      <span class="or">or get a sign-in link by email</span>
      <form id="sf"><input id="se" type="email" required placeholder="you@example.com" autocomplete="email"><button class="primary">Email me a link</button></form>
      <small id="sm">No password needed. Open the link on any phone or laptop.</small>
      <div><button id="sx">Close</button></div></div>`);
    const close = ok => { $("#sbox")?.remove(); res(ok); };
    $("#sx").onclick = () => close(false);
    $("#sg").onclick = async () => close(await googleIn());
    $("#sf").onsubmit = async e => { e.preventDefault(); const em = $("#se").value.trim();
      try { await fb.A.sendSignInLinkToEmail(fb.auth, em, { url: location.origin + location.pathname, handleCodeInApp: true });
        localStorage.setItem(EK, em); $("#sf").remove(); $("#sm").textContent = `Link sent to ${em}. Open it to sign in (check spam too).`; }
      catch (er) { toast("Could not send the link: " + (er.code || er.message)); } };
  });
}
async function finishEmailLink(){
  const { A, auth } = fb; if (!A.isSignInWithEmailLink(auth, location.href)) return;
  let em = localStorage.getItem(EK) || prompt("Please type the email you used for the sign-in link");
  if (!em) return;
  try { await A.signInWithEmailLink(auth, em.trim(), location.href); localStorage.removeItem(EK); toast("Signed in."); }
  catch (e) { toast("This sign-in link is old or already used. Please ask for a new one."); }
  history.replaceState(null, "", location.pathname + location.hash);
}
function signOut(){ fb && fb.A.signOut(fb.auth); done = {}; lsSave(); render(); }

async function setDone(slug, id, on){
  if (C.requireLogin && fb && !user) { if (!(await signIn())) { render(); return; } }
  done[slug] = done[slug] || {};
  if (on) done[slug][id] = Date.now(); else delete done[slug][id];
  lsSave(); painter ? painter() : paintProgress(slug);
  paintHeat(); paintRev();
  if (fb && user) {
    try { await fb.F.updateDoc(fb.F.doc(fb.db, "progress", user.uid), { [`${slug}.${id}`]: on ? Date.now() : fb.F.deleteField() }); }
    catch { try { await fb.F.setDoc(fb.F.doc(fb.db, "progress", user.uid), done); } catch { toast("Not saved online. Check your connection."); } }
  }
}

// ---------- data ----------
async function getJSON(p){ const r = await fetch(p, { cache: "no-cache" }); if (!r.ok) throw new Error(p); return r.json(); }
async function subject(slug){ return subjects[slug] || (subjects[slug] = await getJSON(`subjects/${slug}.json`)); }
const pct = (n, d) => d ? Math.round(100 * n / d) : 0;
const countDone = (slug, list) => list.filter(i => done[slug]?.[i.id]).length;

// ---------- views ----------
function renderWho(){
  const w = $("#who");
  if (user) w.innerHTML = `<span class="name">${esc(user.displayName || user.email)}</span><button class="ghost" id="out">Sign out</button>`;
  else if (fb) w.innerHTML = `<button id="in" class="primary">Sign in</button>`;
  else w.innerHTML = `<span class="muted small">Preview mode</span>`;
}

function bar(p, big){ return `<div class="bar${big ? " big" : ""}" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>`; }

const examsList = () => (C.exams || [...new Set(catalog.map(c => c.exam))]);
const doneIn = c => Math.min(Object.keys(done[c.slug] || {}).length, c.count);
function roll(list){ const d = list.reduce((n, c) => n + doneIn(c), 0), t = list.reduce((n, c) => n + c.count, 0); return { d, t, p: pct(d, t) }; }
const catOrder = n => { const i = (C.categories || []).indexOf(n); return i < 0 ? 99 : i; };
const catOf = c => c.category || "Current Affairs";
// an exam may borrow every subject of another exam (config sharedFrom): one topic file, one tick, counted in both
const shares = e => [].concat((C.sharedFrom || {})[e] || []);
// attempts of one exam (72nd, 73rd BPSC) sit under one name (config examGroups)
const groupOf = e => Object.keys(C.examGroups || {}).find(g => C.examGroups[g].includes(e)) || e;
// config caFrom: an exam shows current affairs from this month on
const inWindow = (e, c) => { const f = (C.caFrom || {})[e]; return !f || catOf(c) !== DUAL() || monthOrd(c.title) >= +f.slice(0, 4) * 100 + +f.slice(5) - 1; };
const byExam = e => catalog.filter(c => [e, ...shares(e)].some(x => (c.exam || "").toLowerCase() === x.toLowerCase()) && inWindow(e, c))
  .map((c, i) => [c, i]).sort((a, b) => catOrder(catOf(a[0])) - catOrder(catOf(b[0])) || a[1] - b[1]).map(x => x[0]);
const groupBy = (list, f) => list.reduce((m, c) => ((m[f(c)] = m[f(c)] || []).push(c), m), {});
const modCard = c => { const p = pct(doneIn(c), c.count); return `<a class="card" href="#s-${esc(c.slug)}"><b>${esc(c.title)}${c.source ? ` <span class="src">${esc(c.source)}</span>` : ""}</b><span class="muted">${c.count} topics${c.questions ? ` · ${c.questions.toLocaleString("en-IN")} questions` : ""}</span>${bar(p)}<span class="pc">${p}% done</span></a>`; };
const DUAL = () => C.dualViewCategory || "Current Affairs";
const VK = "learn-caview-v1";
let caView = (() => { try { return localStorage.getItem(VK) || "month"; } catch { return "month"; } })();
const slugify = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthOrd = t => { const m = String(t).toLowerCase().match(/([a-z]{3})[a-z]*\.?\s*'?(\d{2,4})?/); const i = m ? MONTHS.indexOf(m[1]) : -1; const y4 = String(t).match(/\b20\d{2}\b/); const y = m && m[2] ? +(m[2].length === 2 ? "20" + m[2] : m[2]) : y4 ? +y4[0] : 0; return i < 0 ? 999999 : y * 100 + i; };
async function topicsOf(mods){
  const out = [];
  for (const c of mods) { let d; try { d = await subject(c.slug); } catch { continue; }
    for (const t of d.topics) out.push({ slug: t.same ? t.same[0] : c.slug, id: t.same ? t.same[1] : t.id, dup: !!t.same && mods.some(m => m.slug === t.same[0]), inMain: t.in || "", title: t.title, subject: t.subject || c.subject || "General", month: c.title, source: c.source || "", only: !!c.subjectOnly }); }
  return out;
}
const tDone = list => list.filter(x => done[x.slug]?.[x.id]).length;
// "Subject wise" can show the main source (Vision), a subject-wise only source (Sarrthi IAS) or both combined.
// A topic both have carries the main source's id (dup), so one tick counts in every view.
const SK = "learn-casrc-v1", MAIN = "Vision IAS";
let caSrc = (() => { try { return localStorage.getItem(SK) || MAIN; } catch { return MAIN; } })();
const srcList = tops => { const o = [...new Set(tops.filter(x => x.only).map(x => x.source))]; return o.length ? [MAIN, ...o, "Combined"] : [MAIN]; };
const srcNow = tops => srcList(tops).includes(caSrc) ? caSrc : MAIN;
const bySource = tops => { const s = srcNow(tops); return tops.filter(x => s === "Combined" ? !x.dup : s === MAIN ? !x.only : x.only && x.source === s); };
const subjOrd = n => { const i = (C.caSubjects || []).indexOf(n); return i < 0 ? 99 : i; }, bySubj = (a, b) => subjOrd(a) - subjOrd(b) || a.localeCompare(b);
const srcChips = tops => { const l = srcList(tops); return l.length < 2 ? "" : `<div class="filters srcs" role="group" aria-label="Source">${l.map(n => `<button class="chip${srcNow(tops) === n ? " on" : ""}" data-src="${esc(n)}">${esc(n)}</button>`).join("")}</div>`; };
function dualHTML(cname, mods, tops){
  const q = roll(mods), month = caView === "month", list = month ? tops.filter(x => !x.only) : bySource(tops), by = groupBy(list, x => month ? x.month : x.subject);
  const keys = Object.keys(by).sort(month ? (a, b) => monthOrd(a) - monthOrd(b) : bySubj);
  return `<section class="cat" id="cat-${slugify(cname)}"><header><h3>${esc(cname)}</h3><span class="tp">${q.p}%</span></header>${bar(q.p)}
    <div class="filters views" role="group" aria-label="View">${[["month", "Month by month"], ["subject", "Subject wise"]].map(([k, n]) => `<button class="chip${caView === k ? " on" : ""}" data-view="${k}">${n}</button>`).join("")}</div>
    ${month ? "" : srcChips(tops)}
    <div class="cards dual">${keys.map(k => { const l = by[k], p = pct(tDone(l), l.length), srcs = [...new Set(l.map(x => x.source).filter(Boolean))], more = l.filter(x => x.only).length;
      const info = month ? ` · ${new Set(l.map(x => x.subject)).size} subjects` : more === l.length ? "" : more ? ` · ${more} additional` : ` · ${new Set(l.map(x => x.month)).size} months`;
      return `<a class="card" href="#v-${month ? "m" : "s"}-${slugify(k)}"><b>${esc(k)}${srcs.map(x => ` <span class="src">${esc(x)}</span>`).join("")}</b><span class="muted">${l.length} topics${info}</span>${bar(p)}<span class="pc">${p}% done</span></a>`; }).join("")}</div>${caBtn()}</section>`;
}
const plink = cat => (C.practiceLinks || {})[cat || ""] || "";
const lec = cat => plink(cat) ? `<a class="qn prac" href="${esc(plink(cat))}" target="_blank" rel="noopener">Lectures ↗</a>` : "";
const caBtn = () => plink(DUAL()) ? `<a class="pbtn" href="${esc(plink(DUAL()))}" target="_blank" rel="noopener">Full course: current affairs lectures ↗</a>` : "";
const qsum = ms => ms.reduce((n, c) => n + (c.questions || 0), 0);
const qlab = ms => { const n = qsum(ms); return n ? ` <span class="qn">${n.toLocaleString("en-IN")} Qs</span>` : ""; };
function catHTML(cname, mods){
  const q = roll(mods), subs = groupBy(mods, c => c.subject || "General");
  return `<section class="cat"><header><h3>${esc(cname)}</h3><span class="tp">${qlab(mods)} ${q.p}%</span></header>${bar(q.p)}
    <div class="subs">${Object.entries(subs).map(([sn, ms]) => { const r = roll(ms); return `
      <div class="trk"><header><h4>${esc(sn)}</h4><span class="tp">${qlab(ms)} ${r.p}%</span></header>${bar(r.p)}
        <div class="cards">${ms.map(modCard).join("")}</div>${plink(cname) && qsum(ms) ? `<a class="pbtn" href="${esc(plink(cname))}" target="_blank" rel="noopener">Full course: lectures + ${qsum(ms).toLocaleString("en-IN")} questions ↗</a>` : ""}</div>`; }).join("")}</div></section>`;
}

async function listView(kind, key){
  const e = dream.exam, mods = byExam(e).filter(c => catOf(c) === DUAL()), tops = await topicsOf(mods);
  const all = tops.filter(x => slugify(kind === "m" ? x.month : x.subject) === key && (kind === "s" || !x.only));
  const sel = kind === "m" ? all : bySource(tops).filter(x => all.includes(x));
  if (!all.length) { $("#app").innerHTML = `<p class="pad">Nothing here yet. <a href="#home">Back</a></p>`; return; }
  const name = kind === "m" ? all[0].month : all[0].subject, combined = kind === "s" && srcNow(tops) === "Combined";
  const groups = groupBy(sel, x => kind === "m" ? x.subject : combined && x.only ? `Additional topics from ${x.source}` : x.month);
  const order = Object.keys(groups).sort(kind === "m" ? bySubj : (a, b) => monthOrd(a) - monthOrd(b));
  $("#app").innerHTML = `
    <section class="shead"><a href="#home" class="back">← ${esc(groupOf(e))} · ${esc(DUAL())} · ${kind === "m" ? "Month by month" : "Subject wise"}</a>
      <h1>${esc(name)}</h1>${kind === "s" ? srcChips(tops) : ""}${caBtn()}
      <div class="overall"><div class="ov-num"><b id="ovp">0%</b><span id="ovn"></span></div>${bar(0, true)}</div>
      <div class="filters" role="group" aria-label="Show">${["all", "pending", "done"].map(f => `<button data-f="${f}" class="chip${filter === f ? " on" : ""}">${{ all: "All topics", pending: "Still to do", done: "Completed" }[f]}</button>`).join("")}</div>
    </section>
    ${order.map(g => `<h3 class="lgrp">${esc(g)} <span class="tp" data-g="${esc(slugify(g))}"></span></h3><div class="list" data-gl="${esc(slugify(g))}">${groups[g].map(x => `
      <label class="item topic-row" data-k="${esc(x.slug + "|" + x.id)}"><span class="ck"><input type="checkbox" data-s="${esc(x.slug)}" data-id="${esc(x.id)}"${done[x.slug]?.[x.id] ? " checked" : ""}>${BOX}</span><span class="it">${esc(x.title)}${x.inMain ? ` <small class="inv">[Vision - ${esc(x.inMain)}]</small>` : ""}</span>${lec(DUAL())}</label>`).join("")}</div>`).join("")}
    <p class="empty muted pad" hidden></p>`;
  painter = () => {
    const n = tDone(sel), p = pct(n, sel.length);
    $("#ovp").textContent = p + "%"; $("#ovn").textContent = ` ${n} of ${sel.length} topics done`; setBar($(".overall .bar"), p);
    let shown = 0;
    for (const g of order) { const l = groups[g]; document.querySelector(`[data-g="${slugify(g)}"]`).textContent = `${tDone(l)}/${l.length}`;
      let vis = 0; for (const x of l) { const row = document.querySelector(`[data-k="${CSS.escape(x.slug + "|" + x.id)}"]`), d = !!done[x.slug]?.[x.id];
        row.hidden = filter === "pending" ? d : filter === "done" ? !d : false; if (!row.hidden) vis++; }
      document.querySelector(`[data-gl="${slugify(g)}"]`).hidden = !vis; document.querySelector(`[data-g="${slugify(g)}"]`).parentElement.hidden = !vis; shown += vis; }
    const em = $(".empty"); em.hidden = shown > 0; em.textContent = !sel.length ? `${srcNow(tops)} topics for ${name} are not added yet.` : filter === "done" ? "Nothing completed yet. Tick a topic when you finish it." : "All topics done. Well done!";
  };
  painter();
}
let painter = null;

function saveDream(){
  try { localStorage.setItem(DK, JSON.stringify(dream)); } catch {}
  if (fb && user) fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid), { dream }, { merge: true }).catch(() => {});
}

// journey line: Start -> one station per month (spaced by topic count) -> goal photo
const LP = "learn-lastp-v1";
const BOX = `<svg class="box" viewBox="0 0 30 30" aria-hidden="true"><path d="M5 6.5 C11 5.5 19 6 25 5.8 C25.6 12 25 19 25.4 25 C18 25.6 11 24.8 5.2 25.3 C4.6 19 5.4 12 5 6.5Z"/><path class="tick" d="M8 15 L13 21 L27 3"/></svg>`;
const FIG = `<svg viewBox="0 0 24 40" class="fig" aria-hidden="true"><circle cx="13" cy="5" r="3.4"/><path d="M12.5 9.5 L10.5 22 M12 12 L6.5 18.5 M12 12 L17.5 17 M10.5 22 L5.5 32 L3 38 M10.5 22 L15.5 30 L19 38" class="limbs"/><path d="M13 10.5 h-0.5 l-2 11.5" class="torso"/><rect x="14.5" y="14" width="5.5" height="7" rx="1" class="bk"/></svg>`;
const BLD = `<svg viewBox="0 0 64 56" class="bld" aria-hidden="true"><path d="M32 3 V-6" /><path d="M32 -6 h10 l-3 3 3 3 h-10"/><path d="M4 18 L32 5 L60 18 Z M6 22 H58 M8 22 V46 M18 22 V46 M28 22 V46 M36 22 V46 M46 22 V46 M56 22 V46 M3 46 H61 V52 H3 Z"/></svg>`;
function examTime(e){
  const x = (C.examDates || {})[e]; if (!x || !x.date) return null;
  const day = 864e5, d0 = new Date(x.start + "T00:00:00"), d1 = new Date(x.date + "T00:00:00"), now = new Date(); now.setHours(0, 0, 0, 0);
  const tp = Math.max(0, Math.min(100, Math.round(100 * (now - d0) / (d1 - d0))));
  return { ...x, tp, left: Math.max(0, Math.ceil((d1 - now) / day)), when: d1.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) };
}
function timelineHTML(e, p, left){
  const t = examTime(e);
  if (!t) return `<div class="time"><p class="note">Exam date not announced yet.</p></div>`;
  const perDay = t.left ? left / t.left : left;
  const pace = left === 0 ? "Everything is done. Keep revising." : `To finish before prelims: about <b>${perDay < 1 ? (perDay * 7).toFixed(1) + "</b> topics a week" : Math.ceil(perDay) + "</b> topics a day"} (${left} topics in ${t.left} days)`;
  return `<div class="time">
    <div class="tl-row"><span>Topics done</span>${bar(p)}<b>${p}%</b></div>
    <p class="tl-sum">${pace}</p>
  </div>`;
}
function journeyHTML(list, p){
  // straight line from TODAY to the UPSC Prelims date: only the time that is left
  const t = examTime(dream.exam), M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!t) return `<div class="track"></div>`;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const d1 = new Date(t.date + "T00:00:00"), span = Math.max(1, d1 - now);
  let ticks = "";
  for (let d = new Date(now.getFullYear(), now.getMonth() + 1, 1); d < d1; d.setMonth(d.getMonth() + 1)) {
    const at = 100 * (d - now) / span;
    ticks += `<span class="stn" style="left:${at.toFixed(2)}%"><i></i>${at > 16 && at < 84 ? `<em>${M[d.getMonth()]}${d.getMonth() === 0 ? " ’" + String(d.getFullYear()).slice(2) : ""}</em>` : ""}</span>`;
  }
  const today = now.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `<div class="track">
      <div class="rail"></div>
      <span class="gap"><b>${t.left}</b> days to go</span>
      <span class="stn start" style="left:0"><i></i><em>Today · ${esc(today)}</em></span>
      ${ticks}
      <span class="stn end" style="left:100%"><i></i><em>Prelims · ${esc(t.when.replace(/ \d{4}$/, ""))}</em></span>
      <div class="you">${FIG}</div>
    </div>`;
}
function placeWalker(p){
  let last = null; try { const m = JSON.parse(localStorage.getItem(LP)) || {}; if (dream.exam in m) last = m[dream.exam]; m[dream.exam] = p; localStorage.setItem(LP, JSON.stringify(m)); } catch {}
  const diff = last === null ? 0 : p - last, d = $("#delta");
  if (d) { d.textContent = last === null ? "" : diff ? `${diff > 0 ? "+" : "−"}${Math.abs(diff)}% since last visit` : "No change since last visit"; d.classList.toggle("down", diff < 0); }
  const tr = $(".track"); if (tr) requestAnimationFrame(() => tr.classList.add("drawn"));
}

function subNav(list, tops){
  const items = [];
  const ca = list.filter(c => catOf(c) === DUAL()); if (ca.length) items.push([DUAL(), "#cat-" + slugify(DUAL()), roll(ca).p, DUAL(), 1]);
  for (const [n, ms] of Object.entries(groupBy(list.filter(c => catOf(c) !== DUAL()), c => c.subject || c.title))) items.push([n, `#s-${ms[ms.length - 1].slug}`, roll(ms).p, catOf(ms[0])]);  // several months: opens the newest
  const order = (C.examSubjects || {})[groupOf(dream.exam)] || C.prelimsSubjects || [], have = new Map(items.map(i => [i[0], i]));
  const all = [...order.map(n => have.get(n) || [n, "", null, "Coming soon"]), ...items.filter(i => !order.includes(i[0]))];
  if (!all.length) return "";
  return `<nav class="subnav" aria-label="All subjects"><span class="snl">All ${esc(groupOf(dream.exam))} Prelims subjects</span><div class="snr">${all.map(([n, h, p, cat, j]) => p === null ? `<span class="chip sn soon" title="Coming soon">${esc(n)} <i>soon</i></span>` : `<a class="chip sn" href="${h}"${j ? " data-jump" : ""} title="${esc(cat)}">${esc(n)} <i>${p}%</i></a>`).join("")}</div></nav>`;
}

/* ---------- study heatmap: ticks per day vs the student's own daily target ---------- */
const TK = "learn-target-v1", HK = "learn-heatdays-v1";
let target = +localStorage.getItem(TK) || 5; window.__studyT = () => target; let heatDays = +localStorage.getItem(HK) || 30;
/* spaced repetition: revise a ticked topic 1, 3, 7, 21 and 45 days after it was first studied (recalled on time each time) */
const RK = "learn-revtarget-v1", GAPS = [1, 3, 7, 21, 45], DAY = 864e5;
let revTarget = +localStorage.getItem(RK) || 10, heatMode = localStorage.getItem("learn-heatmode-v1") || "study";
const revOf = (slug, id) => ((done._rev || {})[slug + "__" + id] || []);
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; };
/* active recall: the student recalls a topic from memory, then grades it (0 forgot, 1 partly, 2 remembered).
   done._rcl[slug__id] = [stage, next due day, last grade, time], done._pts[slug__id] = the student's own key points */
const PTS_MAX = 400, PTS_BUDGET = 400000;  // one Firestore document holds everything, limit 1 MB
function sched(slug, id){  // where a ticked topic stands: stage 0-5 and the day it is due
  const t = done[slug][id], c = done._rcl?.[slug + "__" + id];
  if (c && c[3] >= t) return { stage: c[0], due: c[1], grade: c[2], last: c[3] };
  const r = c ? [] : revOf(slug, id);  // ticked again after a recall: start over
  return { stage: Math.min(r.length, GAPS.length), due: dayStart(t) + (GAPS[r.length] || 0) * DAY, grade: null, last: r[r.length - 1] || 0 };
}
function nextRecall(x, g){  // [stage, days from today] after grading g
  if (g === 0) return [0, 1];
  if (g === 1) return [x.stage, x.stage ? 2 : 1];
  const early = Math.round((x.due - dayStart(Date.now())) / DAY); if (early > 0) return [x.stage, early];  // recalled before time: the plan stays
  const n = x.stage + 1; return [n, n < GAPS.length ? GAPS[n] - GAPS[n - 1] : 0];
}
function openTopics(){ const out = [], today = dayStart(Date.now());  // ticked topics still in the revision cycle, not yet revised today
  for (const s in done) if (s[0] !== "_") for (const id in done[s]) { if (typeof done[s][id] !== "number") continue;
    const x = sched(s, id); if (x.stage >= GAPS.length || (x.last && dayStart(x.last) === today)) continue;
    out.push({ slug: s, id, ...x, late: Math.round((today - x.due) / DAY) }); }
  return out.sort((a, b) => b.late - a.late); }
const dueList = () => openTopics().filter(d => d.late >= 0);
function revPerDay(){ const m = {}; for (const k in (done._rev || {})) for (const t of done._rev[k]) { const d = dayKey(t); m[d] = (m[d] || 0) + 1; } return m; }
async function markRevised(slug, id, grade = 2, points){
  const k = slug + "__" + id, now = Date.now(), [stage, days] = nextRecall(sched(slug, id), grade), up = {};
  const put = (f, v) => { (done[f] = done[f] || {})[k] = v; up[f + "." + k] = v; };
  put("_rev", [...revOf(slug, id), now]); put("_rcl", [stage, dayStart(now) + days * DAY, grade, now]);
  if (points !== undefined && points !== (done._pts?.[k] || "")) {
    if (points && new Blob([JSON.stringify(done._pts || {}), points]).size > PTS_BUDGET) toast("Your saved points are full. This recall is counted, but its points were not saved."); else put("_pts", points); }
  lsSave();
  if (fb && user) { try { await fb.F.updateDoc(fb.F.doc(fb.db, "progress", user.uid), up); } catch { try { await fb.F.setDoc(fb.F.doc(fb.db, "progress", user.uid), done); } catch { toast("Not saved online. Check your connection."); } } } }
let allTops = [];
const topNames = () => { const m = {}; for (const x of allTops) if (!x.dup) m[x.slug + "__" + x.id] = x; return m; };
const named = l => { const m = topNames(); return l.filter(d => m[d.slug + "__" + d.id]).map(d => ({ ...d, top: m[d.slug + "__" + d.id] })); };
const GRADES = ["Forgot", "Partly", "Remembered"];
function revHTML(){ const items = named(dueList()), early = items.length ? [] : named(openTopics()), doneToday = revPerDay()[dayKey(Date.now())] || 0, n = Math.min((items.length ? items : early).length, revTarget);
  return `<section class="rev" id="rev"><header><h3>Revise today</h3><span class="tp">${doneToday}/${revTarget} revised</span></header>
    <p class="muted rnote">Recall each topic from memory first, then check yourself. What you remember comes back later (after 1, 3, 7, 21 and 45 days). What you forget comes back tomorrow.</p>
    ${items.length ? `<button class="primary rcgo" data-rc="due">Start recall · ${n} topic${n > 1 ? "s" : ""}</button>
    <div class="list">${items.slice(0, 40).map(d => `<label class="item topic-row"><span class="ck"><input type="checkbox" data-rv="${esc(d.slug)}" data-rid="${esc(d.id)}" aria-label="Mark ${esc(d.top.title)} as revised">${BOX}</span><span class="it">${esc(d.top.title)} <small class="rsub">${esc(d.top.subject)} · revision ${d.stage + 1} of ${GAPS.length}${d.late ? ` · ${d.late} day${d.late > 1 ? "s" : ""} late` : ""}${d.grade === 0 || d.grade === 1 ? ` · <span class="weak">${d.grade ? "partly remembered" : "forgot"} last time</span>` : ""}</small></span><button class="rcb" data-rc="${esc(d.slug + "__" + d.id)}">Recall</button></label>`).join("")}</div>${items.length > 40 ? `<p class="muted">+${items.length - 40} more after these</p>` : ""}`
      : `<p class="muted">Nothing due today. Topics you tick today come back tomorrow.</p>${early.length ? `<button class="rcgo" data-rc="early">Test yourself early · ${n} topic${n > 1 ? "s" : ""}</button>` : ""}`}</section>`; }

// summary points of a month, only for the topic files named in config pointsFor (tools/build_points.py makes them)
const pointFiles = {};
const pointsOf = slug => pointFiles[slug] || (pointFiles[slug] = (C.pointsFor || []).includes(slug) ? getJSON(`points/${slug}.json`).catch(() => { delete pointFiles[slug]; return {}; }) : Promise.resolve({}));
function startRecall(kind){
  let q = named(openTopics());
  q = kind === "due" ? q.filter(d => d.late >= 0).slice(0, revTarget) : kind === "early" ? q.slice(0, revTarget) : q.filter(d => d.slug + "__" + d.id === kind);
  if (!q.length) return;
  $("#rcl")?.remove();
  document.body.insertAdjacentHTML("beforeend", `<dialog class="rcl" id="rcl" aria-label="Active recall"></dialog>`);
  const box = $("#rcl"), tally = [0, 0, 0]; let i = 0;
  const close = () => box.close();
  box.addEventListener("close", () => { box.remove(); paintRev(); paintHeat(); });
  const ask = () => {
    if (i >= q.length) return end();
    const d = q[i], k = d.slug + "__" + d.id, old = done._pts?.[k] || "", cat = catalog.find(c => c.slug === d.slug);
    box.innerHTML = `<div class="rch"><span>${i + 1} of ${q.length} · ${esc(d.top.subject)}</span><button class="rcx" aria-label="Close">✕</button></div>
      <h2>${esc(d.top.title)}</h2>
      <p id="rcm">Close your notes. What is it, why does it matter, and which facts can Prelims ask?</p>
      <textarea id="rcp" maxlength="${PTS_MAX}" rows="5" aria-label="Your key points" placeholder="Write your key points, or say them aloud"></textarea>
      <div id="rcs"><button class="primary" id="rcc">Check myself</button> <button id="rck">Skip</button></div>`;
    box.scrollTop = 0; $("#rcp").focus(); pointsOf(d.slug);
    $(".rcx").onclick = close; $("#rck").onclick = () => { i++; ask(); };
    $("#rcc").onclick = async () => {
      $("#rcc").disabled = true; const sum = (await pointsOf(d.slug))[d.id] || []; if (q[i] !== d || !box.isConnected) return;
      $("#rcm").textContent = `${sum.length ? "Compare with the summary points." : "Now open your notes and compare."} Add what you missed, then grade yourself honestly.`;
      if (sum.length) $("#rcm").insertAdjacentHTML("afterend", `<div class="rcsum"><b>Summary points</b><ul>${sum.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`);
      if (old) $("#rcp").insertAdjacentHTML("beforebegin", `<div class="rco"><b>Your points last time</b><p>${esc(old)}</p></div>`);
      $("#rcs").innerHTML = `${lec(cat && catOf(cat))}<div class="rcg">${GRADES.map((g, n) => { const [st, days] = nextRecall(d, n); return `<button data-g="${n}"><b>${g}</b><small>${st >= GAPS.length ? "cycle complete" : days === 1 ? "again tomorrow" : `again in ${days} days`}</small></button>`; }).join("")}</div>`;
      $("#rcs").querySelectorAll("[data-g]").forEach(b => b.onclick = () => { tally[+b.dataset.g]++; markRevised(d.slug, d.id, +b.dataset.g, $("#rcp").value.trim() || old); i++; ask(); });
      if (sum.length) box.scrollTop = 0; else $("#rcs [data-g]").focus();
    };
  };
  const end = () => {
    const n = tally[0] + tally[1] + tally[2]; if (!n) return close();
    box.innerHTML = `<h2>${n} topic${n > 1 ? "s" : ""} recalled</h2><p class="rct">${GRADES.map((g, j) => `<span><b>${tally[j]}</b> ${g.toLowerCase()}</span>`).join("")}</p><p>${tally[0] ? "The ones you forgot come back tomorrow." : tally[1] ? "The partly remembered ones come back soon." : "All remembered. Well done!"}</p><button class="primary" id="rce">Done</button>`;
    $("#rce").onclick = close; $("#rce").focus();
  };
  box.showModal(); ask();
}
function paintRev(){ const r = $("#rev"); if (r) r.outerHTML = revHTML(); }
const dayKey = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function perDay(){ if (heatMode === "rev") return revPerDay(); const m = {}; for (const s in done) if (s[0] !== "_") for (const id in done[s]) { const t = done[s][id]; if (typeof t === "number" && t > 1e12) { const k = dayKey(t); m[k] = (m[k] || 0) + 1; } } return m; }
function heatHTML(){
  const target = heatMode === "rev" ? revTarget : window.__studyT(),
  m = perDay(), n = Math.max(1, Math.min(365, heatDays | 0)), today = new Date(); today.setHours(12, 0, 0, 0);
  const days = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(today); d.setDate(d.getDate() - i); days.push(d); }
  let tot = 0, hit = 0, streak = 0;
  const cells = days.map(d => { const c = m[dayKey(d)] || 0, r = target ? c / target : 0; tot += c; if (c >= target) hit++;
    const lv = c === 0 ? 0 : r < .5 ? 1 : r < 1 ? 2 : r < 1.5 ? 3 : 4;
    return `<i class="hc l${lv}" title="${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}: ${c} topic${c === 1 ? "" : "s"}">${n <= 15 ? `<b>${c}</b><small>${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small>` : ""}</i>`; }).join("");
  for (let i = days.length - 1; i >= 0; i--) { if ((m[dayKey(days[i])] || 0) >= target) streak++; else if (i < days.length - 1 || (m[dayKey(days[i])] || 0) > 0) break; }
  const opts = [1, 3, 7, 10, 15, 30, 45, 90];
  return `<section class="heat" id="heat"><header><h3>Your study heatmap</h3>
    <div class="tgts"><label class="tgt">Study target <input id="tgt" type="number" min="1" max="100" value="${target}">/day</label>
      <label class="tgt">Revision target <input id="rtgt" type="number" min="1" max="200" value="${revTarget}">/day</label></div></header>
    <div class="filters modes" role="group" aria-label="Show">${[["study", "New study"], ["rev", "Revision"]].map(([k, n]) => `<button class="chip${heatMode === k ? " on" : ""}" data-hm="${k}">${n}</button>`).join("")}</div>
    <div class="filters" role="group" aria-label="Duration">${opts.map(o => `<button class="chip${o === n ? " on" : ""}" data-hd="${o}">${o === 1 ? "Today" : o + " days"}</button>`).join("")}
      <label class="chip cust">Custom <input id="hdc" type="number" min="1" max="365" placeholder="days" value="${opts.includes(n) ? "" : n}"></label></div>
    ${n > 30 ? monthBlocks(days, m) : `<div class="hgrid${n <= 15 ? " big" : ""}">${cells}</div>`}
    <div class="hkey"><span>Less</span><i class="hc l0"></i><i class="hc l1"></i><i class="hc l2"></i><i class="hc l3"></i><i class="hc l4"></i><span>More</span></div>
    <p class="hsum"><b>${tot}</b> ${heatMode === "rev" ? "revisions" : "topics"} in ${n === 1 ? "today" : n + " days"} · target hit on <b>${hit}</b> of ${n} day${n === 1 ? "" : "s"} · current streak <b>${streak}</b> day${streak === 1 ? "" : "s"}</p></section>`;
}
function monthBlocks(days, m){
  const target = heatMode === "rev" ? revTarget : window.__studyT();
  const g = {}; for (const d of days) { const k = d.getFullYear() * 12 + d.getMonth(); (g[k] = g[k] || []).push(d); }
  return `<div class="hmonths">${Object.values(g).map(ds => { const tot = ds.reduce((x, d) => x + (m[dayKey(d)] || 0), 0), lead = (ds[0].getDay() + 6) % 7;
    return `<div class="hmon"><div class="hmh"><b>${ds[0].toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</b><span>${tot} topics</span></div>
      <div class="hwk">${["M", "T", "W", "T", "F", "S", "S"].map(x => `<span>${x}</span>`).join("")}</div>
      <div class="hcal">${"<i></i>".repeat(lead)}${ds.map(d => { const c = m[dayKey(d)] || 0, r = target ? c / target : 0, lv = c === 0 ? 0 : r < .5 ? 1 : r < 1 ? 2 : r < 1.5 ? 3 : 4;
        return `<i class="hc l${lv}" title="${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}: ${c} topic${c === 1 ? "" : "s"}"></i>`; }).join("")}</div></div>`; }).join("")}</div>`;
}
function paintHeat(){ const h = $("#heat"); if (h) h.outerHTML = heatHTML(); }
function saveTarget(v){ target = Math.max(1, Math.min(100, v | 0 || 1)); localStorage.setItem(TK, target);
  if (fb && user) fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid), { target }, { merge: true }).catch(() => {}); paintHeat(); }

const examLabel = e => ((C.examDates || {})[e] || {}).label || `${e} Prelims`;
function examSwitch(){
  const l = examsList(); if (l.length < 2) return "";
  const tops = [...new Set(l.map(groupOf))], now = groupOf(dream.exam), subs = (C.examGroups || {})[now] || [];
  const chip = (id, on, name) => `<button class="chip${on ? " on" : ""}" data-exam="${esc(id)}" aria-pressed="${on}">${esc(name)}</button>`;
  return `<div class="filters exsw" role="group" aria-label="Choose your exam">${tops.map(g => { const first = l.find(e => groupOf(e) === g); return chip(g === now ? dream.exam : first, g === now, first === g ? examLabel(g) : g); }).join("")}</div>
    ${subs.length > 1 ? `<div class="filters exsw exsub" role="group" aria-label="Choose your attempt">${subs.map(e => chip(e, e === dream.exam, examLabel(e))).join("")}</div>` : ""}`;
}
function setExam(e){ dream = { ...dream, exam: e }; saveDream(); }

async function home(){
  const e = dream.exam, list = byExam(e), dualTops = await topicsOf(list.filter(c => catOf(c) === DUAL())), _all = (allTops = await topicsOf(list)), r = roll(list), goal = (C.goals || {})[e], full = ((C.examDates || {})[e] || {}).label || `${e} Prelims`;
  $("#app").innerHTML = `
    ${examSwitch()}
    ${subNav(list, dualTops)}
    <section class="journey${r.p >= 100 ? " arrived" : ""}">
      <div class="jtop">
        <span class="tag2">${esc(full)} · ${esc((C.examTags || {})[groupOf(e)] || "Current Affairs")}</span>
        <span id="delta" class="delta"></span>
      </div>
      <div class="jhead">
        <div class="num">${r.p}<small>%</small></div>
        <div><p class="lead">${r.p >= 100 ? "Fully ready for" : "ready for"}</p><h1>${esc(full)}</h1></div>
      </div>
      <div class="road"${examTime(e) ? "" : " hidden"}>
        ${journeyHTML(list, r.p)}
        ${(C.goals || {})[e] ? `<figure class="goal photo" style="--g:${r.p / 100}"><div class="ph"><img src="${esc(C.goals[e].img)}" alt="${esc(C.goals[e].caption)}" width="440" height="399" decoding="async"></div><figcaption><span>${esc(C.goals[e].caption)}</span></figcaption></figure>` : `<div class="goal">${BLD}</div>`}
      </div>
      <div class="stats">
        ${examTime(e) ? `<div><b>${examTime(e).left}</b><span>days left</span></div>` : ""}
        <div><b>${r.t - r.d}</b><span>topics left</span></div>
        <div><b>${r.d}</b><span>topics done</span></div>
      </div>
      ${timelineHTML(e, r.p, r.t - r.d)}
      ${heatHTML()}
      ${revHTML()}
      <p class="note">${r.t ? "New current affairs topics are added every month until the exam. Keep ticking to keep moving." : `The ${esc(e)} syllabus is being added. Check back soon.`}</p>
    </section>
    <h2 class="group">Prelims syllabus</h2>
    ${list.length ? Object.entries(groupBy(list, catOf)).map(([n, m]) => n === DUAL() ? dualHTML(n, m, dualTops) : catHTML(n, m)).join("") : `<p class="muted">The ${esc(e)} syllabus is being added. Check back soon.</p>`}
`;
  requestAnimationFrame(() => placeWalker(r.p));
}

function examView(e){
  const list = byExam(e), r = roll(list), subs = {};
  for (const c of list) (subs[c.subject] = subs[c.subject] || []).push(c);
  $("#app").innerHTML = `
    <section class="shead"><a href="#home" class="back">← All exams</a><h1>For ${esc(e)}</h1>
      <div class="overall"><div class="ov-num"><b>${r.p}%</b> ${r.d} of ${r.t} topics done</div>${bar(r.p, true)}</div></section>
    ${list.length ? Object.entries(subs).map(([sname, mods]) => { const q = roll(mods); return `
      <section class="subj"><header><h2>${esc(sname)}</h2><span class="tp">${q.p}%</span></header>${bar(q.p)}
        <div class="cards">${mods.map(c => { const p = pct(doneIn(c), c.count); return `<a class="card" href="#s-${esc(c.slug)}"><b>${esc(c.title)}</b><span class="muted">${c.count} topics</span>${bar(p)}<span class="pc">${p}% done</span></a>`; }).join("")}</div>
      </section>`; }).join("") : `<p class="pad muted">Subjects for ${esc(e)} are coming soon.</p>`}`;
}

async function view(slug){
  let s;
  try { s = await subject(slug); } catch { $("#app").innerHTML = `<p class="pad">This subject could not be loaded. <a href="#home">Back</a></p>`; return; }
  $("#app").innerHTML = `
    <section class="shead">
      <a href="#home" class="back">← ${esc(groupOf(dream.exam))} · ${esc(s.category || "Current Affairs")} · ${esc(s.subject || "")}</a>
      <h1>${esc(s.subject ? s.subject + " · " + s.title : s.title)}</h1>
      ${plink(s.category) && s.questions ? `<a class="pbtn" href="${esc(plink(s.category))}" target="_blank" rel="noopener">Full ${esc(s.subject)} course: lectures + ${s.questions.toLocaleString("en-IN")} questions ↗</a>` : (catOf(s) === DUAL() ? caBtn() : "")}
      <div class="overall"><div class="ov-num"><b id="ovp">0%</b><span id="ovn"></span></div>${bar(0, true)}</div>
      <div class="filters" role="group" aria-label="Show">
        ${["all", "pending", "done"].map(f => `<button data-f="${f}" class="chip${filter === f ? " on" : ""}">${{ all: "All topics", pending: "Still to do", done: "Completed" }[f]}</button>`).join("")}
      </div>
    </section>
    <div class="list">${s.topics.map(t => `
      <label class="item topic-row" data-t="${esc(t.id)}"><span class="ck"><input type="checkbox" data-id="${esc(t.id)}"${done[slug]?.[t.id] ? " checked" : ""}>${BOX}</span><span class="it">${esc(t.title)}</span>${t.q ? (plink(s.category) ? `<a class="qn prac" href="${esc(plink(s.category))}" target="_blank" rel="noopener">Lectures + ${t.q} Qs ↗</a>` : `<span class="qn">${t.q} Qs</span>`) : lec(s.category)}</label>`).join("")}
    </div>
    <p class="empty muted pad" hidden></p>`;
  paintProgress(slug);
}

function paintProgress(slug){
  const s = subjects[slug]; if (!s || !$(".shead")) return;
  const n = countDone(slug, s.topics), p = pct(n, s.topics.length);
  $("#ovp").textContent = p + "%"; $("#ovn").textContent = ` ${n} of ${s.topics.length} topics done`;
  setBar($(".overall .bar"), p);
  let shown = 0;
  for (const t of s.topics) {
    const row = document.querySelector(`.topic-row[data-t="${t.id}"]`), d = !!done[slug]?.[t.id];
    row.hidden = filter === "pending" ? d : filter === "done" ? !d : false;
    if (!row.hidden) shown++;
  }
  const e = $(".empty"); e.hidden = shown > 0;
  e.textContent = filter === "done" ? "Nothing completed yet. Tick a topic when you finish it." : "All topics done. Well done!";
}
function setBar(el, p){ el.firstElementChild.style.width = p + "%"; el.setAttribute("aria-valuenow", p); }

function toast(m){ const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 3500); }

function route(keep){
  const h = location.hash.slice(1);
  const ex = examsList().find(e => e.toLowerCase() === h) || (groupOf(dream.exam).toLowerCase() === h ? null : examsList().find(e => groupOf(e).toLowerCase() === h));
  if (ex && ex !== dream.exam) setExam(ex);
  painter = null;
  const v = h.match(/^v-([ms])-(.+)$/);
  if (v) listView(v[1], v[2]); else if (h.startsWith("s-")) view(h.slice(2)); else home();
  if (keep !== true) window.scrollTo(0, 0);
}
const cur = () => location.hash.startsWith("#s-") ? location.hash.slice(3) : null;
function render(){ route(true); }

// ---------- events ----------
document.addEventListener("change", e => {
  if (e.target.id === "tgt") return saveTarget(+e.target.value);
  if (e.target.id === "rtgt") { revTarget = Math.max(1, Math.min(200, +e.target.value | 0 || 1)); localStorage.setItem(RK, revTarget); if (fb && user) fb.F.setDoc(fb.F.doc(fb.db, "users", user.uid), { revTarget }, { merge: true }).catch(() => {}); paintHeat(); paintRev(); return; }
  const rv = e.target.closest("input[data-rv]"); if (rv) { markRevised(rv.dataset.rv, rv.dataset.rid).then(() => { paintRev(); paintHeat(); }); toast("Revised. Next revision is scheduled."); return; }
  if (e.target.id === "hdc") { const v = +e.target.value; if (v >= 1) { heatDays = Math.min(365, v | 0); localStorage.setItem(HK, heatDays); paintHeat(); } return; }
  if (e.target.id === "exam") { dream = { ...dream, exam: e.target.value }; saveDream(); home(); return; }
  const c = e.target.closest("input[data-id]"); if (c) setDone(c.dataset.s || cur(), c.dataset.id, c.checked);
});
document.addEventListener("click", e => {
  const t = e.target;
  const hm = t.closest("[data-hm]"); if (hm) { heatMode = hm.dataset.hm; localStorage.setItem("learn-heatmode-v1", heatMode); paintHeat(); return; }
  const hd = t.closest("[data-hd]"); if (hd) { heatDays = +hd.dataset.hd; localStorage.setItem(HK, heatDays); paintHeat(); return; }
  const rc = t.closest("[data-rc]"); if (rc) { e.preventDefault(); startRecall(rc.dataset.rc); return; }
  if (t.id === "in") return signIn();
  if (t.id === "out") return signOut();
  const jp = t.closest("[data-jump]"); if (jp) { e.preventDefault(); document.querySelector(jp.getAttribute("href"))?.scrollIntoView({ behavior: "smooth" }); return; }
  const xs = t.closest("[data-exam]"); if (xs) { setExam(xs.dataset.exam); if (location.hash && location.hash !== "#home") location.hash = "home"; else home(); return; }
  const sc = t.closest("[data-src]"); if (sc) { caSrc = sc.dataset.src; try { localStorage.setItem(SK, caSrc); } catch {} route(true); return; }
  const vw = t.closest("[data-view]"); if (vw) { caView = vw.dataset.view; try { localStorage.setItem(VK, caView); } catch {} home(); return; }
  const f = t.closest("[data-f]"); if (f) { filter = f.dataset.f; document.querySelectorAll("[data-f]").forEach(b => b.classList.toggle("on", b === f)); painter ? painter() : paintProgress(cur()); return; }
});
window.addEventListener("hashchange", route);

(async () => {
  document.title = C.siteName || document.title; $("#brand").textContent = C.siteName || "Track"; if (C.homeUrl) { for (const el of document.querySelectorAll(".back,.back2")) el.href = C.homeUrl; $("#back").hidden = $("#foot").hidden = false; } if (C.telegramUrl) { $("#tg").href = C.telegramUrl; $("#tg").hidden = false; }
  renderWho();
  try { catalog = await getJSON("subjects/index.json"); } catch { catalog = []; }
  route();
  initFirebase();
})();
}
