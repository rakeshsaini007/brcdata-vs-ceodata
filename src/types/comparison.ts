export type MismatchType =
  | 'matched'
  | 'value_mismatch'
  | 'case_whitespace'
  | 'missing_in_brc'
  | 'missing_in_uploaded'
  | 'duplicate_key';

export type FilterType =
  | 'all'
  | 'all_discrepancies'
  | Exclude<MismatchType, 'matched'>
  | 'matched';

export interface ColumnDefinition {
  id: string;
  rawName: string;
  displayName: string;
  index: number;
  isDuplicateName: boolean;
}

export interface NormalizedSheet {
  name: string;
  columns: ColumnDefinition[];
  rows: string[][];
}

export interface CellComparison {
  columnId: string;
  columnName: string;
  columnIndex: number;
  uploadedValue: string;
  brcValue: string;
  status: 'matched' | 'value_mismatch' | 'case_whitespace' | 'missing_side';
}

export interface RowComparison {
  id: string;
  keyValue: string;
  uploadedRowNumber: number | null;
  brcRowNumber: number | null;
  status: MismatchType;
  mismatchCount: number;
  caseWhitespaceCount: number;
  valueMismatchCount: number;
  mismatchedColumns: string[];
  cells: CellComparison[];
}

export interface ColumnAuditSummary {
  columnId: string;
  columnName: string;
  totalCompared: number;
  matchedCount: number;
  valueMismatchCount: number;
  caseWhitespaceCount: number;
}

export interface ComparisonSummary {
  totalRecords: number;
  matchedCount: number;
  discrepancyRowCount: number;
  valueMismatchRows: number;
  caseWhitespaceRows: number;
  missingInBrcRows: number;
  missingInUploadedRows: number;
  duplicateKeyRows: number;
  totalCellMismatches: number;
  uploadedRowCount: number;
  brcRowCount: number;
  columnCount: number;
  isExactMatch: boolean;
}

export interface ComparisonOptions {
  keyColumnId: string; // '__row_index__' or a ColumnDefinition.id
  ignoreCaseAndWhitespace: boolean;
}

export interface ComparisonResult {
  columns: ColumnDefinition[];
  rows: RowComparison[];
  columnSummaries: ColumnAuditSummary[];
  summary: ComparisonSummary;
  keyColumnLabel: string;
  comparedAt: string;
  warnings: string[];
}

export type RawAppsScriptPayload = Record<string, unknown>;
