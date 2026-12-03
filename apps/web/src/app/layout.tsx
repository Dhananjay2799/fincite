import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
const title = "FinCite — Financial clarity, with sources";
const description = "Explore consumer finance questions with source-linked answers and clear evidence limits. Search official CFPB guidance and read the exact source wording.";
// Shared-link images need absolute URLs. Vercel provides the production domain.
const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const metadata: Metadata = {
  metadataBase: new URL(productionHost ? `https://${productionHost}` : "http://localhost:3000"),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "FinCite", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
