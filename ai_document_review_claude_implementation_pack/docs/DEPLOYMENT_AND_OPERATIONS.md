# Deployment and Operations

## Environments
Separate development, staging, production. No real applicant data in local dev by default. Do not copy production data to staging without approval and de-identification controls.

## Hybrid deployment
Keep files/core processing in customer-controlled or approved private infrastructure by default. External AI is opt-in per tenant/data class. Make processing location/provider visible to authorized admins.

## Containers/config
Use reproducible minimal containers; non-root where practical; pinned dependencies and lockfiles; secrets not baked into images/build args; readiness/liveness; resource limits for OCR/PDF workers; scale workers separately where supported.

## Migrations
Back up before production migration; test against production-like copy; use expand/contract for incompatible changes; no destructive production data changes in routine deploy. Verify rollback/forward recovery. Verify connection pool and tenant context.

## Jobs
Bounded retries, dead-letter/failed-job inspection, timeouts, concurrency limits, idempotency. Monitor queue depth, oldest job age, duration, failure rate. Safe retry must not duplicate business effects.

## Observability
Track request rate/latency/errors; queue depth/wait/retries; pipeline duration/completion; OCR/extraction metrics by language/type; provider latency/failure/cost; storage growth; security/privileged events. No document contents or unnecessary PII in telemetry.

## Recovery and release
Define RPO/RTO with customer. Back up DB, object metadata/content, keys/config, and operational config. Test restores periodically. No production deploy until release checklist, monitoring, backup verification, human risk acceptance, and rollback/recovery are ready.
