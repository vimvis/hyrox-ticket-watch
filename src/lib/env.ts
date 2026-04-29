export function hasDatabaseUrl() {
  return Boolean(process.env.DATABASE_URL);
}

export function hasResendApiKey() {
  return Boolean(process.env.RESEND_API_KEY);
}

export function getResendApiKey() {
  return process.env.RESEND_API_KEY?.trim() ?? "";
}

export function getResendFromEmail() {
  return process.env.RESEND_FROM_EMAIL?.trim() || "HYROX Ticket Watch <onboarding@resend.dev>";
}

export function getSessionSecretStatus() {
  return process.env.SESSION_SECRET ? "configured" : "development-fallback";
}

export function getHyroxMonitorTimeoutMs() {
  return Number(process.env.HYROX_MONITOR_TIMEOUT_MS ?? "15000");
}

export function getHyroxMonitorUrlOverride() {
  return process.env.HYROX_MONITOR_URL_OVERRIDE?.trim() || null;
}

export function hasSolapiCredentials() {
  return Boolean(process.env.SOLAPI_API_KEY && process.env.SOLAPI_API_SECRET);
}

export function getSolapiApiKey() {
  return process.env.SOLAPI_API_KEY?.trim() ?? "";
}

export function getSolapiApiSecret() {
  return process.env.SOLAPI_API_SECRET?.trim() ?? "";
}

export function getKakaoPfId() {
  return process.env.KAKAO_PFID?.trim() ?? "";
}

export function getKakaoTemplateId() {
  return process.env.KAKAO_TEMPLATE_ID?.trim() ?? "";
}
