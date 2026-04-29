import { Prisma } from "@prisma/client";

import type { EventSummary, TicketOption, TicketStatus, WatcherWithOption } from "@/lib/types";
import { hasDatabaseUrl } from "@/lib/env";
import {
  addWatcher as addMockWatcher,
  createEventWithOptions as createMockEventWithOptions,
  createNotification as createMockNotification,
  createUser as createMockUser,
  findUserByEmail as findMockUserByEmail,
  findUserById as findMockUserById,
  getAllActiveWatchers as getAllMockActiveWatchers,
  getEvents as getMockEvents,
  getStoredPasswordHash as getMockStoredPasswordHash,
  getWatchers as getMockWatchers,
  removeWatcher as removeMockWatcher,
  updateWatcherStatus as updateMockWatcherStatus,
} from "@/lib/mock-store";
import { getPrismaClient } from "@/lib/prisma";

type CreateUserInput = {
  email: string;
  name?: string;
  phone?: string;
  passwordHash: string;
};

type CreateWatcherInput = {
  userId: string;
  ticketOptionId: string;
};

type UpdateWatcherStatusInput = {
  watcherId: string;
  status: TicketStatus;
  checkedAt: string;
  notifiedAt?: string | null;
};

type CreateNotificationInput = {
  userId: string;
  ticketWatcherId: string;
  recipient: string;
  subject: string;
  payload: Prisma.InputJsonValue | null;
  status: "queued" | "sent" | "failed";
  sentAt?: string | null;
  errorMessage?: string | null;
};

function toIsoDate(value: Date) {
  return value.toISOString().slice(0, 10);
}

type EventRecord = Prisma.EventGetPayload<{
  include: {
    ticketOptions: true;
  };
}>;

type WatcherRecord = Prisma.TicketWatcherGetPayload<{
  include: {
    ticketOption: {
      include: {
        event: true;
      };
    };
  };
}>;

function mapEventRecord(event: EventRecord): EventSummary {
  return {
    id: event.id,
    slug: event.slug,
    name: event.name,
    location: event.location ?? "",
    eventUrl: event.eventUrl,
    ticketUrl: event.ticketUrl,
    ticketOptions: event.ticketOptions.map((option) => ({
      id: option.id,
      eventId: event.id,
      eventName: event.name,
      eventDate: toIsoDate(option.eventDate),
      weekdayLabel: option.weekdayLabel,
      divisionCode: option.divisionCode,
      divisionName: option.divisionName,
      categoryCode: option.categoryCode,
      categoryName: option.categoryName,
      displayLabel: option.displayLabel,
      sourceSelector:
        option.sourceSelector && typeof option.sourceSelector === "object"
          ? (option.sourceSelector as TicketOption["sourceSelector"])
          : null,
    })),
  };
}

function mapWatcherRecord(watcher: WatcherRecord): WatcherWithOption {
  return {
    id: watcher.id,
    userId: watcher.userId,
    ticketOptionId: watcher.ticketOptionId,
    lastKnownStatus: watcher.lastKnownStatus as TicketStatus,
    lastCheckedAt: watcher.lastCheckedAt?.toISOString() ?? null,
    lastNotifiedAt: watcher.lastNotifiedAt?.toISOString() ?? null,
    ticketOption: {
      id: watcher.ticketOption.id,
      eventId: watcher.ticketOption.eventId,
      eventName: watcher.ticketOption.event.name,
      eventDate: toIsoDate(watcher.ticketOption.eventDate),
      weekdayLabel: watcher.ticketOption.weekdayLabel,
      divisionCode: watcher.ticketOption.divisionCode,
      divisionName: watcher.ticketOption.divisionName,
      categoryCode: watcher.ticketOption.categoryCode,
      categoryName: watcher.ticketOption.categoryName,
      displayLabel: watcher.ticketOption.displayLabel,
      sourceSelector:
        watcher.ticketOption.sourceSelector && typeof watcher.ticketOption.sourceSelector === "object"
          ? (watcher.ticketOption.sourceSelector as TicketOption["sourceSelector"])
          : null,
    },
  };
}

export async function getEvents() {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      items: getMockEvents(),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      items: getMockEvents(),
    };
  }

  const records = await prisma.event.findMany({
    where: { isActive: true },
    include: {
      ticketOptions: {
        where: { isActive: true },
        orderBy: [{ eventDate: "asc" }, { divisionName: "asc" }, { categoryName: "asc" }],
      },
    },
    orderBy: { startDate: "asc" },
  });

  return {
    mode: "database" as const,
    items: records.map(mapEventRecord),
  };
}

