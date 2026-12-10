/**
 * ============================================================================
 * GOOGLE APPS SCRIPT CONFIGURATION
 * ============================================================================
 * Paste your deployed Google Apps Script Web App URL below.
 * Ensure your Apps Script is deployed as a Web App with access set to
 * "Anyone" (so this React dashboard can fetch JSON directly without CORS auth walls).
 */

export const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwqbR3PRCpbwhCvQ4TCL7ihhnveT6aHQan0yO_xUpNP3fFM9_0s7yU1KptGXxcOTOq5/exec';

export const SHEET_NAMES = {
  uploaded: 'uploaded_data',
  brc: 'BRC_data',
} as const;

export const DEFAULT_KEY_COLUMN = 'EB NO';

export function isAppsScriptUrlConfigured(): boolean {
  const trimmed = APPS_SCRIPT_URL.trim();
  return (
    trimmed.length > 0 &&
    !trimmed.includes('YOUR_APPS_SCRIPT_DEPLOYMENT_ID') &&
    /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(trimmed)
  );
}
