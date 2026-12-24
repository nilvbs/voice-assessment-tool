const ADMIN_KEY = "vbs_admin_token";
const API_ORIGIN = String(import.meta.env.VITE_API_ORIGIN || "").replace(/\/$/, "");
export const API_BASE = `${API_ORIGIN}/external-apis/voice-assessment`;

export function apiUrl(path: string) {
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

export function liveSocketUrl(sessionId: string, sessionToken: string) {
  const path = apiUrl(`/live?sessionId=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(sessionToken)}`);
  if (/^https?:\/\//i.test(path)) {
    return path.replace(/^http/i, "ws");
  }
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.host}${path}`;
}

export function getAdminToken() {
  return localStorage.getItem(ADMIN_KEY) || "";
}

export function setAdminToken(token: string) {
  localStorage.setItem(ADMIN_KEY, token);
}

export function clearAdminToken() {
  localStorage.removeItem(ADMIN_KEY);
}

async function parse(res: Response) {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await res.json();
    if (!res.ok) {
      const centralMessage = Array.isArray(data.errors) ? data.errors[0]?.msg : "";
      throw new Error(data.error || centralMessage || "Request failed");
    }
    return data;
  }
  if (!res.ok) throw new Error("Request failed");
  return res;
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getAdminToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(path, { ...options, headers, credentials: "include" });
  return parse(res) as Promise<T>;
}

export async function candidateApi<T = unknown>(
  path: string,
  sessionToken: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("x-session-token", sessionToken);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, { ...options, headers });
  return parse(res) as Promise<T>;
}

export async function fetchTts(sessionId: string, sessionToken: string, body: object) {
  const res = await fetch(apiUrl(`/sessions/${sessionId}/tts`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-session-token": sessionToken,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: "TTS failed" }));
    throw new Error(data.error || "TTS failed");
  }
  const caption = decodeURIComponent(res.headers.get("X-Caption") || "");
  const blob = await res.blob();
  return { blob, caption };
}

export async function uploadAudio(
  sessionId: string,
  sessionToken: string,
  task: string,
  blob: Blob,
  durationMs: number,
) {
  const form = new FormData();
  form.append("audio", blob, `${task}.webm`);
  form.append("task", task);
  form.append("durationMs", String(durationMs));
  return candidateApi(apiUrl(`/sessions/${sessionId}/audio`), sessionToken, {
    method: "POST",
    body: form,
  });
}
