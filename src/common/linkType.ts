/*
*******************************************************************
common/linkType.ts

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
*/
import type { IxInterfaceMeta, RouterMetadata } from './packetHandler'

export const IX_LINK_TYPE_PREFIX = 'ix:'
export const IX_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/

export const STANDARD_LINK_TYPE_SHORT_LABELS: Record<string, string> = {
  wireguard: 'WG',
  openvpn: 'OVPN',
  ipsec: 'IPSec',
  gre: 'GRE',
  ip6gre: 'GRE6',
  direct: 'Direct',
}

export function extractIxId(linkType?: string | null): string | null {
  if (!linkType || !linkType.startsWith(IX_LINK_TYPE_PREFIX)) return null
  const id = linkType.slice(IX_LINK_TYPE_PREFIX.length)
  return IX_ID_REGEX.test(id) ? id : null
}

export function isIxLinkType(linkType?: string | null): boolean {
  return extractIxId(linkType) !== null
}

export function isDirectLikeLinkType(linkType?: string | null): boolean {
  return linkType === 'direct' || isIxLinkType(linkType)
}

export function findRouterIxMeta(
  router?: RouterMetadata | null,
  linkType?: string | null
): IxInterfaceMeta | null {
  const id = extractIxId(linkType)
  if (!id || !router?.metric?.ixInterfaces) return null
  return router.metric.ixInterfaces.find((ix) => ix.id === id) || null
}

export function formatIxName(rawName: string): string {
  const name = rawName.trim()
  if (!name) return 'IX'
  return /\bix\b|ix$|[-_]ix\b|\w+ix[-_]/i.test(name) ? name : `IX · ${name}`
}

export function resolveSessionLocalIps(
  router?: RouterMetadata | null,
  linkType?: string | null,
  sessionData?: any
): { ipv4: string; ipv6: string; ipv6LinkLocal: string } {
  if (isDirectLikeLinkType(linkType)) {
    const directIps =
      sessionData && typeof sessionData === 'object'
        ? sessionData?.directLocalIps
        : null
    const ixMeta = findRouterIxMeta(router, linkType)
    if (directIps || ixMeta) {
      return {
        ipv4: directIps?.ipv4 || ixMeta?.ipv4 || '',
        ipv6: directIps?.ipv6 || ixMeta?.ipv6 || '',
        ipv6LinkLocal: directIps?.ipv6LinkLocal || ixMeta?.ipv6LinkLocal || '',
      }
    }
  }
  return {
    ipv4: router?.ipv4 || '',
    ipv6: router?.ipv6 || '',
    ipv6LinkLocal: router?.ipv6LinkLocal || '',
  }
}

export function getLinkTypeDisplayLabel(
  t: (key: string) => string,
  linkType: string,
  router?: RouterMetadata | null,
  sessionData?: any
): string {
  const ixId = extractIxId(linkType)
  if (ixId) {
    const dataName =
      sessionData && typeof sessionData === 'object'
        ? sessionData?.directLocalIps?.ixName
        : undefined
    const routerMeta = findRouterIxMeta(router, linkType)
    return formatIxName(dataName || routerMeta?.name || ixId)
  }
  const key = `pages.peering.${linkType}`
  const translated = t(key)
  return translated !== key
    ? translated
    : linkType.charAt(0).toUpperCase() + linkType.slice(1)
}

export function getLinkTypeShortLabel(
  linkType: string,
  router?: RouterMetadata | null
): string {
  const ixId = extractIxId(linkType)
  if (ixId) {
    const routerMeta = findRouterIxMeta(router, linkType)
    return formatIxName(routerMeta?.name || ixId)
  }
  return STANDARD_LINK_TYPE_SHORT_LABELS[linkType] || linkType
}
