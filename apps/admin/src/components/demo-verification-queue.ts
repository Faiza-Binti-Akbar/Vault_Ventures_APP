type DemoQueueRequest = {
  id: string
  applicant: string
  role: string
  tier: string
  submittedOrder: number
}

const DEMO_PAGE_SIZE = 2

export function getDemoQueuePage<T extends DemoQueueRequest>(
  requests: readonly T[],
  search: string,
  page: number,
  selectedRequestId: string | null,
) {
  const query = search.trim().toLowerCase()
  const matches = requests
    .filter(({ id, applicant, role, tier }) =>
      [id, applicant, role, tier].some((value) => value.toLowerCase().includes(query)),
    )
    .sort((left, right) => left.submittedOrder - right.submittedOrder)
  const pageCount = Math.max(1, Math.ceil(matches.length / DEMO_PAGE_SIZE))
  const currentPage = Math.max(1, Math.min(page, pageCount))
  const start = (currentPage - 1) * DEMO_PAGE_SIZE
  const entries = matches.slice(start, start + DEMO_PAGE_SIZE)

  return {
    entries,
    matchCount: matches.length,
    pageCount,
    currentPage,
    selectedRequest: entries.find(({ id }) => id === selectedRequestId) ?? entries[0],
  }
}
