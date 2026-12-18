import test from "node:test";
import assert from "node:assert/strict";
import handler from "./assistant.js";

const allowedOrigin = "https://elaiyraja.github.io";
let originalFetch;
let originalApiKey;
let originalAllowedOrigin;
let originalHostedAssistant;

test.beforeEach(() => {
  originalFetch = globalThis.fetch;
  originalApiKey = process.env.OPENAI_API_KEY;
  originalAllowedOrigin = process.env.ALLOWED_ORIGIN;
  originalHostedAssistant = process.env.ENABLE_HOSTED_ASSISTANT;
  process.env.OPENAI_API_KEY = "test-key-not-a-real-secret";
  process.env.ALLOWED_ORIGIN = allowedOrigin;
  process.env.ENABLE_HOSTED_ASSISTANT = "true";
});

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalApiKey;
  if (originalAllowedOrigin === undefined) delete process.env.ALLOWED_ORIGIN;
  else process.env.ALLOWED_ORIGIN = originalAllowedOrigin;
  if (originalHostedAssistant === undefined) delete process.env.ENABLE_HOSTED_ASSISTANT;
  else process.env.ENABLE_HOSTED_ASSISTANT = originalHostedAssistant;
});

function makeRequest({origin = allowedOrigin, ip = "203.0.113.1", question = "What does this demo say about uploaded documents?"} = {}) {
  return {
    method:"POST",
    headers:{"origin":origin, "x-forwarded-for":ip},
    body:{question}
  };
}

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

function mockOpenAi() {
  globalThis.fetch = async (url, options) => {
    const request = JSON.parse(options.body);
    if (url.endsWith("/embeddings")) {
      const inputs = Array.isArray(request.input) ? request.input : [request.input];
      return new Response(JSON.stringify({
        data:inputs.map((text, index) => ({
          index,
          embedding:/uploaded documents|files selected/i.test(text) ? [1, 0] : [0, 1]
        }))
      }), {status:200, headers:{"content-type":"application/json"}});
    }
    if (url.endsWith("/chat/completions")) {
      return new Response(JSON.stringify({
        choices:[{message:{content:"Files are not uploaded or included in retrieval."}}]
      }), {status:200, headers:{"content-type":"application/json"}});
    }
    throw new Error(`Unexpected OpenAI endpoint: ${url}`);
  };
}

test("retrieves demo sources and returns an OpenAI answer", async () => {
  mockOpenAi();
  const res = makeResponse();

  await handler(makeRequest({ip:"203.0.113.21"}), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Access-Control-Allow-Origin"], allowedOrigin);
  assert.match(res.payload.answer, /not uploaded/i);
  assert.equal(res.payload.sources[0].title, "Privacy and uploaded documents");
});

test("rejects a browser origin outside the Pages site", async () => {
  let calledOpenAi = false;
  globalThis.fetch = async () => {
    calledOpenAi = true;
    throw new Error("OpenAI must not be called for a rejected origin");
  };
  const res = makeResponse();

  await handler(makeRequest({origin:"https://attacker.example", ip:"203.0.113.22"}), res);

  assert.equal(res.statusCode, 403);
  assert.equal(calledOpenAi, false);
});

test("rejects empty questions before calling OpenAI", async () => {
  let calledOpenAi = false;
  globalThis.fetch = async () => {
    calledOpenAi = true;
    throw new Error("OpenAI must not be called for invalid input");
  };
  const res = makeResponse();

  await handler(makeRequest({question:"  ", ip:"203.0.113.23"}), res);

  assert.equal(res.statusCode, 400);
  assert.equal(calledOpenAi, false);
});

test("does not call OpenAI when hosted assistant is disabled", async () => {
  process.env.ENABLE_HOSTED_ASSISTANT = "false";
  let calledOpenAi = false;
  globalThis.fetch = async () => {
    calledOpenAi = true;
    throw new Error("OpenAI must not be called when hosted assistant is disabled");
  };
  const res = makeResponse();

  await handler(makeRequest({ip:"203.0.113.25"}), res);

  assert.equal(res.statusCode, 503);
  assert.match(res.payload.error, /disabled/);
  assert.equal(calledOpenAi, false);
});

test("rate limits repeated questions from one IP", async () => {
  mockOpenAi();
  const ip = "203.0.113.24";
  for (let index = 0; index < 5; index += 1) {
    const res = makeResponse();
    await handler(makeRequest({ip}), res);
    assert.equal(res.statusCode, 200);
  }
  const limitedResponse = makeResponse();

  await handler(makeRequest({ip}), limitedResponse);

  assert.equal(limitedResponse.statusCode, 429);
  assert.equal(limitedResponse.headers["Retry-After"], "60");
});
