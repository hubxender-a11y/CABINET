import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./material-support.css";
import { AppShell } from "@/components/app-shell";
import { WorkspaceStoreProvider } from "@/components/workspace-store";
import { AuthGate } from "@/components/auth-gate";
import { CompanyProfileProvider } from "@/components/company-profile";
import { NotificationProvider } from "@/components/notification-provider";

const geistSans = localFont({
  src: "../../public/fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
  display: "swap",
  declarations: [{ prop: "font-family", value: "Geist" }],
});

const geistMono = localFont({
  src: "../../public/fonts/geist-mono-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
  display: "swap",
  declarations: [{ prop: "font-family", value: "Geist Mono" }],
});

export const metadata: Metadata = {
  title: "Facture Client | Gestion professionnelle",
  description:
    "Plateforme de facturation et de gestion client pour les entreprises.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="fr"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <NotificationProvider>
          <AuthGate>
            <WorkspaceStoreProvider>
              <CompanyProfileProvider>
                <AppShell>{children}</AppShell>
              </CompanyProfileProvider>
            </WorkspaceStoreProvider>
          </AuthGate>
        </NotificationProvider>
      </body>
    </html>
  );
}
