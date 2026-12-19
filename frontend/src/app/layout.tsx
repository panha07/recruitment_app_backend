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
  title: "First Solutions — Recruitment Operations",
  description:
    "HR Recruitment Agency Management dashboard styled in First Solutions' blossom rose, rosewood, and warm blush workspace aesthetic.",
};

const appearanceBootScript = `
(function() {
  try {
    var raw = localStorage.getItem('ui.appearance') || localStorage.getItem('kindro.ui.appearance') || localStorage.getItem('kindro:appearance');
    if (!raw) return;
    var a = JSON.parse(raw);
    if (!a || typeof a !== 'object') return;
    var d = document.documentElement;
    var isHex = function(v) { return typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v); };
    var densities = { compact: 1, comfortable: 1, airy: 1 };
    var heads = { urbanist: 1, oswald: 1 };
    var surfaces = { solid: 1, glass: 1, soft: 1 };
    var motions = { full: 1, reduced: 1, none: 1 };
    if (a.theme === 'dark' || a.theme === 'light') {
      d.dataset.theme = a.theme;
      d.style.colorScheme = a.theme;
    }
    if (densities[a.density]) d.dataset.density = a.density;
    if (heads[a.head]) d.dataset.head = a.head;
    if (surfaces[a.surface]) d.dataset.surface = a.surface;
    if (motions[a.motion]) d.dataset.motion = a.motion;
    if (typeof a.text === 'number' && isFinite(a.text)) d.style.setProperty('--text-scale', String(Math.min(1.3, Math.max(0.85, a.text))));
    if (typeof a.radius === 'number' && isFinite(a.radius)) {
      var rad = Math.min(32, Math.max(4, a.radius));
      d.style.setProperty('--radius', rad + 'px');
      d.style.setProperty('--radius-sm', Math.round(rad * 0.5) + 'px');
    }
    if (typeof a.ring === 'number' && isFinite(a.ring)) d.style.setProperty('--ring-w', Math.min(6, Math.max(0, a.ring)) + 'px');
    if (typeof a.glow === 'number' && isFinite(a.glow)) d.style.setProperty('--glow', String(Math.min(1, Math.max(0, a.glow))));
    if (a.theme === 'dark') {
      if (a.v >= 2 && isHex(a.secondary)) {
        d.style.setProperty('--accent-2', a.secondary);
        d.style.setProperty('--act', a.secondary);
        d.style.setProperty('--act-hi', 'color-mix(in srgb, ' + a.secondary + ' 86%, white)');
        d.style.setProperty('--accent-text', a.secondary);
      }
      d.style.setProperty('--on-act', '#1e1416');
      d.style.setProperty('--bg', '#130f10');
    } else if (a.v >= 2) {
      if (isHex(a.primary)) {
        d.style.setProperty('--accent', a.primary);
        d.style.setProperty('--act', a.primary);
        d.style.setProperty('--act-hi', 'color-mix(in srgb, ' + a.primary + ' 86%, white)');
        d.style.setProperty('--accent-text', a.primary);
      }
      if (isHex(a.secondary)) d.style.setProperty('--accent-2', a.secondary);
      if (isHex(a.tint)) d.style.setProperty('--bg', a.tint);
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
