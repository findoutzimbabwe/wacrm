import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

/**
 * POST /api/inbox/mark-handled
 * Body: { conversation_ids?: string[] } | { all_waiting: true }
 *
 * Marks conversations as answered when the reply happened outside the
 * CRM (typically on the WhatsApp Business app on the owner's phone, or
 * before phone echoes were mirrored). Sets last_reply_at to now and
 * clears the unread badge, so they leave "Waiting for a reply".
 * Messages and history are untouched.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent')
    const body = await request.json().catch(() => ({}))
    const allWaiting = body?.all_waiting === true
    const ids: string[] = Array.isArray(body?.conversation_ids)
      ? body.conversation_ids.filter((x: unknown) => typeof x === 'string').slice(0, 1000)
      : []

    if (!allWaiting && ids.length === 0) {
      return NextResponse.json({ error: 'Nothing to mark.' }, { status: 400 })
    }

    const now = new Date().toISOString()

    // Find the target conversations (still waiting = a customer message
    // newer than the last reply), scoped to the caller's account by RLS
    // and an explicit filter.
    let query = supabase
      .from('conversations')
      .select('id, last_inbound_at, last_reply_at')
      .eq('account_id', accountId)
      .neq('status', 'closed')
      .not('last_inbound_at', 'is', null)
    if (!allWaiting) query = query.in('id', ids)

    const { data: rows, error } = await query.limit(5000)
    if (error) throw error

    const targets = (rows ?? [])
      .filter((r: { last_inbound_at: string | null; last_reply_at: string | null }) =>
        !r.last_reply_at || (r.last_inbound_at && r.last_reply_at < r.last_inbound_at),
      )
      .map((r: { id: string }) => r.id)

    let updated = 0
    for (let i = 0; i < targets.length; i += 200) {
      const chunk = targets.slice(i, i + 200)
      const { error: upErr, count } = await supabase
        .from('conversations')
        .update({ last_reply_at: now, unread_count: 0 }, { count: 'exact' })
        .eq('account_id', accountId)
        .in('id', chunk)
      if (upErr) throw upErr
      updated += count ?? chunk.length
    }

    return NextResponse.json({ updated })
  } catch (err) {
    return toErrorResponse(err)
  }
}
