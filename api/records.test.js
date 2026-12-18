import test from "node:test";
import assert from "node:assert/strict";
import {ObjectId} from "mongodb";
import {createRecordsHandler} from "./records.js";

const allowedOrigin = "https://elaiyraja.github.io";

function setup({records = []} = {}) {
  const storedRecords = records;
  const collection = {
    find(filter) {
      return {
        sort() { return this; },
        async toArray() {
          return storedRecords.filter(record => record.ownerId === filter.ownerId);
        }
      };
    },
    async insertOne(record) {
      const saved = {...record, _id:new ObjectId()};
      storedRecords.push(saved);
      return {insertedId:saved._id};
    },
    async updateOne(filter, update) {
      const record = storedRecords.find(item => item._id.toString() === filter._id.toString()
        && item.ownerId === filter.ownerId);
      if (!record) return {matchedCount:0};
      Object.assign(record, update.$set);
      return {matchedCount:1};
    }
  };
  const handler = createRecordsHandler({
    env:{
      GOOGLE_CLIENT_ID:"test-client",
      MONGODB_URI:"mongodb://test.invalid",
      DATA_ALLOWED_ORIGINS:allowedOrigin
    },
    authenticate:async token => ({id:token, email:`${token}@example.com`}),
    getCollection:async () => collection
  });
  return {handler, storedRecords};
}

function makeRequest({method = "GET", token = "account-a", body, origin = allowedOrigin} = {}) {
  return {
    method,
    headers:{origin, authorization:`Bearer ${token}`},
    body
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

test("requires an authorization header before accessing MongoDB", async () => {
  let queried = false;
  const protectedHandler = createRecordsHandler({
    env:{GOOGLE_CLIENT_ID:"test-client", DATA_ALLOWED_ORIGINS:allowedOrigin},
    getCollection:async () => { queried = true; throw new Error("Must not query MongoDB."); }
  });
  const response = makeResponse();
  await protectedHandler({...makeRequest(), headers:{origin:allowedOrigin}}, response);

  assert.equal(response.statusCode, 401);
  assert.equal(queried, false);
});

test("keeps production clinical records disabled until production controls are implemented", async () => {
  let authenticated = false;
  let queried = false;
  const handler = createRecordsHandler({
    env:{
      NODE_ENV:"production",
      GOOGLE_CLIENT_ID:"test-client",
      DATA_ALLOWED_ORIGINS:allowedOrigin
    },
    authenticate:async () => {
      authenticated = true;
      return {id:"account-a", email:"account-a@example.com"};
    },
    getCollection:async () => {
      queried = true;
      throw new Error("Production requests must not access the database.");
    }
  });
  const response = makeResponse();

  await handler(makeRequest(), response);

  assert.equal(response.statusCode, 503);
  assert.match(response.payload.error, /disabled in production/);
  assert.equal(authenticated, false);
  assert.equal(queried, false);
});

test("returns only records owned by the verified account", async () => {
  const {handler} = setup({records:[
    {_id:new ObjectId(), ownerId:"account-a", name:"Private A", age:24, sex:"Female", code:"PT-100001", status:"New", createdAt:new Date(), updatedAt:new Date()},
    {_id:new ObjectId(), ownerId:"account-b", name:"Private B", age:31, sex:"Male", code:"PT-100002", status:"New", createdAt:new Date(), updatedAt:new Date()}
  ]});
  const response = makeResponse();

  await handler(makeRequest(), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.payload.records.map(record => record.name), ["Private A"]);
  assert.equal(response.payload.account.email, "account-a@example.com");
  assert.equal(JSON.stringify(response.payload).includes("account-b"), false);
});

test("creates a record under the verified account and ignores client ownership fields", async () => {
  const {handler, storedRecords} = setup();
  const response = makeResponse();

  await handler(makeRequest({
    method:"POST",
    body:{name:"Example", age:"25", sex:"Female", ownerId:"account-b", code:"PT-FORGED"}
  }), response);

  assert.equal(response.statusCode, 201);
  assert.equal(storedRecords[0].ownerId, "account-a");
  assert.notEqual(storedRecords[0].code, "PT-FORGED");
  assert.equal(response.payload.record.name, "Example");
});

test("does not allow an account to update another account's assessment", async () => {
  const foreignRecord = {
    _id:new ObjectId(),
    ownerId:"account-b",
    name:"Private B",
    age:31,
    sex:"Male",
    code:"PT-100002",
    status:"New",
    createdAt:new Date(),
    updatedAt:new Date(),
    assessment:null
  };
  const {handler, storedRecords} = setup({records:[foreignRecord]});
  const response = makeResponse();
  await handler(makeRequest({
    method:"PATCH",
    body:{
      recordId:foreignRecord._id.toString(),
      assessment:{
        abdominal:false, leg:false, headache:false, sleep:false, fatigue:false, irregular:false, periodPain:false,
        pain:3, duration:"today", worsening:"no", severe:"no", fainting:"no", breathing:"no", notes:""
      }
    }
  }), response);

  assert.equal(response.statusCode, 404);
  assert.equal(storedRecords[0].assessment, null);
});

test("rejects requests from origins outside the configured allowlist", async () => {
  let authenticated = false;
  const {storedRecords} = setup();
  const handler = createRecordsHandler({
    env:{GOOGLE_CLIENT_ID:"test-client", DATA_ALLOWED_ORIGINS:allowedOrigin},
    authenticate:async token => {
      authenticated = true;
      return {id:token, email:"test@example.com"};
    },
    getCollection:async () => ({find:() => ({sort:() => ({toArray:async () => storedRecords})})})
  });
  const response = makeResponse();

  await handler(makeRequest({origin:"https://attacker.example"}), response);

  assert.equal(response.statusCode, 403);
  assert.equal(authenticated, false);
});