export async function getAllActiveWatchers() {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      items: getAllMockActiveWatchers(),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      items: getAllMockActiveWatchers(),
    };
  }

  const records = await prisma.ticketWatcher.findMany({
    where: { isActive: true },
    include: {
      ticketOption: {
        include: { event: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    mode: "database" as const,
    items: records.map(mapWatcherRecord),
  };
}

export async function getWatchers(userId: string) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      items: getMockWatchers(userId),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      items: getMockWatchers(userId),
    };
  }

  const records = await prisma.ticketWatcher.findMany({
    where: {
      userId,
      isActive: true,
    },
    include: {
      ticketOption: {
        include: {
          event: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    mode: "database" as const,
    items: records.map(mapWatcherRecord),
  };
}

export async function addWatcher(input: CreateWatcherInput) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      item: addMockWatcher(input),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      item: addMockWatcher(input),
    };
  }

  const watcher = await prisma.ticketWatcher.upsert({
    where: {
      userId_ticketOptionId: {
        userId: input.userId,
        ticketOptionId: input.ticketOptionId,
      },
    },
    update: {
      isActive: true,
    },
    create: {
      userId: input.userId,
      ticketOptionId: input.ticketOptionId,
    },
  });

  return {
    mode: "database" as const,
    item: {
      id: watcher.id,
      userId: watcher.userId,
      ticketOptionId: watcher.ticketOptionId,
      lastKnownStatus: watcher.lastKnownStatus as TicketStatus,
      lastCheckedAt: watcher.lastCheckedAt?.toISOString() ?? null,
      lastNotifiedAt: watcher.lastNotifiedAt?.toISOString() ?? null,
    },
  };
}

export async function createUser(input: CreateUserInput) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      user: createMockUser(input),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      user: createMockUser(input),
    };
  }

  const user = await prisma.user.create({
    data: {
      email: input.email,
      name: input.name,
      phone: input.phone,
      passwordHash: input.passwordHash,
    },
  });

  return {
    mode: "database" as const,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: (user as { phone?: string | null }).phone ?? null,
      createdAt: user.createdAt.toISOString(),
    },
  };
}

export async function findUserByEmail(email: string) {
  if (!hasDatabaseUrl()) {
    return findMockUserByEmail(email);
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return findMockUserByEmail(email);
  }

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: (user as { phone?: string | null }).phone ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function findUserById(userId: string) {
  if (!hasDatabaseUrl()) {
    return findMockUserById(userId);
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return findMockUserById(userId);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: (user as { phone?: string | null }).phone ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function getStoredPasswordHash(email: string) {
  if (!hasDatabaseUrl()) {
    return getMockStoredPasswordHash(email);
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return getMockStoredPasswordHash(email);
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { passwordHash: true },
  });

  return user?.passwordHash ?? null;
}

export async function updateWatcherStatus(input: UpdateWatcherStatusInput) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      item: updateMockWatcherStatus(input),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      item: updateMockWatcherStatus(input),
    };
  }

  const watcher = await prisma.ticketWatcher.update({
    where: { id: input.watcherId },
    data: {
      lastKnownStatus: input.status,
      lastCheckedAt: new Date(input.checkedAt),
      ...(typeof input.notifiedAt !== "undefined"
        ? {
            lastNotifiedAt: input.notifiedAt ? new Date(input.notifiedAt) : null,
          }
        : {}),
    },
  });

  return {
    mode: "database" as const,
    item: {
      id: watcher.id,
      userId: watcher.userId,
      ticketOptionId: watcher.ticketOptionId,
      lastKnownStatus: watcher.lastKnownStatus as TicketStatus,
      lastCheckedAt: watcher.lastCheckedAt?.toISOString() ?? null,
      lastNotifiedAt: watcher.lastNotifiedAt?.toISOString() ?? null,
    },
  };
}

export async function createNotification(input: CreateNotificationInput) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      item: createMockNotification(input),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      item: createMockNotification(input),
    };
  }

  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      ticketWatcherId: input.ticketWatcherId,
      recipient: input.recipient,
      subject: input.subject,
      payload: input.payload ?? Prisma.JsonNull,
      status: input.status,
      sentAt: input.sentAt ? new Date(input.sentAt) : null,
      errorMessage: input.errorMessage ?? null,
    },
  });

  return {
    mode: "database" as const,
    item: {
      id: notification.id,
      status: notification.status,
      sentAt: notification.sentAt?.toISOString() ?? null,
    },
  };
}

type CreateEventWithOptionsInput = {
  slug: string;
  name: string;
  location: string | null;
  eventUrl: string;
  ticketUrl: string;
  startDate: string | null;
  endDate: string | null;
  ticketOptions: Omit<TicketOption, "id" | "eventId" | "eventName">[];
};

export async function createEventWithOptions(input: CreateEventWithOptionsInput) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      item: createMockEventWithOptions(input),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      item: createMockEventWithOptions(input),
    };
  }

  const event = await prisma.event.upsert({
    where: { slug: input.slug },
    update: {},
    create: {
      slug: input.slug,
      name: input.name,
      location: input.location,
      eventUrl: input.eventUrl,
      ticketUrl: input.ticketUrl,
      startDate: input.startDate ? new Date(input.startDate) : null,
      endDate: input.endDate ? new Date(input.endDate) : null,
      ticketOptions: {
        createMany: {
          data: input.ticketOptions.map((opt) => ({
            eventDate: new Date(opt.eventDate),
            weekdayLabel: opt.weekdayLabel,
            divisionCode: opt.divisionCode,
            divisionName: opt.divisionName,
            categoryCode: opt.categoryCode,
            categoryName: opt.categoryName,
            displayLabel: opt.displayLabel,
            sourceSelector: opt.sourceSelector ?? undefined,
          })),
          skipDuplicates: true,
        },
      },
    },
    include: { ticketOptions: { where: { isActive: true } } },
  });

  return {
    mode: "database" as const,
    item: mapEventRecord(event),
  };
}

export async function removeWatcher(watcherId: string, userId: string) {
  if (!hasDatabaseUrl()) {
    return {
      mode: "mock" as const,
      ok: removeMockWatcher(watcherId, userId),
    };
  }

  const prisma = getPrismaClient();

  if (!prisma) {
    return {
      mode: "mock" as const,
      ok: removeMockWatcher(watcherId, userId),
    };
  }

  const updated = await prisma.ticketWatcher.updateMany({
    where: { id: watcherId, userId },
    data: { isActive: false },
  });

  return {
    mode: "database" as const,
    ok: updated.count > 0,
  };
}
