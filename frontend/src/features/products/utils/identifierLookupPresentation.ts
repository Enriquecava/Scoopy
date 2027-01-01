export type IdentifierLookupResult = {
  identifiers: readonly unknown[]
}

export function hasSuccessfulIdentifier(results: readonly IdentifierLookupResult[]) {
  return results.some((result) => result.identifiers.length > 0)
}
