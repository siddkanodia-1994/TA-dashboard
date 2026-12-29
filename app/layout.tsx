import "./globals.css";
import "./ledger.css";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-ibm-plex-sans" });
const condensed = IBM_Plex_Sans_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-ibm-plex-condensed" });
export const metadata = { title: "TA Dashboard", description: "Technical analysis for NSE and BSE stocks", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${sans.variable} ${condensed.variable}`}><body>{children}</body></html>;
}
