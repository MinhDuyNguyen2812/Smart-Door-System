import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Smart Door Guard", template: "%s · Smart Door Guard" },
  description: "Arm, monitor and review your door from anywhere. Live door, motion and light status from your ESP32 guard.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#11151a" },
    { media: "(prefers-color-scheme: light)", color: "#e9e6de" },
  ],
  width: "device-width",
  initialScale: 1,
};

// Runs before first paint so the correct theme is applied without a flash.
const themeScript = `(function(){try{var t=localStorage.getItem("sdg:theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
