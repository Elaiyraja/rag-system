import assert from "node:assert/strict";
import {afterEach, test} from "node:test";
import {createApiServer, rankDocuments} from "./server.js";

const servers = [];

async function startServer(options) {
  const server = createApiServer(options);
  servers.push(server);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))));
});

test("retrieval ranks the closest built-in document first", () => {
  const ranked = rankDocuments([1, 0], [
    {title:"Unrelated", embedding:[0, 1]},
    {title:"Privacy", embedding:[1, 0]}
  ], 1);
  assert.equal(ranked[0].title, "Privacy");
});

test("assistant returns its generated answer and retrieved source citations", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const payload = JSON.parse(options.body);
    calls.push({url, payload});
    if (url.endsWith("/api/embed")) {
      const inputs = Array.isArray(payload.input) ? payload.input : [payload.input];
      return new Response(JSON.stringify({
        embeddings:inputs.map(input => input.includes("Files selected") || input.includes("uploaded documents") ? [1, 0] : [0, 1])
      }), {status:200});
    }
    return new Response(JSON.stringify({message:{content:"Files are not included in assistant retrieval."}}), {status:200});
  };
  const baseUrl = await startServer({fetchImpl, env:{OLLAMA_HOST:"http://127.0.0.1:11434"}});
  const response = await fetch(`${baseUrl}/api/assistant`, {
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({question:"Are uploaded documents retrieved?"})
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.answer, "Files are not included in assistant retrieval.");
  assert.ok(data.sources.some(source => source.title === "Privacy and uploaded documents"));
  assert.equal(calls.filter(call => call.url.endsWith("/api/embed")).length, 2);
  assert.ok(calls.find(call => call.url.endsWith("/api/chat")).payload.messages[1].content.includes("Privacy and uploaded documents"));
});

test("assistant rejects empty questions without calling Ollama", async () => {
  let called = false;
  const baseUrl = await startServer({
    fetchImpl:async () => {
      called = true;
      throw new Error("Unexpected Ollama request.");
    },
    env:{OLLAMA_HOST:"http://127.0.0.1:11434"}
  });
  const response = await fetch(`${baseUrl}/api/assistant`, {
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({question:"  "})
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Enter a question/);
  assert.equal(called, false);
});

test("local API serves account-scoped private records through the same auth handler", async () => {
  const baseUrl = await startServer({
    env:{
      OLLAMA_HOST:"http://127.0.0.1:11434",
      GOOGLE_CLIENT_ID:"test-client",
      DATA_ALLOWED_ORIGINS:"http://localhost:5173"
    },
    authenticateGoogleToken:async token => ({id:token, email:"local@example.com"}),
    getRecordsCollection:async () => ({
      find(filter) {
        assert.deepEqual(filter, {ownerId:"google-account-id"});
        return {sort() { return this; }, toArray:async () => []};
      }
    })
  });
  const response = await fetch(`${baseUrl}/api/records`, {
    headers:{
      authorization:"Bearer google-account-id",
      origin:"http://localhost:5173"
    }
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.deepEqual(data.records, []);
});

test("local API exposes the Google client ID without requiring a Pages build variable", async () => {
  const baseUrl = await startServer({
    env:{
      OLLAMA_HOST:"http://127.0.0.1:11434",
      GOOGLE_CLIENT_ID:"public-client-id.apps.googleusercontent.com",
      DATA_ALLOWED_ORIGINS:"http://localhost:5173"
    }
  });
  const response = await fetch(`${baseUrl}/api/config`, {
    headers:{origin:"http://localhost:5173"}
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.googleClientId, "public-client-id.apps.googleusercontent.com");
});
