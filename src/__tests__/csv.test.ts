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
import { categoricalColumns, compareRanking, evaluationScore, parseTrackQuotas, trackValueOf } from "@/lib/tracks";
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
  it("keeps every CSV column verbatim as the source of truth", () => {
    const result = parseCandidateCsv(
      "nom,prenom,email,skills,cv\nGood,Name,a@example.com,React|SQL,https://example.com/cv",
    );
    expect(result.headers).toEqual(["nom", "prenom", "email", "skills", "cv"]);
    expect(result.rows[0].extraData).toEqual({ nom: "Good", prenom: "Name", email: "a@example.com", skills: "React|SQL", cv: "https://example.com/cv" });
  });
  it("reads a Google Forms export: accents, line breaks, repeated headers and look-alike e-mail columns", () => {
    const csv = [
      'Horodateur,Adresse e-mail,Nom,Prénom,Numéro de téléphone,Addresse mail de votre binôme,"A quelle formation désirez-vous assister? \n",Lien vers votre profil Github ,Lien vers votre profil Github ',
      "11/12/2026 22:34:34,S.Doe@Example.test,Doe,Sam,0550000000,friend@example.test,Agentic AI,,https://github.com/sam",
      "11/12/2026 22:40:00,ali@example.test,,,,,Web Back-end,https://github.com/ali,",
    ].join("\n");
    const result = parseCandidateCsv(csv);
    expect(result.headers).toEqual(["Horodateur", "Adresse e-mail", "Nom", "Prénom", "Numéro de téléphone", "Addresse mail de votre binôme",
      "A quelle formation désirez-vous assister?", "Lien vers votre profil Github", "Lien vers votre profil Github (2)"]);
    expect(result.identity).toEqual({ email: ["Adresse e-mail"], nom: ["Nom"], prenom: ["Prénom"], telephone: ["Numéro de téléphone"] });
    expect(result.rows[0]).toMatchObject({ email: "s.doe@example.test", nom: "Doe", prenom: "Sam", telephone: "0550000000" });
    expect(result.rows[0].extraData).toMatchObject({ "A quelle formation désirez-vous assister?": "Agentic AI", "Lien vers votre profil Github (2)": "https://github.com/sam" });
    // Only the e-mail is required: a row without a name is still a valid application.
    expect(result.rows[1]).toMatchObject({ email: "ali@example.test", nom: null, prenom: null });
  });
  it("refuses a file without any e-mail column, naming the columns it found", () => {
    expect(() => parseCandidateCsv("Nom,Prénom\nDoe,Sam")).toThrow(/Aucune colonne e-mail.*Nom, Prénom/);
  });
});
describe("participant groups and ranking", () => {
  it("offers only categorical columns as a split and counts their values", () => {
    const rows = [{ Formation: "AI", Bio: "a" }, { Formation: "AI", Bio: "b" }, { Formation: "UI/UX", Bio: "c" }, { Bio: "d" }];
    // Free text with all-distinct answers is not a choice question, whatever the file size.
    expect(categoricalColumns(["Formation", "Bio"], rows).map((c) => c.column)).toEqual(["Formation"]);
    const many = Array.from({ length: 25 }, (_, i) => ({ Formation: i % 2 ? "AI" : "Web", Bio: `answer ${i}` }));
    expect(categoricalColumns(["Formation", "Bio"], many)).toEqual([{ column: "Formation", values: [{ value: "AI", count: 12 }, { value: "Web", count: 13 }].sort((a, b) => b.count - a.count) }]);
  });
  it("scores decisions and ranks best first, undecided last, ties by registration order", () => {
    expect(evaluationScore(["accepter", "en_attente"])).toMatchObject({ score: 75, accepts: 1, pending: 1, rejects: 0, decided: 2 });
    expect(evaluationScore([null]).score).toBeNull();
    const ranked = [
      { id: "none", ...evaluationScore([]), order: 0 },
      { id: "half", ...evaluationScore(["accepter", "rejeter"]), order: 1 },
      { id: "top-late", ...evaluationScore(["accepter", "accepter"]), order: 3 },
      { id: "top-early", ...evaluationScore(["accepter", "accepter"]), order: 2 },
    ].sort(compareRanking);
    expect(ranked.map((r) => r.id)).toEqual(["top-early", "top-late", "half", "none"]);
  });
  it("reads group values and quotas defensively", () => {
    expect(trackValueOf({ Formation: " AI " }, "Formation")).toBe("AI");
    expect(trackValueOf({ Formation: "" }, "Formation")).toBeNull();
    expect(parseTrackQuotas({ AI: 16, Web: -1, UX: "16" })).toEqual({ AI: 16 });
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
