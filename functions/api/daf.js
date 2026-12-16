// DAF interview analyser: POST /api/daf
// The browser sends the student's DAF details with their Firebase ID token.
// This function checks the daily limit in Firestore (using the student's own token, so
// Firestore itself verifies the sign-in), then streams Claude's answer back to the page.
// Secrets/settings in Cloudflare Pages > Settings > Variables and Secrets:
//   ANTHROPIC_API_KEY  (secret, required)
//   DAF_DAILY_LIMIT    (optional, default 3 analyses per student per day, India time)
//   DAF_MODEL          (optional, default claude-opus-5-5)
// Plain fetch (not the Anthropic SDK) because this Pages project has no build step to install npm packages.

const PROJECT = "civilsacademy-track";
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const MAX_CHARS = 9000;
const IST = 330 * 60 * 1000; // the daily limit resets at midnight India time

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function uidFrom(token) {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (p.aud !== PROJECT || !p.sub || p.exp * 1000 < Date.now()) return null;
    return p.sub; // signature is checked by Firestore on the next call
  } catch { return null; }
}

// Count one use. Firestore rules only allow +1 per write on today's day, so a student cannot reset it.
async function takeOne(token, uid, limit) {
  const day = Math.floor((Date.now() + IST) / 86400000);
  const url = `${FS}/dafUsage/${uid}`;
  const auth = { authorization: `Bearer ${token}` };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(url, { headers: auth });
    if (r.status === 401 || r.status === 403) return { error: 401 };
    let n = 0, pre = "currentDocument.exists=false";
    if (r.ok) {
      const d = await r.json();
      pre = "currentDocument.updateTime=" + encodeURIComponent(d.updateTime);
      if (+d.fields?.day?.integerValue === day) n = +d.fields?.n?.integerValue || 0;
    } else if (r.status !== 404) return { error: 503 };
    if (n >= limit) return { error: 429 };
    const w = await fetch(`${url}?updateMask.fieldPaths=day&updateMask.fieldPaths=n&${pre}`, {
      method: "PATCH", headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ fields: { day: { integerValue: String(day) }, n: { integerValue: String(n + 1) } } })
    });
    if (w.ok) return { left: limit - n - 1 };
    if (w.status === 401 || w.status === 403) return { error: 401 };
    // 400/409/412: someone else wrote in between, read again once
  }
  return { error: 503 };
}

const SYSTEM = `You are a former member of a UPSC Civil Services Personality Test (interview) board helping a candidate prepare.
The board reads only the candidate's DAF (Detailed Application Form) and asks questions that come from it: home state and district, schooling, graduation subject and college, work experience, optional subject, hobbies and interests, achievements, positions held, service and cadre preferences, gaps or repeated attempts, and current issues linked to any of these.

From the DAF given, produce the questions this board is most likely to ask.
- Group them by DAF section. Use only sections the DAF actually supports; skip empty ones.
- Ask questions in the board's real style: specific, probing, often linking two DAF facts, sometimes testing honesty (for example a hobby the candidate may not truly practise, or why they left a job).
- 3 to 6 questions per section, about 25 to 35 in total, most likely ones first in each section.
- For each question: one line on why the board asks it, an answer outline of 3 to 5 short points the candidate should cover (facts to prepare, a balanced view, a personal touch), and 1 to 3 likely follow-ups.
- Answer outlines must be honest and balanced. Never invent facts about the candidate; when the answer depends on them, say what to prepare (for example "know your district's main crop and one scheme working there").
- Also give a two-line reading of how the board will see this profile, and a short list of "hot spots": areas where the candidate is most likely to be pressed or caught unprepared.
Write in simple Indian English. Keep every point short.`;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["profile", "hotspots", "sections"],
  properties: {
    profile: { type: "string" },
    hotspots: { type: "array", items: { type: "string" } },
    sections: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["name", "questions"],
      properties: {
        name: { type: "string" },
        questions: { type: "array", items: {
          type: "object", additionalProperties: false, required: ["q", "why", "outline", "followups"],
          properties: {
            q: { type: "string" }, why: { type: "string" },
            outline: { type: "array", items: { type: "string" } },
            followups: { type: "array", items: { type: "string" } }
          } } }
      } } }
  }
};

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return json(503, { error: "The interview analyser is not switched on yet." });
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const uid = token && uidFrom(token);
  if (!uid) return json(401, { error: "Please sign in again." });

  let daf;
  try { daf = (await request.json()).daf; } catch {}
  if (typeof daf !== "string" || daf.trim().length < 40) return json(400, { error: "Please fill in more of your DAF details." });
  if (daf.length > MAX_CHARS) return json(400, { error: `Please keep your DAF details under ${MAX_CHARS} characters.` });

  const limit = +env.DAF_DAILY_LIMIT || 3;
  const use = await takeOne(token, uid, limit);
  if (use.error === 401) return json(401, { error: "Please sign in again." });
  if (use.error === 429) return json(429, { error: `You have used all ${limit} analyses for today. Try again tomorrow.` });
  if (use.error) return json(503, { error: "Could not check your daily limit. Please try again." });

  const model = env.DAF_MODEL || "claude-opus-5-5";
  const body = {
    model, max_tokens: 32000, stream: true,
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: `Here is the candidate's DAF:\n\n<daf>\n${daf}\n</daf>` }],
    metadata: { user_id: uid }
  };
  const headers = { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2026-10-21" };
  // On a safety decline, let the API re-run the request on a fallback model (Opus/Fable/Sonnet 5.5 only)
  if (/opus-5|fable-5|sonnet-5-5/.test(model)) { headers["anthropic-beta"] = "server-side-fallback-2026-07-01"; body.fallbacks = "default"; }

  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers, body: JSON.stringify(body) });
  if (!r.ok || !r.body) {
    console.error("anthropic", r.status, await r.text().catch(() => ""));
    return json(502, { error: "The analyser is busy. Please try again in a minute." });
  }
  // pass Claude's event stream straight through; the page assembles the JSON
  return new Response(r.body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-daf-left": String(use.left) } });
}
