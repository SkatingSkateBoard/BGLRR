import type { Metadata, Viewport } from "next";
import "./globals.css";
import { cn } from "@/utils/cn";
import ServiceWorkerUpdater from "@/components/Service-Worker/serviceWorkerUpdater";
import { inter, atkinson, jetbrainsMono } from "./fonts";

export const metadata: Metadata = {
  title: "BGLRR Frontend",
  description: "Frontend for BGLRR",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BGLRR Frontend",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#000000" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={cn(
        "h-full",
        "antialiased",
        inter.variable,
        atkinson.variable,
        jetbrainsMono.variable
      )}
    >
      <body className="min-h-full flex flex-col">
        <ServiceWorkerUpdater />
        {children}
      </body>
    </html>
  );
}