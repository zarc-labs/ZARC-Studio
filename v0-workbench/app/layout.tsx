import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'ZARC Studio — Zonal architecture workspace (prototype)',
  description:
    'Interactive prototype of an automotive zonal-architecture engineering workspace: vehicle cutaway, network topology, contracts, synthetic simulation, fault injection, traces and evidence. All data is synthetic.',
  generator: 'v0.app',
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', media: '(prefers-color-scheme: light)' },
      { url: '/icon-dark-32x32.png', media: '(prefers-color-scheme: dark)' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#1b1d21',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="bg-background" data-contrast="normal" data-motion="full">
      <body className="antialiased">
        {children}
      </body>
    </html>
  )
}
