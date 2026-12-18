import { pipeline } from "@huggingface/transformers";

const modelId = "Xenova/whisper-tiny";
let transcriberPromise;

function getTranscriber() {
  if (!transcriberPromise) {
    transcriberPromise = pipeline("automatic-speech-recognition", modelId, {
      dtype:"q8",
      progress_callback: progress => {
        const percentage = Number.isFinite(progress.progress) ? Math.round(progress.progress) : null;
        const text = progress.status === "progress" && percentage !== null
          ? `Downloading offline speech model (${percentage}%)…`
          : "Loading the offline speech model…";
        self.postMessage({type:"progress", text});
      }
    });
  }
  return transcriberPromise;
}

self.addEventListener("message", async event => {
  if (event.data.type !== "transcribe") return;
  try {
    const transcriber = await getTranscriber();
    const result = await transcriber(new Float32Array(event.data.audio), {task:"transcribe"});
    self.postMessage({type:"result", text:result.text || ""});
  } catch (error) {
    transcriberPromise = null;
    const detail = /fetch|network/i.test(error.message || "")
      ? "Could not download the speech model. Connect to the internet for its first download, then retry."
      : error.message || "The local model could not transcribe this audio.";
    self.postMessage({type:"error", error:detail});
  }
});
