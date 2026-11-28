# ADR-0019: Centralized brand configuration & design tokens

- **Status:** Accepted requirement (brief); **implemented in Phase 2** (see the Implementation record below)

## Context / problem
The product name, tagline, palette, typography, and logo must be changeable centrally — renaming or re-skinning cannot be a codebase-wide hunt (BRAND §5).

## Options considered
1. **Single brand-config module + design tokens:** names/taglines (fa/en), logo asset references, color/typography tokens feeding CSS custom properties (light+dark); DB `system_settings` optional override for non-secret display strings only (decided Phase 2). Emails/SMS templates, PWA manifest, SEO defaults all read from this config.
2. Env-var-per-string config — scattered, untyped; rejected as primary.
3. Hardcoded brand strings — explicitly forbidden; rejected.

## Decision
Option 1. Initial tokens = BRAND §4 provisional palette (`#E56C43`, `#253D35`, `#F7F4ED`, `#252925`) with dark-theme tokens derived and contrast-verified in Phase 2. Components reference semantic tokens (`brand.primary`, `surface.background`), never raw hex values or the literal product name.

## Consequences
A Phase 2 lint/review rule: no hardcoded brand strings/hex colors in components. White-labeling beyond a single brand is **not** an MVP goal — config exists for changeability, not multi-tenancy.

## Implementation record (Phase 2)

Decision 1 is implemented; the option 1 "DB `system_settings` override" is **not**
used and remains deliberately unbuilt (it would be a product-domain table, which
Phase 2 excludes).

- Identity — `app/config/brand.ts` (fa/en names, taglines, message, mark glyph,
  theme colours, accent) → `runtimeConfig.public.brand` → `useBrand()`. No
  component contains the product name as a literal.
- Tokens — `app/assets/css/tokens.css` holds the full primitive and semantic
  layers for **both** themes, documented in `docs/design/DESIGN-TOKENS.md`;
  Tailwind consumes them through `@theme inline` in `main.css`, so components use
  semantic utilities (`bg-raised`, `text-muted`, `border-strong`).
- Enforcement — `scripts/token-check.mjs` (`pnpm tokens:check`, part of
  `pnpm check`) asserts that every required token resolves in both themes, that
  18 documented colour pairs meet WCAG 2.2 AA, that the brand module's accent and
  theme colours still match the CSS tokens, and that no UI component hardcodes
  the product name. This is the "lint/review rule" promised above, as a test
  rather than a convention.
- Fonts — Vazirmatn (fa) and Inter (la), both variable and **self-hosted** under
  `app/assets/fonts/` with `unicode-range` splits; no third-party font host.
