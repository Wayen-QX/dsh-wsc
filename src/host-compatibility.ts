/** The declared DSH host range and runtime baseline for this release. */
export const SUPPORTED_DSH_RANGE = '>=0.3.0-rc.1 <=0.3.0-rc.3'
export const SUPPORTED_NODE_RANGE = '^24.22.3 || >=26.13.1'

interface ParsedVersion {
  major: number
  minor: number
  patch: number
  prerelease: readonly string[] | undefined
}

const DSH_FLOOR: ParsedVersion = { major: 0, minor: 3, patch: 0, prerelease: ['rc', '1'] }
const DSH_CEILING: ParsedVersion = { major: 0, minor: 3, patch: 0, prerelease: ['rc', '3'] }

function parseVersion(version: string): ParsedVersion | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version)
  if (match === null) return undefined
  const prerelease = match[4] === undefined ? undefined : match[4].split('.')
  if (prerelease !== undefined && prerelease.some(identifier => identifier === '')) return undefined
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease }
}

function compareIdentifiers(a: string, b: string): number {
  const numericA = /^\d+$/.test(a)
  const numericB = /^\d+$/.test(b)
  if (numericA && numericB) return Number(a) - Number(b)
  if (numericA !== numericB) return numericA ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}

function comparePrerelease(a: readonly string[] | undefined, b: readonly string[] | undefined): number {
  // A release sorts after every prerelease with the same major.minor.patch.
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    if (index >= a.length) return -1
    if (index >= b.length) return 1
    const order = compareIdentifiers(a[index]!, b[index]!)
    if (order !== 0) return order
  }
  return 0
}

function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  if (a.patch !== b.patch) return a.patch - b.patch
  return comparePrerelease(a.prerelease, b.prerelease)
}

/**
 * Whether a DSH version satisfies `>=0.3.0-rc.1 <=0.3.0-rc.3` as the Host
 * evaluates it (`includePrerelease: true`). The package manifest's
 * `engines.dsh` is the install-time gate; this mirrors it for tests and
 * diagnostics.
 * @param version - a concrete DSH version string.
 * @returns true for the declared 0.3 prerelease range.
 */
export function isSupportedDshVersion(version: string): boolean {
  const parsed = parseVersion(version)
  if (parsed === undefined) return false
  return compareVersions(parsed, DSH_FLOOR) >= 0 && compareVersions(parsed, DSH_CEILING) <= 0
}

/**
 * Whether a Node version satisfies `^24.22.3 || >=26.13.1`.
 * @param version - a Node version with or without a leading `v`.
 * @returns true for a supported runtime.
 */
export function isSupportedNodeVersion(version: string): boolean {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version)
  if (match === null) return false
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  if (major === 24) return minor > 22 || (minor === 22 && patch >= 3)
  if (major === 26) return minor > 13 || (minor === 13 && patch >= 1)
  return major > 26
}
