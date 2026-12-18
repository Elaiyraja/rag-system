# CareSphere Clinical Demo

A bright, responsive React/Vite demo for patient profiles, symptom entry, illustrative urgency indication, and document selection.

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

The assistant retrieves from the app's built-in educational demo notes and uses Ollama on this computer to generate a response. It does not retrieve uploaded documents. Browser speech recognition and speech synthesis provide optional voice input and spoken responses. Normal browser recognition may be processed by the browser provider. If it reports a network error, the app records up to 30 seconds and transcribes it in an on-device Whisper worker; the audio is not sent to the model host. The first fallback use downloads the model from Hugging Face into the browser cache, so an internet connection is required once. Do not speak personal or patient information.

The GitHub Pages site is a static UI. Its assistant needs the separately hosted Vercel API described below; it cannot access Ollama on your computer. Local development continues to use Ollama.

Optional model/port settings can be supplied as environment variables before starting the app: `OLLAMA_HOST` (defaults to `http://127.0.0.1:11434`), `OLLAMA_CHAT_MODEL` (defaults to `llama3.2`), `OLLAMA_EMBED_MODEL` (defaults to `nomic-embed-text`), and `API_PORT` (defaults to `3001`). The server only accepts a loopback Ollama host so prompts stay on the local machine.

## Important safety and privacy notes
- This is an educational UI prototype, not a medical device or clinical decision-support system.
- The green/yellow/red result and 1–7 number are illustrative rules only. They are not validated, do not diagnose disease, and do not determine cancer stage.
- Cancer staging must be entered and interpreted by qualified clinicians using the appropriate disease-specific staging system; this demo does not calculate cancer stages.
- Google sign-in is verified by the server, and MongoDB queries are scoped to the verified Google account ID. This is application-level account separation, not a guarantee of absolute privacy; database operators and service providers may have access.
- Patient profiles and symptom assessment answers are sent to MongoDB Atlas and stored remotely. This is not local-only processing. Do not enter real patient or health information.
- Uploaded file contents are not uploaded or saved. Only the current browser session lists selected file names and sizes; do not select real medical documents.
- During local development, assistant questions go to the locally running Ollama service. On the public Pages site, assistant questions go to OpenAI through Vercel. Patient records and uploaded files are not included in assistant retrieval. Do not enter private details in assistant questions.
- When the public Pages assistant is connected, questions are sent to OpenAI through the Vercel backend. Do not enter real patient information. Keep `OPENAI_API_KEY` only in Vercel's environment settings; never put it in this repository or the browser build.
- The hosted endpoint applies a per-instance IP rate limit and limits response length, but Vercel serverless instances do not share that in-memory limit. Configure a spending/usage limit for the OpenAI project before enabling public access.
- This demo is not certified for HIPAA or other health-data compliance. A real deployment needs a qualified security/privacy review, appropriate provider agreements, role-based permissions, audit logs, consent, retention/deletion controls, secure file scanning, and clinical validation.
- The symptom form includes a small set of emergency warning prompts, but it is not a complete triage checklist. Severe or rapidly worsening symptoms require prompt professional assessment.

## Configure private Google sign-in and MongoDB
The browser sends a Google ID token to the server. The server verifies its signature and audience, derives the account owner from Google's verified `sub` claim, and always filters MongoDB queries by that owner. The browser cannot choose or override the owner ID. The token is held in memory only and is not written to local storage.

1. In Google Cloud Console, create an OAuth 2.0 **Web application** client ID. Add authorized JavaScript origins for `https://elaiyraja.github.io`, `http://localhost:5173`, and the Vercel app origin if you serve the UI there.
2. Create a MongoDB Atlas database and a dedicated database user with only the permissions needed for this app. Restrict Atlas network access to a trusted deployment path; do not open the database to all IP addresses as a shortcut.
3. For local development, copy `.env.example` to `.env` and set `GOOGLE_CLIENT_ID` to the web client ID, plus `MONGODB_URI` and optionally `MONGODB_DB`. The local `/api/config` endpoint supplies the public client ID to the browser; the local API still uses Ollama for assistant questions.
4. In Vercel, add `GOOGLE_CLIENT_ID`, `MONGODB_URI` (secret), and optionally `MONGODB_DB` for Production. Set `DATA_ALLOWED_ORIGINS` to a comma-separated allowlist of the Pages site, `http://localhost:5173` if needed, and the Vercel UI origin if used.
5. The GitHub Pages build fetches the public Google client ID from Vercel's `/api/config` endpoint at runtime, so no `VITE_GOOGLE_CLIENT_ID` GitHub Actions variable is needed. `VITE_AUTH_CONFIG_URL` is optional; the Pages workflow defaults to the Vercel config endpoint.
6. Redeploy Vercel after setting `GOOGLE_CLIENT_ID`, then deploy the updated Pages build. Keep `MONGODB_URI` only in local ignored `.env` or Vercel's server environment; never put it in a `VITE_` variable.

The database stores patient profile fields and symptom form answers as remote data. The app does not upload documents or provide a user-facing record deletion workflow yet. Use fictional data only.

## Connect the public assistant with Vercel and OpenAI
1. Import this GitHub repository into Vercel and deploy it. Vercel serves the UI and the server-side function at `/api/assistant`.
2. In the Vercel project settings, add these environment variables for Production (and Preview if desired):
   - `OPENAI_API_KEY`: create an API key in your OpenAI account and enter it directly in Vercel. Never share it in chat or commit it.
   - `ALLOWED_ORIGIN`: `https://elaiyraja.github.io`
   - Optional `OPENAI_CHAT_MODEL`: defaults to `gpt-4o-mini`.
   - Optional `OPENAI_EMBED_MODEL`: defaults to `text-embedding-3-small`.
3. Configure an OpenAI project usage/spending limit before allowing public use. The API has a best-effort limit of five questions per minute per IP per running function instance; it is not a global billing cap.
4. The Pages workflow is configured to call `https://rag-system-lyart-xi.vercel.app/api/assistant`. If you change the Vercel project domain, set the GitHub Actions variable `VITE_ASSISTANT_API_URL` to the new full endpoint URL to override this default.

After the Pages workflow completes, the public assistant sends questions to OpenAI using the built-in demo notes once `OPENAI_API_KEY` is configured in Vercel. Uploaded files are not sent to the backend. Until the key is configured, the API responds with an explicit setup error. Local development remains connected to Ollama.
