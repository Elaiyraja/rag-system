import { OAuth2Client } from "google-auth-library";
import { MongoClient, ObjectId } from "mongodb";

const defaultOrigin = "https://elaiyraja.github.io";
const oauthClient = new OAuth2Client();
let mongoClientPromise;

function send(res, status, payload) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(payload);
}

function createError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function allowedOrigins(env) {
  return (env.DATA_ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || `${defaultOrigin},http://localhost:5173`)
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
}

function parseBody(body) {
  if (typeof body === "string" || Buffer.isBuffer(body)) {
    try {
      body = JSON.parse(Buffer.isBuffer(body) ? body.toString("utf8") : body);
    } catch {
      throw createError("Request body must be valid JSON.", 400);
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw createError("Request body must be a JSON object.", 400);
  }
  if (Buffer.byteLength(JSON.stringify(body), "utf8") > 16_000) {
    throw createError("Request body is too large.", 413);
  }
  return body;
}

function bearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw createError("Sign in with Google to access private records.", 401);
  return match[1];
}

async function verifyGoogleToken(token, clientId) {
  if (!clientId) throw createError("Google sign-in is not configured on the server.", 503);
  let ticket;
  try {
    ticket = await oauthClient.verifyIdToken({idToken:token, audience:clientId});
  } catch {
    throw createError("Your Google sign-in has expired. Sign in again.", 401);
  }
  const payload = ticket.getPayload();
  if (!payload?.sub || payload.email_verified !== true) {
    throw createError("A verified Google account is required.", 401);
  }
  return {id:payload.sub, email:payload.email || ""};
}

async function getRecordsCollection(env) {
  if (!env.MONGODB_URI) {
    throw createError("Private records storage is not configured. Add MONGODB_URI to the server environment.", 503);
  }
  if (!mongoClientPromise) {
    const client = new MongoClient(env.MONGODB_URI);
    mongoClientPromise = client.connect()
      .then(async () => {
        const collection = client.db(env.MONGODB_DB || "caresphere").collection("patientRecords");
        await collection.createIndex({ownerId:1, createdAt:-1});
        return collection;
      })
      .catch(error => {
        mongoClientPromise = null;
        throw error;
      });
  }
  return mongoClientPromise;
}

function patientResponse(record) {
  return {
    id:record._id.toString(),
    name:record.name,
    age:record.age,
    sex:record.sex,
    code:record.code,
    last:record.updatedAt.toISOString(),
    status:record.status,
    assessment:record.assessment || null
  };
}

function validatePatient(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const age = Number(body.age);
  const sex = body.sex;
  if (!name || name.length > 100) throw createError("Patient name must be between 1 and 100 characters.", 400);
  if (!Number.isInteger(age) || age < 1 || age > 120) throw createError("Patient age must be a whole number from 1 to 120.", 400);
  if (!["Female", "Male", "Other / prefer not to say"].includes(sex)) {
    throw createError("Choose a valid sex option.", 400);
  }
  return {name, age, sex};
}

function validateAssessment(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw createError("Assessment data is required.", 400);
  }
  const booleanKeys = ["abdominal", "leg", "headache", "sleep", "fatigue", "irregular", "periodPain"];
  const yesNoKeys = ["worsening", "severe", "fainting", "breathing"];
  for (const key of booleanKeys) {
    if (typeof value[key] !== "boolean") throw createError("Assessment contains invalid symptom selections.", 400);
  }
  for (const key of yesNoKeys) {
    if (value[key] !== "yes" && value[key] !== "no") throw createError("Assessment contains an invalid response.", 400);
  }
  if (!Number.isInteger(value.pain) || value.pain < 0 || value.pain > 10) {
    throw createError("Pain level must be a whole number from 0 to 10.", 400);
  }
  if (!["today", "few", "more"].includes(value.duration)) {
    throw createError("Choose a valid symptom duration.", 400);
  }
  const notes = typeof value.notes === "string" ? value.notes : "";
  if (notes.length > 2000) throw createError("Assessment notes must be 2,000 characters or fewer.", 413);
  return {
    abdominal:value.abdominal,
    leg:value.leg,
    headache:value.headache,
    sleep:value.sleep,
    fatigue:value.fatigue,
    irregular:value.irregular,
    periodPain:value.periodPain,
    pain:value.pain,
    duration:value.duration,
    worsening:value.worsening,
    severe:value.severe,
    fainting:value.fainting,
    breathing:value.breathing,
    notes
  };
}

export function createRecordsHandler({
  env = process.env,
  authenticate = verifyGoogleToken,
  getCollection = getRecordsCollection
} = {}) {
  return async function recordsHandler(req, res) {
    const origins = allowedOrigins(env);
    const origin = req.headers?.origin;
    res.setHeader("Access-Control-Allow-Origin", origins.includes(origin) ? origin : origins[0]);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Max-Age", "600");
    res.setHeader("Vary", "Origin");

    if (origin && !origins.includes(origin)) {
      return send(res, 403, {error:"This origin is not allowed to use private records."});
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Cache-Control", "no-store");
      return res.status(204).end();
    }
    if (!["GET", "POST", "PATCH"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, PATCH, OPTIONS");
      return send(res, 405, {error:"Use GET, POST, or PATCH for private records."});
    }
    if (env.NODE_ENV === "production") {
      return send(res, 503, {
        error:"Clinical records are disabled in production until managed clinic authentication, role-based access, Oracle Health integration, and security/privacy review are complete."
      });
    }

    let account;
    try {
      account = await authenticate(bearerToken(req), env.GOOGLE_CLIENT_ID);
    } catch (error) {
      return send(res, error.statusCode || 401, {error:error.message || "Google sign-in could not be verified."});
    }

    try {
      const collection = await getCollection(env);
      if (req.method === "GET") {
        const records = await collection.find({ownerId:account.id}).sort({createdAt:-1}).toArray();
        return send(res, 200, {account:{email:account.email}, records:records.map(patientResponse)});
      }

      const body = parseBody(req.body);
      if (req.method === "POST") {
        const patient = validatePatient(body);
        const now = new Date();
        const record = {
          ...patient,
          ownerId:account.id,
          code:`PT-${String(Math.floor(100000 + Math.random() * 900000))}`,
          status:"New",
          assessment:null,
          createdAt:now,
          updatedAt:now
        };
        const result = await collection.insertOne(record);
        return send(res, 201, {record:patientResponse({...record, _id:result.insertedId})});
      }

      const id = typeof body.recordId === "string" ? body.recordId : "";
      if (!ObjectId.isValid(id)) throw createError("Choose a valid patient record.", 400);
      const assessment = validateAssessment(body.assessment);
      const updatedAt = new Date();
      const result = await collection.updateOne(
        {_id:new ObjectId(id), ownerId:account.id},
        {$set:{assessment, updatedAt}}
      );
      if (!result.matchedCount) throw createError("That patient record was not found for this account.", 404);
      return send(res, 200, {saved:true, updatedAt:updatedAt.toISOString()});
    } catch (error) {
      const status = error.statusCode || 500;
      const message = error.statusCode
        ? error.message
        : "Private records could not be loaded or saved. Check the database configuration and try again.";
      return send(res, status, {error:message});
    }
  };
}

export default createRecordsHandler();
