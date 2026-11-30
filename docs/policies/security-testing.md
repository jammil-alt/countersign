# Security testing policy

**Twelve Thirty-Four Consulting LLC, doing business as Mezonas**
**Draft for the owner to adopt.** Version 0.1 · Drafted 2026-11-30 · Owner: Jammil, Founder & CEO (security officer) · Not yet adopted

> This is a draft (`docs/pentest-plan.md`). It says how we test the product's security, when, and
> what a release needs. It takes effect when the owner adopts it: set the version to 1.0, the
> adoption date and the next review in the header, in the Record below and in `POLICIES`
> (`packages/core/src/compliance/controls.ts`).

## 1. Purpose and scope

This policy says how we test the product the way an attacker would, so weaknesses are found and
fixed before they reach clients. It covers the product in the `countersign` repository and the
environments it runs in: staging (`staging.mezonas.com`) and production (`app.mezonas.com`).

It adds to the information security policy (§6, vulnerabilities and patching) and the change
management policy (§5, from merge to production).

## 2. Roles

- **Security officer:** starts the tests before a release, signs each report, approves quick fixes
  and exceptions.
- **The pentest:** an automated test run by AI against a fixed, versioned catalog, then a
  time-limited search for what the catalog misses. It reports; it changes nothing.
- **Outside tester:** an independent firm, once a year (§8).

## 3. What we test and when

1. **The full pentest** runs on staging, signed in as test accounts in every role:
   - before each full production release, on the commit to be released;
   - once a month if no full release happened that month;
   - at any other time the security officer chooses.
2. **The release check** runs on production after every release. It only reads, and only touches
   the pentest's own empty clients.
3. **The weekly outside scan** of production continues as now (control CHG-7).
4. **Calibration:** before its results count, and every quarter or when its models or methods
   change, the pentest is run against copies of applications with known flaws that we run
   ourselves, including our own product with bugs planted in it, and scored on what it finds.
   It is never run against a site we don't own.

## 4. Rules of engagement

- Full attacks only on staging, and only on the pentest's own clients and accounts there.
- On production, only the release check: no writes, no attacks on load, nothing that reaches a
  client's data or tools.
- Never a real client's tools, and never a denial-of-service.
- The test's accounts and secrets are kept apart from production's. No production secret is given
  to the test.

## 5. Releases

1. **Staging deploys are not tested by this policy.** Merges to `main` and quick deploys of a branch
   reach staging as they do now, with no pentest, gate or wait.
2. **A full release** (a `vX.Y.0` tag) deploys to production only with a passing report for its
   exact commit: every catalog case ran on that commit, by a pentest whose last calibration
   passed; the security officer signed it; and no critical or high finding is open in what it
   ships, unless accepted as an exception (§10).
3. **A quick fix** (a `vX.Y.Z` tag, Z of 1 or more) doesn't wait for a full pentest. It is a fix
   to a bug, a security finding or an incident in what production runs, with no new feature and no
   migration. It is built from the production release tag, goes through a pull request with its
   checks, runs on staging, and is approved by the security officer. If it touches sign-in, client
   isolation, approvals, webhooks, tokens and secrets, or the MCP connector, the catalog's cases for
   that area pass on staging first. The release check runs after it. The next full pentest covers it.
4. **Emergencies** follow the change management policy §6.

## 6. Findings

- Every finding is recorded with its severity and a way to reproduce it.
- It is fixed within the information security policy's deadlines (§6): critical 7 days, high 30,
  medium and low at the next monthly update.
- A critical finding confirmed in production is also handled as an incident.
- A finding is closed only when a later test passes. The test that reproduces it stays in the
  automated checks.

## 7. Reports and evidence

- Each run produces a report: the date, the commit tested, the catalog version, every case's
  result, the findings, a retest of the open ones, and how much of production it covered.
- The security officer signs each report.
- Reports, findings and their fixes are kept for at least the length of the audit period.

## 8. Independent test

An outside firm tests the product once a year, and before the first SOC 2 report. The AI pentest
doesn't replace it. Its findings follow §6.

## 9. Review

The security officer reviews this policy and the catalog every year with the other policies, and
the catalog whenever a finding shows a case missing.

## 10. Exceptions

An exception needs the security officer's written approval, a reason and an end date.

## Record

| Date | Version | Change | Approved |
|---|---|---|---|
| 2026-11-30 | 0.1 | First draft, for the owner to adopt | Not yet |
