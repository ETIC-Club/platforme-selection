import { GoogleAuth } from "google-auth-library";
import { HttpError } from "./auth";

export function spreadsheetIdFromUrl(value: string | null | undefined) {
  const match = value?.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)(?:[/?#]|$)/);
  if (!match) throw new HttpError(400, "Configurez le lien du Google Sheet initial dans l’événement.");
  return match[1];
}

// Called when an admin saves an event, so a typo is caught immediately instead of
// at export time. An empty value is allowed (the link can be added later).
export function normalizeSheetUrl(value: string): string {
  const url = value.trim();
  if (url && !/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+(?:[/?#]|$)/.test(url))
    throw new HttpError(400, "Lien Google Sheet invalide. Format attendu : https://docs.google.com/spreadsheets/d/…");
  return url;
}

// A single atomic batch creates the tab and writes literal strings. Retrying the
// same export checks its stored tab ID before sending another batch.
export async function writeSelectionTab(input: { spreadsheetId: string; sheetId: number; title: string; values: string[][] }) {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    throw new HttpError(503, "Export Google Sheets non configuré. Ajoutez les identifiants du compte de service et partagez le fichier avec ce compte.");
  let credentials;
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try { credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON); }
    catch { throw new HttpError(503, "Les identifiants Google Sheets sont invalides."); }
  }
  const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"], ...(credentials ? { credentials } : {}) });
  const client = await auth.getClient();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${input.spreadsheetId}`;
  const metadata = await client.request<{ sheets?: Array<{ properties: { sheetId: number; title: string } }> }>({ url: `${url}?fields=sheets.properties`, timeout: 30000 });
  const existing = metadata.data.sheets?.find((sheet) => sheet.properties.sheetId === input.sheetId);
  if (existing) {
    if (existing.properties.title !== input.title) throw new HttpError(409, "Identifiant d’onglet déjà utilisé. Créez un nouvel export.");
    return;
  }
  await client.request({ url: `${url}:batchUpdate`, method: "POST", timeout: 30000, data: {
    requests: [
      { addSheet: { properties: { sheetId: input.sheetId, title: input.title, gridProperties: { rowCount: Math.max(1000, input.values.length), columnCount: 4 } } } },
      { updateCells: { start: { sheetId: input.sheetId, rowIndex: 0, columnIndex: 0 },
        rows: input.values.map((row) => ({ values: row.map((value) => ({ userEnteredValue: { stringValue: value } })) })), fields: "userEnteredValue" } },
    ],
  } });
}
