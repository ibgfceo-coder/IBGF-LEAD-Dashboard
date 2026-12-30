import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { manrope, outfit } from "@/app/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "IBGF Lead Dashboard",
  description:
    "Internal read-only enquiry viewer and reporting dashboard for the International Beach Games Federation (IBGF).",
  icons: {
    icon: "/images/ibgf-logo.webp",
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#092f3a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className={`${manrope.variable} ${outfit.variable}`}>
      <body>
        <a className="skip-link" href="#dashboard-main">
          Skip to dashboard content
        </a>
        {children}
      </body>
    </html>
  );
}
