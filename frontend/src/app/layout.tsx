import type { Metadata } from "next";
import { Urbanist, Oswald, Kantumruy_Pro } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const urbanist = Urbanist({
  variable: "--font-urbanist",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const oswald = Oswald({
  variable: "--font-oswald",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const khmer = Kantumruy_Pro({
  variable: "--font-khmer",
  subsets: ["khmer"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Kindro Talent — Recruitment Agency Operations",
  description:
    "HR Recruitment Agency Management dashboard styled in First Solutions' blossom rose, rosewood, and warm blush workspace aesthetic.",
};

const appearanceBootScript = `
(function() {
  try {
    var raw = localStorage.getItem('ui.appearance') || localStorage.getItem('kindro.ui.appearance') || localStorage.getItem('kindro:appearance');
    if (!raw) return;
    var a = JSON.parse(raw);
    var d = document.documentElement;
    if (a.theme === 'dark' || a.theme === 'light') {
      d.dataset.theme = a.theme;
      d.style.colorScheme = a.theme;
    }
    if (a.density) d.dataset.density = a.density;
    if (a.head) d.dataset.head = a.head;
    if (a.surface) d.dataset.surface = a.surface;
    if (a.motion) d.dataset.motion = a.motion;
    if (typeof a.text === 'number') d.style.setProperty('--text-scale', String(a.text));
    if (typeof a.radius === 'number') {
      d.style.setProperty('--radius', a.radius + 'px');
      d.style.setProperty('--radius-sm', Math.round(a.radius * 0.5) + 'px');
    }
    if (typeof a.ring === 'number') d.style.setProperty('--ring-w', a.ring + 'px');
    if (typeof a.glow === 'number') d.style.setProperty('--glow', String(a.glow));
    if (a.theme === 'dark') {
      if (a.v >= 2 && a.secondary) {
        d.style.setProperty('--accent-2', a.secondary);
        d.style.setProperty('--act', a.secondary);
        d.style.setProperty('--act-hi', 'color-mix(in srgb, ' + a.secondary + ' 86%, white)');
        d.style.setProperty('--accent-text', a.secondary);
      }
      d.style.setProperty('--on-act', '#1e1416');
      d.style.setProperty('--bg', '#130f10');
    } else if (a.v >= 2) {
      if (a.primary) {
        d.style.setProperty('--accent', a.primary);
        d.style.setProperty('--act', a.primary);
        d.style.setProperty('--act-hi', 'color-mix(in srgb, ' + a.primary + ' 86%, white)');
        d.style.setProperty('--accent-text', a.primary);
      }
      if (a.secondary) d.style.setProperty('--accent-2', a.secondary);
      if (a.tint) d.style.setProperty('--bg', a.tint);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-density="comfortable"
      data-surface="solid"
      data-head="urbanist"
      data-motion="full"
      suppressHydrationWarning
      className={`${urbanist.variable} ${oswald.variable} ${khmer.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBootScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
