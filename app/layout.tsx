import type { Metadata, Viewport } from "next";
import { I18nProvider } from "@/components/I18nProvider";
import { WEDDING_DATE } from "@/lib/event";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: "Bárbara & Felipe — Save the Date",
  description: `Uma data para guardar. ${WEDDING_DATE.longLabel}. Bárbara e Felipe.`,
  openGraph: {
    title: "Bárbara & Felipe · Save the Date",
    description: `${WEDDING_DATE.longLabel}. Reserve essa data.`,
    type: "website",
    url: "/",
    locale: "pt_BR",
    siteName: "Bárbara & Felipe",
    images: [{
      url: "/photos/share-casal-original-v4.jpg",
      width: 1200,
      height: 800,
      type: "image/jpeg",
      alt: "Bárbara e Felipe juntos no veleiro ao pôr do sol",
    }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Bárbara & Felipe · Save the Date",
    description: `${WEDDING_DATE.longLabel}. Reserve essa data.`,
    images: ["/photos/share-casal-original-v4.jpg"],
  },
};
export const viewport: Viewport = { themeColor: "#16343d", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://videos.pexels.com" />
        <link rel="dns-prefetch" href="https://videos.pexels.com" />
      </head>
      <body><I18nProvider>{children}</I18nProvider></body>
    </html>
  );
}
