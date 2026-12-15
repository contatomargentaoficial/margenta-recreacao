import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { PWAProvider } from "@/components/PWAProvider";
import { Toaster } from "sonner";
import { AvisoArmazenamento } from "@/components/AvisoArmazenamento";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Margenta Recreação",
  description: "Sistema de gestão e escalação instantânea de recreadores para eventos",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Margenta Recreação",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4f46e5",
  viewportFit: "cover", // sem isso o iPhone ignora as safe areas (env(safe-area-inset-*))
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${inter.variable} h-full antialiased`}>
      <head>
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
      </head>
      <body className="min-h-full flex flex-col bg-gray-50 font-sans text-gray-900">
        <PWAProvider>{children}</PWAProvider>
        <Toaster position="top-right" />
        <AvisoArmazenamento />
      </body>
    </html>
  );
}
