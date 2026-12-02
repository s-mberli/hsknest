# Dependency Audit Exception

- Advisory: https://github.com/advisories/GHSA-7589-6fvf-x4pw (Effect: ReDoS in
  `Schema.TemplateLiteral` compiled regex, affects `effect` <= 3.22.0).
- Affected packages: `effect` 3.21.0, reached through `@prisma/config` 6.19.3
  and `prisma` 6.19.3.
- Path: `prisma` -> `@prisma/config` -> `effect`. Prisma 6.19.3 pins `effect`
  to exactly 3.21.0 and is the last Prisma 6 release, so no patched version
  can be installed without moving to Prisma 7.
- Owner: s-mberli. Expires: 2027-03-02, UTC.
- Scope: production. `prisma` is a runtime dependency because the Docker
  entrypoint runs `prisma migrate deploy`. The vulnerable code is Prisma's
  command-line configuration loader, which reads this repository's own
  `prisma/schema.prisma` and environment variables. It does not process
  learner input, and the web server does not call it.
- Rationale: the advisory is a denial-of-service pattern in a schema helper
  that is never fed untrusted data here. Upgrading to Prisma 7 is a major
  change (generator, driver adapters, migration tooling) that should be done
  and tested as its own project, not squeezed into a release.
- Enforcement: `scripts/security-audit.ts` rejects every other high/critical
  advisory, any critical finding, any change of the pinned versions above
  (an upgrade of these packages ends the exception and forces a review), and
  an expired exception, as well as a malformed or failed audit response.
- Follow-up: remove the exception when Prisma ships a release that no longer
  depends on a vulnerable `effect`, or when moving to Prisma 7. Revisit before
  expiry. (`cross-spawn` was fixed by updating the lockfile to 7.1.2; it is not
  part of this exception.)
