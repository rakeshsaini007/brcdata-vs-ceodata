import { DEFAULT_KEY_COLUMN, SHEET_NAMES } from '../config/appsScriptConfig';
import {
  CellComparison,
  ColumnAuditSummary,
  ColumnDefinition,
  ComparisonOptions,
  ComparisonResult,
  MismatchType,
  NormalizedSheet,
  RawAppsScriptPayload,
  RowComparison,
} from '../types/comparison';

function cleanHeaderLabel(value: unknown, fallbackIndex: number): string {
  const str = String(value ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return str.length > 0 ? str : `Column ${fallbackIndex + 1}`;
}

function stringifyCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function normalizeForLooseCompare(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function findSheetEntry(
  container: Record<string, unknown>,
  targetName: string,
  aliases: string[]
): unknown {
  const candidates = [targetName, ...aliases].map((s) => s.toLowerCase());
  for (const [key, val] of Object.entries(container)) {
    if (candidates.includes(key.trim().toLowerCase())) {
      return val;
    }
  }
  return undefined;
}

export function extractSheetsFromPayload(payload: unknown): {
  uploadedRaw: unknown;
  brcRaw: unknown;
} {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(
      'Apps Script response must be a JSON object containing "uploaded_data" and "BRC_data".'
    );
  }

  const root = payload as RawAppsScriptPayload;

  if (typeof root.error === 'string' && root.error.trim().length > 0) {
    throw new Error(`Apps Script returned an error: ${root.error}`);
  }

  let source: Record<string, unknown> = root;
  if (root.sheets && typeof root.sheets === 'object' && !Array.isArray(root.sheets)) {
    source = root.sheets as Record<string, unknown>;
  } else if (root.data && typeof root.data === 'object' && !Array.isArray(root.data)) {
    source = root.data as Record<string, unknown>;
  }

  const uploadedRaw = findSheetEntry(source, SHEET_NAMES.uploaded, [
    'uploadedData',
    'uploaded',
  ]);
  const brcRaw = findSheetEntry(source, SHEET_NAMES.brc, ['brcData', 'brc']);

  if (uploadedRaw === undefined || brcRaw === undefined) {
    const foundKeys = Object.keys(source).join(', ') || 'none';
    throw new Error(
      `Could not find both "${SHEET_NAMES.uploaded}" and "${SHEET_NAMES.brc}" in the JSON response. Keys received: ${foundKeys}.`
    );
  }

  return { uploadedRaw, brcRaw };
}

export function normalizeSheetData(sheetName: string, raw: unknown): NormalizedSheet {
  if (!Array.isArray(raw)) {
    throw new Error(`Sheet "${sheetName}" must be an array of rows.`);
  }

  if (raw.length === 0) {
    return { name: sheetName, columns: [], rows: [] };
  }

  // Case 1: 2D array (first row = headers)
  if (Array.isArray(raw[0])) {
    const matrix = raw as unknown[][];
    const headerRow = matrix[0] ?? [];
    const maxCols = matrix.reduce(
      (max, row) => (Array.isArray(row) ? Math.max(max, row.length) : max),
      headerRow.length
    );

    const rawNames = Array.from({ length: maxCols }, (_, idx) =>
      cleanHeaderLabel(headerRow[idx], idx)
    );

    const nameCounts = new Map<string, number>();
    for (const name of rawNames) {
      const key = name.toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }

    const occurrenceTracker = new Map<string, number>();
    const columns: ColumnDefinition[] = rawNames.map((rawName, idx) => {
      const lower = rawName.toLowerCase();
      const occ = (occurrenceTracker.get(lower) ?? 0) + 1;
      occurrenceTracker.set(lower, occ);
      const isDuplicateName = (nameCounts.get(lower) ?? 0) > 1;
      const displayName = isDuplicateName ? `${rawName} (Col ${idx + 1})` : rawName;
      return {
        id: `${lower}__occ_${occ}`,
        rawName,
        displayName,
        index: idx,
        isDuplicateName,
      };
    });

    const rows: string[][] = [];
    for (let r = 1; r < matrix.length; r++) {
      const row = Array.isArray(matrix[r]) ? matrix[r] : [];
      const stringRow = Array.from({ length: maxCols }, (_, c) => stringifyCell(row[c]));
      const hasAnyContent = stringRow.some((cell) => cell.trim().length > 0);
      if (hasAnyContent) {
        rows.push(stringRow);
      }
    }

    return { name: sheetName, columns, rows };
  }

  // Case 2: Array of row objects
  if (typeof raw[0] === 'object' && raw[0] !== null) {
    const objects = raw as Record<string, unknown>[];
    const orderedKeys: string[] = [];
    const seenKeys = new Set<string>();

    for (const obj of objects) {
      if (!obj || typeof obj !== 'object') continue;
      for (const k of Object.keys(obj)) {
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          orderedKeys.push(k);
        }
      }
    }

    const columns: ColumnDefinition[] = orderedKeys.map((rawKey, idx) => {
      const clean = cleanHeaderLabel(rawKey, idx);
      return {
        id: `${clean.toLowerCase()}__occ_1`,
        rawName: rawKey,
        displayName: clean,
        index: idx,
        isDuplicateName: false,
      };
    });

    const rows: string[][] = [];
    for (const obj of objects) {
      if (!obj || typeof obj !== 'object') continue;
      const stringRow = orderedKeys.map((k) => stringifyCell(obj[k]));
      if (stringRow.some((cell) => cell.trim().length > 0)) {
        rows.push(stringRow);
      }
    }

    return { name: sheetName, columns, rows };
  }

  throw new Error(`Unsupported row format in sheet "${sheetName}".`);
}

