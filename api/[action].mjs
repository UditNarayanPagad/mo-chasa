// A single Vercel Node function for all same-origin API endpoints.
import { cloudApp } from "../cloud/app.mjs";
const app = cloudApp(process.env);

export default {
  fetch(request) {
    const url = new URL(request.url);
    // Support both the incoming path and the resolved dynamic function path.
    if (/^\/api\/(?:\[action\]|%5Baction%5D)$/i.test(url.pathname)) {
      const action = url.searchParams.get("action");
      if (!action || !/^[a-z]+$/.test(action))
        return new Response(null, { status: 404 });
      url.pathname = "/api/" + action;
      request = new Request(url, request);
    }
    return app.fetch(request);
  },
};
