const API_BASE = import.meta.env.VITE_API_URL || "/api";
const CLIENT_STORAGE_KEY = "finance-tracker-client-key";

function createClientKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `ft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getClientKey() {
  if (typeof window === "undefined") {
    return "server-render";
  }

  const existing = window.localStorage.getItem(CLIENT_STORAGE_KEY);
  if (existing) {
    return existing;
  }

  const nextKey = createClientKey();
  window.localStorage.setItem(CLIENT_STORAGE_KEY, nextKey);
  return nextKey;
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      "X-Client-Key": getClientKey(),
      ...options.headers,
    },
    ...options,
  });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Request gagal diproses.");
  }

  return data;
}

export function fetchBootstrap() {
  return request("/bootstrap");
}

export function createTransaction(payload) {
  return request("/transactions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateTransaction(id, payload) {
  return request(`/transactions/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteTransaction(id) {
  return request(`/transactions/${id}`, {
    method: "DELETE",
  });
}

export function createCategory(payload) {
  return request("/categories", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCategory(id, payload) {
  return request(`/categories/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteCategory(id) {
  return request(`/categories/${id}`, {
    method: "DELETE",
  });
}

export function updateTelegram(payload) {
  return request("/telegram", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function regenerateTelegramLinkCode() {
  return request("/telegram/link-code", {
    method: "POST",
  });
}

export function disconnectTelegram() {
  return request("/telegram/connection", {
    method: "DELETE",
  });
}

export function extractReceipt(file) {
  const body = new FormData();
  body.append("receipt", file);

  return request("/ocr/extract", {
    method: "POST",
    body,
  });
}
