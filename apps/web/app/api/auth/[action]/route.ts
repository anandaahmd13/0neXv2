import { type NextRequest, NextResponse } from "next/server";

const allowedActions = new Set(["login", "register", "logout"]);

function apiUrl(action: string): URL | null {
  if (!allowedActions.has(action)) return null;

  const baseUrl = process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  return new URL(`/api/auth/${action}`, baseUrl);
}

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  const target = apiUrl(action);
  if (!target) return NextResponse.json({ error: { code: "not_found", message: "Endpoint tidak tersedia" } }, { status: 404 });

  try {
    const upstream = await fetch(target, {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": request.headers.get("content-type") ?? "application/json",
        ...(request.headers.get("cookie") && { cookie: request.headers.get("cookie")! }),
        ...(request.headers.get("user-agent") && { "user-agent": request.headers.get("user-agent")! }),
      },
      ...(action !== "logout" && { body: await request.text() }),
    });

    const response = new NextResponse(upstream.body, {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
    });
    for (const cookie of upstream.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
    return response;
  } catch {
    return NextResponse.json({ error: { code: "service_unavailable", message: "Layanan autentikasi belum tersedia" } }, { status: 503 });
  }
}
