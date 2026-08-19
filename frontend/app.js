import { ImageEditor } from "./utils/imageUtils.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const state = { filename: "document.jpg", records: [], stream: null, busy: false };
const editor = new ImageEditor($("#document-canvas"), $("#canvas-wrap"));
const OCR_TIMEOUT_MS = 120_000;
const OCR_STAGES = {
  "loading tesseract core": [0, .12, "Loading OCR engine"],
  "initializing tesseract": [.12, .1, "Starting OCR engine"],
  "loading language traineddata": [.22, .23, "Loading English language data"],
  "initializing api": [.45, .1, "Preparing text recognition"],
  "recognizing text": [.55, .44, "Reading document"],
};

function showToast(message, error = false) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.toggle("is-error", error);
  toast.classList.add("is-visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function switchView(name) {
  $$(".view").forEach((view) => view.classList.toggle("is-active", view.id === `${name}-view`));
  $$(".tab").forEach((tab) => {
    const active = tab.dataset.view === name;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active);
  });
  if (name === "results") loadRecords();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setStep(step) {
  $$(".step").forEach((item) => {
    const value = Number(item.dataset.step);
    item.classList.toggle("is-current", value === step);
    item.classList.toggle("is-done", value < step);
  });
}

function clearImageToolStates() {
  $$('[data-tool]').forEach((button) => {
    button.classList.remove("is-active");
    button.setAttribute("aria-pressed", "false");
  });
}

async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error();
    const health = await response.json();
    const indicator = $("#api-state");
    indicator.classList.add("is-online");
    indicator.lastChild.textContent = health.openai_configured ? " AI connected" : " Offline analysis ready";
  } catch {
    $("#api-state").lastChild.textContent = " Service unavailable";
  }
}

async function handleFile(file) {
  if (!file || !file.type.startsWith("image/")) return showToast("Choose a PNG, JPG, or WEBP image.", true);
  if (file.size > 15 * 1024 * 1024) return showToast("That image is larger than 15 MB.", true);
  try {
    state.filename = file.name;
    await editor.load(file);
    clearImageToolStates();
    $("#file-chip").textContent = file.name;
    $("#file-chip").hidden = false;
    $("#upload-zone").hidden = true;
    $("#camera-view").hidden = true;
    $("#editor").hidden = false;
    $("#ocr-button").disabled = false;
    setStep(2);
  } catch {
    showToast("We couldn’t read that image.", true);
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return showToast("Camera access is not supported by this browser.", true);
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    $("#camera-video").srcObject = state.stream;
    $("#upload-zone").hidden = true;
    $("#editor").hidden = true;
    $("#camera-view").hidden = false;
  } catch {
    showToast("Camera permission was not granted.", true);
  }
}

function stopCamera() {
  state.stream?.getTracks().forEach((track) => track.stop());
  state.stream = null;
  $("#camera-view").hidden = true;
  $("#upload-zone").hidden = false;
}

async function captureCamera() {
  const video = $("#camera-video");
  const snapshot = document.createElement("canvas");
  snapshot.width = video.videoWidth;
  snapshot.height = video.videoHeight;
  snapshot.getContext("2d").drawImage(video, 0, 0);
  state.filename = `camera-scan-${new Date().toISOString().slice(0, 10)}.jpg`;
  await editor.load(snapshot.toDataURL("image/jpeg", .92));
  clearImageToolStates();
  stopCamera();
  $("#upload-zone").hidden = true;
  $("#editor").hidden = false;
  $("#file-chip").textContent = state.filename;
  $("#file-chip").hidden = false;
  $("#ocr-button").disabled = false;
  setStep(2);
}

