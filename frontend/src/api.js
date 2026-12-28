// Production requests go through Vercel's same-origin /api rewrite.
// This avoids browser CORS and keeps the HttpOnly session cookie on the
// website's own origin. VITE_API_URL is used only for local development.
const configuredApiUrl = (import.meta.env.VITE_API_URL ?? "").trim();
const API_URL = import.meta.env.PROD
  ? ""
  : (configuredApiUrl || "http://localhost:8000").replace(/\/+$/, "");

const normalizeApiPath = (path) => (path.startsWith("/") ? path : `/${path}`);

export async function api(path, options = {}) {
  const hasBody = options.body !== undefined && options.body !== null;
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = {
    ...(hasBody && !isFormData ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  let response;
  try {
    response = await fetch(`${API_URL}${normalizeApiPath(path)}`, {
      ...options,
      headers,
      credentials: "include",
      cache: options.cache ?? "no-store",
    });
  } catch {
    throw new Error("Could not reach the server. Check the deployed API connection.");
  }

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item.msg).join(" · ")
      : detail || data.message || `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data;
}

export const money = (amount = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(amount) || 0);

export const shortDate = (value) => {
  const format = typeof localStorage !== "undefined" ? localStorage.getItem("yearly-date-format") || "dd-mmm-yyyy" : "dd-mmm-yyyy";
  const options = format === "dd-mm-yyyy"
    ? { day: "2-digit", month: "2-digit", year: "numeric" }
    : format === "mmm-dd-yyyy"
      ? { month: "short", day: "numeric", year: "numeric" }
      : { day: "2-digit", month: "short", year: "numeric" };
  return new Intl.DateTimeFormat("en-IN", options).format(new Date(`${value}T00:00:00`));
};

export const paymentLabel = (item) => Array.isArray(item?.payment_splits) && item.payment_splits.length
  ? item.payment_splits.map((split) => `${split.method} ${money(split.amount)}`).join(" + ")
  : (item?.payment_method || "—");


export async function downloadFile(path, filename) {
  let response;
  try {
    response = await fetch(`${API_URL}${normalizeApiPath(path)}`, {
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new Error("Could not reach the server. Check the deployed API connection.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const detail = data.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item.msg).join(" · ")
      : detail || data.message || `Request failed (${response.status})`;
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
