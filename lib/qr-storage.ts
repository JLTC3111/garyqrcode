import "server-only";
import { createClient, StorageApiError } from "@supabase/supabase-js";

export const QR_BUCKET = "customer-connect-qr";
export const qrImageTypes = { svg: "image/svg+xml", png: "image/png" } as const;

export function qrAssetKey(version: string, format: keyof typeof qrImageTypes) {
  return `qr/${version}.${format}`;
}

/** Private bucket access is confined to server routes, after staff authorization for writes. */
export function getQrStorage() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw Object.assign(new Error("Supabase QR storage is not configured."), { code: "QR_STORAGE_SETTINGS_MISSING" });
  const storage = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
  }).storage.from(QR_BUCKET);

  return {
    async put(key: string, bytes: Uint8Array, mimeType: string) {
      const { error } = await storage.upload(key, bytes, { contentType: mimeType, upsert: false });
      if (error) throw error;
    },
    async get(key: string) {
      const { data, error } = await storage.download(key);
      if (error instanceof StorageApiError && (error.code === "NoSuchKey" ||
        (!error.code && String(error.statusCode) === "404" && error.message === "Object not found"))) return null;
      if (error) throw error;
      return data;
    },
    async delete(key: string) {
      const { error } = await storage.remove([key]);
      if (error) throw error;
    },
  };
}
