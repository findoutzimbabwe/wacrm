import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/supabase/service'

/**
 * Daily keep-alive for Supabase free-tier projects, which are paused
 * after 7 days without activity. Vercel Cron calls this once a day
 * (see vercel.json). It runs one tiny query and returns no data.
 *
 * If CRON_SECRET is set in Vercel, the request must carry
 * `Authorization: Bearer <CRON_SECRET>` (Vercel Cron adds this
 * automatically). Without it the endpoint stays open, which is safe
 * because it only reports ok/failed.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret) {
    const given = Buffer.from(request.headers.get('authorization') ?? '')
    const expected = Buffer.from(`Bearer ${secret}`)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  const { error } = await serviceClient().from('accounts').select('id', { head: true, count: 'exact' }).limit(1)
  if (error) {
    console.error('[keepalive] database ping failed:', error.message)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString() })
}
