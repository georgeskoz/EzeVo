import type { Job } from '@marketplace/core'
import { Loading } from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { useJobsQuery } from '../data'

/** Shows a page about one job once that job is there. */
export function WithJob(props: { id: string; children: (job: Job) => ReactNode }) {
  const jobs = useJobsQuery()
  const job = jobs.data?.find((j) => j.id === props.id)
  if (!job) return <Loading failed={!jobs.isFetching} onRetry={jobs.refetch} />
  return props.children(job)
}
