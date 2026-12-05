import { z } from "zod";

const severity = z.enum(["info", "low", "moderate", "high", "critical"]);
const advisory = z.object({ url: z.string(), severity });
const reportSchema = z.object({
  auditReportVersion: z.literal(2),
  vulnerabilities: z.record(z.string(), z.object({
    severity,
    via: z.array(z.union([z.string(), advisory])),
    nodes: z.array(z.string()).min(1),
  })),
  metadata: z.object({ vulnerabilities: z.object({ total: z.number() }) }),
});

// The one documented exception (see docs/DEPENDENCY-EXCEPTIONS.md): Prisma 6's
// command-line tooling pins `effect` 3.21.0, which has a ReDoS advisory, and
// Prisma 6 has no patched release. Every pinned version below must match the
// lockfile exactly, so any upgrade of these packages ends the exception and
// forces a fresh review. Re-review by the expiry date.
export const AUDIT_EXCEPTION = {
  advisory: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
  expires: "2027-03-02T00:00:00Z",
  owner: "s-mberli",
  // The affected chain ships in the runtime image (`prisma migrate deploy`),
  // so production installs are allowed for exactly these packages.
  production: true,
  versions: {
    "node_modules/effect": "3.21.0",
    "node_modules/@prisma/config": "6.19.3",
    "node_modules/prisma": "6.19.3",
  } as Record<string, string>,
};

export function auditFailures(
  input: unknown,
  packages: Record<string, { version?: string; dev?: boolean }>,
  now = new Date()
): string[] {
  const report = reportSchema.parse(input);
  function excepted(name: string, visited = new Set<string>()): boolean {
    if (now >= new Date(AUDIT_EXCEPTION.expires) || visited.has(name)) return false;
    const item = report.vulnerabilities[name];
    if (!item || item.via.length === 0 || item.severity === "critical") return false;
    const next = new Set(visited).add(name);
    return item.nodes.every((node) =>
      (AUDIT_EXCEPTION.production || packages[node]?.dev === true) &&
      packages[node]?.version === AUDIT_EXCEPTION.versions[node]) &&
      item.via.every((via) => typeof via === "string" ? excepted(via, next) :
        via.url === AUDIT_EXCEPTION.advisory && via.severity === "high");
  }
  return Object.entries(report.vulnerabilities)
    .filter(([name, item]) => ["high", "critical"].includes(item.severity) && !excepted(name))
    .map(([name]) => name);
}
