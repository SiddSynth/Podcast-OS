import { NextResponse } from "next/server";
import { backendBase, demoHealth, isLocalRequest, isPublicDemo } from "@/lib/serverMode";

export async function GET(request: Request) {
  if (isPublicDemo()) return NextResponse.json(demoHealth);
  if (!isLocalRequest(request)) return NextResponse.json({ detail: "Open PodcastOS locally." }, { status: 403 });
  try {
    const result = await fetch(backendBase() + "/health", {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (result.ok) return NextResponse.json({ ...await result.json(), configured: true, reachable: true });
  } catch {
    // Show the same offline message for a failed database, connection or timeout.
  }
  return NextResponse.json({
    configured: true, reachable: false, runtime: "private",
    execution_mode: "unavailable", message: "Private backend unavailable.",
  });
}
