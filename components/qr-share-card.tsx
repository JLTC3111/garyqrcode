"use client";
import { useEffect, useState } from "react";
import { ArrowDownToLine, QrCode } from "lucide-react";
import { translate, type Locale } from "@/lib/i18n";
import { DEFAULT_PUBLIC_QR, DEFAULT_QR_IMAGE, type PublicQr } from "@/lib/qr";

export default function QrShareCard({ locale, previewSrc }: { locale: Locale; previewSrc?: string }) {
  const t = (text: string) => translate(locale, text);
  const [qr, setQr] = useState<PublicQr>(DEFAULT_PUBLIC_QR);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const imageUrl = previewSrc || qr.imageUrl;
  const unavailable = failedImage === imageUrl;

  useEffect(() => {
    if (previewSrc) return;
    const controller = new AbortController();
    fetch("/api/qr", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const value = await response.json() as PublicQr;
      if (!controller.signal.aborted && typeof value?.imageUrl === "string" && value.imageUrl.startsWith("/")) setQr(value);
    }).catch(() => { /* Keep the bundled QR available. */ });
    return () => controller.abort();
  }, [previewSrc]);

  function handleImageError() {
    if (!previewSrc && imageUrl !== DEFAULT_QR_IMAGE) setQr(DEFAULT_PUBLIC_QR);
    else setFailedImage(imageUrl);
  }

  return <section className="qr-share-card" aria-labelledby="qr-share-title">
    <div className="qr-share-copy"><span className="qr-share-eyebrow"><QrCode size={15} />{t("KEEP THE CONNECTION")}</span><h2 id="qr-share-title">{t("Your next step, on your phone.")}</h2><p>{t("Scan the Gary QR code to open the customer page, or download it to share.")}</p>{!unavailable && <a className="qr-download" href={imageUrl} download={`gary-customer-connect-qr.${qr.mode === "upload" ? "png" : "svg"}`}><ArrowDownToLine size={15} />{t("Download QR code")}</a>}</div>
    <div className="public-qr-image">{unavailable ? <p role="status">{t("The QR code is temporarily unavailable.")}</p> : <img key={imageUrl} src={imageUrl} width={134} height={152} alt={t("Gary QR code for the customer page")} onError={handleImageError} />}</div>
  </section>;
}
