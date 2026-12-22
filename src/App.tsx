import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { demo, startSession, endSession } from './features/session/mockSession'
import DashboardPage from './features/dashboard/DashboardPage'
const params = new URLSearchParams(location.search)
const scenario = params.get('case')
export default function App() {
  const client = useQueryClient()
  const [session, setSession] = useState(() =>
    params.has('invalid') ? null : startSession(),
  )
  if (!demo || session?.role !== 'owner')
    return (
      <main className="panel mx-auto mt-16 max-w-sm text-center">
        <h1>Chưa có quyền truy cập</h1>
        {demo ? (
          <button className="cta" onClick={() => setSession(startSession())}>
            Mở phiên chủ thử nghiệm
          </button>
        ) : (
          <p>Chế độ thử nghiệm đã tắt.</p>
        )}
      </main>
    )
  return (
    <DashboardPage
      owner={session.id}
      scenario={
        scenario === 'done' || scenario === 'retry' ? scenario : 'normal'
      }
      logout={() => {
        setSession(null)
        endSession(client)
      }}
    />
  )
}
