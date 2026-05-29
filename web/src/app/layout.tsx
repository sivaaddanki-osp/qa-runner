import type { Metadata } from 'next';
import { Inter, Fraunces, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import './globals.css';
import TabNav from '@/components/TabNav';
import ThemeToggle from '@/components/ThemeToggle';
import { ThemeProvider, THEME_INIT_SCRIPT } from '@/components/ThemeProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
  axes: ['opsz', 'SOFT'],
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'QA Runner',
  description: 'AI-powered visual QA test runner',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} ${jetbrains.variable} theme-loading`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col bg-app text-fg font-sans">
        <ThemeProvider>
          <header className="border-b border-border bg-surface/80 backdrop-blur-2xl sticky top-0 z-50">
            <div className="max-w-screen-2xl mx-auto px-6 flex items-center gap-8 h-14">
              <Link href="/" className="flex items-center gap-3 group">
                <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/25 flex items-center justify-center group-hover:bg-accent/25 transition-colors">
                  <span className="text-accent text-sm font-bold font-serif">Q</span>
                </div>
                <span className="font-serif font-semibold text-lg tracking-tight text-fg leading-none">
                  qa<span className="text-accent font-normal">runner</span>
                </span>
                <span className="text-fg-subtle/60 text-[9px] font-mono uppercase tracking-[0.18em] border border-border rounded px-1.5 py-0.5 ml-0.5">
                  beta
                </span>
              </Link>
              <TabNav />
              <div className="ml-auto flex items-center gap-3">
                <ThemeToggle />
              </div>
            </div>
          </header>
          <main className="flex-1 max-w-screen-2xl mx-auto w-full px-6 py-5 animate-fade-in">
            {children}
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
