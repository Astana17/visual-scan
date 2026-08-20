export const OCR_LANGUAGE_PRESETS = Object.freeze({
  eng: ["eng"],
  "rus-eng": ["rus", "eng"],
  "kaz-rus-eng": ["kaz", "rus", "eng"],
});

export const DEFAULT_OCR_TIMEOUT_MS = 180_000;

export async function recognizeDocument({
  engine,
  source,
  languages,
  onProgress = () => {},
  timeoutMs = DEFAULT_OCR_TIMEOUT_MS,
}) {
  if (!engine?.createWorker) {
    const error = new Error("OCR engine is unavailable");
    error.code = "OCR_UNAVAILABLE";
    throw error;
  }

  let worker;
  const workerPromise = engine.createWorker(
    languages,
    engine.OEM?.LSTM_ONLY ?? 1,
    { logger: onProgress },
  );
  const operation = (async () => {
    worker = await workerPromise;
    return worker.recognize(source);
  })();

  try {
    const result = await withTimeout(operation, timeoutMs);
    const text = String(result?.data?.text || "").trim();
    if (!text) {
      const error = new Error("No readable text was detected");
      error.code = "OCR_NO_TEXT";
      throw error;
    }
    return {
      text,
      confidence: normalizeConfidence(result?.data?.confidence),
    };
  } finally {
    operation.catch(() => {});
    if (worker) {
      try { await worker.terminate(); } catch { /* Worker is already stopped. */ }
    } else {
      workerPromise.then((createdWorker) => createdWorker.terminate()).catch(() => {});
    }
  }
}

export function languagesForPreset(preset) {
  return OCR_LANGUAGE_PRESETS[preset] || OCR_LANGUAGE_PRESETS["kaz-rus-eng"];
}

function normalizeConfidence(value) {
  const confidence = Number(value);
  if (!Number.isFinite(confidence)) return null;
  return Math.max(0, Math.min(100, Math.round(confidence)));
}

async function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error("OCR timed out");
      error.code = "OCR_TIMEOUT";
      reject(error);
    }, milliseconds);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
