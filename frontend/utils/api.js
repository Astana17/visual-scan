export async function getHealth() {
  return requestJson("/api/health");
}

export async function processDocument(filename, text) {
  return requestJson("/api/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, text }),
  });
}

export async function listDocuments() {
  return requestJson("/api/documents");
}

export async function removeDocument(documentId) {
  const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" });
  if (!response.ok) throw await apiError(response, "Couldn’t delete that scan.");
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw await apiError(response, "The service request failed.");
  return response.json();
}

async function apiError(response, fallbackMessage) {
  try {
    const payload = await response.json();
    return new Error(typeof payload.detail === "string" ? payload.detail : fallbackMessage);
  } catch {
    return new Error(fallbackMessage);
  }
}
