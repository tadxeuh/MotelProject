import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const validEndpoint = (() => {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' ||
      (import.meta.env.DEV && parsed.origin === 'http://127.0.0.1:54321')
  } catch {
    return false
  }
})()
export const local =
  validEndpoint && key
    ? createClient(url, key, {
        auth: { persistSession: import.meta.env.PROD, detectSessionInUrl: false },
      })
    : null
export type Member = { id: string; name: string; primary: boolean }
export type Room = {
  id: string
  code: string
  kind: 'regular' | 'waiting'
  zone: string
  condition: string
  hold: string | null
  lease: string | null
  first: string | null
  next: string | null
  ready: string | null
  month: string
  members: Member[] | null
  rent: number | null
  defaults: {
    deposit: number
    electricPrice: number
    waterPrice: number
    internetPrice: number
    lines: number
    fixed: number
  }
}
export async function overview(signal: AbortSignal) {
  if (!local) throw Error('config')
  const { data, error } = await local
    .rpc('get_room_overview')
    .abortSignal(signal)
  if (error) throw error
  return (data ?? []) as Room[]
}

const amount = z.int().min(0).max(999999999999)
const reading = z.number().nonnegative().max(99999999999).int()
export const schema = z.object({
  primary: z.string().trim().min(1).max(120),
  others: z
    .string()
    .refine((v) => v.split('\n').every((n) => n.trim().length <= 120)),
  started: z.iso.datetime({ local: true }),
  rent: amount,
  deposit: amount,
  electricPrice: amount,
  waterPrice: amount,
  internetPrice: amount,
  lines: amount,
  fixed: amount,
  electricity: reading,
  water: reading,
  method: z.enum(['cash', 'bank']),
  confirmed: z.boolean().refine(Boolean),
})
export type Input = z.infer<typeof schema>
export type Receipt = {
  lease: string
  total: number
  deposit: number
  rent: number
  first: string
}
