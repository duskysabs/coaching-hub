'use client'

// =============================================================================
// DateRangePicker
// A segmented control that toggles between 7d / 30d / 90d / All Time.
// Compact enough to live inside a chart card header.
// =============================================================================

import { cn }              from '@/lib/utils'
import type { DateRange }  from '@/lib/analytics'
import { DATE_RANGE_LABELS } from '@/lib/analytics'

const RANGES: DateRange[] = ['7d', '30d', '90d', 'all']

interface DateRangePickerProps {
  value:    DateRange
  onChange: (range: DateRange) => void
  className?: string
}

export function DateRangePicker({ value, onChange, className }: DateRangePickerProps) {
  return (
    <div
      role="group"
      aria-label="Chart date range"
      className={cn(
        'inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5',
        className,
      )}
    >
      {RANGES.map(r => (
        <button
          key={r}
          type="button"
          onClick={() => onChange(r)}
          aria-pressed={value === r}
          className={cn(
            'rounded-md px-3 py-1 text-xs font-medium transition-colors',
            value === r
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200',
          )}
        >
          {DATE_RANGE_LABELS[r]}
        </button>
      ))}
    </div>
  )
}