export function detectDefaultKeyColumnId(columns: ColumnDefinition[]): string {
  if (columns.length === 0) return '__row_index__';
  const normalizedTarget = DEFAULT_KEY_COLUMN.trim().toLowerCase();
  const exact = columns.find((c) => c.rawName.trim().toLowerCase() === normalizedTarget);
  if (exact) return exact.id;
  const partial = columns.find((c) =>
    c.rawName.trim().toLowerCase().includes(normalizedTarget)
  );
  if (partial) return partial.id;
  return columns[0].id;
}

export function compareNormalizedSheets(
  uploaded: NormalizedSheet,
  brc: NormalizedSheet,
  options: ComparisonOptions
): ComparisonResult {
  const warnings: string[] = [];

  // Build unified column schema preserving duplicate header occurrences by id
  const unifiedColumns: ColumnDefinition[] = [];
  const uploadedColById = new Map<string, number>();
  const brcColById = new Map<string, number>();

  for (const col of uploaded.columns) {
    uploadedColById.set(col.id, col.index);
    unifiedColumns.push(col);
  }

  for (const col of brc.columns) {
    brcColById.set(col.id, col.index);
    if (!uploadedColById.has(col.id)) {
      unifiedColumns.push({
        ...col,
        index: unifiedColumns.length,
      });
    }
  }

  const uploadedMissingCols = brc.columns
    .filter((c) => !uploadedColById.has(c.id))
    .map((c) => c.displayName);
  const brcMissingCols = uploaded.columns
    .filter((c) => !brcColById.has(c.id))
    .map((c) => c.displayName);

  if (uploadedMissingCols.length > 0) {
    warnings.push(
      `Columns present only in ${SHEET_NAMES.brc}: ${uploadedMissingCols.join(', ')}`
    );
  }
  if (brcMissingCols.length > 0) {
    warnings.push(
      `Columns present only in ${SHEET_NAMES.uploaded}: ${brcMissingCols.join(', ')}`
    );
  }

  const useRowIndex = options.keyColumnId === '__row_index__';
  const keyColumn = unifiedColumns.find((c) => c.id === options.keyColumnId);
  const keyColumnLabel = useRowIndex
    ? 'Row Index'
    : keyColumn?.displayName ?? DEFAULT_KEY_COLUMN;

  interface IndexedRow {
    sheetRowNumber: number; // 1-based spreadsheet row (header = row 1, first data = row 2)
    row: string[];
  }

  const uploadedByKey = new Map<string, IndexedRow[]>();
  const brcByKey = new Map<string, IndexedRow[]>();
  const orderedKeys: string[] = [];
  const seenOrderedKeys = new Set<string>();

  const registerKey = (key: string) => {
    if (!seenOrderedKeys.has(key)) {
      seenOrderedKeys.add(key);
      orderedKeys.push(key);
    }
  };

  const uploadedKeyColIdx = keyColumn ? uploadedColById.get(keyColumn.id) : undefined;
  const brcKeyColIdx = keyColumn ? brcColById.get(keyColumn.id) : undefined;

  uploaded.rows.forEach((row, idx) => {
    const rawKey = useRowIndex
      ? `Row ${idx + 2}`
      : uploadedKeyColIdx !== undefined
        ? (row[uploadedKeyColIdx] ?? '').trim()
        : `Row ${idx + 2}`;
    const key = rawKey.length > 0 ? rawKey : `(Blank Row ${idx + 2})`;
    registerKey(key);
    const list = uploadedByKey.get(key) ?? [];
    list.push({ sheetRowNumber: idx + 2, row });
    uploadedByKey.set(key, list);
  });

  brc.rows.forEach((row, idx) => {
    const rawKey = useRowIndex
      ? `Row ${idx + 2}`
      : brcKeyColIdx !== undefined
        ? (row[brcKeyColIdx] ?? '').trim()
        : `Row ${idx + 2}`;
    const key = rawKey.length > 0 ? rawKey : `(Blank Row ${idx + 2})`;
    registerKey(key);
    const list = brcByKey.get(key) ?? [];
    list.push({ sheetRowNumber: idx + 2, row });
    brcByKey.set(key, list);
  });

  const colSummaryMap = new Map<string, ColumnAuditSummary>();
  for (const col of unifiedColumns) {
    colSummaryMap.set(col.id, {
      columnId: col.id,
      columnName: col.displayName,
      totalCompared: 0,
      matchedCount: 0,
      valueMismatchCount: 0,
      caseWhitespaceCount: 0,
    });
  }

  const rowComparisons: RowComparison[] = [];

  for (const key of orderedKeys) {
    const uList = uploadedByKey.get(key) ?? [];
    const bList = brcByKey.get(key) ?? [];
    const isDuplicate = uList.length > 1 || bList.length > 1;
    const pairCount = Math.max(uList.length, bList.length);

    for (let occ = 0; occ < pairCount; occ++) {
      const uEntry = uList[occ];
      const bEntry = bList[occ];

      const cells: CellComparison[] = [];
      let valueMismatchCount = 0;
      let caseWhitespaceCount = 0;
      const mismatchedColumns: string[] = [];

      for (const col of unifiedColumns) {
        const uIdx = uploadedColById.get(col.id);
        const bIdx = brcColById.get(col.id);
        const uVal = uEntry && uIdx !== undefined ? (uEntry.row[uIdx] ?? '') : '';
        const bVal = bEntry && bIdx !== undefined ? (bEntry.row[bIdx] ?? '') : '';

        let cellStatus: CellComparison['status'];

        if (!uEntry || !bEntry) {
          cellStatus = 'missing_side';
        } else if (uVal === bVal) {
          cellStatus = 'matched';
        } else if (normalizeForLooseCompare(uVal) === normalizeForLooseCompare(bVal)) {
          if (options.ignoreCaseAndWhitespace) {
            cellStatus = 'matched';
          } else {
            cellStatus = 'case_whitespace';
            caseWhitespaceCount++;
            mismatchedColumns.push(col.displayName);
          }
        } else {
          cellStatus = 'value_mismatch';
          valueMismatchCount++;
          mismatchedColumns.push(col.displayName);
        }

        if (uEntry && bEntry) {
          const colSum = colSummaryMap.get(col.id)!;
          colSum.totalCompared++;
          if (cellStatus === 'matched') {
            colSum.matchedCount++;
          } else if (cellStatus === 'case_whitespace') {
            colSum.caseWhitespaceCount++;
          } else if (cellStatus === 'value_mismatch') {
            colSum.valueMismatchCount++;
          }
        }

        cells.push({
          columnId: col.id,
          columnName: col.displayName,
          columnIndex: col.index,
          uploadedValue: uVal,
          brcValue: bVal,
          status: cellStatus,
        });
      }

      let rowStatus: MismatchType;
      if (isDuplicate) {
        rowStatus = 'duplicate_key';
      } else if (!bEntry) {
        rowStatus = 'missing_in_brc';
      } else if (!uEntry) {
        rowStatus = 'missing_in_uploaded';
      } else if (valueMismatchCount > 0) {
        rowStatus = 'value_mismatch';
      } else if (caseWhitespaceCount > 0) {
        rowStatus = 'case_whitespace';
      } else {
        rowStatus = 'matched';
      }

      rowComparisons.push({
        id: `${key}__${occ}`,
        keyValue: isDuplicate && pairCount > 1 ? `${key} (#${occ + 1})` : key,
        uploadedRowNumber: uEntry?.sheetRowNumber ?? null,
        brcRowNumber: bEntry?.sheetRowNumber ?? null,
        status: rowStatus,
        mismatchCount: valueMismatchCount + caseWhitespaceCount,
        caseWhitespaceCount,
        valueMismatchCount,
        mismatchedColumns,
        cells,
      });
    }
  }

  let matchedCount = 0;
  let valueMismatchRows = 0;
  let caseWhitespaceRows = 0;
  let missingInBrcRows = 0;
  let missingInUploadedRows = 0;
  let duplicateKeyRows = 0;
  let totalCellMismatches = 0;

  for (const r of rowComparisons) {
    totalCellMismatches += r.mismatchCount;
    switch (r.status) {
      case 'matched':
        matchedCount++;
        break;
      case 'value_mismatch':
        valueMismatchRows++;
        break;
      case 'case_whitespace':
        caseWhitespaceRows++;
        break;
      case 'missing_in_brc':
        missingInBrcRows++;
        break;
      case 'missing_in_uploaded':
        missingInUploadedRows++;
        break;
      case 'duplicate_key':
        duplicateKeyRows++;
        break;
    }
  }

  const discrepancyRowCount = rowComparisons.length - matchedCount;

  return {
    columns: unifiedColumns,
    rows: rowComparisons,
    columnSummaries: unifiedColumns.map((c) => colSummaryMap.get(c.id)!),
    summary: {
      totalRecords: rowComparisons.length,
      matchedCount,
      discrepancyRowCount,
      valueMismatchRows,
      caseWhitespaceRows,
      missingInBrcRows,
      missingInUploadedRows,
      duplicateKeyRows,
      totalCellMismatches,
      uploadedRowCount: uploaded.rows.length,
      brcRowCount: brc.rows.length,
      columnCount: unifiedColumns.length,
      isExactMatch: discrepancyRowCount === 0 && rowComparisons.length > 0 && warnings.length === 0,
    },
    keyColumnLabel,
    comparedAt: new Date().toISOString(),
    warnings,
  };
}
