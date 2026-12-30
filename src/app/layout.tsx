import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ServiceWorker } from "@/components/service-worker";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const instrument = localFont({ src: "./fonts/instrument-sans.woff2", weight: "400 700", variable: "--font-instrument", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Fitness Tracker", template: "%s | Fitness Tracker" },
  description: "Workouts and meals that adjust to what you log.",
  appleWebApp: { capable: true, title: "Fitness", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png", icon: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f3" },
    { media: "(prefers-color-scheme: dark)", color: "#131314" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={instrument.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
