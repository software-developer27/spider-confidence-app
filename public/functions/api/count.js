// Cloudflare Pages Function: receives one anonymous step count from the workbook.
// The request is one word, for example ?e=step-3-cleared, with no body.
// Stored as one KV entry (binding COUNTS):  app:step-3-cleared:2026-12-10T21:33:05Z:k3f9
// Nothing about the person is kept: no IP address, no browser details, no ID. Entries expire after about 13 months.

const ALLOWED = /^(started|first-practice|ladder-done|plan-made|step-([1-9]|1[0-9])-cleared)$/;
const KEEP_SECONDS = 400 * 24 * 60 * 60;

export async function onRequestPost({ request, env }) {
  const name = new URL(request.url).searchParams.get("e") ?? "";
  if (env.COUNTS && ALLOWED.test(name)) {
    const at = new Date().toISOString().slice(0, 19) + "Z";
    const tag = Math.random().toString(36).slice(2, 6);
    try {
      await env.COUNTS.put(`app:${name}:${at}:${tag}`, "1", { expirationTtl: KEEP_SECONDS });
    } catch {
      // A full daily quota or a hiccup only loses one count; the workbook never notices.
    }
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

export async function onRequest() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
