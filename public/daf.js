{
const C = window.LEARN_CONFIG || {};
const FB_V = "13.4.0";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LS = "daf-form-v1";
let fb = null, user = null, busy = false;

const LABELS = { state: "Home state", district: "Home district / town", grewUp: "Grew up in", lang: "Languages / interview medium",
  school: "Schooling", grad: "Graduation", pg: "Post-graduation / other degrees", optional: "Optional subject",
  work: "Work experience", hobbies: "Hobbies and interests", achieve: "Achievements and positions held",
  services: "Service preferences", cadre: "Cadre / zone preferences", other: "Other details", paste: "Full DAF text" };

function toast(m){ const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 4000); }
const formData = () => Object.fromEntries([...new FormData($("#f"))].map(([k, v]) => [k, String(v).trim()]));
function fill(d){ for (const [k, v] of Object.entries(d || {})) { const el = $("#f").elements[k]; if (el) el.value = v; } if (d?.paste) $(".paste").open = true; }
const dafText = d => Object.entries(d).filter(([, v]) => v).map(([k, v]) => `${LABELS[k] || k}: ${v}`).join("\n");

// ---------- sign-in (same Firebase project as the tracker) ----------
async function initFirebase(){
  if (!C.firebase?.apiKey) { renderWho(); return; }
  const base = `https://www.gstatic.com/firebasejs/${FB_V}/`;
  const [app, auth, fs] = await Promise.all(["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map(f => import(base + f)));
  const a = app.initializeApp(C.firebase);
  fb = { auth: auth.getAuth(a), db: fs.getFirestore(a), A: auth, F: fs };
  auth.onAuthStateChanged(fb.auth, onUser);
}
function renderWho(){
  const w = $("#who");
  if (user) w.innerHTML = `<span class="name">${esc(user.displayName || user.email)}</span><button id="out">Sign out</button>`;
  else if (fb) w.innerHTML = `<button id="in" class="primary">Sign in</button>`;
  else w.innerHTML = `<span class="muted small">Preview mode</span>`;
}
async function signIn(){
  try { await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider()); return true; }
  catch (e) { if (e.code !== "auth/popup-closed-by-user") toast("Sign-in failed. Please sign in on the tracker home page first."); return false; }
}
async function onUser(u){
  user = u; renderWho();
  if (!u) return;
  try {
    const s = await fb.F.getDoc(fb.F.doc(fb.db, "daf", u.uid));
    if (s.exists()) { const d = s.data(); if (d.form) fill(d.form); if (d.result) show(JSON.parse(d.result), d.at); }
  } catch (e) { console.warn(e); }
}
document.addEventListener("click", e => {
  if (e.target.id === "in") signIn();
  if (e.target.id === "out") { fb.A.signOut(fb.auth); }
  if (e.target.id === "print") window.print();
  if (e.target.id === "openall") document.querySelectorAll(".qa").forEach(d => d.open = !d.open);
});

// ---------- run ----------
$("#f").addEventListener("input", () => localStorage.setItem(LS, JSON.stringify(formData())));
fill(JSON.parse(localStorage.getItem(LS) || "null"));

$("#f").onsubmit = async e => {
  e.preventDefault();
  if (busy) return;
  const form = formData(), text = dafText(form);
  if (text.length < 40) return toast("Please fill in a few more lines of your DAF.");
  if (!fb) return toast("Sign-in is not available in preview mode.");
  if (!user && !(await signIn())) return;
  busy = true; $("#run").disabled = true;
  const out = $("#result");
  out.innerHTML = `<div class="working"><b>Reading your DAF like a board member…</b><span id="prog">This takes about a minute.</span></div>`;
  out.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const token = await user.getIdToken();
    const r = await fetch("/api/daf", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify({ daf: text }) });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("event-stream")) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.error || "Something went wrong. Please try again.");
    }
    const left = r.headers.get("x-daf-left");
    if (left !== null) $("#left").textContent = `${left} left today`;
    const raw = await readStream(r, n => { const p = $("#prog"); if (p) p.textContent = n ? `${n} questions written so far…` : "Thinking about your profile…"; });
    const res = JSON.parse(raw);
    const at = Date.now();
    show(res, at);
    fb.F.setDoc(fb.F.doc(fb.db, "daf", user.uid), { form, result: raw, at }).catch(console.warn);
  } catch (er) {
    out.innerHTML = `<p class="err">${esc(er.message)}</p>`;
  } finally { busy = false; $("#run").disabled = false; }
};

// Claude's event stream: collect the text of the answer (a JSON document)
async function readStream(r, onProgress){
  const rd = r.body.getReader(), dec = new TextDecoder();
  let buf = "", text = "", stop = "";
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
      if (ev.type === "content_block_start" && ev.content_block?.type === "fallback") text = ""; // another model takes over
      else if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") { text += ev.delta.text; onProgress((text.match(/"q"\s*:/g) || []).length); }
      else if (ev.type === "message_delta" && ev.delta?.stop_reason) stop = ev.delta.stop_reason;
      else if (ev.type === "error") throw new Error("The analyser is busy right now. Please try again in a minute.");
    }
  }
  if (stop === "refusal") throw new Error("The analyser could not process this DAF. Please remove anything unusual and try again.");
  if (stop === "max_tokens") throw new Error("The answer was too long. Please shorten your DAF details and try again.");
  if (!text) throw new Error("No answer came back. Please try again.");
  return text;
}

// ---------- show the result ----------
function show(res, at){
  const total = res.sections.reduce((n, s) => n + s.questions.length, 0);
  const when = at ? new Date(at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";
  $("#result").innerHTML = `
  <div class="res">
    <div class="rhead"><h2>${total} likely questions</h2><span class="muted small">${esc(when)}</span>
      <span class="acts"><button id="openall">Open / close all</button><button id="print">Print or save PDF</button></span></div>
    <p class="how">Answer each question aloud first, then open it to check the outline.</p>
    <div class="profile sk"><h3>How the board will read you</h3><p>${esc(res.profile)}</p>
      ${res.hotspots?.length ? `<h3>Hot spots: be ready here</h3><ul>${res.hotspots.map(h => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}</div>
    ${res.sections.map(s => `<section class="sec"><h3 class="underline">${esc(s.name)}</h3>
      ${s.questions.map((q, i) => `<details class="qa"><summary><span class="dqn">${i + 1}.</span> ${esc(q.q)}</summary>
        <p class="why">Why they ask: ${esc(q.why)}</p>
        <h4>Answer outline</h4><ul>${q.outline.map(o => `<li>${esc(o)}</li>`).join("")}</ul>
        ${q.followups.length ? `<h4>Follow-ups to expect</h4><ul class="fu">${q.followups.map(o => `<li>${esc(o)}</li>`).join("")}</ul>` : ""}
      </details>`).join("")}</section>`).join("")}
    <p class="muted small">Prepared by AI from your DAF. Check facts before you rely on them.</p>
  </div>`;
}

window.addEventListener("beforeprint", () => document.querySelectorAll(".qa").forEach(d => d.open = true));
initFirebase().catch(e => { console.warn(e); renderWho(); });
}
