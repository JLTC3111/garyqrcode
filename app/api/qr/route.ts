import { logFailure } from "@/lib/log-failure";
import { currentQrRecord, publicQr } from "@/lib/qr-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const record = await currentQrRecord().catch((error) => { logFailure("Reading the QR code", error); return null; });
  return Response.json(publicQr(record), { headers: { "Cache-Control": "no-store" } });
}
