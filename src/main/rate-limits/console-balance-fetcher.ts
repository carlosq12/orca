import { net } from 'electron'
import type { ConsoleBalance } from '../../types/console-api'

export class ConsoleBalanceFetcher {
  private defaultEndpoint = 'https://console.claude.ai/api'

  async fetch(apiKey: string, endpoint?: string): Promise<ConsoleBalance> {
    const url = new URL('/organizations/balance', endpoint || this.defaultEndpoint)

    try {
      const response = await net.fetch(url.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(10_000)
      })

      if (!response.ok) {
        throw new Error(`Console API ${response.status}: ${response.statusText}`)
      }

      const data = (await response.json()) as unknown
      const typedData = data as Record<string, unknown>
      return {
        organization_id: String(typedData.id),
        balance_in_cents: Number(typedData.balance_in_cents),
        spend_rate_cents_per_hour:
          typedData.spending_metrics && typeof typedData.spending_metrics === 'object'
            ? Number(
                (typedData.spending_metrics as Record<string, unknown>).spend_rate_cents_per_hour
              )
            : undefined,
        last_fetched_at: Date.now()
      }
    } catch (error) {
      throw new Error(`Failed to fetch console balance: ${(error as Error).message}`)
    }
  }
}
