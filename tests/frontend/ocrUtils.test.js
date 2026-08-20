import assert from "node:assert/strict";
import test from "node:test";

import {
  languagesForPreset,
  recognizeDocument,
} from "../../frontend/utils/ocrUtils.js";

test("language presets include Kazakhstan's receipt languages", () => {
  assert.deepEqual(languagesForPreset("kaz-rus-eng"), ["kaz", "rus", "eng"]);
  assert.deepEqual(languagesForPreset("rus-eng"), ["rus", "eng"]);
  assert.deepEqual(languagesForPreset("eng"), ["eng"]);
});

test("recognition returns trimmed text and normalized confidence", async () => {
  let terminated = false;
  let selectedLanguages;
  const engine = {
    OEM: { LSTM_ONLY: 1 },
    async createWorker(languages) {
      selectedLanguages = languages;
      return {
        async recognize() {
          return { data: { text: "  ТОО «Витайм»  ", confidence: 83.6 } };
        },
        async terminate() { terminated = true; },
      };
    },
  };

  const result = await recognizeDocument({
    engine,
    source: {},
    languages: ["kaz", "rus", "eng"],
  });

  assert.deepEqual(selectedLanguages, ["kaz", "rus", "eng"]);
  assert.deepEqual(result, { text: "ТОО «Витайм»", confidence: 84 });
  assert.equal(terminated, true);
});

test("empty OCR output is rejected and the worker is terminated", async () => {
  let terminated = false;
  const engine = {
    async createWorker() {
      return {
        async recognize() { return { data: { text: "   ", confidence: 0 } }; },
        async terminate() { terminated = true; },
      };
    },
  };

  await assert.rejects(
    recognizeDocument({ engine, source: {}, languages: ["eng"] }),
    (error) => error.code === "OCR_NO_TEXT",
  );
  assert.equal(terminated, true);
});

test("a stalled OCR job times out and releases its worker", async () => {
  let terminated = false;
  const engine = {
    async createWorker() {
      return {
        recognize() { return new Promise(() => {}); },
        async terminate() { terminated = true; },
      };
    },
  };

  await assert.rejects(
    recognizeDocument({ engine, source: {}, languages: ["eng"], timeoutMs: 5 }),
    (error) => error.code === "OCR_TIMEOUT",
  );
  assert.equal(terminated, true);
});

test("a worker that initializes after timeout is still released", async () => {
  let terminated = false;
  const engine = {
    createWorker() {
      return new Promise((resolve) => setTimeout(() => resolve({
        recognize() { return new Promise(() => {}); },
        async terminate() { terminated = true; },
      }), 15));
    },
  };

  await assert.rejects(
    recognizeDocument({ engine, source: {}, languages: ["eng"], timeoutMs: 5 }),
    (error) => error.code === "OCR_TIMEOUT",
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(terminated, true);
});
