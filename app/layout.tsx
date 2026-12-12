import type { Metadata, Viewport } from "next";
import { BottomNav } from "@/components/bottom-nav";
import { ServiceWorkerRegistrar } from "@/components/service-worker-registrar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Min-Max Tracker",
  description: "Training and nutrition tracker for The Min-Max Program",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Min-Max" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover", // so env(safe-area-inset-*) actually reports non-zero on notched phones
  themeColor: "#0a0a0a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="dark h-full antialiased"
    >
      {/* Added to the home screen, the black-translucent status bar draws the page underneath the
          clock and Dynamic Island, so the top inset has to be padded explicitly. */}
      <body
        className="flex min-h-full flex-col"
        style={{ touchAction: "manipulation", paddingTop: "env(safe-area-inset-top)" }}
      >
        <main className="mx-auto w-full max-w-md flex-1 pb-(--nav-h)">{children}</main>
        <BottomNav />
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
