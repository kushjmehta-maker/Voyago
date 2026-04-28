import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Voyago — Turn reels into trips',
  description: 'AI-powered travel itineraries from Instagram and YouTube reels.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
