import { describe, expect, it } from 'vitest'
import type { ConsoleBalance } from '../../types/console-api'

describe('ConsoleBalance types', () => {
  it('can represent a valid console balance', () => {
    const balance: ConsoleBalance = {
      organization_id: 'org-123',
      balance_in_cents: 100_000,
      spend_rate_cents_per_hour: 1500,
      last_fetched_at: Date.now()
    }
    expect(balance.organization_id).toBe('org-123')
    expect(balance.balance_in_cents).toBe(100_000)
    expect(balance.spend_rate_cents_per_hour).toBe(1500)
    expect(typeof balance.last_fetched_at).toBe('number')
  })

  it('allows optional spend_rate_cents_per_hour', () => {
    const balance: ConsoleBalance = {
      organization_id: 'org-456',
      balance_in_cents: 50_000,
      last_fetched_at: Date.now()
    }
    expect(balance.spend_rate_cents_per_hour).toBeUndefined()
  })
})
