import { createHmac, randomUUID } from "node:crypto";

import {
  getKakaoPfId,
  getKakaoTemplateId,
  getSolapiApiKey,
  getSolapiApiSecret,
  hasSolapiCredentials,
} from "@/lib/env";

// 알림톡 템플릿 변수명 — Solapi 콘솔에서 등록한 템플릿과 동일해야 합니다.
// 템플릿 예시:
// [HYROX Ticket Watch]
// #{이벤트명} 티켓이 구매 가능합니다!
//
// • 조건: #{조건}
// • 감지: #{시각} (KST)
//
// 지금 바로 확인하세요!

type KakaoAlimtalkInput = {
  to: string;
  eventName: string;
  ticketLabel: string;
  detectedAt: string;
  purchaseUrl: string;
};

function normalizePhone(phone: string) {
  return phone.replace(/[^0-9]/g, "");
}

function formatKoreanDatetime(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  })
    .format(new Date(iso))
    .replace(/\. /g, "-")
    .replace(".", "");
}

function buildSolapiAuthHeader() {
  const apiKey = getSolapiApiKey();
  const apiSecret = getSolapiApiSecret();
  const date = new Date().toISOString();
  const salt = randomUUID();
  const signature = createHmac("sha256", apiSecret)
    .update(date + salt)
    .digest("hex");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

export async function sendKakaoAlimtalk(input: KakaoAlimtalkInput) {
  const phone = normalizePhone(input.to);

  if (!hasSolapiCredentials()) {
    return {
      mode: "mock" as const,
      queued: true,
      provider: "mock-kakao",
      preview: {
        to: phone,
        eventName: input.eventName,
        ticketLabel: input.ticketLabel,
        note: "SOLAPI_API_KEY 미설정으로 실제 발송 대신 mock 처리했습니다.",
      },
    };
  }

  const pfId = getKakaoPfId();
  const templateId = getKakaoTemplateId();

  if (!pfId || !templateId) {
    return {
      mode: "mock" as const,
      queued: false,
      provider: "mock-kakao",
      errorMessage: "KAKAO_PFID 또는 KAKAO_TEMPLATE_ID 미설정",
    };
  }

  const response = await fetch("https://api.solapi.com/messages/v4/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: buildSolapiAuthHeader(),
    },
    body: JSON.stringify({
      message: {
        to: phone,
        kakaoOptions: {
          pfId,
          templateId,
          variables: {
            "#{이벤트명}": input.eventName,
            "#{조건}": input.ticketLabel,
            "#{시각}": formatKoreanDatetime(input.detectedAt),
          },
          buttons: [
            {
              buttonType: "WL",
              buttonName: "지금 구매하기",
              linkMo: input.purchaseUrl,
              linkPc: input.purchaseUrl,
            },
          ],
        },
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    return {
      mode: "provider" as const,
      queued: false,
      provider: "solapi-kakao",
      errorMessage: errorText,
    };
  }

  const payload = (await response.json()) as { groupId?: string; messageId?: string };
  return {
    mode: "provider" as const,
    queued: true,
    provider: "solapi-kakao",
    messageId: payload.messageId ?? payload.groupId ?? null,
  };
}
