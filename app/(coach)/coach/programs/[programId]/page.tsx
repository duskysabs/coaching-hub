// =============================================================================
// Program Builder Page  —  /coach/programs/[programId]
//
// Server Component. Fetches the full program tree (weeks → days → templates)
// using the correct schema, then renders the drag-and-drop ProgramBuilderBoard
// client component with typed initial data.
// =============================================================================

import { redirect }            from 'next/navigation'
import Link                    from 'next/link'
import { createClient }        from '@/lib/supabase/server'
import { ProgramBuilderBoard } from '@/components/coach/program-builder/program-builder-board'
import { ChevronLeft }         from 'lucide-react'

export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ programId: string }>
}

export default async function ProgramBuilderPage({ params }: PageProps) {
  const { programId } = await params
  const supabase      = await createClient()

  // ── Auth + role ────────────────────────────────────────────────────────
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) redirect(`/login?next=/coach/programs/${programId}`)

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'coach') redirect('/client/dashboard')

  // ── Fetch program + full tree ──────────────────────────────────────────
  // Shape: programs → program_weeks → program_days → workout_templates (+ template_exercises count)
  const { data: program, error: programError } = await supabase
    .from('programs')
    .select(`
      id,
      name,
      description,
      duration_weeks,
      is_archived,
      created_at,
      program_weeks (
        id,
        week_number,
        name,
        notes,
        program_days (
          id,
          day_number,
          name,
          is_rest_day,
          notes,
          template_id,
          workout_templates (
            id,
            name,
            estimated_duration_minutes,
            template_exercises ( id )
          )
        )
      )
    `)
    .eq('id', programId)
    .eq('coach_id', user.id)
    .single()

  if (programError || !program) redirect('/coach/programs')

  // Sort weeks ascending before passing to client component
  const sortedWeeks = [...(program.program_weeks ?? [])].sort(
    (a, b) => a.week_number - b.week_number,
  )

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      {/* ── Breadcrumb header ──────────────────────────────────────── */}
      <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-950 px-6 py-3">
        <Link
          href="/coach/programs"
          className="flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-300"
        >
          <ChevronLeft className="h-4 w-4" />
          Programs
        </Link>
        <span className="text-zinc-700">/</span>
        <span className="text-sm font-medium text-zinc-200">{program.name}</span>
        {program.duration_weeks && (
          <span className="ml-2 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-500">
            {program.duration_weeks}w
          </span>
        )}
      </div>

      {/* ── Builder board ─────────────────────────────────────────── */}
      <ProgramBuilderBoard
        programId={programId}
        programName={program.name}
        initialWeeks={sortedWeeks as Parameters<typeof ProgramBuilderBoard>[0]['initialWeeks']}
      />
    </div>
  )
}