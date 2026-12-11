import type { Metadata, Viewport } from "next";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "APP Barber by Zaverik",
  description: "Reserva tu cita en tu barbería.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#191919" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <head>
        {/* Si una foto externa no carga, se oculta y queda el fondo con iniciales. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "document.addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='IMG'){t.style.visibility='hidden';t.setAttribute('data-roto','1')}},true);",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
