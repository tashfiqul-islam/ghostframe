// The landing page's structured data (schema.org, JSON-LD): the site, for the name a search result shows, and the
// plugin as a SoftwareApplication from the facts. No offers and no rating: ghostframe has neither, so it earns no rich
// result, and the data stays honest for the other readers (stack.md, SEO and AEO). A JSON-LD block is data, not a
// script, so neither the CSP nor the script budget counts it (build/headers).
import type { Facts } from '../facts/facts'

export interface JsonLdOptions {
  /** The site's origin, from src/site.ts. */
  origin: string
  /** The landing page's description, from the site's words. */
  description: string
}

/** The JSON text for the landing page's `<script type="application/ld+json">`. */
export function landingJsonLd(facts: Facts, { origin, description }: JsonLdOptions): string {
  const url = `${origin}/`
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: 'ghostframe', url },
      {
        '@type': 'SoftwareApplication',
        name: 'ghostframe',
        description,
        applicationCategory: 'DeveloperApplication',
        softwareVersion: facts.version,
        license: facts.licence,
        url,
        codeRepository: facts.repository,
        softwareRequirements: `Claude Code ${facts.claudeCode.from} or later, below ${facts.claudeCode.below}`
      }
    ]
  }
  // Inside <script>, "</script>" would end the block: "<" as its JSON escape keeps the same value.
  return JSON.stringify(data).replaceAll('<', '\\u003c')
}
