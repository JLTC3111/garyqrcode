"use client";
import { useEffect, useState } from "react";
import { ArrowDownToLine, QrCode } from "lucide-react";
import { translate, type Locale } from "@/lib/i18n";
import { DEFAULT_PUBLIC_QR, normalizeQrDestination, type PublicQr } from "@/lib/qr";

export default function QrShareCard({ locale, previewSrc }: { locale: Locale; previewSrc?: string }) {
  const t = (text: string) => translate(locale, text);
  const [qr, setQr] = useState<PublicQr | null>(null);
  const [loadedImage, setLoadedImage] = useState("");
  const [failedImage, setFailedImage] = useState("");
  const shown = previewSrc ? DEFAULT_PUBLIC_QR : qr;
  const imageUrl = previewSrc || shown?.imageUrl;
  const fallback = shown?.version === "default";
  const unavailable = failedImage === imageUrl;

  useEffect(() => {
    if (previewSrc) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    let active = true;
    fetch("/api/qr", { signal: controller.signal }).then(async (response) => {
      const value: PublicQr | null = response.ok ? await response.json() : null;
      if (!active) return;
      if (!value || typeof value.version !== "string" || !value.version || value.version === "default"
        || value.imageUrl !== `/api/qr/image?v=${encodeURIComponent(value.version)}`
        || !["generate", "upload"].includes(value.mode)) {
        setQr(DEFAULT_PUBLIC_QR);
        return;
      }
      setQr({ ...value, destination: normalizeQrDestination(value.destination) });
    }).catch(() => { if (active) setQr(DEFAULT_PUBLIC_QR); })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [previewSrc]);

  return <section className="qr-share-card" aria-labelledby="qr-share-title">
    <div className="qr-share-copy">
      <span className="qr-share-eyebrow"><QrCode size={15} />{t("KEEP THE CONNECTION")}</span>
      <h2 id="qr-share-title">{t(fallback ? "Default QR code" : "Share QR code")}</h2>
      {!shown ? <p role="status">{t("Loading QR code…")}</p> : unavailable ?
        <p role="status">{t("The QR code is temporarily unavailable.")}</p> :
        <p>{t("Scan to open")} <bdi dir="ltr">{shown.destination}</bdi></p>}
      {shown && imageUrl && loadedImage === imageUrl && !unavailable &&
        <a className="qr-download" href={imageUrl} download={`gary-customer-connect-qr.${shown.mode === "upload" ? "png" : "svg"}`}>
          <ArrowDownToLine size={15} />{t(fallback ? "Download default QR code" : "Download QR code")}
        </a>}
    </div>
    {shown && imageUrl && !unavailable && <div className="public-qr-image">
      <img key={imageUrl} src={imageUrl} width={134} height={152}
        alt={translate(locale, "QR code for {destination}", { destination: shown.destination })}
        onLoad={() => setLoadedImage(imageUrl)}
        onError={() => { if (fallback) setFailedImage(imageUrl); else setQr(DEFAULT_PUBLIC_QR); }} />
    </div>}
  </section>;
}
