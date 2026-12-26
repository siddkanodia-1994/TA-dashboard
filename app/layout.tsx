import "./globals.css";
export const metadata = { title: "TA Dashboard", description: "Technical analysis for NSE and BSE stocks", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
