import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { siteQrCodes } from "@/db/schema";
import { DEFAULT_PUBLIC_QR, QR_ID, type PublicQr } from "./qr";

export async function currentQrRecord(): Promise<typeof siteQrCodes.$inferSelect | null> {
  const [record] = await getDb().select().from(siteQrCodes).where(eq(siteQrCodes.id, QR_ID)).limit(1);
  return record ?? null;
}
export function publicQr(record: Awaited<ReturnType<typeof currentQrRecord>>): PublicQr {
  return record ? { destination: record.destination, imageUrl: `/api/qr/image?v=${encodeURIComponent(record.version)}`, version: record.version, mode: record.mode, updatedAt: record.updatedAt.toISOString() } : DEFAULT_PUBLIC_QR;
}
