import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Resume Mock Interview",
  description: "A 20-minute voice interview about your resume, with a report on where to improve.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0e0f12" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>{children}</main>
      </body>
    </html>
  );
}
