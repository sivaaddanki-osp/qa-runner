import type { Metadata } from 'next';
import { Inter, Fraunces, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import NavRail from '@/components/NavRail';
import MobileTopBar from '@/components/MobileTopBar';
import { ThemeProvider, THEME_INIT_SCRIPT } from '@/components/ThemeProvider';
import { SidebarProvider, RAIL_INIT_SCRIPT } from '@/components/SidebarProvider';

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
        <script dangerouslySetInnerHTML={{ __html: RAIL_INIT_SCRIPT }} />
      </head>
      <body className="h-dvh overflow-hidden flex bg-app text-fg font-sans">
        <ThemeProvider>
          <SidebarProvider>
            <NavRail />
            <div className="flex-1 min-w-0 flex flex-col h-dvh">
              <MobileTopBar />
              <main className="flex-1 min-h-0 min-w-0 flex flex-col">{children}</main>
            </div>
          </SidebarProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
