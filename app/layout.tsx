import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Portal Acadêmico",
  description: "Gestão de notas e frequência da escola.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Set the theme class before first paint to avoid a flash of the wrong
            theme. A saved choice in localStorage wins over the system preference.
            Kept as a raw inline script so it runs synchronously during parsing.
            It lives in <body> (not <html>) because Next.js App Router does not
            allow a <script> as a direct child of <html>. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                try {
                  var stored = localStorage.getItem('theme');
                  var theme =
                    stored === 'light' || stored === 'dark'
                      ? stored
                      : window.matchMedia('(prefers-color-scheme: dark)').matches
                        ? 'dark'
                        : 'light';
                  var el = document.documentElement;
                  if (theme === 'dark') el.classList.add('dark');
                  else el.classList.remove('dark');
                } catch (e) {}
              })();
            `,
          }}
        />
        {children}
      </body>
    </html>
  );
}
