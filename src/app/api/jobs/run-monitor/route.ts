import { NextResponse } from "next/server";

import { runMonitorJob } from "@/lib/services/monitoring";

function isAuthorized(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return true; // 미설정 시 개발 모드로 허용
  return request.headers.get("authorization") === `Bearer ${cronSecret}`;
}

// Vercel cron이 GET 요청을 보냄
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runMonitorJob();
  return NextResponse.json(result);
}

// UI 데모 버튼이 POST 요청을 보냄
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runMonitorJob();
  return NextResponse.json(result);
}
