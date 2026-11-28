# ADR-0011: MinIO storage & media-access policy

- **Status:** Accepted (Phase 5)

## Context / problem
Avatars, event covers, community images must be stored safely: no public buckets by accident, no MIME spoofing, crawler-friendly public covers without exposing private media (T-12).

## Options considered
1. **MinIO (S3-compatible) private buckets; app-mediated uploads; short-lived signed URLs** for private media; explicitly-public derivative bucket/paths only for published covers/avatars.
2. Local filesystem on the VPS — backup/path coupling, no signing; rejected.
3. External S3/CDN from day one — cost/vendor dependency before need; adapter makes it possible later.

## Decision
Option 1, accessed through the `media` module (S3 adapter port). Upload rules in SECURITY-BASELINE §6 (images only, content-sniffed, size cap, random keys, SVG excluded in MVP). Public SEO/OG images use the public derivative path only after publication. Media rows carry status so orphan cleanup and account-deletion flows can find files (ERD).

## Consequences
Bucket policies become part of the deployment checklist + a boot-time/deploy-time verification (anonymous listing denied test). Backup includes MinIO data (operations plan).

## Phase 5 implementation notes
The storage port is `server/services/media/storage.ts` with two adapters: `MinIO` (`MEDIA_DRIVER=minio`, the only production choice) and `memory` (local development and tests; production boot rejects it). Uploads are app-mediated and content-sniffed; object keys are server-generated under `purpose/user/uuid.ext`; reads go through `GET /api/v1/media/:id/content`, which re-checks community/event visibility on every request and never exposes a bucket. Public covers are app-mediated rather than a public derivative bucket; if a CDN/public derivative is added later it must be a separate, explicitly published asset. There is no derivative pipeline or orphan sweep yet, and no Docker daemon was available to exercise the MinIO adapter in this environment — it is covered by configuration tests and the port contract, not by an integration test against a live bucket.
