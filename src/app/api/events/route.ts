import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { createEventWithOptions, getEvents } from "@/lib/data-store";
import { parseSessionCookieValue, sessionCookieName } from "@/lib/session";
import { discoverEventFromUrl } from "@/lib/services/event-discovery";

export async function GET() {
  const result = await getEvents();
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const session = parseSessionCookieValue(cookieStore.get(sessionCookieName)?.value);

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const url = typeof body.url === "string" ? body.url.trim() : "";

  if (!url) {
    return NextResponse.json({ error: "url 필드가 필요합니다." }, { status: 400 });
  }

  try {
    const discovered = await discoverEventFromUrl(url);
    const result = await createEventWithOptions(discovered);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "이벤트 등록에 실패했습니다." },
      { status: 422 },
    );
  }
}
