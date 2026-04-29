import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { addWatcher, getWatchers } from "@/lib/data-store";
import { parseSessionCookieValue, sessionCookieName } from "@/lib/session";
import { createWatcherSchema } from "@/lib/validation";

async function getSessionUserId() {
  const cookieStore = await cookies();
  const session = parseSessionCookieValue(cookieStore.get(sessionCookieName)?.value);
  return session?.userId ?? null;
}

export async function GET() {
  const userId = await getSessionUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await getWatchers(userId);
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const userId = await getSessionUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = createWatcherSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid watcher payload", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const watcher = await addWatcher({ userId, ticketOptionId: parsed.data.ticketOptionId });
  return NextResponse.json(watcher, { status: 201 });
}