async function runOcr() {
  if (state.busy) return;
  if (!window.Tesseract) return showToast("OCR could not load. Check your connection and try again.", true);
  state.busy = true;
  $("#ocr-button").disabled = true;
  clearTimeout(runOcr.hideTimer);
  setOcrProgress("Preparing OCR", 0);
  $("#ocr-progress").hidden = false;
  let worker = null;
  let stopWorkerWhenReady = false;
  let succeeded = false;
  try {
    const operation = (async () => {
      const createdWorker = await window.Tesseract.createWorker(
        "eng",
        window.Tesseract.OEM?.LSTM_ONLY ?? 1,
        { logger: updateOcrProgress },
      );
      if (stopWorkerWhenReady) {
        await createdWorker.terminate();
        throw new Error("OCR operation was stopped");
      }
      worker = createdWorker;
      return worker.recognize($("#document-canvas"));
    })();
    const result = await withTimeout(operation, OCR_TIMEOUT_MS);
    const text = result.data.text.trim();
    if (!text) {
      const error = new Error("No readable text was detected");
      error.code = "OCR_NO_TEXT";
      throw error;
    }
    $("#extracted-text").value = text;
    setOcrProgress("Text extraction complete", 100);
    setStep(3);
    succeeded = true;
    showToast("Text extraction complete.");
  } catch (error) {
    console.error(error);
    setOcrProgress("OCR could not finish", 0);
    if (error.code === "OCR_TIMEOUT") {
      showToast("OCR took too long. Reload the page and try a smaller or clearer image.", true);
    } else if (error.code === "OCR_NO_TEXT") {
      showToast("No readable text was found. Try contrast, crop closer, and scan again.", true);
    } else {
      showToast("OCR failed to initialize. Check your internet connection, reload, and try again.", true);
    }
  } finally {
    stopWorkerWhenReady = true;
    if (worker) {
      try { await worker.terminate(); } catch { /* Worker is already stopped. */ }
    }
    state.busy = false;
    $("#ocr-button").disabled = false;
    updateTextState();
    runOcr.hideTimer = setTimeout(() => { $("#ocr-progress").hidden = true; }, succeeded ? 1400 : 4000);
  }
}

function updateOcrProgress(message) {
  const status = String(message.status || "").toLowerCase();
  const [start, span, label] = OCR_STAGES[status] || [0, .55, "Preparing OCR"];
  const stageProgress = Math.max(0, Math.min(1, Number(message.progress) || 0));
  const overallProgress = Math.min(99, Math.round((start + stageProgress * span) * 100));
  setOcrProgress(label, overallProgress);
}

function setOcrProgress(label, progress) {
  $("#progress-label").textContent = label;
  $("#progress-value").textContent = `${progress}%`;
  $("#progress-bar").style.width = `${progress}%`;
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

function updateTextState() {
  const length = $("#extracted-text").value.trim().length;
  $("#char-count").textContent = `${length.toLocaleString()} character${length === 1 ? "" : "s"}`;
  $("#analyze-button").disabled = length === 0 || state.busy;
  $("#copy-button").disabled = length === 0;
  if (length) setStep(3);
}

async function analyze() {
  const text = $("#extracted-text").value.trim();
  if (!text || state.busy) return;
  state.busy = true;
  const button = $("#analyze-button");
  button.disabled = true;
  const original = button.innerHTML;
  button.innerHTML = "<span>✦</span><span>Analyzing document…</span>";
  try {
    const response = await fetch("/api/process", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: state.filename, text }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || "Analysis failed");
    showAnalysis(payload);
    await loadRecords(false);
    showToast("Document analyzed and saved.");
  } catch (error) {
    showToast(error.message || "Analysis failed. Please try again.", true);
  } finally {
    state.busy = false;
    button.innerHTML = original;
    updateTextState();
  }
}

