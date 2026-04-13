import type { Metadata } from 'next';
import { Inter, Fraunces, JetBrains_Mono } from 'next/font/google';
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
          <header className="border-b border-border bg-surface/70 backdrop-blur-xl sticky top-0 z-50">
            <div className="max-w-screen-2xl mx-auto px-6 flex items-center gap-8 h-16">
              <div className="flex items-baseline gap-2">
                <span className="font-serif text-xl tracking-tight text-fg leading-none">
                  qa<span className="text-accent">·</span>runner
                </span>
                <span className="text-fg-subtle text-[10px] font-mono uppercase tracking-[0.15em]">
                  v0.1
                </span>
              </div>
              <TabNav />
              <div className="ml-auto flex items-center gap-3">
                <ThemeToggle />
              </div>
            </div>
          </header>
          <main className="flex-1 max-w-screen-2xl mx-auto w-full px-6 py-8 animate-fade-in">
            {children}
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
