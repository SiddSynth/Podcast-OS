import { NextRequest, NextResponse } from "next/server";

function getBackendTarget(): { url: string | null; reason?: string } {
  const configured = (process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
  if (configured) {
    return { url: configured };
  }
  if (process.env.VERCEL === "1") {
    return {
      url: null,
      reason: "Hosted FastAPI backend URL (BACKEND_API_URL) is not configured for this Vercel deployment.",
    };
  }
  return { url: "http://127.0.0.1:8000" };
}

async function proxyRequest(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { url: backendBase, reason } = getBackendTarget();
  if (!backendBase) {
    return NextResponse.json(
      {
        error: reason,
        backend_configured: false,
      },
      { status: 503 }
    );
  }

  const { path } = await context.params;
  const subPath = (path || []).join("/");
  const search = request.nextUrl.search || "";
  const targetUrl = `${backendBase}/${subPath}${search}`;

  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const sessionId = request.headers.get("x-session-id");
  if (sessionId) headers.set("x-session-id", sessionId);

  const method = request.method;
  const init: RequestInit = {
    method,
    headers,
    cache: "no-store",
  };

  if (method !== "GET" && method !== "HEAD") {
    const bodyBuf = await request.arrayBuffer();
    if (bodyBuf.byteLength > 0) {
      init.body = bodyBuf;
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    init.signal = controller.signal;

    const upstream = await fetch(targetUrl, init);
    clearTimeout(timer);

    const respHeaders = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) respHeaders.set("content-type", upstreamType);

    const payload = await upstream.arrayBuffer();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upstream connection error";
    return NextResponse.json(
      {
        error: `Could not reach PodcastOS backend at ${backendBase}: ${msg}`,
        backend_configured: true,
        backend_reachable: false,
      },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, ctx);
}