function showAnalysis(record) {
  $("#result-category").textContent = record.classification;
  $("#result-summary").textContent = record.summary;
  $("#source-pill").textContent = record.analysis_source === "openai" ? "✦ OpenAI analysis" : "◇ Offline analysis";
  const details = [
    ["Tags", record.tags], ["Dates", record.dates], ["Amounts", record.amounts],
  ].filter(([, values]) => values?.length);
  $("#result-details").innerHTML = details.length
    ? details.map(([label, values]) => `<div class="detail-group"><b>${label}</b><div class="pills">${values.map((value) => `<span class="pill">${escapeHtml(value)}</span>`).join("")}</div></div>`).join("")
    : '<div class="detail-group"><span>No additional structured details detected.</span></div>';
  $("#analysis-section").hidden = false;
  $("#analysis-section").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadRecords(render = true) {
  try {
    const response = await fetch("/api/documents");
    if (!response.ok) throw new Error();
    const payload = await response.json();
    state.records = payload.documents;
    $("#nav-count").textContent = payload.count;
    populateTypes();
    if (render) renderRecords();
  } catch {
    if (render) showToast("Couldn’t load scan history.", true);
  }
}

function populateTypes() {
  const select = $("#type-filter");
  const current = select.value;
  const types = [...new Set(state.records.map((item) => item.classification))].sort();
  select.innerHTML = '<option value="">All documents</option>' + types.map((type) => `<option>${escapeHtml(type)}</option>`).join("");
  select.value = current;
}

function renderRecords() {
  const query = $("#search-input").value.trim().toLowerCase();
  const type = $("#type-filter").value;
  const sort = $("#sort-select").value;
  let records = state.records.filter((record) => {
    const haystack = `${record.filename} ${record.text} ${record.summary} ${record.classification}`.toLowerCase();
    return (!query || haystack.includes(query)) && (!type || record.classification === type);
  });
  records.sort((a, b) => {
    if (sort === "oldest") return new Date(a.scanned_at) - new Date(b.scanned_at);
    if (sort === "filename") return a.filename.localeCompare(b.filename);
    if (sort === "type") return a.classification.localeCompare(b.classification);
    return new Date(b.scanned_at) - new Date(a.scanned_at);
  });
  $("#results-body").innerHTML = records.map((record) => `
    <tr>
      <td><span class="doc-name"><span class="doc-icon">▤</span><span class="truncate" title="${escapeHtml(record.filename)}">${escapeHtml(record.filename)}</span></span></td>
      <td>${formatDate(record.scanned_at)}</td>
      <td><span class="truncate" title="${escapeHtml(record.text)}">${escapeHtml(record.text)}</span></td>
      <td><span class="type-badge">${escapeHtml(record.classification)}</span></td>
      <td><span class="truncate" title="${escapeHtml(record.summary)}">${escapeHtml(record.summary)}</span></td>
      <td><span class="row-actions"><button data-view-id="${record.id}" title="View scan">↗</button><button data-delete-id="${record.id}" title="Delete scan">×</button></span></td>
    </tr>`).join("");
  $("#empty-state").hidden = records.length > 0;
  $("#results-body").closest("table").hidden = records.length === 0;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function showRecord(id) {
  const record = state.records.find((item) => item.id === id);
  if (!record) return;
  $("#dialog-title").textContent = record.filename;
  $("#dialog-meta").textContent = `${record.classification} · ${formatDate(record.scanned_at)} · ${record.analysis_source === "openai" ? "OpenAI" : "Offline"} analysis`;
  $("#dialog-summary").textContent = record.summary;
  $("#dialog-text").textContent = record.text;
  $("#document-dialog").showModal();
}

async function deleteRecord(id) {
  if (!confirm("Delete this saved scan? This cannot be undone.")) return;
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) return showToast("Couldn’t delete that scan.", true);
  await loadRecords();
  showToast("Scan deleted.");
}

function resetScan() {
  $("#extracted-text").value = "";
  $("#analysis-section").hidden = true;
  $("#file-input").value = "";
  $("#editor").hidden = true;
  $("#upload-zone").hidden = false;
  $("#file-chip").hidden = true;
  $("#ocr-button").disabled = true;
  state.filename = "document.jpg";
  clearImageToolStates();
  updateTextState();
  setStep(1);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[character]));
}

