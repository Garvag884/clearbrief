import { describe, it, expect } from "vitest";
import { buildAnalysis } from "@/lib/analyze";
import { DEMO_SAMPLES, demoCandidatesFor, pickSample } from "@/lib/demo";

describe("six built-in demo samples", () => {
  it("has 6 samples; each verifies with expected drops and shows confirmed + missing", () => {
    expect(DEMO_SAMPLES).toHaveLength(6);
    DEMO_SAMPLES.forEach((s, i) => {
      const a = buildAnalysis(s.text, s.projectType ?? "website", s.candidates, true);
      expect(a.items.some((x) => x.status === "confirmed")).toBe(true);
      expect(a.items.some((x) => x.status === "missing")).toBe(true);
      expect(a.rejected).toBe(i === 0 || i === 2 ? 1 : 0);
    });
  });
  it("pickSample returns a built-in sample and demoCandidatesFor finds it", () => {
    for (let i = 0; i < 20; i++) expect(demoCandidatesFor(pickSample())).not.toBeNull();
    expect(demoCandidatesFor("some other text")).toBeNull();
  });
});
