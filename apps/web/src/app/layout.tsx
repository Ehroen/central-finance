import type { Metadata } from "next";
import { Inter, Libre_Caslon_Text } from "next/font/google";
import "./globals.css";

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
        {children}
      </body>
    </html>
  );
}
