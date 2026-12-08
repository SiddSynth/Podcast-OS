export function getSessionId(): string {
  if (typeof window === "undefined") return "server-session";
  const key = "podcastos_session_id";
  let existing = window.localStorage.getItem(key);
  if (!existing) {
    existing = `sess_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    window.localStorage.setItem(key, existing);
  }
  return existing;
}

export function getApiUrl(path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const directBase = (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
  if (directBase) {
    return `${directBase}${cleanPath}`;
  }
  return `/api/backend${cleanPath}`;
}

export interface ApiError extends Error {
  status?: number;
  detail?: string;
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Session-Id", getSessionId());
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(getApiUrl(path), {
    ...init,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || errBody.error || detail;
    } catch {
      // ignore non-json
    }
    const error = new Error(detail) as ApiError;
    error.status = res.status;
    error.detail = detail;
    throw error;
  }

  return (await res.json()) as T;
}

export interface BackendHealth {
  configured: boolean;
  reachable: boolean;
  execution_mode: "live" | "deterministic" | "demo-only" | "unavailable";
  gemini_configured?: boolean;
  tavily_configured?: boolean;
  chromadb?: string;
  database?: string;
  indexed_passages?: number;
  message?: string;
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) {
      return { configured: false, reachable: false, execution_mode: "unavailable", message: `Health check failed (${res.status})` };
    }
    return (await res.json()) as BackendHealth;
  } catch {
    return { configured: false, reachable: false, execution_mode: "unavailable", message: "Could not check backend health." };
  }
}
