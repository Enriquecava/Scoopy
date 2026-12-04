import { describe, expect, it } from 'vitest'
import { downsamplePriceHistory } from './downsamplePriceHistory'

describe('downsamplePriceHistory', () => {
  it('keeps rises and falls by preserving bucket highs and lows', () => {
    const history = [1, 8, 2, 7, 3, 6, 4, 5].map((price, index) => ({
      price,
      created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    }))

    const sampled = downsamplePriceHistory(history, '15_days', 4)

    expect(sampled.map((entry) => entry.price)).toEqual([1, 8, 3, 6])
  })

  it('keeps daily highs and lows for 15 days, then collapses repeated prices over time', () => {
    const history = [
      [5, 5, 8, 8],
      [8, 8, 8],
      [4, 4, 7],
    ].flatMap((prices, dayIndex) => prices.map((price, index) => ({
      price,
      created_at: new Date(Date.UTC(2026, 0, dayIndex + 1, index)).toISOString(),
    })))

    const sampled = downsamplePriceHistory(history, '15_days')

    expect(sampled.map((entry) => entry.price)).toEqual([5, 8, 4, 7])
    expect(sampled.map((entry) => entry.created_at)).toEqual([
      '2026-01-01T00:00:00.000Z',
      '2026-01-01T02:00:00.000Z',
      '2026-01-03T00:00:00.000Z',
      '2026-01-03T02:00:00.000Z',
    ])
  })

  it('shows no more than one point per day, week, or month in longer ranges', () => {
    const dailyHistory = Array.from({ length: 365 }, (_, index) => ({
      price: index + 1,
      created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    }))

    const monthly = downsamplePriceHistory(dailyHistory.slice(0, 31), '1_month')
    const weekly = downsamplePriceHistory(dailyHistory.slice(0, 90), '3_months')
    const yearly = downsamplePriceHistory(dailyHistory, '1_year')

    expect(new Set(monthly.map((entry) => entry.created_at.slice(0, 10))).size).toBe(monthly.length)
    expect(monthly.length).toBeLessThanOrEqual(31)
    expect(weekly.length).toBeLessThanOrEqual(14)
    expect(new Set(yearly.map((entry) => entry.created_at.slice(0, 7))).size).toBe(yearly.length)
    expect(yearly.length).toBeLessThanOrEqual(12)
  })

  it('uses adaptive monthly buckets for all-time history and caps long histories', () => {
    const history = Array.from({ length: 3_650 }, (_, index) => ({
      price: index + 1,
      created_at: new Date(Date.UTC(2016, 0, index + 1)).toISOString(),
    }))

    const sampled = downsamplePriceHistory(history, 'all')
    const quarterKeys = sampled.map((entry) => {
      const date = new Date(entry.created_at)
      return `${date.getUTCFullYear()}-${Math.floor(date.getUTCMonth() / 3)}`
    })

    expect(sampled.length).toBeLessThanOrEqual(60)
    expect(new Set(quarterKeys).size).toBe(quarterKeys.length)
  })

  it('caps the number of plotted points and ignores invalid prices or dates', () => {
    const history = Array.from({ length: 1_000 }, (_, index) => ({
      price: index % 2 === 0 ? 10 : 20,
      created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    }))

    const sampled = downsamplePriceHistory([
      ...history,
      { price: 'invalid', created_at: '2026-01-01T00:00:00Z' },
      { price: 10, created_at: 'invalid-date' },
    ], '15_days')

    expect(sampled.length).toBeLessThanOrEqual(60)
    expect(sampled.every((entry) => Number.isFinite(Number(entry.price)))).toBe(true)
    expect(sampled.map((entry) => Number(entry.price))).toContain(10)
    expect(sampled.map((entry) => Number(entry.price))).toContain(20)
  })
})
