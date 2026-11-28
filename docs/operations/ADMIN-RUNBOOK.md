# Administration runbook (Phase 7)

Operational guide for the organizer and admin workspaces. The API is the source of
truth; the UI never grants a permission the server does not re-check. See
API-CONTRACTS §12 for request/response shapes and SECURITY-BASELINE for controls.

## 1. Granting platform admin

There is no API or UI that grants `is_platform_admin`; this is deliberate
(ADR-0006). On a trusted host, after identity verification, set the flag in the
database and audit the grant out of band:

```sql
-- Replace the phone with the operator's E.164 number.
UPDATE users SET is_platform_admin = true, updated_at = now()
WHERE phone = '+98912...' AND status = 'active';
```

Never grant admin to a shared or unverified account. Demote with the same command
and a written reason in the change ticket. Existing admin sessions are not
automatically revoked on demotion; revoke them via the user's session list or
account suspension if needed.

## 2. Daily queues

1. **Overview** (`/admin`) — real counts only. A large `pendingReview` or `open`
   number is a queue-age signal, not a trend metric.
2. **Organizers** (`/admin/organizers`) — filter `pending`. Verify only after
   checking the request context. Rejection requires a note for the next operator.
3. **Events** (`/admin/events`) — filter `pending_review`. Approve, or reject with a
   reason. Admins do not edit event content.
4. **Communities** (`/admin/communities`) — approve publications; suspend only with
   a reason.
5. **Reports** (`/admin/reports`) — read the safe target preview (never a DM body),
   hide/restore post or comment content where needed, then resolve the report.
6. **Audit** (`/admin/audit`) — spot-check that each action you took has exactly one
   row. The feed is append-only from the application.

## 3. Account suspension

Use it for abuse, fraud or a verified safety request. Before confirming:

- The dialog states the consequences: all sessions end, sign-in stops, future
  confirmed registrations are cancelled, and organizers receive count-only notice.
- A reason is required. It is stored on `users.suspended_reason` for operators; the
  audit row records only `hasExplanation` plus counts.
- You cannot suspend yourself or another platform admin. Those are `400`/`409`.

After suspension, verify the outcome: the person's session answers `401`, the
registration row is `cancelled_by_event`, and the occurrence counter dropped.
Restoration re-enables sign-in but **does not recreate** cancelled registrations.
Tell the person to register again if capacity allows.

## 4. Organizer capability suspension

Separate from account suspension. Use it when the organizer must stop creating or
managing events/communities but the account itself is not being suspended.

- Workspace writes answer `403 ORGANIZER_SUSPENDED`.
- Already-published events stay live. If they must leave discovery, use the event
  moderation action separately (unpublish or cancel), which notifies registrants.
- Verification notes are admin-only and never published.
- `new` vs `established` trust controls automatic publication. Changing trust does
  not change verification; use both deliberately.

## 5. Event moderation

- **Unpublish** removes the event from discovery/public pages and keeps
  registrations. The organizer may fix the issue and resubmit.
- **Cancel** cancels future sessions and notifies confirmed registrants and the
  organizer. It is not a delete and cannot be undone from the queue.
- Admins cannot edit event title/description/location, register on behalf, read DMs
  or export attendees.

## 6. Review settings

`/admin/settings` exposes exactly two non-secret booleans:

| Key | Default | Effect |
|---|---|---|
| `review.events_require_review` | `false` | Every event submission waits for admin approval, including established organizers. |
| `review.communities_require_review` | `false` | Every community publication waits for admin approval. |

There is no setting for payments, secrets, SMTP, SMS or VAPID. Those remain
environment variables. Every change is audited by key and previous/next value.

Taxonomy categories and cities are deactivated, never deleted, because events and
communities reference them.

## 7. Audit and privacy

- `GET /api/v1/admin/audit-logs` returns actor, action, target, timestamp and a
  minimal metadata map. It never returns an IP hash, token, OTP, password or
  free-text reason.
- The audit writer rejects secret-shaped or free-text metadata at runtime. If a new
  call site 500s with "unsafe audit metadata", move the explanation to the affected
  row and record only a boolean/count/enum in metadata.
- Audit rows are append-only at the application level. Database-role hardening is a
  Phase 8 item; do not add update/delete paths.

## 8. Troubleshooting

| Symptom | Meaning / action |
|---|---|
| `/admin` answers `404` | You are not signed in as a platform admin. The page intentionally hides its existence. |
| `403 FORBIDDEN` from an admin route | Server-side authorization refused the call. Check the account flag and session. |
| `403 ORGANIZER_SUSPENDED` | The capability is suspended; the account is not. Restore the capability if appropriate. |
| `409 INVALID_STATE_TRANSITION` | The row moved on (already suspended, not pending verification, already cancelled). Refresh the queue. |
| `cannot_suspend_self` / `cannot_suspend_platform_admin` | Deliberate guard; do not work around it with SQL. |
| Settings `400 unknown_setting` | Only the registry keys are writable. Add a setting only through code, docs and tests. |

## 9. Out of scope

Payments, paid tickets, refunds, settlements, bulk attendee export, admin event
editing, DM reading and a second-approver workflow do not exist. Do not promise
them to users; they require a product decision and a new phase.
