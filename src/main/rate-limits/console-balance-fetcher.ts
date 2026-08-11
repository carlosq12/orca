import { net } from 'electron'
import type { ConsoleBalance } from '../../types/console-api'

export class ConsoleBalanceFetcher {
  private defaultEndpoint = 'https://console.claude.ai/api'

  async fetch(apiKey: string, endpoint?: string, signal?: AbortSignal): Promise<ConsoleBalance> {
    const base = (endpoint || this.defaultEndpoint).replace(/\/?$/, '/')
    const url = new URL('organizations/balance', base)
    const timeoutSignal = AbortSignal.timeout(10_000)

    try {
      const response = await net.fetch(url.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
      })

      if (!response.ok) {
        throw new Error(`Console API ${response.status}: ${response.statusText}`)
      }

      const data = (await response.json()) as unknown
      const typedData = data as Record<string, unknown>

      if (typeof typedData.id !== 'string') {
        throw new Error('Console API response missing or invalid id field')
      }
      if (typeof typedData.balance_in_cents !== 'number') {
        throw new Error('Console API response missing or invalid balance_in_cents field')
      }

      let spendRate: number | undefined
      if (typedData.spending_metrics && typeof typedData.spending_metrics === 'object') {
        const metrics = typedData.spending_metrics as Record<string, unknown>
        if (typeof metrics.spend_rate_cents_per_hour === 'number') {
          spendRate = metrics.spend_rate_cents_per_hour
        }
      }

      return {
        organization_id: typedData.id,
        balance_in_cents: typedData.balance_in_cents,
        spend_rate_cents_per_hour: spendRate,
        last_fetched_at: Date.now()
      }
    } catch (error) {
      throw new Error(`Failed to fetch console balance: ${(error as Error).message}`)
    }
  }
}
