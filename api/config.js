const defaultOrigin = "https://elaiyraja.github.io";

function send(res, status, payload) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(payload);
}

export function createConfigHandler({env = process.env} = {}) {
  return async function configHandler(req, res) {
    const origins = (env.DATA_ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || `${defaultOrigin},http://localhost:5173`)
      .split(",")
      .map(origin => origin.trim())
      .filter(Boolean);
    const origin = req.headers?.origin;
    res.setHeader("Access-Control-Allow-Origin", origins.includes(origin) ? origin : origins[0]);
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
    res.setHeader("Vary", "Origin");

    if (origin && !origins.includes(origin)) {
      return send(res, 403, {error:"This origin is not allowed to load sign-in configuration."});
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Cache-Control", "no-store");
      return res.status(204).end();
    }
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET, OPTIONS");
      return send(res, 405, {error:"Use GET to load sign-in configuration."});
    }
    if (env.NODE_ENV === "production") {
      return send(res, 503, {
        error:"Clinical record sign-in is disabled in production until managed clinic authentication, role-based access, Oracle Health integration, and security/privacy review are complete."
      });
    }
    if (!env.GOOGLE_CLIENT_ID) {
      return send(res, 503, {error:"Google sign-in is not configured on the Vercel server. Add GOOGLE_CLIENT_ID, then redeploy Vercel."});
    }
    return send(res, 200, {googleClientId:env.GOOGLE_CLIENT_ID});
  };
}

export default createConfigHandler();
