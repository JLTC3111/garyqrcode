"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, LayoutGrid } from "lucide-react";
import { translate } from "@/lib/i18n";
import { connectGaryApps, type GaryRuntimeProps } from "@/shared/gary-apps/client.js";

/**
 * The menu comes from Gary Home, so a change there appears here without a new release of this site.
 * One link stands in while the menu loads, or when Gary Home can't be reached.
 */
export function CustomerServiceAppsMenu({ language, className = "" }: Pick<GaryRuntimeProps, "language" | "className">) {
  const link = useRef<HTMLAnchorElement>(null), target = useRef<HTMLDivElement>(null);
  const connection = useRef<ReturnType<typeof connectGaryApps> | null>(null);
  const initial = useRef({ kind: "menu" as const, language, className });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!target.current) return;
    // Customer Connect is a separate site: all three services use external links.
    connection.current = connectGaryApps(target.current, initial.current, {
      manifestUrl: "https://www.garyhome.vn/shared/gary-apps/v1/manifest.json",
      onReady: () => setReady(true),
      // Someone using a keyboard should not lose the link while it is selected.
      isBusy: () => !!link.current && document.activeElement === link.current,
    });
    return () => { connection.current?.unmount(); connection.current = null; };
  }, []);
  useEffect(() => { connection.current?.update({ language, className }); }, [language, className]);
  const label = translate(language, "Other Services");
  return <>
    {!ready && <a ref={link} className="gary-apps-link" href="https://garyhome.vn/services#gary-services" target="_blank" rel="noopener noreferrer" aria-label={`${label} (${translate(language, "opens in a new tab")})`}>
      <LayoutGrid size={17} aria-hidden="true"/><span>{label}</span><ArrowUpRight size={12} aria-hidden="true"/>
    </a>}
    <div ref={target} style={{ display: "contents" }} data-gary-apps-remote="customer-connect"/>
  </>;
}
