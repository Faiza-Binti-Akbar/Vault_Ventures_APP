import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

test('Overview cards distinguish a genuine zero from partial unavailability', async () => {
  const vite = await createServer({
    configFile: false,
    appType: 'custom',
    plugins: [react()],
    server: { middlewareMode: true, ws: false },
  })
  try {
    const { OverviewMetricCards } = await vite.ssrLoadModule('/src/components/OverviewMetricCards.tsx')
    const html = renderToStaticMarkup(createElement(OverviewMetricCards, {
      metrics: { pendingVerifications: 0, newParticipants: null, oldestPending: null },
    }))
    assert.match(html, /Pending verifications<\/p><p class="dashboard-metric-value">0<\/p>/)
    assert.match(html, /New participants<\/p><p class="dashboard-metric-value">Unavailable<\/p>/)
    assert.match(html, /Oldest waiting request<\/p><p class="dashboard-metric-value">None pending<\/p>/)
    assert.equal((html.match(/>DEMO<\/span>/g) ?? []).length, 3)
  } finally {
    await vite.close()
  }
})
