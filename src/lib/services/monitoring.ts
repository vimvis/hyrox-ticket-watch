import {
  createNotification,
  findUserById,
  getAllActiveWatchers,
  getEvents,
  updateWatcherStatus,
} from "@/lib/data-store";
import { scrapeHyroxTicketAvailability } from "@/lib/services/hyrox-scraper";
import { queueTicketAvailableEmail } from "@/lib/services/email";
import { sendKakaoAlimtalk } from "@/lib/services/kakao";
import type { AppUser, EventSummary, TicketStatus, WatcherWithOption } from "@/lib/types";

const NOTIFY_COOLDOWN_MS = 4 * 60 * 60 * 1000;

function shouldSendNotification(watcher: WatcherWithOption, effectiveStatus: TicketStatus) {
  if (effectiveStatus !== "available") return false;
  if (watcher.lastKnownStatus === "available") return false;
  if (!watcher.lastNotifiedAt) return true;
  return Date.now() - new Date(watcher.lastNotifiedAt).getTime() > NOTIFY_COOLDOWN_MS;
}

export async function runMonitorJob() {
  const [watcherResult, eventResult] = await Promise.all([
    getAllActiveWatchers(),
    getEvents(),
  ]);

  const watchers: WatcherWithOption[] = watcherResult.items;
  const eventMap = new Map<string, EventSummary>(
    eventResult.items.map((e: EventSummary) => [e.id, e]),
  );

  const watchersByEvent = new Map<string, WatcherWithOption[]>();
  for (const watcher of watchers) {
    const eventId = watcher.ticketOption.eventId;
    const list = watchersByEvent.get(eventId) ?? [];
    list.push(watcher);
    watchersByEvent.set(eventId, list);
  }

  const executedAt = new Date().toISOString();
  const observationMap = new Map<string, { status: TicketStatus }>();
  let scrapeMode: "fetch" | "playwright" | "mock" = "mock";
  let scrapeUrl = "";

  for (const [eventId, eventWatchers] of watchersByEvent) {
    const event = eventMap.get(eventId);
    const ticketUrl =
      event?.ticketUrl ??
      eventWatchers[0]?.ticketOption.sourceSelector?.url ??
      "";

    if (!ticketUrl) continue;

    const options = eventWatchers.map((w) => w.ticketOption);

    const scrapeResult = await scrapeHyroxTicketAvailability(ticketUrl, options).catch(() => ({
      mode: "mock" as const,
      pageUrl: ticketUrl,
      observations: options.map((o) => ({
        ticketOptionId: o.id,
        status: "unknown" as const,
        method: "mock" as const,
        signal: "scrape-error",
      })),
    }));

    for (const obs of scrapeResult.observations) {
      observationMap.set(obs.ticketOptionId, { status: obs.status });
    }
    scrapeMode = scrapeResult.mode;
    scrapeUrl = scrapeResult.pageUrl;
  }

  const evaluated = watchers.map((watcher: WatcherWithOption) => {
    const obs = observationMap.get(watcher.ticketOptionId);
    const effectiveStatus: TicketStatus =
      obs && obs.status !== "unknown" ? obs.status : watcher.lastKnownStatus;
    return { watcher, effectiveStatus, notify: shouldSendNotification(watcher, effectiveStatus) };
  });

  await Promise.all(
    evaluated.map(({ watcher, effectiveStatus }: { watcher: WatcherWithOption; effectiveStatus: TicketStatus }) =>
      updateWatcherStatus({
        watcherId: watcher.id,
        status: effectiveStatus,
        checkedAt: executedAt,
      }),
    ),
  );

  const primaryEvent: EventSummary | undefined = eventResult.items[0];

  const notifications = await Promise.all(
    evaluated
      .filter((item: { notify: boolean }) => item.notify)
      .map(async ({ watcher }: { watcher: WatcherWithOption }) => {
        const user = await findUserById(watcher.userId);
        const purchaseUrl =
          watcher.ticketOption.sourceSelector?.url ?? primaryEvent?.ticketUrl ?? "";

        if (!user) {
          await createNotification({
            userId: watcher.userId,
            ticketWatcherId: watcher.id,
            recipient: "unknown-user",
            subject: `[HYROX 알림] ${watcher.ticketOption.displayLabel} 구매 가능`,
            payload: null,
            status: "failed",
            errorMessage: "user-not-found",
          });
          return { mode: "mock" as const, queued: false, provider: "mock-email" };
        }

        const notifyInput = {
          eventName: watcher.ticketOption.eventName,
          ticketLabel: watcher.ticketOption.displayLabel,
          detectedAt: executedAt,
          purchaseUrl,
        };

        const [emailResult, kakaoResult] = await Promise.all([
          queueTicketAvailableEmail({
            to: user.email,
            subject: `[HYROX 알림] ${watcher.ticketOption.displayLabel} 구매 가능`,
            ...notifyInput,
          }),
          (user as AppUser).phone
            ? sendKakaoAlimtalk({ to: (user as AppUser).phone!, ...notifyInput })
            : Promise.resolve(null),
        ]);

        await Promise.all([
          createNotification({
            userId: watcher.userId,
            ticketWatcherId: watcher.id,
            recipient: user.email,
            subject: `[HYROX 알림] ${watcher.ticketOption.displayLabel} 구매 가능`,
            payload: {
              ...notifyInput,
              channel: "email",
              provider: emailResult.provider,
            },
            status: emailResult.queued ? "queued" : "failed",
            sentAt: emailResult.queued ? executedAt : null,
            errorMessage: "errorMessage" in emailResult ? (emailResult.errorMessage ?? null) : null,
          }),
          kakaoResult
            ? createNotification({
                userId: watcher.userId,
                ticketWatcherId: watcher.id,
                recipient: (user as AppUser).phone ?? "unknown",
                subject: `[HYROX 알림 카카오] ${watcher.ticketOption.displayLabel} 구매 가능`,
                payload: {
                  ...notifyInput,
                  channel: "kakao",
                  provider: kakaoResult.provider,
                },
                status: kakaoResult.queued ? "queued" : "failed",
                sentAt: kakaoResult.queued ? executedAt : null,
                errorMessage: "errorMessage" in kakaoResult ? (kakaoResult.errorMessage ?? null) : null,
              })
            : Promise.resolve(null),
        ]);

        if (emailResult.queued || kakaoResult?.queued) {
          await updateWatcherStatus({
            watcherId: watcher.id,
            status: "available",
            checkedAt: executedAt,
            notifiedAt: executedAt,
          });
        }

        return emailResult;
      }),
  );

  const availableCount = evaluated.filter((i: { effectiveStatus: TicketStatus }) => i.effectiveStatus === "available").length;
  const soldOutCount = evaluated.filter((i: { effectiveStatus: TicketStatus }) => i.effectiveStatus === "sold_out").length;

  return {
    mode: watcherResult.mode,
    runId: crypto.randomUUID(),
    status: "success" as const,
    checkedOptionsCount: watchers.length,
    availableCount,
    soldOutCount,
    notificationsQueued: notifications.filter((n) => n.queued).length,
    notificationMode: notifications[0]?.mode ?? "mock",
    scrapeMode,
    scrapeUrl,
    executedAt,
  };
}
