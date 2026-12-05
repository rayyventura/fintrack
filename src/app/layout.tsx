import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import { getI18n } from "@/i18n/server";
import { I18nProvider } from "@/i18n/client";
import { ServiceWorkerRegister } from "@/components/sw-register";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", weight: ["500"], display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return {
    title: { default: "fintrack", template: "%s · fintrack" },
    description: m.meta.description,
    robots: { index: false, follow: false },
    applicationName: "fintrack",
    authors: [{ name: "Rayane Ventura" }],
    creator: "Rayane Ventura",
    appleWebApp: { capable: true, title: "fintrack", statusBarStyle: "black-translucent" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f3f5" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { intl, m } = await getI18n();
  return (
    <html lang={intl} className={`${inter.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh antialiased">
        <I18nProvider messages={m.client}>{children}</I18nProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