function bindEvents() {
  $$(".tab").forEach((tab) => tab.addEventListener("click", () => switchView(tab.dataset.view)));
  $("#new-scan-button").addEventListener("click", () => { resetScan(); switchView("scan"); });
  $$('[data-go-scan]').forEach((button) => button.addEventListener("click", () => switchView("scan")));
  $("#browse-button").addEventListener("click", (event) => { event.stopPropagation(); $("#file-input").click(); });
  $("#replace-button").addEventListener("click", () => $("#file-input").click());
  $("#file-input").addEventListener("change", (event) => handleFile(event.target.files[0]));
  $("#upload-zone").addEventListener("click", (event) => { if (event.target === $("#upload-zone")) $("#file-input").click(); });
  $("#upload-zone").addEventListener("keydown", (event) => { if (["Enter", " "].includes(event.key)) $("#file-input").click(); });
  ["dragenter", "dragover"].forEach((name) => $("#upload-zone").addEventListener(name, (event) => { event.preventDefault(); $("#upload-zone").classList.add("is-dragging"); }));
  ["dragleave", "drop"].forEach((name) => $("#upload-zone").addEventListener(name, (event) => { event.preventDefault(); $("#upload-zone").classList.remove("is-dragging"); }));
  $("#upload-zone").addEventListener("drop", (event) => handleFile(event.dataTransfer.files[0]));
  $("#camera-button").addEventListener("click", (event) => { event.stopPropagation(); startCamera(); });
  $("#close-camera-button").addEventListener("click", stopCamera);
  $("#capture-button").addEventListener("click", captureCamera);
  $("#ocr-button").addEventListener("click", runOcr);
  $("#extracted-text").addEventListener("input", updateTextState);
  $("#analyze-button").addEventListener("click", analyze);
  $("#copy-button").addEventListener("click", async () => { await navigator.clipboard.writeText($("#extracted-text").value); showToast("Text copied."); });
  $$("[data-tool]").forEach((button) => button.addEventListener("click", () => {
    const tool = button.dataset.tool;
    if (tool === "rotate-left") {
      editor.rotate(-1);
      showToast("Image rotated left.");
    }
    if (tool === "rotate-right") {
      editor.rotate(1);
      showToast("Image rotated right.");
    }
    if (tool === "grayscale" || tool === "threshold") {
      const changed = editor.applyFilter(tool);
      button.classList.add("is-active");
      button.setAttribute("aria-pressed", "true");
      showToast(changed ? (tool === "grayscale" ? "Grayscale applied." : "High contrast applied.") : "The image already has this appearance.");
    }
    if (tool === "crop") {
      const active = editor.startCrop();
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
      if (active) showToast("Drag across the image to choose the crop area.");
    }
    if (tool === "reset") {
      editor.reset();
      clearImageToolStates();
      showToast("Original image restored.");
    }
  }));
  $("#document-canvas").addEventListener("imageeditor:cropcomplete", (event) => {
    const cropButton = $('[data-tool="crop"]');
    cropButton.classList.remove("is-active");
    cropButton.setAttribute("aria-pressed", "false");
    showToast(event.detail.applied ? "Image cropped." : "Crop canceled.", !event.detail.applied);
  });
  ["input", "change"].forEach((name) => {
    $("#search-input").addEventListener(name, renderRecords);
    $("#type-filter").addEventListener(name, renderRecords);
    $("#sort-select").addEventListener(name, renderRecords);
  });
  $("#results-body").addEventListener("click", (event) => {
    const view = event.target.closest("[data-view-id]");
    const remove = event.target.closest("[data-delete-id]");
    if (view) showRecord(view.dataset.viewId);
    if (remove) deleteRecord(remove.dataset.deleteId);
  });
  $("#document-dialog .dialog-close").addEventListener("click", () => $("#document-dialog").close());
}

bindEvents();
checkHealth();
loadRecords(false);
