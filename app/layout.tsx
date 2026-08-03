import type { Metadata }  from 'next'
import { Providers }      from './providers'
import { Toaster }        from '@/components/ui/toaster'
import './globals.css'

export const metadata: Metadata = {
  title:       'Coaching Hub',
  description: 'Your personal fitness coaching platform',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark">
      <body>
        <Providers>{children}</Providers>
        <Toaster position="bottom-center" richColors closeButton />
      </body>
    </html>
  )
}
