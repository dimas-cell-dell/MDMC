/**
 * N21-4 — pengirim kotak keluar. Mode `DRY_RUN` (bawaan): TIDAK memanggil adapter apa pun dan tidak menyentuh jaringan;
 * baris tetap `DIANTRIKAN` dan terlihat di UI. Mode `LIVE`: hanya baris jatuh tempo yang dikirim, persetujuan diperiksa
 * ulang sesaat sebelum kirim, kegagalan dicoba ulang sampai `MAX_DELIVERY_ATTEMPTS` lalu `GAGAL`.
 */
import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { notificationOutbox, type NotificationOutboxRow } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { hasActiveConsent } from "@/lib/privacy/consent";
import { buildAdaptersFromConfig } from "./adapters";
import type { NotifyConfig } from "./config";
import { getEndpoint, removeEndpoint } from "./endpoints";
import { MAX_DELIVERY_ATTEMPTS, type AdapterSet, type NotifyChannel, type OutboundMessage } from "./types";

export interface DispatchOptions {
  now: Date;
  config: NotifyConfig;
  /** Bila kosong: adapter nyata dari kredensial env (`buildAdaptersFromConfig`). Tes selalu menyuntikkan tiruan. */
  adapters?: AdapterSet;
  limit?: number;
}

export interface DispatchReport {
  mode: "DRY_RUN" | "LIVE";
  sent: number;
  failed: number;
  retrying: number;
  held: number;
  skippedUnconfigured: number;
  /** Baris `DIANTRIKAN` yang sudah jatuh tempo dan masih menunggu setelah siklus. */
  pending: number;
}

function parseMessage(row: NotificationOutboxRow): OutboundMessage {
  try {
    const parsed = JSON.parse(row.payloadJson) as Partial<OutboundMessage>;
    return { title: String(parsed.title ?? ""), body: String(parsed.body ?? ""), url: String(parsed.url ?? "/field") };
  } catch {
    return { title: "", body: "", url: "/field" };
  }
}

async function dueFilter(now: Date) {
  const nowIso = now.toISOString();
  return and(eq(notificationOutbox.status, "DIANTRIKAN"), or(isNull(notificationOutbox.notBefore), lte(notificationOutbox.notBefore, nowIso)));
}

async function countDue(db: MdisDb, now: Date): Promise<number> {
  const rows = await db.select({ n: sql<number>`count(*)` }).from(notificationOutbox).where(await dueFilter(now));
  return Number(rows[0]?.n ?? 0);
}

async function markRow(
  db: MdisDb,
  id: string,
  patch: Partial<Pick<NotificationOutboxRow, "status" | "attempts" | "lastError" | "sentAt">>,
  now: Date
): Promise<void> {
  await db
    .update(notificationOutbox)
    .set({ ...patch, updatedAt: now.toISOString() })
    .where(eq(notificationOutbox.id, id));
}

export async function dispatchOutbox(db: MdisDb, options: DispatchOptions): Promise<DispatchReport> {
  const { now, config } = options;
  const report: DispatchReport = { mode: config.mode, sent: 0, failed: 0, retrying: 0, held: 0, skippedUnconfigured: 0, pending: 0 };

  if (config.mode !== "LIVE") {
    report.pending = await countDue(db, now);
    return report;
  }

  const adapters = options.adapters ?? buildAdaptersFromConfig(config);
  const due = await db
    .select()
    .from(notificationOutbox)
    .where(await dueFilter(now))
    .orderBy(asc(notificationOutbox.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 100, 1), 500));

  for (const row of due) {
    const channel = row.channel as NotifyChannel;
    const adapter = adapters[channel];
    if (!config.channelsConfigured[channel] || !adapter) {
      report.skippedUnconfigured += 1;
      continue;
    }
    if (!(await hasActiveConsent(db, row.recipientId, "notifikasi_relawan", channel))) {
      await markRow(db, row.id, { status: "DITAHAN_BELUM_SETUJU" }, now);
      report.held += 1;
      continue;
    }
    const endpoint = await getEndpoint(db, row.recipientId, channel);
    if (!endpoint) {
      await markRow(db, row.id, { status: "GAGAL", lastError: "Titik akhir penerima tidak ditemukan." }, now);
      report.failed += 1;
      continue;
    }

    const attempts = row.attempts + 1;
    let result: Awaited<ReturnType<typeof adapter.send>>;
    try {
      result = await adapter.send(parseMessage(row), endpoint.address);
    } catch (error) {
      result = { ok: false, error: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
    }

    if (result.ok) {
      await markRow(db, row.id, { status: "TERKIRIM", attempts, lastError: null, sentAt: now.toISOString() }, now);
      report.sent += 1;
    } else if (result.permanent || attempts >= MAX_DELIVERY_ATTEMPTS) {
      await markRow(db, row.id, { status: "GAGAL", attempts, lastError: result.error }, now);
      if (result.permanent && channel === "web_push") await removeEndpoint(db, row.recipientId, channel);
      report.failed += 1;
    } else {
      await markRow(db, row.id, { attempts, lastError: result.error }, now);
      report.retrying += 1;
    }
  }

  report.pending = await countDue(db, now);
  if (report.sent + report.failed + report.retrying + report.held > 0) {
    await appendOpsAudit(db, {
      at: now.toISOString(),
      actorRole: "sistem_notifikasi",
      action: "notification.dispatch_run",
      entityType: "notification_dispatch",
      entityId: `siklus:${now.toISOString()}`,
      detail: { sent: report.sent, failed: report.failed, retrying: report.retrying, held: report.held },
    });
  }
  return report;
}
