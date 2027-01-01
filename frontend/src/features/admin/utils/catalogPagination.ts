export const ADMIN_CATALOG_PAGE_SIZE = 10

export type CatalogPagination = {
  page: number
  per_page: number
  total_count: number
  total_pages: number
}

export function catalogListParams(filter: string, page: number) {
  return {
    filter: filter.trim(),
    page,
    per_page: ADMIN_CATALOG_PAGE_SIZE,
  }
}

export function catalogResultRange(pagination: CatalogPagination) {
  if (pagination.total_count === 0) return { from: 0, to: 0 }
  return {
    from: (pagination.page - 1) * pagination.per_page + 1,
    to: Math.min(pagination.page * pagination.per_page, pagination.total_count),
  }
}
