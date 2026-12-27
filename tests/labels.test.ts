import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detectContradictions } from "@/lib/contradictions";

describe("eval label file", () => {
  const { universe, logoUniverse, samples } = JSON.parse(readFileSync("eval/samples.json", "utf8"));
  it("has 20 samples and every category labelled exactly once", () => {
    expect(samples).toHaveLength(20);
    for (const s of samples) {
      const all = [...s.expected.confirmed, ...s.expected.unclear, ...s.expected.missing, ...(s.expected.notApplicable ?? [])];
      expect(new Set(all).size).toBe(all.length);
      expect(new Set(all)).toEqual(new Set(s.projectType === "logo_branding" ? logoUniverse : universe));
    }
  });
  it("contradiction labels match the deterministic detector (no API needed)", () => {
    for (const s of samples) expect([s.id, detectContradictions([s.text]).length]).toEqual([s.id, s.contradictions ?? 0]);
  });
});
