import { currentQrRecord, publicQr } from "@/lib/qr-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const record = await currentQrRecord().catch(() => null);
  return Response.json(publicQr(record), { headers: { "Cache-Control": "no-store" } });
}
