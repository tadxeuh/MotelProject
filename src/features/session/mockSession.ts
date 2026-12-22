import type { QueryClient } from '@tanstack/react-query'
export const demo = import.meta.env.MODE === 'demo'
export function startSession() {
  return demo ? { id: 'demo-owner', role: 'owner' as const } : null
}
export function endSession(client: QueryClient) {
  client.clear()
}
