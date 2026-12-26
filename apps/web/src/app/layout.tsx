import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { DataGate } from "@/components/ui/data-gate";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { TopNav } from "@/components/top-nav";
import { StoreProvider } from "@/lib/store";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Central Finance",
  description: "Le patrimoine de la famille, centralisé.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${inter.variable} h-full antialiased`}>
      <body className="relative min-h-full overflow-x-hidden">
        <AuroraBackground />
        <StoreProvider>
          <div className="relative mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-5 pb-12 pt-6 sm:px-8 lg:px-12">
            <TopNav />
            <DataGate>{children}</DataGate>
          </div>
          <AssistantPanel />
        </StoreProvider>
      </body>
    </html>
  );
}
