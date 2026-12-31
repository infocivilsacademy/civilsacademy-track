// The only file to edit for setup. Paste your Firebase web config below (Firebase console >
// Project settings > Your apps > Web app > SDK setup and configuration > Config).
// Leave apiKey empty to run in preview mode: progress is kept in this browser only.
window.LEARN_CONFIG = {
  siteName: "Civils Academy Tracker",
  exams: ["UPSC", "BPSC-72", "BPSC-73"],   // top level; each subject JSON names its exam. First = default
  // To add another state exam: name it above, then give it a line in sharedFrom, examSubjects, examTags and examDates.
  examGroups: { BPSC: ["BPSC-72", "BPSC-73"] },   // attempts shown under one exam name
  sharedFrom: { "BPSC-72": ["BPSC", "UPSC"], "BPSC-73": ["BPSC", "UPSC"] },   // both use the BPSC and UPSC topic files (same ticks)
  caFrom: { "BPSC-72": "2026-07" },   // current affairs from this month on; exams not named here show every month
  // practice link shown next to topics of a category (opens in a new tab)
  practiceLinks: {
    History: "https://civilsacademy.com/new-courses/57-complete-history-through-pyq-for-upsc-state-pcs",
    "Current Affairs": "https://civilsacademy.com/new-courses/51-upsc-current-affairs-program-prelims-mains"
  },
  // category order under each exam (others follow in the order added)
  categories: ["Current Affairs", "History", "Geography", "Environment", "Polity", "Economy", "Science", "Bihar Special", "Static Syllabus"],
  // every UPSC Prelims subject, shown in this order in the "All subjects" row at the top (ones without topics yet show "soon")
  prelimsSubjects: ["Current Affairs", "Ancient History", "Medieval History", "Modern History", "Indian Geography", "World Geography", "Polity", "Economy", "Environment & Ecology", "Science & Tech", "CSAT"],
  // same row for other exams
  examSubjects: {
    BPSC: ["Current Affairs", "Ancient History", "Medieval History", "Modern History", "Indian Geography", "World Geography", "Polity", "Economy", "Environment & Ecology", "Physics", "Chemistry", "Biology", "Bihar Special"]
  },
  examTags: { BPSC: "Science + Bihar Special" },   // small line above the big percentage
  // subject order inside Current Affairs = order of the Vision IAS contents page (others follow)
  caSubjects: ["Polity & Governance", "International Relations", "Economy", "Security", "Environment & Ecology", "Society & Social Issues", "Science & Technology", "Art & Culture", "Ethics", "Schemes in News"],
  pointsFor: ["upsc-vision-aug-26"],       // topic files that have summary points in active recall (public/points/<slug>.json, made by tools/build_points.py)
  dualViewCategory: "Current Affairs",     // this category gets the "Month by month" / "Subject wise" switch
  // exam dates for the time-vs-topics timeline (YYYY-MM-DD). Source for UPSC: UPSC Examination Calendar 2027 (upsc.gov.in)
  examDates: {
    UPSC: { label: "UPSC Prelims 2027", date: "2027-05-23", start: "2026-01-01" },
    // Source: BPSC exam calendar (bpsc.bihar.gov.in/exam-calendar), where the date is marked tentative
    "BPSC-72": { label: "72nd BPSC Prelims", date: "2027-01-17", start: "2026-01-01" },
    "BPSC-73": { label: "73rd BPSC Prelims" }   // add date and start when BPSC announces them
  },
  // goal picture at the end of the journey line (exams without one show a gold building icon)
  goals: { UPSC: { img: "goal-upsc.jpg", caption: "LBSNAA, Mussoorie", short: "LBSNAA" } },
  homeUrl: "https://civilsacademy.com",   // "Back to Civils Academy" link
  telegramUrl: "https://t.me/civilsacademyias",                      // e.g. "https://t.me/yourchannel"; header button hidden while empty
  askContact: true,                        // after first sign-in, offer an optional WhatsApp / Telegram box for daily study plans
  requireLogin: true,                      // ticking a box asks for Google sign-in first
  firebase: {
    apiKey: "AIzaSyBYatWSUc3JVg4jUcxM_isvla3BY8C_C0E",
    authDomain: location.hostname === "track.civilsacademy.com" ? "track.civilsacademy.com" : "civilsacademy-track.firebaseapp.com", // custom domain serves /__/auth via functions/,
    projectId: "civilsacademy-track",
    appId: "1:89222424204:web:0fc69b7eee91e0fc02bda9"
  }
};
