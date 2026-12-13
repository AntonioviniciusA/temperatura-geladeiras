import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/toaster";
import "./globals.css";

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Controle de Geladeiras - Monitoramento de Temperatura",
  description:
    "Sistema de registro e monitoramento de temperatura de geladeiras",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/pwa-icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/pwa-apple-180.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "BPV Geladeiras", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#155b91" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="font-sans antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
