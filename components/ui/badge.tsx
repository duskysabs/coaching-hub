import * as React            from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn }                from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2',
  {
    variants: {
      variant: {
        default:     'border-transparent bg-zinc-100 text-zinc-900 hover:bg-zinc-100/80',
        secondary:   'border-transparent bg-zinc-700 text-zinc-200 hover:bg-zinc-700/80',
        destructive: 'border-transparent bg-red-600 text-white hover:bg-red-600/80',
        outline:     'text-zinc-300 border-zinc-700',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
