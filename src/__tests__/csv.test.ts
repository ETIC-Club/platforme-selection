import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({
  HttpError: class extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));
import { parseCandidateCsv } from "@/lib/csv-import";
import { escapeCsv } from "@/lib/csv";
import { normalizeProjects, safeWebUrl } from "@/lib/candidate-content";
describe("candidate CSV validation", () => {
  it("preserves source record positions across blank and invalid records", () => {
    const result = parseCandidateCsv("nom,prenom,email\nA,One,a@example.test\n\nBad,Row,bad\nB,Two,b@example.test");
    expect(result.rows.map((row) => row.row)).toEqual([2, 5]);
    expect(result.errors[0].row).toBe(4);
  });
  it("normalizes imported JSON/text projects and rejects unsafe document URLs", () => {
    expect(normalizeProjects('[{"title":"App","description":"Built it","tags":["React"]}]')[0]).toEqual({ title: "App", description: "Built it", tags: ["React"] });
    expect(normalizeProjects("My imported project")[0].description).toBe("My imported project");
    expect(safeWebUrl("javascript:alert(1)")).toBeNull();
    expect(safeWebUrl("https://example.test/cv.pdf")).toBe("https://example.test/cv.pdf");
  });
  it("reports malformed rows individually and keeps valid rows", () => {
    const result = parseCandidateCsv(
      "nom,prenom,email\nAudit,Extra,bad@example.com,extra\nValid,Name,OK@Example.com\n",
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].email).toBe("ok@example.com");
    expect(result.failed).toBe(1);
    expect(result.errors[0].row).toBe(2);
  });
  it("counts invalid rows once and distinguishes duplicate rows", () => {
    const result = parseCandidateCsv(
      "nom,prenom,email\n,,bad\nGood,Name,a@example.com\nGood,Name,A@example.com",
    );
    expect(result.failed).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.rows).toHaveLength(1);
  });
  it("normalizes supported columns into a consistent profile", () => {
    const result = parseCandidateCsv(
      "nom,prenom,email,skills,cv,github,formation\nGood,Name,a@example.com,React|SQL,https://example.com/cv,https://github.com/test,ESI",
    );
    expect(result.rows[0].extraData).toMatchObject({
      competences: ["React", "SQL"],
      cvUrl: "https://example.com/cv",
      githubUrl: "https://github.com/test",
      education: "ESI",
    });
  });
});
describe("spreadsheet CSV export", () => {
  it.each(["=1+1", "+123", "-2+3", "@SUM(A1)", "\t=1+1"])(
    "neutralizes formula cells %s",
    (value) => {
      expect(escapeCsv(value)).toBe("\"'" + value + '"');
    },
  );
  it("escapes embedded quotes and preserves commas/newlines", () => {
    expect(escapeCsv('a,"b"\nc')).toBe('"a,""b""\nc"');
  });
});
