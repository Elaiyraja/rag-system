import test from "node:test";
import assert from "node:assert/strict";
import {createConfigHandler} from "./config.js";

const allowedOrigin = "https://elaiyraja.github.io";

function makeResponse() {
  return {
    headers:{},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    }
  };
}

test("returns the public Google client ID to an allowed origin", async () => {
  const handler = createConfigHandler({
    env:{GOOGLE_CLIENT_ID:"public-client-id.apps.googleusercontent.com", DATA_ALLOWED_ORIGINS:allowedOrigin}
  });
  const response = makeResponse();

  await handler({method:"GET", headers:{origin:allowedOrigin}}, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Access-Control-Allow-Origin"], allowedOrigin);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.payload.googleClientId, "public-client-id.apps.googleusercontent.com");
});

test("reports missing Google configuration with the server-side setup instruction", async () => {
  const handler = createConfigHandler({env:{DATA_ALLOWED_ORIGINS:allowedOrigin}});
  const response = makeResponse();

  await handler({method:"GET", headers:{origin:allowedOrigin}}, response);

  assert.equal(response.statusCode, 503);
  assert.match(response.payload.error, /Add GOOGLE_CLIENT_ID.*redeploy Vercel/);
});

test("does not expose production sign-in configuration before clinical controls are ready", async () => {
  const handler = createConfigHandler({
    env:{
      NODE_ENV:"production",
      GOOGLE_CLIENT_ID:"public-client-id.apps.googleusercontent.com",
      DATA_ALLOWED_ORIGINS:allowedOrigin
    }
  });
  const response = makeResponse();

  await handler({method:"GET", headers:{origin:allowedOrigin}}, response);

  assert.equal(response.statusCode, 503);
  assert.match(response.payload.error, /disabled in production/);
  assert.equal(response.payload.googleClientId, undefined);
});

test("rejects origins outside the configured allowlist", async () => {
  const handler = createConfigHandler({
    env:{GOOGLE_CLIENT_ID:"public-client-id", DATA_ALLOWED_ORIGINS:allowedOrigin}
  });
  const response = makeResponse();

  await handler({method:"GET", headers:{origin:"https://attacker.example"}}, response);

  assert.equal(response.statusCode, 403);
});
