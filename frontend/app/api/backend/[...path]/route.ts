import { NextRequest, NextResponse } from "next/server";
import { backendBase, isLocalRequest, isPublicDemo } from "@/lib/serverMode";
import { handleVercelBackend } from "@/lib/vercelBackend/handlers";

async function proxyOrDemo(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!path.every((part) => /^[a-zA-Z0-9_-]+$/.test(part))) {
    return NextResponse.json({ detail: "Invalid API path." }, { status: 400 });
  }
  const subPath = path.join("/");
  if (isPublicDemo()) return handleVercelBackend(request, subPath);
  const { method } = request;
  const write = method !== "GET";
  if (!isLocalRequest(request) || write && request.headers.get("x-podcastos-local") !== "1") {
    return NextResponse.json({ detail: "Open the local PodcastOS app to access this workspace." }, { status: 403 });
  }
  const targetUrl = backendBase() + "/" + subPath + request.nextUrl.search;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  if (write) headers.set("x-podcastos-local", "1");
  const limit = 10 * 1024 * 1024 + 65536;
  try {
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > limit) {
          await reader.cancel();
          return NextResponse.json({ detail: "Request exceeds the upload limit." }, { status: 413 });
        }
        chunks.push(value);
      }
    }
    const upstream = await fetch(targetUrl, {
      method, headers, body: length ? Buffer.concat(chunks, length) : undefined,
      signal: AbortSignal.timeout(35000), redirect: "error", cache: "no-store",
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-disposition"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return NextResponse.json({ detail: "Could not reach the private backend. Verify it is running and retry." }, { status: 502 });
  }
}

export { proxyOrDemo as GET, proxyOrDemo as POST, proxyOrDemo as PUT, proxyOrDemo as PATCH, proxyOrDemo as DELETE };
