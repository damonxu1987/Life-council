import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Life Council", description: "Your own council of AI advisor bots." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#c9643f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&family=Inter:wght@400;500;600&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
