# Production Troubleshooting — Dorehami

Start with the smallest signal: `docker compose ps`, then `/api/health`
(liveness), `/api/ready` (database + migrations), then logs. Do not restart
blindly; a restart hides the evidence and may interrupt a migration.

| Symptom | First checks | Likely cause / action |
|---|---|---|
| App container restarts immediately | `docker compose logs app`; look for `config.validated` or a variable name | Missing/invalid env, mock SMS in production, or `MEDIA_DRIVER=memory`. Fix `.env.production`; never print values. |
| `/api/health` 200, `/api/ready` 503 | `docker compose exec postgres pg_isready`; migration status | Database unreachable or migrations not recorded. Run the one-shot `migrate`; inspect the DB network. |
| `migrate` exits non-zero | Its JSON/log line; do not start the new app | Migration failed and rolled back. Follow `MIGRATIONS.md`; restore only if schema is inconsistent. |
| `502 Bad Gateway` | `docker compose ps app`; `logs proxy`; `/api/health` | App unhealthy or wrong upstream. Check app health, `APP_UPSTREAM=app:3000`, and that only the proxy publishes 80/443. |
| `504 Gateway Timeout` | `$upstream_response_time` in Nginx JSON logs | Slow DB query or app event loop. Check Postgres locks/CPU; do not raise timeouts before finding the cause. |
| HTTPS certificate error / Nginx won't start | `docker compose logs proxy`; cert paths | Certificate missing/expired or domain mismatch. Re-run certbot; ensure `/srv/dorehami/deploy/letsencrypt/live/$DOMAIN/{fullchain,privkey}.pem` exist. |
| HTTP does not redirect | `curl -I http://$DOMAIN/` | Port 80 blocked or proxy not running. Check firewall and `docker compose ps proxy`. |
| Requests from real clients share one rate-limit key | `TRUST_PROXY_HEADERS`; Nginx config | The proxy must overwrite `X-Forwarded-For` with `$remote_addr` (it does). Never enable trust on a directly reachable app. |
| OTP requests return 502 | Kavenegar credentials/account balance; provider status | Provider failure is surfaced honestly (`502 PROVIDER_UNAVAILABLE`), never faked. Rotate/fix credentials, restart, test one authorized number. |
| OTP always 429 | phone/IP budgets; `RATE_LIMIT_WINDOW_SECONDS` | Expected abuse protection. Investigate before raising; a looser limit increases SMS spend. |
| Login works, sessions drop | `SESSION_SECRET` changed? system clock? | Rotating the secret invalidates sessions by design. Check host time sync. |
| Images 404 / broken | `scripts/minio-check.mjs`; bucket policy; object keys | MinIO down, bucket missing, or bucket made public/removed. Images were never public; use signed URLs. |
| Disk full | `df -h`; `docker system df`; backup directory | Log rotation (10 MB × 5 per service), old backups, MinIO data. Never delete the only backup or `down -v`. |
| Backup fails | `pg_dump` version, DB reachability, disk, age recipient | The script exits non-zero and leaves no final file. Fix and rerun; alert rather than rotating old backups away. |
| Restore fails checksum | Do not restore. Compare off-host copy. | Transfer corruption or tampering. Preserve both artifacts; retrieve another copy. |
| Container recreation loses data | `docker compose ps -a`; volume names; `docker volume ls` | `down -v` was used, or the project name changed. Never use `down -v` on production. |
| Push notifications stop | VAPID keys, `push_subscriptions.status`, outbox errors | Expired subscriptions are revoked; provider 404/410 is normal. Check keys were not rotated without re-subscription. |

## Safe commands

```bash
docker compose --env-file .env.production -f compose.yaml -f compose.prod.yaml ps
docker compose --env-file .env.production -f compose.yaml -f compose.prod.yaml logs --tail=200 app
curl -fsS https://$DOMAIN/api/ready
node scripts/smoke-test.mjs
node scripts/minio-check.mjs
node scripts/db-migrate.mjs --dry-run
```

## What never to do

- `docker compose down -v` on production.
- `git checkout` an old release to roll back; use the recorded **digest**.
- Make the MinIO bucket public to "fix" images.
- Paste `.env.production`, cookies, OTPs or signed media URLs into an issue.
- Claim recovery until `/api/ready` and the smoke test pass.
