import { getResendApiKey, getResendFromEmail, hasResendApiKey } from "@/lib/env";

type TicketAvailableEmailInput = {
  to: string;
  subject: string;
  eventName: string;
  ticketLabel: string;
  detectedAt: string;
  purchaseUrl: string;
};

function formatKoreanDatetime(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Seoul",
  }).format(new Date(iso));
}

function buildHtmlEmail(input: TicketAvailableEmailInput) {
  const detectedKST = formatKoreanDatetime(input.detectedAt);

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${input.subject}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

          <!-- 헤더 -->
          <tr>
            <td style="background:#111111;padding:24px 32px;">
              <p style="margin:0;color:#ffffff;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.6;">HYROX Ticket Watch</p>
              <h1 style="margin:6px 0 0;color:#ffffff;font-size:22px;font-weight:700;line-height:1.3;">티켓이 풀렸습니다!</h1>
            </td>
          </tr>

          <!-- 본문 -->
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 4px;font-size:12px;color:#71717a;text-transform:uppercase;letter-spacing:0.06em;">이벤트</p>
              <p style="margin:0 0 20px;font-size:17px;font-weight:600;color:#111111;">${input.eventName}</p>

              <p style="margin:0 0 4px;font-size:12px;color:#71717a;text-transform:uppercase;letter-spacing:0.06em;">감시 조건</p>
              <p style="margin:0 0 20px;font-size:15px;color:#3f3f46;background:#f4f4f5;padding:10px 14px;border-radius:6px;">${input.ticketLabel}</p>

              <p style="margin:0 0 4px;font-size:12px;color:#71717a;text-transform:uppercase;letter-spacing:0.06em;">감지 시각</p>
              <p style="margin:0 0 28px;font-size:14px;color:#52525b;">${detectedKST} (KST)</p>

              <!-- CTA 버튼 -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <a href="${input.purchaseUrl}"
                       style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:16px 40px;border-radius:8px;letter-spacing:0.02em;">
                      지금 구매하기
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;text-align:center;">
                버튼이 작동하지 않으면 아래 주소를 브라우저에 붙여넣으세요.<br />
                <a href="${input.purchaseUrl}" style="color:#71717a;word-break:break-all;">${input.purchaseUrl}</a>
              </p>
            </td>
          </tr>

          <!-- 푸터 -->
          <tr>
            <td style="padding:16px 32px 24px;border-top:1px solid #f4f4f5;">
              <p style="margin:0;font-size:11px;color:#a1a1aa;line-height:1.6;">
                이 이메일은 HYROX Ticket Watch 알림 서비스에서 발송했습니다.<br />
                티켓은 선착순으로 소진될 수 있으며, 구매 가능 상태가 다시 변경될 수 있습니다.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildTextEmail(input: TicketAvailableEmailInput) {
  const detectedKST = formatKoreanDatetime(input.detectedAt);
  return [
    `[HYROX Ticket Watch] 티켓이 풀렸습니다!`,
    ``,
    `이벤트: ${input.eventName}`,
    `조건: ${input.ticketLabel}`,
    `감지 시각: ${detectedKST} (KST)`,
    ``,
    `지금 구매하기: ${input.purchaseUrl}`,
    ``,
    `티켓은 선착순으로 소진될 수 있습니다. 서두르세요!`,
  ].join("\n");
}

export async function queueTicketAvailableEmail(input: TicketAvailableEmailInput) {
  if (!hasResendApiKey()) {
    return {
      mode: "mock" as const,
      queued: true,
      provider: "mock-email",
      preview: {
        ...input,
        note: "RESEND_API_KEY 미설정으로 실제 발송 대신 큐 계산만 수행했습니다.",
      },
    };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getResendApiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: getResendFromEmail(),
      to: [input.to],
      subject: input.subject,
      text: buildTextEmail(input),
      html: buildHtmlEmail(input),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    return {
      mode: "provider" as const,
      queued: false,
      provider: "resend",
      errorMessage: errorText,
      preview: input,
    };
  }

  const payload = (await response.json()) as { id?: string };
  return {
    mode: "provider" as const,
    queued: true,
    provider: "resend",
    messageId: payload.id ?? null,
    preview: input,
  };
}
