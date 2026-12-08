import { NextResponse } from "next/server";

export async function GET() {
  const configured = (process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
  const isProdWithoutBackend = !configured && process.env.VERCEL === "1";

  if (isProdWithoutBackend) {
    return NextResponse.json({
      configured: false,
      reachable: false,
      execution_mode: "demo-only",
      message: "No hosted Python backend configured. Interactive Curated Demo is active; configure BACKEND_API_URL to enable live FastAPI & ChromaDB.",
    });
  }

  const target = configured || "http://127.0.0.1:8000";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${target}/health`, { cache: "no-store", signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({
        configured: true,
        reachable: false,
        execution_mode: "unavailable",
        message: `Backend responded with HTTP ${res.status}`,
      });
    }
    const data = await res.json();
    return NextResponse.json({
      configured: true,
      reachable: true,
      ...data,
    });
  } catch (err) {
    return NextResponse.json({
      configured: Boolean(configured),
      reachable: false,
      execution_mode: "unavailable",
      message: err instanceof Error ? err.message : "Backend unreachable",
    });
  }
}
