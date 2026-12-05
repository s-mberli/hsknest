import { describe, expect, it } from "vitest";
import { auditFailures, AUDIT_EXCEPTION } from "@/lib/auditPolicy";

const NOW = new Date("2026-12-03T00:00:00Z");
const packages = {
  "node_modules/effect": { version: "3.21.0" },
  "node_modules/@prisma/config": { version: "6.19.3" },
  "node_modules/prisma": { version: "6.19.3" },
};
const report = {
  auditReportVersion: 2,
  vulnerabilities: {
    effect: { severity: "high", nodes: ["node_modules/effect"],
      via: [{ url: AUDIT_EXCEPTION.advisory, severity: "high" }] },
    "@prisma/config": { severity: "high", nodes: ["node_modules/@prisma/config"], via: ["effect"] },
    prisma: { severity: "high", nodes: ["node_modules/prisma"], via: ["@prisma/config"] },
  },
  metadata: { vulnerabilities: { total: 3 } },
};
describe("dependency audit gate", () => {
  it("allows only the documented Prisma 6 / effect chain", () => {
    expect(auditFailures(report, packages, NOW)).toEqual([]);
  });
  it("blocks the exception once it has expired", () => {
    expect(auditFailures(report, packages, new Date("2027-03-03"))).toEqual(["effect", "@prisma/config", "prisma"]);
  });
  it("blocks other advisories and changed versions (an upgrade ends the exception)", () => {
    const other = structuredClone(report);
    other.vulnerabilities.effect.via[0] = { url: "https://github.com/advisories/OTHER", severity: "high" };
    expect(auditFailures(other, packages, NOW)).toContain("effect");
    expect(auditFailures(report, { ...packages, "node_modules/effect": { version: "3.22.0" } }, NOW)).toContain("effect");
    expect(auditFailures(report, { ...packages, "node_modules/prisma": { version: "6.19.4" } }, NOW)).toEqual(["prisma"]);
  });
  it("does not cover packages outside the pinned set", () => {
    const extra = { ...report, vulnerabilities: { ...report.vulnerabilities,
      lodash: { severity: "high", nodes: ["node_modules/lodash"],
        via: [{ url: AUDIT_EXCEPTION.advisory, severity: "high" }] } } };
    expect(auditFailures(extra, { ...packages, "node_modules/lodash": { version: "4.0.0" } }, NOW)).toEqual(["lodash"]);
  });
  it("rejects registry errors rather than passing", () => {
    expect(() => auditFailures({ error: "registry unavailable" }, packages, NOW)).toThrow();
  });
  it("blocks a critical escalation and other transitive sources", () => {
    const critical = structuredClone(report);
    critical.vulnerabilities.effect.severity = "critical";
    expect(auditFailures(critical, packages, NOW)).toContain("effect");
    const expanded = { ...report, vulnerabilities: { ...report.vulnerabilities,
      prisma: { severity: "high", nodes: ["node_modules/prisma"], via: ["@prisma/config", "other"] },
    } };
    expect(auditFailures(expanded, packages, NOW)).toEqual(["prisma"]);
  });
});
