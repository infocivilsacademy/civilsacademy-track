// The only file to edit for setup. Paste your Firebase web config below (Firebase console >
// Project settings > Your apps > Web app > SDK setup and configuration > Config).
// Leave apiKey empty to run in preview mode: progress is kept in this browser only.
window.LEARN_CONFIG = {
  siteName: "Civils Academy Tracker",
  exams: ["UPSC"],                 // top level; each subject JSON names its exam
  // practice link shown next to topics of a category (opens in a new tab)
  practiceLinks: {
    History: "https://civilsacademy.com/new-courses/57-complete-history-through-pyq-for-upsc-state-pcs",
    "Current Affairs": "https://civilsacademy.com/new-courses/51-upsc-current-affairs-program-prelims-mains",
    Economy: "https://civilsacademy.com/new-courses/31-indian-economy-for-upsc-cse-prelims-mains"
  },
  coursesUrl: "https://civilsacademy.com/new-courses",   // used by the banner when the student's subjects have no course link
  courseBanner: { afterTopics: 25, hideDays: 14 },       // "Join a course" banner: shown after this many ticked topics; closing it hides it this many days (afterTopics: 0 = off)
  utmSource: "tracker",                                  // course links get utm_source=tracker, utm_medium=topic | course-button | banner, utm_campaign=<subject>
  // category order under each exam (others follow in the order added)
  categories: ["Current Affairs", "History", "Geography", "Environment", "Polity", "Economy", "Static Syllabus"],
  // every UPSC Prelims subject, shown in this order in the "All subjects" row at the top (ones without topics yet show "soon")
  prelimsSubjects: ["Current Affairs", "Ancient History", "Medieval History", "Modern History", "Indian Geography", "World Geography", "Polity", "Economy", "Environment & Ecology", "Science & Tech", "CSAT"],
  // subject order inside Current Affairs = order of the Vision IAS contents page (others follow)
  caSubjects: ["Polity & Governance", "International Relations", "Economy", "Security", "Environment & Ecology", "Society & Social Issues", "Science & Technology", "Art & Culture", "Ethics", "Schemes in News"],
  dualViewCategory: "Current Affairs",     // this category gets the "Month by month" / "Subject wise" switch
  // exam dates for the time-vs-topics timeline (YYYY-MM-DD). Source for UPSC: UPSC Examination Calendar 2027 (upsc.gov.in)
  examDates: {
    UPSC: { label: "UPSC Prelims 2027", date: "2027-05-23", start: "2026-01-01" }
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
