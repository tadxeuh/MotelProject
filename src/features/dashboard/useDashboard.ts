import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { loadDashboard } from './dashboard.api'
import type { Scenario } from './dashboard.types'
export function useDashboard(owner: string, month: string, scenario: Scenario) {
  const failed = useRef(false)
  return useQuery({
    queryKey: ['dashboard', owner, month, scenario],
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      try {
        return await loadDashboard(
          month,
          scenario,
          scenario === 'retry' && !failed.current,
          signal,
        )
      } catch (error) {
        if (!signal.aborted) failed.current = true
        throw error
      }
    },
  })
}
