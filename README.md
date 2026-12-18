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
6. Run `npm install`
7. Run `npm run dev`
8. Open the local URL shown by Vite (usually http://localhost:5173). Keep Ollama running while using the assistant.

The assistant retrieves from the app's built-in educational demo notes and uses Ollama on this computer to generate a response. It does not retrieve uploaded documents. Browser speech recognition and speech synthesis provide optional voice input and spoken responses. Normal browser recognition may be processed by the browser provider. If it reports a network error, the app records up to 30 seconds and transcribes it in an on-device Whisper worker; the audio is not sent to the model host. The first fallback use downloads the model from Hugging Face into the browser cache, so an internet connection is required once. Do not speak personal or patient information.

The GitHub Pages site is a static UI. Its assistant needs the separately hosted Vercel API described below; it cannot access Ollama on your computer. Local development continues to use Ollama.

Optional model/port settings can be supplied as environment variables before starting the app: `OLLAMA_HOST` (defaults to `http://127.0.0.1:11434`), `OLLAMA_CHAT_MODEL` (defaults to `llama3.2`), `OLLAMA_EMBED_MODEL` (defaults to `nomic-embed-text`), and `API_PORT` (defaults to `3001`). The server only accepts a loopback Ollama host so prompts stay on the local machine.

## Important safety and privacy notes
- This is an educational UI prototype, not a medical device or clinical decision-support system.
- The green/yellow/red result and 1–7 number are illustrative rules only. They are not validated, do not diagnose disease, and do not determine cancer stage.
- Cancer staging must be entered and interpreted by qualified clinicians using the appropriate disease-specific staging system; this demo does not calculate cancer stages.
- Uploaded files are only listed in the current browser session. They are not transmitted to a server or saved securely. Do not upload real patient records.
- During local development, assistant questions go to the locally running Ollama service; uploaded files and patient records are not included in assistant retrieval. Do not enter real patient information.
- When the public Pages assistant is connected, questions are sent to OpenAI through the Vercel backend. Do not enter real patient information. Keep `OPENAI_API_KEY` only in Vercel's environment settings; never put it in this repository or the browser build.
- The hosted endpoint applies a per-instance IP rate limit and limits response length, but Vercel serverless instances do not share that in-memory limit. Configure a spending/usage limit for the OpenAI project before enabling public access.
- Before real deployment, add authenticated access, role-based permissions, encrypted storage and transfer, audit logs, consent, retention/deletion controls, secure file scanning, and clinical validation with qualified healthcare professionals.
- The symptom form includes a small set of emergency warning prompts, but it is not a complete triage checklist. Severe or rapidly worsening symptoms require prompt professional assessment.

## Connect the public assistant with Vercel and OpenAI
1. Import this GitHub repository into Vercel and deploy it. Vercel serves the UI and the server-side function at `/api/assistant`.
2. In the Vercel project settings, add these environment variables for Production (and Preview if desired):
   - `OPENAI_API_KEY`: create an API key in your OpenAI account and enter it directly in Vercel. Never share it in chat or commit it.
   - `ALLOWED_ORIGIN`: `https://elaiyraja.github.io`
   - Optional `OPENAI_CHAT_MODEL`: defaults to `gpt-4o-mini`.
   - Optional `OPENAI_EMBED_MODEL`: defaults to `text-embedding-3-small`.
3. Configure an OpenAI project usage/spending limit before allowing public use. The API has a best-effort limit of five questions per minute per IP per running function instance; it is not a global billing cap.
4. Copy the Vercel deployment URL and append `/api/assistant`, for example `https://your-project.vercel.app/api/assistant`.
5. In GitHub, open **Settings > Secrets and variables > Actions > Variables**, create `VITE_ASSISTANT_API_URL` with that full endpoint URL, then rerun the **Deploy CareSphere demo to GitHub Pages** workflow.

After the Pages workflow completes, the public assistant sends questions to OpenAI using the built-in demo notes. Uploaded files are not sent to the backend. Until both the Vercel environment and GitHub Actions variable are configured, the Pages assistant stays disabled with a setup message. Local development remains connected to Ollama.
