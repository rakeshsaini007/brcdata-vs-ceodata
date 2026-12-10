import { SHEET_NAMES } from '../config/appsScriptConfig';
import { ComparisonResult, MismatchType, RowComparison } from '../types/comparison';

function csvEscape(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatMismatchLabel(status: MismatchType): string {
  switch (status) {
    case 'matched':
      return 'Exact Match';
    case 'value_mismatch':
      return 'Value Mismatch';
    case 'case_whitespace':
      return 'Case / Whitespace Diff';
    case 'missing_in_brc':
      return `Missing in ${SHEET_NAMES.brc}`;
    case 'missing_in_uploaded':
      return `Missing in ${SHEET_NAMES.uploaded}`;
    case 'duplicate_key':
      return 'Duplicate Key';
  }
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getTimestampSlug(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}${pad(now.getMinutes())}`;
}

export function exportRowComparisonCsv(
  result: ComparisonResult,
  rowsToExport: RowComparison[],
  scopeLabel = 'filtered'
) {
  const baseHeaders = [
    result.keyColumnLabel,
    'Comparison Status',
    `${SHEET_NAMES.uploaded} Row #`,
    `${SHEET_NAMES.brc} Row #`,
    'Mismatched Cell Count',
    'Mismatched Columns',
  ];

  const cellHeaders = result.columns.flatMap((col) => [
    `${col.displayName} (${SHEET_NAMES.uploaded})`,
    `${col.displayName} (${SHEET_NAMES.brc})`,
  ]);

  const lines: string[] = [];
  lines.push([...baseHeaders, ...cellHeaders].map(csvEscape).join(','));

  for (const row of rowsToExport) {
    const baseValues = [
      row.keyValue,
      formatMismatchLabel(row.status),
      row.uploadedRowNumber ?? 'Not Found',
      row.brcRowNumber ?? 'Not Found',
      row.mismatchCount,
      row.mismatchedColumns.join('; '),
    ];

    const cellValues = row.cells.flatMap((cell) => [
      cell.uploadedValue,
      cell.brcValue,
    ]);

    lines.push([...baseValues, ...cellValues].map(csvEscape).join(','));
  }

  triggerDownload(
    '\uFEFF' + lines.join('\r\n'),
    `sheetsync_row_report_${scopeLabel}_${getTimestampSlug()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportCellDiscrepanciesCsv(
  result: ComparisonResult,
  rowsToExport: RowComparison[]
) {
  const headers = [
    result.keyColumnLabel,
    'Row Status',
    `${SHEET_NAMES.uploaded} Row #`,
    `${SHEET_NAMES.brc} Row #`,
    'Column Name',
    'Mismatch Type',
    `${SHEET_NAMES.uploaded} Value`,
    `${SHEET_NAMES.brc} Value`,
  ];

  const lines: string[] = [headers.map(csvEscape).join(',')];

  for (const row of rowsToExport) {
    if (row.status === 'matched') continue;

    if (row.status === 'missing_in_brc' || row.status === 'missing_in_uploaded') {
      lines.push(
        [
          row.keyValue,
          formatMismatchLabel(row.status),
          row.uploadedRowNumber ?? 'Not Found',
          row.brcRowNumber ?? 'Not Found',
          'All Columns (Row Missing)',
          formatMismatchLabel(row.status),
          row.status === 'missing_in_brc' ? 'Present in uploaded_data' : 'Missing',
          row.status === 'missing_in_uploaded' ? 'Present in BRC_data' : 'Missing',
        ]
          .map(csvEscape)
          .join(',')
      );
      continue;
    }

    const differingCells = row.cells.filter(
      (c) => c.status === 'value_mismatch' || c.status === 'case_whitespace'
    );

    if (differingCells.length === 0 && row.status === 'duplicate_key') {
      lines.push(
        [
          row.keyValue,
          formatMismatchLabel(row.status),
          row.uploadedRowNumber ?? 'Not Found',
          row.brcRowNumber ?? 'Not Found',
          result.keyColumnLabel,
          'Duplicate Key',
          'Duplicate entry',
          'Duplicate entry',
        ]
          .map(csvEscape)
          .join(',')
      );
      continue;
    }

    for (const cell of differingCells) {
      lines.push(
        [
          row.keyValue,
          formatMismatchLabel(row.status),
          row.uploadedRowNumber ?? 'Not Found',
          row.brcRowNumber ?? 'Not Found',
          cell.columnName,
          cell.status === 'case_whitespace'
            ? 'Case / Whitespace Diff'
            : 'Value Mismatch',
          cell.uploadedValue,
          cell.brcValue,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  triggerDownload(
    '\uFEFF' + lines.join('\r\n'),
    `sheetsync_cell_discrepancies_${getTimestampSlug()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportAuditJsonReport(
  result: ComparisonResult,
  rowsToExport: RowComparison[]
) {
  const payload = {
    generatedAt: new Date().toISOString(),
    comparedAt: result.comparedAt,
    sheets: SHEET_NAMES,
    keyColumn: result.keyColumnLabel,
    summary: result.summary,
    warnings: result.warnings,
    columnSummaries: result.columnSummaries,
    rows: rowsToExport,
  };

  triggerDownload(
    JSON.stringify(payload, null, 2),
    `sheetsync_audit_report_${getTimestampSlug()}.json`,
    'application/json;charset=utf-8;'
  );
}
