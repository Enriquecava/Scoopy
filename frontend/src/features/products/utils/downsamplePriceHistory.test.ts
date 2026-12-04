import { describe, expect, it } from 'vitest'
import { downsamplePriceHistory, minimumPricePerWindow } from './downsamplePriceHistory'

describe('minimumPricePerWindow', () => {
  const history = [
    { price: 5, provider: 'A', created_at: '2026-01-01T10:05:00.000Z' },
    { price: 4, provider: 'B', created_at: '2026-01-01T10:50:00.000Z' },
    { price: 7, provider: 'C', created_at: '2026-01-01T11:05:00.000Z' },
  ]

  it('keeps the cheapest provider observation in each hourly window', () => {
    const minimums = minimumPricePerWindow(history)

    expect(minimums.map(({ price, provider, created_at }) => [price, provider, created_at])).toEqual([
      [4, 'B', '2026-01-01T10:50:00.000Z'],
      [7, 'C', '2026-01-01T11:05:00.000Z'],
    ])
  })

  it('allows the comparison window to be changed by the caller', () => {
    const halfHourWindow = minimumPricePerWindow(history, 30 * 60 * 1000)

    expect(halfHourWindow.map(({ price, provider }) => [price, provider])).toEqual([
      [5, 'A'],
      [4, 'B'],
      [7, 'C'],
    ])
  })

  it('keeps provider changes available to the chart tooltip when the minimum stays flat', () => {
    const samePriceFromDifferentProviders = [
      { price: 4, provider: 'A', created_at: '2026-01-01T10:05:00.000Z' },
      { price: 4, provider: 'B', created_at: '2026-01-01T11:05:00.000Z' },
    ]
    const sampled = downsamplePriceHistory(
      minimumPricePerWindow(samePriceFromDifferentProviders),
      '15_days',
    )

    expect(sampled.map(({ price, provider }) => [price, provider])).toEqual([
      [4, 'A'],
      [4, 'B'],
    ])
  })

  it('rejects invalid window lengths', () => {
    expect(() => minimumPricePerWindow(history, 0)).toThrow(RangeError)
  })
})

describe('downsamplePriceHistory', () => {
  it('keeps intraday price changes in short periods and removes only repeated runs', () => {
    const history = [5, 8, 6, 5, 5, 7, 5].map((price, index) => ({
      price,
      created_at: new Date(Date.UTC(2026, 0, 1, index)).toISOString(),
    }))

    const sampled = downsamplePriceHistory(history, '15_days')

    expect(sampled.map((entry) => entry.price)).toEqual([5, 8, 6, 5, 7, 5])
    expect(sampled.map((entry) => entry.created_at)).toEqual([
      '2026-01-01T00:00:00.000Z',
      '2026-01-01T01:00:00.000Z',
      '2026-01-01T02:00:00.000Z',
      '2026-01-01T03:00:00.000Z',
      '2026-01-01T05:00:00.000Z',
      '2026-01-01T06:00:00.000Z',
    ])
  })

  it('keeps up to eight observations a day for 15 days and one month', () => {
    const makeHistory = (days: number) => Array.from({ length: days * 8 }, (_, index) => ({
      price: index + 1,
      created_at: new Date(Date.UTC(2026, 0, 1 + Math.floor(index / 8), index % 8)).toISOString(),
    }))

    expect(downsamplePriceHistory(makeHistory(15), '15_days')).toHaveLength(120)
    expect(downsamplePriceHistory(makeHistory(30), '1_month')).toHaveLength(240)
  })

  it('keeps first, minimum, maximum, and last prices in chronological order for long buckets', () => {
    const history = [
      [5, 3, 8, 6],
      [6, 4, 9, 7],
    ].flatMap((prices, weekIndex) => prices.map((price, index) => ({
      price,
      created_at: new Date(Date.UTC(2026, 0, 5 + weekIndex * 7, index)).toISOString(),
    })))

    const sampled = downsamplePriceHistory([...history].reverse(), '3_months')

    expect(sampled.map((entry) => entry.price)).toEqual([5, 3, 8, 6, 4, 9, 7])
    expect(sampled.map((entry) => new Date(entry.created_at).getTime())).toEqual(
      sampled
        .map((entry) => new Date(entry.created_at).getTime())
        .sort((a, b) => a - b),
    )
  })

  it('groups long periods at most four times per month, week, or adaptive bucket', () => {
    const dailyHistory = Array.from({ length: 365 }, (_, index) => ({
      price: index + 1,
      created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    }))

    const weekly = downsamplePriceHistory(dailyHistory.slice(0, 90), '3_months')
    const yearly = downsamplePriceHistory(dailyHistory, '1_year')
    const allTime = downsamplePriceHistory(
      Array.from({ length: 3_650 }, (_, index) => ({
        price: index + 1,
        created_at: new Date(Date.UTC(2016, 0, index + 1)).toISOString(),
      })),
      'all',
    )

    expect(weekly.length).toBeLessThanOrEqual(60)
    expect(yearly.length).toBeLessThanOrEqual(48)
    expect(allTime.length).toBeLessThanOrEqual(60)
    expect(allTime[0].created_at).toBe('2016-01-01T00:00:00.000Z')
    expect(allTime.at(-1)?.created_at).toBe('2025-12-28T00:00:00.000Z')
  })

  it('caps explicitly limited histories, preserves their price range, and ignores invalid entries', () => {
    const history = Array.from({ length: 1_000 }, (_, index) => ({
      price: index % 2 === 0 ? 10 : 20,
      created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    }))

    const sampled = downsamplePriceHistory([
      ...history,
      { price: 'invalid', created_at: '2026-01-01T00:00:00Z' },
      { price: 10, created_at: 'invalid-date' },
    ], '15_days', 60)

    expect(sampled.length).toBeLessThanOrEqual(60)
    expect(sampled.every((entry) => Number.isFinite(Number(entry.price)))).toBe(true)
    expect(sampled.map((entry) => Number(entry.price))).toContain(10)
    expect(sampled.map((entry) => Number(entry.price))).toContain(20)
  })
})
