type DatedPrice = {
  created_at: string
  price: number | string
}

export type PriceHistoryPeriod = '15_days' | '1_month' | '3_months' | '1_year' | 'all'

type TimedPrice<T> = {
  entry: T
  index: number
  timestamp: number
  price: number
}

export function downsamplePriceHistory<T extends DatedPrice>(
  history: T[],
  period: PriceHistoryPeriod,
  maxPoints = 60,
): T[] {
  const sortedHistory = history
    .map((entry, index) => ({
      entry,
      index,
      timestamp: new Date(entry.created_at).getTime(),
      price: Number(entry.price),
    }))
    .filter(({ timestamp, price }) => Number.isFinite(timestamp) && Number.isFinite(price))
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index)

  if (sortedHistory.length === 0) return []

  const pointLimit = Math.max(1, Math.floor(maxPoints))
  const groups = groupByPeriod(sortedHistory, period, pointLimit)
  const groupedPoints = period === '15_days'
    ? groups.flatMap(dailyExtremes)
    : groups.map((group) => group[group.length - 1])
  const uniqueRuns = removeRepeatedPrices(groupedPoints)

  if (uniqueRuns.length <= pointLimit) {
    return uniqueRuns.map(({ entry }) => entry)
  }
  if (pointLimit === 1) {
    return [uniqueRuns[0].entry]
  }
  if (period !== '15_days') {
    const bucketSize = Math.ceil(uniqueRuns.length / pointLimit)
    const sampled: T[] = []
    for (let start = 0; start < uniqueRuns.length; start += bucketSize) {
      sampled.push(uniqueRuns[Math.min(start + bucketSize, uniqueRuns.length) - 1].entry)
    }
    return sampled
  }

  const bucketCount = Math.max(1, Math.floor(pointLimit / 2))
  const bucketSize = Math.ceil(uniqueRuns.length / bucketCount)
  const sampled: typeof uniqueRuns = []

  for (let start = 0; start < uniqueRuns.length; start += bucketSize) {
    const bucket = uniqueRuns.slice(start, start + bucketSize)
    let minIndex = 0
    let maxIndex = 0

    bucket.forEach((point, index) => {
      if (point.price < bucket[minIndex].price) minIndex = index
      if (point.price > bucket[maxIndex].price) maxIndex = index
    })

    const selectedIndexes = [...new Set([minIndex, maxIndex])].sort((a, b) => a - b)
    selectedIndexes.forEach((index) => sampled.push(bucket[index]))
  }

  return removeRepeatedPrices(sampled).map(({ entry }) => entry)
}

function groupByPeriod<T>(points: TimedPrice<T>[], period: PriceHistoryPeriod, pointLimit: number) {
  if (period === '15_days' || period === '1_month') {
    return groupByKey(points, (point) => new Date(point.timestamp).toISOString().slice(0, 10))
  }

  if (period === '3_months') {
    return groupByKey(points, (point) => {
      const date = new Date(point.timestamp)
      const day = date.getUTCDay() || 7
      date.setUTCDate(date.getUTCDate() - day + 1)
      return date.toISOString().slice(0, 10)
    })
  }

  const monthsPerBucket = period === '1_year' ? 1 : adaptiveMonthsPerBucket(points, pointLimit)
  return groupByKey(points, (point) => {
    const date = new Date(point.timestamp)
    const monthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth()
    return String(Math.floor(monthIndex / monthsPerBucket))
  })
}

function groupByKey<T>(points: TimedPrice<T>[], keyFor: (point: TimedPrice<T>) => string) {
  const groups = new Map<string, TimedPrice<T>[]>()
  points.forEach((point) => {
    const key = keyFor(point)
    const group = groups.get(key) ?? []
    group.push(point)
    groups.set(key, group)
  })
  return Array.from(groups.values())
}

function dailyExtremes<T>(points: TimedPrice<T>[]) {
  let minIndex = 0
  let maxIndex = 0

  points.forEach((point, index) => {
    if (point.price < points[minIndex].price) minIndex = index
    if (point.price > points[maxIndex].price) maxIndex = index
  })

  return [...new Set([minIndex, maxIndex])]
    .sort((a, b) => a - b)
    .map((index) => points[index])
}

function removeRepeatedPrices<T>(points: TimedPrice<T>[]) {
  return points.filter((point, index) => (
    index === 0 || !samePrice(point.price, points[index - 1].price)
  ))
}

function adaptiveMonthsPerBucket<T>(points: TimedPrice<T>[], pointLimit: number) {
  const monthsByBucket = [1, 3, 12, 36, 120, 360, 1_080, 3_240]

  return monthsByBucket.find((months) => {
    const keys = new Set(points.map((point) => {
      const date = new Date(point.timestamp)
      return Math.floor((date.getUTCFullYear() * 12 + date.getUTCMonth()) / months)
    }))
    return keys.size <= pointLimit
  }) ?? monthsByBucket[monthsByBucket.length - 1]
}

function samePrice(left: number, right: number) {
  return Math.abs(left - right) <= Number.EPSILON * Math.max(1, Math.abs(left), Math.abs(right)) * 4
}
