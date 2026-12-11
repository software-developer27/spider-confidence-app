// The workbook on Cloudflare Workers: serves the built app, and receives anonymous step counts.
// The count logic lives in functions/api/count.js, so it is the same on Workers and on Pages.
import { onRequestPost } from "../functions/api/count.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/count") {
      if (request.method === "POST") return onRequestPost({ request, env });
      return new Response(null, { status: 405, headers: { allow: "POST" } });
    }
    return env.ASSETS.fetch(request);
  },
};
