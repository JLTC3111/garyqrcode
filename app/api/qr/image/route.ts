import { logFailure } from "@/lib/log-failure";
import { getQrStorage, qrAssetKey, qrImageTypes } from "@/lib/qr-storage";
import { currentQrRecord } from "@/lib/qr-store";
import { DEFAULT_QR_IMAGE } from "@/lib/qr";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const qrVersion = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function defaultImage() {
  return new Response(null, { status: 302, headers: { Location: DEFAULT_QR_IMAGE, "Cache-Control": "no-store" } });
}

function unavailable() {
  return new Response("QR unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
}

function notFound() {
  return new Response("QR version not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

function imageHeaders(version: string, mimeType: string) {
  return {
    "Content-Type": mimeType,
    "Cache-Control": "public, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    ETag: `"${version}"`,
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  };
}

export async function GET(request: Request) {
  const version = new URL(request.url).searchParams.get("v");
  let current;
  try {
    current = await currentQrRecord();
  } catch (error) {
    logFailure("Reading the QR code", error);
    return version === null ? defaultImage() : unavailable();
  }

  try {
    const cachedVersion = request.headers.get("if-none-match");
    if (current && (version === null || version === current.version)) {
      const headers = imageHeaders(current.version, current.mimeType);
      if (cachedVersion === headers.ETag) return new Response(null, { status: 304, headers });
      const file = await getQrStorage().get(current.assetKey);
      return file ? new Response(file, { headers }) : unavailable();
    }

    if (version === null) return defaultImage();
    if (!qrVersion.test(version)) return notFound();

    // Previous releases used the UUID alone in links. Resolve either immutable image format.
    const storage = getQrStorage();
    for (const format of ["svg", "png"] as const) {
      const file = await storage.get(qrAssetKey(version, format));
      if (!file) continue;
      const headers = imageHeaders(version, qrImageTypes[format]);
      if (cachedVersion === headers.ETag) return new Response(null, { status: 304, headers });
      return new Response(file, { headers });
    }
    return notFound();
  } catch (error) {
    logFailure("Reading the QR image", error);
    return unavailable();
  }
}
