import type { Metadata } from "next";
import StaffQrManager from "@/components/staff-qr-manager";

export const metadata: Metadata = { title: "QR code manager · Gary", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default function StaffPage() { return <StaffQrManager />; }
