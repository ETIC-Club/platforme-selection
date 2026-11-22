// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("google-auth-library", () => ({ GoogleAuth: class { async getClient() { return { request: mocks.request }; } } }));
vi.mock("@/lib/auth", () => ({ HttpError: class extends Error { constructor(public status: number, message: string) { super(message); } } }));
import { spreadsheetIdFromUrl, writeSelectionTab } from "@/lib/google-sheets";
const input = { spreadsheetId: "test-id", sheetId: 12345, title: "Selection test", values: [["Nom", "Prénom", "Email", "Téléphone"], ["=DANGEROUS()", "Test", "test@example.test", "+213000000"]] };
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", '{}'); vi.stubEnv("GOOGLE_APPLICATION_CREDENTIALS", ""); });
afterEach(() => vi.unstubAllEnvs());
describe("Google Sheets export boundary", () => {
  it("creates the tab and writes all contact cells atomically as literal strings", async () => {
    mocks.request.mockResolvedValueOnce({ data: { sheets: [] } }).mockResolvedValueOnce({ data: {} });
    await writeSelectionTab(input);
    expect(mocks.request).toHaveBeenCalledTimes(2);
    const batch = mocks.request.mock.calls[1][0];
    expect(batch.url).toBe("https://sheets.googleapis.com/v4/spreadsheets/test-id:batchUpdate");
    expect(batch.data.requests[0].addSheet.properties).toMatchObject({ sheetId: 12345, title: "Selection test" });
    expect(batch.data.requests[1].updateCells.rows[1].values[0]).toEqual({ userEnteredValue: { stringValue: "=DANGEROUS()" } });
    expect(batch.data.requests[1].updateCells.rows[1].values).toHaveLength(4);
  });
  it("recognizes an already completed atomic export on retry", async () => {
    mocks.request.mockResolvedValue({ data: { sheets: [{ properties: { sheetId: 12345, title: "Selection test" } }] } });
    await writeSelectionTab(input); expect(mocks.request).toHaveBeenCalledTimes(1);
  });
  it("rejects collisions with unrelated sheet tabs", async () => {
    mocks.request.mockResolvedValue({ data: { sheets: [{ properties: { sheetId: 12345, title: "Existing data" } }] } });
    await expect(writeSelectionTab(input)).rejects.toMatchObject({ status: 409 });
  });
  it("reports missing credentials without attempting network access", async () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "");
    await expect(writeSelectionTab(input)).rejects.toMatchObject({ status: 503 });
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("only accepts a Google spreadsheet URL", () => {
    expect(spreadsheetIdFromUrl("https://docs.google.com/spreadsheets/d/abc_123/edit#gid=0")).toBe("abc_123");
    expect(() => spreadsheetIdFromUrl("https://attacker.example/spreadsheets/d/abc")).toThrow();
  });
});
