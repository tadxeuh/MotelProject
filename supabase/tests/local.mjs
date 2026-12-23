// Test runner only. Never accept a remote project or database URL.
import { execFileSync } from 'node:child_process'
import { parseEnv } from 'node:util'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { Client } from 'pg'
import assert from 'node:assert/strict'

const env = parseEnv(
  execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' }),
)
assert.equal(env.API_URL, 'http://127.0.0.1:54321')
assert.equal(new URL(env.DB_URL).host, '127.0.0.1:54322')
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, options)
export function api(jwt) {
  return createClient(env.API_URL, env.ANON_KEY, {
    ...options,
    ...(jwt && { global: { headers: { Authorization: 'Bearer ' + jwt } } }),
  })
}
export async function connect() {
  const c = new Client({
    connectionString: env.DB_URL,
    statement_timeout: 12000,
  })
  await c.connect()
  return c
}
export async function account(db, role) {
  const credentials = {
    email: randomUUID() + '@example.test',
    password: randomUUID(),
  }
  const { data, error } = await admin.auth.admin.createUser({
    ...credentials,
    email_confirm: true,
  })
  if (error) throw error
  await db.query('insert into motel.profiles(id,role) values($1,$2)', [
    data.user.id,
    role,
  ])
  return credentials
}
export const browserConfig = {
  VITE_SUPABASE_URL: env.API_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY ?? env.ANON_KEY,
}
