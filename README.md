# CareSphere Clinical Demo

A bright, responsive React/Vite demo for patient profiles, symptom documentation, and document selection.

## Run locally
1. Install Node.js (LTS).
2. Extract this ZIP.
3. Open the extracted `clinical-care-demo` folder in VS Code.
4. Open Terminal > New Terminal.
5. Install and start [Ollama](https://ollama.com/), then download a chat model and an embedding model:
   - `ollama pull llama3.2`
   - `ollama pull nomic-embed-text`
6. Copy `.env.example` to `.env`, then set the Google web client ID and MongoDB Atlas connection string as described below. Keep `.env` private; it is ignored by Git.
7. Run `npm install`
8. Run `npm run dev`
9. Open the local URL shown by Vite (usually http://localhost:5173). Keep Ollama running while using the assistant.

The assistant retrieves from the app's built-in educational demo notes and uses Ollama on this computer to generate a response. It does not retrieve uploaded documents. Voice input is recorded in the browser and transcribed by an on-device Whisper worker; it is not sent to a browser speech-recognition service. The first use downloads the model from Hugging Face into the browser cache, so an internet connection is required once. Do not speak personal or patient information.

The GitHub Pages site is a static UI. Its hosted assistant endpoint is disabled by default and cannot access Ollama on your computer. Local development uses Ollama.

Optional model/port settings can be supplied as environment variables before starting the app: `OLLAMA_HOST` (defaults to `http://127.0.0.1:11434`), `OLLAMA_CHAT_MODEL` (defaults to `llama3.2`), `OLLAMA_EMBED_MODEL` (defaults to `nomic-embed-text`), and `API_PORT` (defaults to `3001`). The server only accepts a loopback Ollama host so prompts stay on the local machine.

## Important safety and privacy notes
- This is an educational UI prototype, not a medical device or clinical decision-support system. It is not suitable for real patient data.
- The symptom form records patient-reported information only; it does not calculate an urgency score or make clinical recommendations. It is not a validated triage checklist.
- Cancer staging must be entered and interpreted by qualified clinicians using the appropriate disease-specific staging system; this demo does not calculate cancer stages.
- Google sign-in is verified by the server, and MongoDB queries are scoped to the verified Google account ID. This is application-level account separation, not a guarantee of absolute privacy; database operators and service providers may have access.
- Patient profiles and symptom assessment answers are sent to MongoDB Atlas and stored remotely. This is not local-only processing. Do not enter real patient or health information.
- Uploaded file contents are not uploaded or saved. Only the current browser session lists selected file names and sizes; do not select real medical documents.
- During local development, assistant questions go to the locally running Ollama service. The hosted OpenAI endpoint is disabled unless `ENABLE_HOSTED_ASSISTANT=true` is explicitly set. Do not enable it for patient data or send private details to it.
- The local Ollama service is the intended assistant path for a private deployment, but it still requires a security/privacy review before use with sensitive information. Keep any `OPENAI_API_KEY` only in Vercel's environment settings; never put it in this repository or the browser build.
- The hosted endpoint applies a per-instance IP rate limit and limits response length, but Vercel serverless instances do not share that in-memory limit. Configure a spending/usage limit for the OpenAI project before enabling public access.
- This demo is not certified for HIPAA or other health-data compliance. A real deployment needs a qualified security/privacy review, appropriate provider agreements, role-based permissions, audit logs, consent, retention/deletion controls, secure file scanning, and clinical validation.
- The symptom form includes a small set of emergency warning prompts, but it is not a complete triage checklist. Severe or rapidly worsening symptoms require prompt professional assessment.
- This build is not ready for clinical deployment: Google-account ownership is not clinician/patient role-based access, and it has no Oracle Health integration or verified clinic SSO workflow.
- The records API fails closed in production and returns HTTP 503. This will remain blocked until managed clinic authentication, role-based access, Oracle Health integration, and security/privacy review are implemented and verified.

## Configure Google sign-in and MongoDB for local demo data only
The browser sends a Google ID token to the server. The server verifies its signature and audience, derives the account owner from Google's verified `sub` claim, and always filters MongoDB queries by that owner. The browser cannot choose or override the owner ID. The token is held in memory only and is not written to local storage.

1. In Google Cloud Console, create an OAuth 2.0 **Web application** client ID for local demo use. Add `http://localhost:5173` as an authorized JavaScript origin.
2. For local demo data only, create a MongoDB database and a dedicated database user. Restrict network access; do not open it to all IP addresses.
3. Copy `.env.example` to `.env` and set `GOOGLE_CLIENT_ID`, `MONGODB_URI`, and optionally `MONGODB_DB`. The local `/api/config` endpoint supplies the public client ID; the local API uses Ollama for assistant questions.
4. Do not configure production MongoDB access for patient data. The production records endpoint is intentionally disabled while the app uses consumer Google sign-in and lacks clinical role-based access and the Oracle Health integration.

The local demo database stores profile fields and symptom form answers as remote data. The app does not upload documents or provide a user-facing record deletion workflow yet. Use fictional data only.

## Optional hosted demo assistant with Vercel and OpenAI
1. Import this GitHub repository into Vercel and deploy it. Vercel serves the UI and the server-side function at `/api/assistant`.
2. The endpoint is disabled by default. Only for a non-clinical educational demo, set `ENABLE_HOSTED_ASSISTANT=true`. Do not enable it for patient data. Add these environment variables for Production (and Preview if desired):
   - `OPENAI_API_KEY`: create an API key in your OpenAI account and enter it directly in Vercel. Never share it in chat or commit it.
   - `ALLOWED_ORIGIN`: `https://elaiyraja.github.io`
   - Optional `OPENAI_CHAT_MODEL`: defaults to `gpt-4o-mini`.
   - Optional `OPENAI_EMBED_MODEL`: defaults to `text-embedding-3-small`.
3. Configure an OpenAI project usage/spending limit before allowing public use. The API has a best-effort limit of five questions per minute per IP per running function instance; it is not a global billing cap.
4. The Pages workflow is configured to call `https://rag-system-lyart-xi.vercel.app/api/assistant`. If you change the Vercel project domain, set the GitHub Actions variable `VITE_ASSISTANT_API_URL` to the new full endpoint URL to override this default.

After the Pages workflow completes, the public assistant sends questions to OpenAI using the built-in demo notes only when `ENABLE_HOSTED_ASSISTANT=true` and `OPENAI_API_KEY` are configured in Vercel. Uploaded files are not sent to the backend. Local development remains connected to Ollama.
