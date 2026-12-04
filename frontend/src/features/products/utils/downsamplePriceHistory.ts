type DatedPrice = {
  created_at: string
  price: number | string
  provider?: string
}

export type PriceHistoryPeriod = '15_days' | '1_month' | '3_months' | '1_year' | 'all'

export const DEFAULT_MINIMUM_PRICE_WINDOW_MS = 60 * 60 * 1000

const DEFAULT_POINT_LIMITS: Record<PriceHistoryPeriod, number> = {
  '15_days': 120,
  '1_month': 240,
  '3_months': 60,
  '1_year': 60,
  all: 60,
}

type TimedPrice<T> = {
  entry: T
  index: number
  timestamp: number
  price: number
}

export function minimumPricePerWindow<T extends DatedPrice>(
  history: T[],
  windowMs = DEFAULT_MINIMUM_PRICE_WINDOW_MS,
): T[] {
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError('Price history window must be a positive number of milliseconds')
  }

  const sortedHistory = history
    .map((entry, index) => ({
      entry,
      index,
      timestamp: new Date(entry.created_at).getTime(),
      price: Number(entry.price),
    }))
    .filter(({ timestamp, price }) => Number.isFinite(timestamp) && Number.isFinite(price))
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index)

  const minimumByWindow = new Map<number, TimedPrice<T>>()
  sortedHistory.forEach((point) => {
    const windowKey = Math.floor(point.timestamp / windowMs)
    const currentMinimum = minimumByWindow.get(windowKey)
    if (!currentMinimum || point.price < currentMinimum.price) {
      minimumByWindow.set(windowKey, point)
    }
  })

  return [...minimumByWindow.values()]
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index)
    .map(({ entry }) => entry)
}

export function downsamplePriceHistory<T extends DatedPrice>(
  history: T[],
  period: PriceHistoryPeriod,
  maxPoints?: number,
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

  const pointLimit = Math.max(1, Math.floor(maxPoints ?? DEFAULT_POINT_LIMITS[period]))

  if (period === '15_days' || period === '1_month') {
    const uniqueRuns = removeRepeatedPrices(sortedHistory)
    const displayedPoints = uniqueRuns.length > pointLimit
      ? downsampleToLimit(uniqueRuns, pointLimit)
      : uniqueRuns
    return displayedPoints.map(({ entry }) => entry)
  }

  const maximumBucketCount = Math.max(1, Math.floor(pointLimit / 4))
  const periodGroups = groupByPeriod(sortedHistory, period, maximumBucketCount)
  const buckets = mergeGroups(periodGroups, maximumBucketCount)
  const representatives = buckets.flatMap((bucket) => bucketExtremes(bucket, pointLimit))
  const chronologicalPoints = representatives
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index)
  const uniqueRuns = removeRepeatedPrices(chronologicalPoints)

  return uniqueRuns.map(({ entry }) => entry)
}

function groupByPeriod<T>(points: TimedPrice<T>[], period: PriceHistoryPeriod, maximumBucketCount: number) {
  if (period === '3_months') {
    return groupByKey(points, (point) => {
      const date = new Date(point.timestamp)
      const day = date.getUTCDay() || 7
      date.setUTCDate(date.getUTCDate() - day + 1)
      return date.toISOString().slice(0, 10)
    })
  }

  const monthsPerBucket = period === '1_year' ? 1 : adaptiveMonthsPerBucket(points, maximumBucketCount)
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

function bucketExtremes<T>(points: TimedPrice<T>[], pointLimit: number) {
  if (points.length <= 1) return points

  let minIndex = 0
  let maxIndex = 0

  points.forEach((point, index) => {
    if (point.price < points[minIndex].price) minIndex = index
    if (point.price > points[maxIndex].price) maxIndex = index
  })

  const selectedIndexes = [...new Set([0, minIndex, maxIndex, points.length - 1])]
    .sort((a, b) => a - b)

  if (selectedIndexes.length <= pointLimit) {
    return selectedIndexes.map((index) => points[index])
  }
  if (pointLimit === 1) return [points[0]]
  if (pointLimit === 2) return [points[0], points[points.length - 1]]

  const interiorIndexes = selectedIndexes.filter(
    (index) => index !== 0 && index !== points.length - 1,
  )
  const mostExtremeIndex = interiorIndexes.reduce((bestIndex, index) => {
    const bestDeviation = Math.abs(points[bestIndex].price - points[0].price)
    const deviation = Math.abs(points[index].price - points[0].price)
    return deviation > bestDeviation ? index : bestIndex
  }, interiorIndexes[0])

  return [points[0], points[mostExtremeIndex], points[points.length - 1]]
}

function removeRepeatedPrices<T extends DatedPrice>(points: TimedPrice<T>[]) {
  return points.filter((point, index) => (
    index === 0 ||
    !samePrice(point.price, points[index - 1].price) ||
    point.entry.provider !== points[index - 1].entry.provider
  ))
}

function adaptiveMonthsPerBucket<T>(points: TimedPrice<T>[], maximumBucketCount: number) {
  const monthsByBucket = [1, 3, 12, 36, 120, 360, 1_080, 3_240]

  return monthsByBucket.find((months) => {
    const keys = new Set(points.map((point) => {
      const date = new Date(point.timestamp)
      return Math.floor((date.getUTCFullYear() * 12 + date.getUTCMonth()) / months)
    }))
    return keys.size <= maximumBucketCount
  }) ?? monthsByBucket[monthsByBucket.length - 1]
}

function mergeGroups<T>(groups: TimedPrice<T>[][], maximumGroupCount: number) {
  if (groups.length <= maximumGroupCount) return groups

  const groupSize = Math.ceil(groups.length / maximumGroupCount)
  const mergedGroups: TimedPrice<T>[][] = []
  for (let start = 0; start < groups.length; start += groupSize) {
    mergedGroups.push(groups.slice(start, start + groupSize).flat())
  }
  return mergedGroups
}

function downsampleToLimit<T extends DatedPrice>(points: TimedPrice<T>[], pointLimit: number) {
  const bucketCount = Math.max(1, Math.floor(pointLimit / 4))
  const bucketSize = Math.ceil(points.length / bucketCount)
  const sampled: TimedPrice<T>[] = []

  for (let start = 0; start < points.length; start += bucketSize) {
    sampled.push(...bucketExtremes(points.slice(start, start + bucketSize), pointLimit))
  }

  return removeRepeatedPrices(sampled)
}

function samePrice(left: number, right: number) {
  return Math.abs(left - right) <= Number.EPSILON * Math.max(1, Math.abs(left), Math.abs(right)) * 4
}
