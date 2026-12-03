import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { PwaRegistrar } from "@/components/PwaRegistrar";

export const metadata: Metadata = {
  title: "ULTRON — Personal Voice AI",
  description:
    "Futuristic personal voice AI assistant powered by Gemini, ElevenLabs, Google Workspace, Meeting Mode, and Morning Brief.",
  applicationName: "ULTRON",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ULTRON",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#ff3046",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="ultron-grid-bg min-h-screen bg-[#030407] font-sans text-slate-100 antialiased selection:bg-[#ff3046]/40 selection:text-white">
        <PwaRegistrar />
        <Navbar />
        <main className="mx-auto max-w-5xl px-4 pb-24 pt-4 sm:pt-6">
          {children}
        </main>
      </body>
    </html>
  );
}
