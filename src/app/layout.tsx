import type { Metadata } from "next";
import { Urbanist, DM_Sans, DM_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

/**
 * Type system.
 *
 * Urbanist — display. Geometric, low-contrast, slightly condensed at weight;
 *   carries headlines and page titles with tight negative tracking.
 * DM Sans — interface. Holds up at 11–13px, which is where this product lives.
 * DM Mono — every quantity, reference and identifier. Tabular by construction,
 *   so columns of masses align optically without fighting the font.
 */
const display = Urbanist({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const sans = DM_Sans({
  variable: "--font-sans-ui",
  subsets: ["latin"],
  display: "swap",
});

const mono = DM_Mono({
  variable: "--font-mono-ui",
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Cryolith — Refrigerant MRV & Chain of Custody",
    template: "%s · Cryolith",
  },
  description:
    "Verifiable traceability for refrigerant recovery and destruction. Every kilogram accounted for, from source equipment to destruction certificate.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
