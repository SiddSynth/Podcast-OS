export function isPublicDemo() {
  return process.env.VERCEL === "1" || process.env.PODCASTOS_PUBLIC_DEMO === "1";
}

export function backendBase() {
  return (process.env.BACKEND_API_URL || "http://127.0.0.1:8000").trim().replace(/\/+$/, "");
}

export function isLocalRequest(request: Request) {
  const host = request.headers.get("host") || "";
  const origin = request.headers.get("origin");
  return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
    && (!origin || origin === "http://" + host)
    && request.headers.get("sec-fetch-site") !== "cross-site";
}

export const demoHealth = {
  configured: true,
  reachable: true,
  status: "ok",
  runtime: "public-demo",
  search_engine: "Fictional sample passage search",
  execution_mode: "demo-only",
};
