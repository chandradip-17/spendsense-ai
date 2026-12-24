import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { Providers } from "@/components/shared/providers";
import { themeScript } from "@/components/shared/theme";
import "./globals.css";

const geist = localFont({ src: "./fonts/Geist.woff2", variable: "--font-geist", weight: "100 900" });
const geistMono = localFont({ src: "./fonts/GeistMono.woff2", variable: "--font-geist-mono", weight: "100 900", preload: false });

export const metadata: Metadata = {
  title: { default: "SpendSense AI. Track less. Understand more. Spend smarter.", template: "%s · SpendSense AI" },
  description:
    "SpendSense AI turns everyday expenses into predictive financial intelligence, helping you spot spending leaks and plan before budget problems happen.",
  applicationName: "SpendSense AI",
  openGraph: { siteName: "SpendSense AI", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#080b16" },
    { media: "(prefers-color-scheme: light)", color: "#080b16" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
