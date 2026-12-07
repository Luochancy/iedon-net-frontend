/*
*******************************************************************
common/i18nContent.ts

Multi-language content parser.
Parses content blocks like <zh-CN>...</zh-CN><en-US>...</en-US>
and extracts the appropriate locale with fallback logic.

Copyright (C) 2026 Luochancy

Licensed under the GNU General Public License v3.0.
See the LICENSE file in the project root for details.
*******************************************************************
*/

// Regex to match language blocks: <locale>content</locale> (e.g. <zh-CN>, <en_US>, <en>, <zh>)
const LANG_BLOCK_RE = /<([a-zA-Z]{2}(?:[-_][a-zA-Z]{2})?)>([\s\S]*?)<\/\1>/g

// Fallback priority (normalized lowercase hyphenated): en first, then zh variants, then any
const FALLBACK_ORDER = ['en-us', 'en', 'zh-cn', 'zh-hk', 'zh']

const normalizeLocaleKey = (tag: string): string => tag.trim().replace(/_/g, '-').toLowerCase()

/**
 * Parse multi-language content and return the text for the given locale.
 *
 * Format example:
 *   <zh-CN>中文内容</zh-CN>
 *   <en-US>English content</en-US>
 *   <ja-JP>日本語コンテンツ</ja-JP>
 *
 * Fallback logic:
 *   1. Exact match for current locale (normalized: "zh_HK" matches "<zh-HK>")
 *   2. Language prefix match (e.g. "zh" for "zh-TW")
 *   3. English ("en-US" or "en")
 *   4. Chinese ("zh-CN" or "zh-HK" or "zh")
 *   5. First available block
 *
 * If the input contains no language blocks, return it as-is
 * (backward compatible with plain text / markdown).
 */
export function parseI18nContent(raw: string | null | undefined, locale: string): string {
    if (!raw || !raw.trim()) return ''

    // Collect all language blocks keyed by normalized locale tag
    const blocks = new Map<string, string>()
    let match: RegExpExecArray | null
    LANG_BLOCK_RE.lastIndex = 0
    while ((match = LANG_BLOCK_RE.exec(raw)) !== null) {
        blocks.set(normalizeLocaleKey(match[1]), match[2].trim())
    }

    // No language blocks found — return raw text (plain markdown)
    if (blocks.size === 0) return raw.trim()

    const normalizedLocale = normalizeLocaleKey(locale || '')

    // 1. Exact match (handles zh_HK <-> zh-HK and case differences)
    if (blocks.has(normalizedLocale)) return blocks.get(normalizedLocale)!

    // 2. Language prefix match (e.g. "zh" for "zh-TW")
    const langPrefix = normalizedLocale.split('-')[0]
    for (const [key, value] of blocks) {
        if (key.split('-')[0] === langPrefix) return value
    }

    // 3. Fallback to English / Chinese
    for (const key of FALLBACK_ORDER) {
        if (blocks.has(key)) return blocks.get(key)!
    }

    // 4. First available block
    return blocks.values().next().value || ''
}
