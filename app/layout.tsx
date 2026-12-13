import type { Metadata, Viewport } from "next";
import {
  Atkinson_Hyperlegible_Next,
  Fira_Code,
  Geist_Mono,
  IBM_Plex_Mono,
  Inter,
  JetBrains_Mono,
  Lexend,
  Nunito,
  Roboto_Mono,
  Source_Serif_4,
  Space_Mono,
} from "next/font/google";
import type { CSSProperties } from "react";
import { InlineScript } from "@/components/inline-script";
import { Shell } from "@/components/shell";
import { BOOT_SCRIPT, DEFAULT_LOOK } from "@/lib/look";
import "./globals.css";

// Only the default font is preloaded. The browser fetches the others when picked.
const robotoMono = Roboto_Mono({ variable: "--f-roboto-mono", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--f-jetbrains-mono", subsets: ["latin"], preload: false });
const plexMono = IBM_Plex_Mono({ variable: "--f-plex-mono", subsets: ["latin"], weight: ["400", "600"], preload: false });
const geistMono = Geist_Mono({ variable: "--f-geist-mono", subsets: ["latin"], preload: false });
const firaCode = Fira_Code({ variable: "--f-fira-code", subsets: ["latin"], preload: false });
const spaceMono = Space_Mono({ variable: "--f-space-mono", subsets: ["latin"], weight: ["400", "700"], preload: false });
const lexend = Lexend({ variable: "--f-lexend", subsets: ["latin"], preload: false });
const inter = Inter({ variable: "--f-inter", subsets: ["latin"], preload: false });
const nunito = Nunito({ variable: "--f-nunito", subsets: ["latin"], preload: false });
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--f-atkinson", subsets: ["latin"], preload: false });
const sourceSerif = Source_Serif_4({ variable: "--f-source-serif", subsets: ["latin"], preload: false });

const fonts = [
  robotoMono, jetbrainsMono, plexMono, geistMono, firaCode, spaceMono, lexend, inter, nunito, atkinson, sourceSerif,
]
  .map((font) => font.variable)
  .join(" ");

export const metadata: Metadata = {
  title: { default: "wikisprint | wikipedia speedrunning", template: "%s | wikisprint" },
  description: "Race from one Wikipedia article to another using only links. Fast, minimal and customizable.",
};

export const viewport: Viewport = { themeColor: DEFAULT_LOOK.vars["--bg"] };

const dataAttributes = Object.fromEntries(
  Object.entries(DEFAULT_LOOK.data).map(([key, value]) => [
    `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
    value,
  ]),
);

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={fonts}
      style={DEFAULT_LOOK.vars as CSSProperties}
      {...dataAttributes}
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={BOOT_SCRIPT} />
        <link rel="preconnect" href="https://en.wikipedia.org" crossOrigin="anonymous" />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
