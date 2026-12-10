export const APPS_SCRIPT_CODE_GS = `function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var uploadedSheet = ss.getSheetByName('uploaded_data');
  var brcSheet = ss.getSheetByName('BRC_data');

  if (!uploadedSheet || !brcSheet) {
    return ContentService
      .createTextOutput(JSON.stringify({
        error: 'Both "uploaded_data" and "BRC_data" tabs must exist in this spreadsheet.'
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // getDisplayValues() preserves leading zeros (e.g. "000101", "001") and exact formatted text
  var payload = {
    uploaded_data: uploadedSheet.getDataRange().getDisplayValues(),
    BRC_data: brcSheet.getDataRange().getDisplayValues(),
    fetchedAt: new Date().toISOString()
  };

  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}`;
