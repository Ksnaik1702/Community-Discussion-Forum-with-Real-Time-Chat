import type { Metadata, Viewport } from 'next';
import { Navbar } from '@/components/Navbar';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'PulseForum — Community Discussion Forum & Real-Time Chat',
  description:
    'Full-stack hybrid community platform combining threaded forum discussions, real-time chat channels & DMs, search, and moderation.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#0f172a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4f6f9] text-slate-900">
        <AuthProvider>
          <Navbar />
          <main>{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}
