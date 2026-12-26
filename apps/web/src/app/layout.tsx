import type { Metadata } from "next";
import { Inter, Libre_Caslon_Text } from "next/font/google";
import "./globals.css";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { DataGate } from "@/components/ui/data-gate";
import { SideNav } from "@/components/side-nav";
import { StoreProvider } from "@/lib/store";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Caractères à empattements pour les titres et les grands montants.
const caslon = Libre_Caslon_Text({
  variable: "--font-caslon",
  subsets: ["latin"],
  weight: ["400", "700"],
});

export const metadata: Metadata = {
  title: "Central Finance",
  description: "Le patrimoine de la famille, centralisé.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${inter.variable} ${caslon.variable} h-full antialiased`}>
      <body className="min-h-full overflow-x-hidden">
        <StoreProvider>
          <div className="flex min-h-screen flex-col lg:flex-row">
            <SideNav />
            <div className="min-w-0 flex-1">
              <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-7 px-5 pb-12 pt-7 sm:px-8 lg:px-12 lg:pt-10">
                <DataGate>{children}</DataGate>
              </div>
            </div>
          </div>
          <AssistantPanel />
        </StoreProvider>
      </body>
    </html>
  );
}
