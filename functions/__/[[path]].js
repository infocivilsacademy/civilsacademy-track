// Proxies Firebase Auth helper pages (/__/auth/*, /__/firebase/*) so Google
// sign-in shows track.civilsacademy.com instead of the firebaseapp.com address.
export async function onRequest({ request }) {
  const url = new URL(request.url);
  const target = "https://civilsacademy-track.firebaseapp.com" + url.pathname + url.search;
  const init = { method: request.method, headers: request.headers, redirect: "manual" };
  if (!["GET", "HEAD"].includes(request.method)) init.body = request.body;
  return fetch(target, init);
}
