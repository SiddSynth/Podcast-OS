import { NextResponse } from "next/server";

export async function GET() {
  const configured = (process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");

  // When running on Vercel without an external FastAPI URL, our built-in Vercel serverless backend serves /api/backend/*
  if (!configured && process.env.VERCEL === "1") {
    const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || "").trim());
    const tavilyConfigured = Boolean((process.env.TAVILY_API_KEY || "").trim());
    return NextResponse.json({
      configured: true,
      reachable: true,
      status: "ok",
      runtime: "vercel-serverless",
      database: "browser-session",
      chromadb: "serverless-lexical",
      indexed_passages: 18,
      gemini_configured: geminiConfigured,
      tavily_configured: tavilyConfigured,
      execution_mode: geminiConfigured ? "live" : "deterministic",
      message: "Running on Vercel Serverless Backend (/api/backend/*).",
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
    return NextResponse.json({ configured: true, reachable: true, ...data });
  } catch (err) {
    return NextResponse.json({
      configured: Boolean(configured),
      reachable: false,
      execution_mode: "unavailable",
      message: err instanceof Error ? err.message : "Backend unreachable",
    });
  }
}
