# ADR-0008: Transactional capacity & registration management

- **Status:** Accepted — implemented and proven in Phase 4 (2026-10-14)

## Context / problem
Concurrent registrations must never exceed capacity, and a user must never register twice for one occurrence (T-15) — including under retries and parallel requests.

## Options considered
1. **Single DB transaction:** lock occurrence row `FOR UPDATE` → check status/duplicate/`registered_count < capacity` → insert + increment. Plus DB backstops.
2. Atomic conditional `UPDATE occurrences SET registered_count = registered_count+1 WHERE id=? AND registered_count < capacity` then insert — fewer locks, trickier rollback pairing.
3. Application-level locks/Redis — extra infra, weaker guarantees; rejected.

## Decision
Option 1 as primary (option 2 acceptable if Phase 4 benchmarks demand it, with the same proofs). DB backstops regardless: partial unique index `unique(occurrence_id, user_id) where status='confirmed'`, and a `CHECK (registered_count <= capacity)`-style guard where expressible. Capacity decrease below confirmed count is rejected (`CAPACITY_BELOW_REGISTRATIONS`).

## Phase 4 validation (as built)

- Option 1 shipped: `registerForOccurrence` runs one transaction, locks the
  occurrence `FOR UPDATE`, checks published/scheduled/not-started, rejects a live
  duplicate, checks `registered_count < capacity`, inserts, then increments with a
  `registered_count < capacity` predicate. A unique-violation on
  `event_registrations_active_unique` maps to `ALREADY_REGISTERED`; a lost
  conditional update maps to `EVENT_FULL`.
- Integration evidence: 12 concurrent registrations for a 5-seat occurrence
  produced exactly 5×`201` and 7×`EVENT_FULL`, with the counter equal to the
  confirmed row count; cancelling freed a seat that a later registration took.
  The AC-EVENT 8 wording says 50; the shipped proof uses 12 parallel requests.
- Capacity decrease below the confirmed count returns
  `CAPACITY_BELOW_REGISTRATIONS`; per-occurrence edits carry `revision`.
- Registration is not attendance; no attendance row exists.

## Consequences
Correctness rests on one well-tested transaction; mandatory test: 50 parallel registrations against capacity 10 yield exactly 10 confirmed and consistent counts. Counter drift detection: reconciliation query in tests/admin diagnostics.
