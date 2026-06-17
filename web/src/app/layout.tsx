import type { Metadata } from 'next';
import { Public_Sans, Source_Serif_4, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import NavRail from '@/components/NavRail';
import MobileTopBar from '@/components/MobileTopBar';
import { ThemeProvider, THEME_INIT_SCRIPT } from '@/components/ThemeProvider';
import { SidebarProvider, RAIL_INIT_SCRIPT } from '@/components/SidebarProvider';
import { ToastProvider } from '@/components/ToastProvider';

// Trust-first stack: Public Sans (institutional UI face), Source Serif 4
// (quietly authoritative display), IBM Plex Mono (sturdy data literals).
const publicSans = Public_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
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
      className={`${publicSans.variable} ${sourceSerif.variable} ${plexMono.variable} theme-loading`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: RAIL_INIT_SCRIPT }} />
      </head>
      <body className="h-dvh overflow-hidden flex bg-app text-fg font-sans">
        <ThemeProvider>
          <ToastProvider>
            <SidebarProvider>
              <NavRail />
              <div className="flex-1 min-w-0 flex flex-col h-dvh">
                <MobileTopBar />
                <main className="flex-1 min-h-0 min-w-0 flex flex-col">{children}</main>
              </div>
            </SidebarProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
