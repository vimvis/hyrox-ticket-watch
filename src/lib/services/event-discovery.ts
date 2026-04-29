import { getHyroxMonitorTimeoutMs } from "@/lib/env";
import {
  extractVivenuEventMetadataFromNextData,
  extractVivenuTicketsFromNextData,
  type VivenuEventMetadata,
  type VivenuTicket,
} from "@/lib/services/vivenu-next-data";
import type { TicketOption } from "@/lib/types";

export type DiscoveredEvent = {
  slug: string;
  name: string;
  location: string | null;
  eventUrl: string;
  ticketUrl: string;
  startDate: string | null;
  endDate: string | null;
  ticketOptions: Omit<TicketOption, "id" | "eventId" | "eventName">[];
};

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function toDateString(iso: string | null | undefined, fallback: string) {
  if (!iso) return fallback;
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return fallback;
  }
}

function extractNextDataJson(html: string) {
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
  );
  return match?.[1] ?? null;
}

function buildTicketOption(
  ticket: VivenuTicket,
  metadata: VivenuEventMetadata,
  fallbackDate: string,
): Omit<TicketOption, "id" | "eventId" | "eventName"> {
  const eventDate = toDateString(ticket.relevancyDate?.start ?? metadata.startDate, fallbackDate);
  const weekdayLabel = WEEKDAY_LABELS[new Date(eventDate).getDay()];
  const code = slugify(ticket.name).slice(0, 50) || "standard";

  return {
    eventDate,
    weekdayLabel,
    divisionCode: code,
    divisionName: ticket.name,
    categoryCode: "discovered",
    categoryName: "자동 탐색",
    displayLabel: `${eventDate} (${weekdayLabel}) / ${ticket.name}`,
    sourceSelector: {
      vivenuNameIncludes: [ticket.name.toLowerCase()],
    },
  };
}

export async function discoverEventFromUrl(rawUrl: string): Promise<DiscoveredEvent> {
  let ticketUrl: string;
  try {
    ticketUrl = new URL(rawUrl).toString();
  } catch {
    throw new Error("올바른 URL 형식이 아닙니다.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), getHyroxMonitorTimeoutMs());

  let html: string;
  try {
    const response = await fetch(ticketUrl, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`페이지 fetch 실패 (HTTP ${response.status})`);
    }

    html = await response.text();
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("페이지 로딩 시간 초과");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  const nextDataJson = extractNextDataJson(html);
  if (!nextDataJson) {
    throw new Error("티켓 정보를 찾을 수 없습니다. HYROX/vivenu 이벤트 URL인지 확인해 주세요.");
  }

  const metadata = extractVivenuEventMetadataFromNextData(nextDataJson);
  if (!metadata) {
    throw new Error("이벤트 메타데이터를 파싱할 수 없습니다.");
  }

  const vivenuTickets = extractVivenuTicketsFromNextData(nextDataJson);
  if (vivenuTickets.length === 0) {
    throw new Error("티켓 옵션을 찾지 못했습니다. URL을 다시 확인해 주세요.");
  }

  const origin = new URL(ticketUrl).origin;
  const fallbackDate = toDateString(metadata.startDate, new Date().toISOString().slice(0, 10));

  const ticketOptions = vivenuTickets.map((ticket) =>
    buildTicketOption(ticket, metadata, fallbackDate),
  );

  return {
    slug: slugify(metadata.name) || `event-${metadata.id.slice(0, 8)}`,
    name: metadata.name,
    location: metadata.location,
    eventUrl: origin,
    ticketUrl,
    startDate: metadata.startDate,
    endDate: metadata.endDate,
    ticketOptions,
  };
}
