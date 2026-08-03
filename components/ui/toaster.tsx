'use client'

// Thin re-export so the rest of the codebase imports from '@/components/ui/toaster'
// rather than directly from 'sonner'. Swap the implementation here without
// touching any consumers.

export { Toaster } from 'sonner'
export { toast }   from 'sonner'
