export type OverviewMetrics = {
  pendingVerifications: number | null
  newParticipants: number | null
  oldestPending: string | null
}

export const demoOverviewMetrics: OverviewMetrics = {
  pendingVerifications: 3,
  newParticipants: 24,
  oldestPending: '2h 14m',
}

export function OverviewMetricCards({ metrics = demoOverviewMetrics }: { metrics?: OverviewMetrics }) {
  const cards = [
    { label: 'Pending verifications', detail: 'Requests currently pending', value: metrics.pendingVerifications },
    { label: 'New participants', detail: 'Accounts created in the last 7 days', value: metrics.newParticipants },
    {
      label: 'Oldest waiting request',
      detail: 'Time since the oldest pending request was submitted',
      value: metrics.pendingVerifications === 0 ? 'None pending' : metrics.oldestPending,
    },
  ]

  return (
    <div className="dashboard-metrics-grid">
      {cards.map(({ label, detail, value }) => (
        <article className="dashboard-metric-card" key={label}>
          <div className="dashboard-metric-top"><span className="demo-tag">DEMO</span></div>
          <p className="dashboard-metric-label">{label}</p>
          <p className="dashboard-metric-value">{value ?? 'Unavailable'}</p>
          <p className="dashboard-metric-detail">{detail}</p>
        </article>
      ))}
    </div>
  )
}
