const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export async function api(path, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch {
    throw new Error("Could not reach the server. Check your API URL and connection.");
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

export const shortDate = (value) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));

export const paymentLabel = (item) => Array.isArray(item?.payment_splits) && item.payment_splits.length
  ? item.payment_splits.map((split) => `${split.method} ${money(split.amount)}`).join(" + ")
  : (item?.payment_method || "—");
