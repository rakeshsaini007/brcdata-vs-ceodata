import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Code2,
  CopyCheck,
  Download,
  FileSpreadsheet,
  FileWarning,
  Printer,
  RefreshCw,
  Search,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppsScriptGuideModal } from './components/AppsScriptGuideModal';
import { RowDetailPanel } from './components/RowDetailPanel';
import {
  APPS_SCRIPT_URL,
  isAppsScriptUrlConfigured,
  SHEET_NAMES,
} from './config/appsScriptConfig';
import {
  SAMPLE_DISCREPANCY_PAYLOAD,
  SAMPLE_MATCHING_PAYLOAD,
} from './data/sampleSheets';
import {
  ComparisonResult,
  FilterType,
  MismatchType,
  NormalizedSheet,
  RowComparison,
} from './types/comparison';
import {
  exportAuditJsonReport,
  exportCellDiscrepanciesCsv,
  exportRowComparisonCsv,
  formatMismatchLabel,
} from './utils/exportReport';
import {
  compareNormalizedSheets,
  detectDefaultKeyColumnId,
  extractSheetsFromPayload,
  normalizeSheetData,
} from './utils/sheetComparator';

type WorkspaceTab = 'rows' | 'cells' | 'columns';
type DataSourceMode = 'live' | 'sample_discrepancies' | 'sample_match';

function StatusBadge({ status }: { status: MismatchType }) {
  switch (status) {
    case 'matched':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          Exact Match
        </span>
      );
    case 'value_mismatch':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
          Value Mismatch
        </span>
      );
    case 'case_whitespace':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 whitespace-nowrap">
          <FileWarning className="h-3.5 w-3.5 text-amber-600" />
          Case / Space
        </span>
      );
    case 'missing_in_brc':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-orange-200 bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-900 whitespace-nowrap">
          <UserMinus className="h-3.5 w-3.5 text-orange-600" />
          Missing in {SHEET_NAMES.brc}
        </span>
      );
    case 'missing_in_uploaded':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-900 whitespace-nowrap">
          <UserPlus className="h-3.5 w-3.5 text-blue-600" />
          Missing in {SHEET_NAMES.uploaded}
        </span>
      );
    case 'duplicate_key':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-900 whitespace-nowrap">
          <CopyCheck className="h-3.5 w-3.5 text-purple-600" />
          Duplicate Key
        </span>
      );
  }
}

export default function App() {
  const urlConfigured = isAppsScriptUrlConfigured();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('rows');
  const [sourceMode, setSourceMode] = useState<DataSourceMode>(
    urlConfigured ? 'live' : 'sample_discrepancies'
  );
  const [uploadedSheet, setUploadedSheet] = useState<NormalizedSheet | null>(null);
  const [brcSheet, setBrcSheet] = useState<NormalizedSheet | null>(null);
  const [keyColumnId, setKeyColumnId] = useState<string>('');
  const [ignoreCaseAndWhitespace, setIgnoreCaseAndWhitespace] = useState<boolean>(false);

  const [filterType, setFilterType] = useState<FilterType>('all');
  const [columnFilter, setColumnFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [selectedRow, setSelectedRow] = useState<RowComparison | null>(null);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);

  const applyPayload = useCallback(
    (payload: unknown, mode: DataSourceMode) => {
      const { uploadedRaw, brcRaw } = extractSheetsFromPayload(payload);
      const uNorm = normalizeSheetData(SHEET_NAMES.uploaded, uploadedRaw);
      const bNorm = normalizeSheetData(SHEET_NAMES.brc, brcRaw);

      setUploadedSheet(uNorm);
      setBrcSheet(bNorm);
      setSourceMode(mode);
      setKeyColumnId((prev) => {
        if (prev === '__row_index__') return prev;
        const stillExists =
          uNorm.columns.some((c) => c.id === prev) ||
          bNorm.columns.some((c) => c.id === prev);
        return stillExists ? prev : detectDefaultKeyColumnId(uNorm.columns);
      });
      setFilterType('all');
      setColumnFilter('all');
      setErrorMsg(null);
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    },
    []
  );

  const fetchLiveSheets = useCallback(async () => {
    if (!isAppsScriptUrlConfigured()) {
      setErrorMsg(
        'Apps Script URL is still set to the placeholder in src/config/appsScriptConfig.ts.'
      );
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const separator = APPS_SCRIPT_URL.includes('?') ? '&' : '?';
      const requestUrl = `${APPS_SCRIPT_URL}${separator}_t=${Date.now()}`;
      const response = await fetch(requestUrl, {
        method: 'GET',
        redirect: 'follow',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${response.statusText}) from Apps Script.`);
      }

      const contentType = response.headers.get('content-type') ?? '';
      const rawText = await response.text();
      let parsed: unknown;

      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new Error(
          contentType.includes('text/html') || rawText.trim().startsWith('<')
            ? 'Apps Script returned HTML instead of JSON. Make sure "Who has access" is set to "Anyone" in Deploy > Manage deployments.'
            : 'Apps Script response was not valid JSON.'
        );
      }

      applyPayload(parsed, 'live');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to fetch data from Google Apps Script.';
      setErrorMsg(message);
    } finally {
      setIsLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    if (urlConfigured) {
      void fetchLiveSheets();
    } else {
      applyPayload(SAMPLE_DISCREPANCY_PAYLOAD, 'sample_discrepancies');
    }
  }, [urlConfigured, fetchLiveSheets, applyPayload]);

  const comparisonResult: ComparisonResult | null = useMemo(() => {
    if (!uploadedSheet || !brcSheet) return null;
    return compareNormalizedSheets(uploadedSheet, brcSheet, {
      keyColumnId: keyColumnId || detectDefaultKeyColumnId(uploadedSheet.columns),
      ignoreCaseAndWhitespace,
    });
  }, [uploadedSheet, brcSheet, keyColumnId, ignoreCaseAndWhitespace]);

  const filteredRows = useMemo(() => {
    if (!comparisonResult) return [];
    const query = searchQuery.trim().toLowerCase();

    return comparisonResult.rows.filter((row) => {
      if (filterType === 'all_discrepancies' && row.status === 'matched') {
        return false;
      } else if (
        filterType !== 'all' &&
        filterType !== 'all_discrepancies' &&
        row.status !== filterType
      ) {
        return false;
      }

      if (columnFilter !== 'all') {
        const targetCell = row.cells.find((c) => c.columnId === columnFilter);
        if (
          !targetCell ||
          (targetCell.status !== 'value_mismatch' &&
            targetCell.status !== 'case_whitespace')
        ) {
          return false;
        }
      }

      if (query.length > 0) {
        const keyMatch = row.keyValue.toLowerCase().includes(query);
        const cellMatch = row.cells.some(
          (c) =>
            c.uploadedValue.toLowerCase().includes(query) ||
            c.brcValue.toLowerCase().includes(query)
        );
        if (!keyMatch && !cellMatch) return false;
      }

      return true;
    });
  }, [comparisonResult, filterType, columnFilter, searchQuery]);

  const cellDiscrepancies = useMemo(() => {
    const items: Array<{
      id: string;
      row: RowComparison;
      columnId: string;
      columnName: string;
      mismatchLabel: string;
      kind: 'value_mismatch' | 'case_whitespace' | 'missing_in_brc' | 'missing_in_uploaded' | 'duplicate_key';
      uploadedValue: string;
      brcValue: string;
    }> = [];

    for (const row of filteredRows) {
      if (row.status === 'matched') continue;

      if (row.status === 'missing_in_brc' || row.status === 'missing_in_uploaded') {
        items.push({
          id: `${row.id}__missing_row`,
          row,
          columnId: '__row__',
          columnName: 'Entire Row',
          mismatchLabel: formatMismatchLabel(row.status),
          kind: row.status,
          uploadedValue:
            row.status === 'missing_in_brc'
              ? `Present (Row ${row.uploadedRowNumber})`
              : 'Missing',
          brcValue:
            row.status === 'missing_in_uploaded'
              ? `Present (Row ${row.brcRowNumber})`
              : 'Missing',
        });
        continue;
      }

      const differingCells = row.cells.filter(
        (c) => c.status === 'value_mismatch' || c.status === 'case_whitespace'
      );

      if (differingCells.length === 0 && row.status === 'duplicate_key') {
        items.push({
          id: `${row.id}__dup`,
          row,
          columnId: '__dup__',
          columnName: comparisonResult?.keyColumnLabel ?? 'Key',
          mismatchLabel: 'Duplicate Key',
          kind: 'duplicate_key',
          uploadedValue: row.uploadedRowNumber ? `Row ${row.uploadedRowNumber}` : 'Absent',
          brcValue: row.brcRowNumber ? `Row ${row.brcRowNumber}` : 'Absent',
        });
        continue;
      }

      for (const cell of differingCells) {
        if (columnFilter !== 'all' && cell.columnId !== columnFilter) continue;
        items.push({
          id: `${row.id}__${cell.columnId}`,
          row,
          columnId: cell.columnId,
          columnName: cell.columnName,
          mismatchLabel:
            cell.status === 'case_whitespace' ? 'Case / Whitespace' : 'Value Mismatch',
          kind: cell.status === 'case_whitespace' ? 'case_whitespace' : 'value_mismatch',
          uploadedValue: cell.uploadedValue,
          brcValue: cell.brcValue,
        });
      }
    }

    return items;
  }, [filteredRows, columnFilter, comparisonResult]);

  const filterOptions: Array<{ id: FilterType; label: string; count: number }> = useMemo(() => {
    if (!comparisonResult) return [];
    const s = comparisonResult.summary;
    return [
      { id: 'all', label: 'All Rows', count: s.totalRecords },
      { id: 'all_discrepancies', label: 'Discrepancies', count: s.discrepancyRowCount },
      { id: 'value_mismatch', label: 'Value Mismatch', count: s.valueMismatchRows },
      { id: 'case_whitespace', label: 'Case / Space', count: s.caseWhitespaceRows },
      { id: 'missing_in_brc', label: `Missing in ${SHEET_NAMES.brc}`, count: s.missingInBrcRows },
      {
        id: 'missing_in_uploaded',
        label: `Missing in ${SHEET_NAMES.uploaded}`,
        count: s.missingInUploadedRows,
      },
      { id: 'duplicate_key', label: 'Duplicate Key', count: s.duplicateKeyRows },
      { id: 'matched', label: 'Matched', count: s.matchedCount },
    ];
  }, [comparisonResult]);

  const handleLoadSample = (mode: 'sample_discrepancies' | 'sample_match') => {
    applyPayload(
      mode === 'sample_match' ? SAMPLE_MATCHING_PAYLOAD : SAMPLE_DISCREPANCY_PAYLOAD,
      mode
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand wordmark — Concise nav links — 1 Primary action */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('rows');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SheetSync Audit
          </a>

          <nav
            aria-label="Comparison views"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => setActiveTab('rows')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'rows'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Row Comparison
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cells')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'cells'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Cell Discrepancies
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('columns')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'columns'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Column Summary
            </button>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="border-b-2 border-transparent py-1 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Apps Script Setup
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => (urlConfigured ? void fetchLiveSheets() : setGuideOpen(true))}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              {urlConfigured ? (isLoading ? 'Syncing...' : 'Sync Sheets') : 'Connect Sheet'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
        {/* Workspace Header + Inline Unboxed Metadata */}
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
              {SHEET_NAMES.uploaded} vs {SHEET_NAMES.brc} Comparison
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span>
                Source:{' '}
                {sourceMode === 'live'
                  ? 'Live Google Apps Script'
                  : sourceMode === 'sample_match'
                    ? 'Sample Preview (100% Match)'
                    : 'Sample Preview (With Discrepancies)'}
              </span>
              {comparisonResult && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {comparisonResult.summary.uploadedRowCount} rows in {SHEET_NAMES.uploaded}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {comparisonResult.summary.brcRowCount} rows in {SHEET_NAMES.brc}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{comparisonResult.summary.columnCount} columns</span>
                </>
              )}
              {lastSyncedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Updated {lastSyncedAt}</span>
                </>
              )}
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5">
            {/* Mobile view selector */}
            <div className="flex md:hidden items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('rows')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  activeTab === 'rows' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Rows
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cells')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  activeTab === 'cells' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Cells
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('columns')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                  activeTab === 'columns'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Columns
              </button>
            </div>

            {comparisonResult && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4 text-slate-600" />
                  Export Report
                </button>

                {exportMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setExportMenuOpen(false)}
                    />
                    <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
                      <button
                        type="button"
                        onClick={() => {
                          exportRowComparisonCsv(
                            comparisonResult,
                            filteredRows,
                            filterType
                          );
                          setExportMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <span>Row Comparison (CSV)</span>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {filteredRows.length} rows
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportCellDiscrepanciesCsv(comparisonResult, filteredRows);
                          setExportMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <span>Cell Discrepancy Log (CSV)</span>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {cellDiscrepancies.length} diffs
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportAuditJsonReport(comparisonResult, filteredRows);
                          setExportMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <span>Full Audit Bundle (JSON)</span>
                        <span className="font-mono text-xs text-slate-400">.json</span>
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          window.print();
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-4 w-4 text-slate-500" />
                        <span>Print Audit Summary</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Configuration Notice when APPS_SCRIPT_URL is still the placeholder */}
        {!urlConfigured && (
          <section className="no-print flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Code2 className="h-4 w-4 text-blue-700" />
                <span>Hardcoded Apps Script URL Required for Live Sheets</span>
              </div>
              <p className="text-sm text-slate-600">
                Enter your deployed Web App URL in{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-900">
                  src/config/appsScriptConfig.ts
                </code>{' '}
                to load live data. Meanwhile, preview the dashboard with local sample sheets:
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleLoadSample('sample_discrepancies')}
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  sourceMode === 'sample_discrepancies'
                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sample: With Discrepancies
              </button>
              <button
                type="button"
                onClick={() => handleLoadSample('sample_match')}
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  sourceMode === 'sample_match'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sample: 100% Match
              </button>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="rounded-lg border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                View Apps Script Code
              </button>
            </div>
          </section>
        )}

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <p className="text-sm font-semibold text-rose-900">
                  Unable to load sheet data from Apps Script
                </p>
                <p className="mt-0.5 text-sm text-rose-800">{errorMsg}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-900 hover:bg-rose-100 whitespace-nowrap"
              >
                Check Setup
              </button>
              <button
                type="button"
                onClick={() => void fetchLiveSheets()}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Structural Warnings (e.g., mismatched headers between sheets) */}
        {comparisonResult && comparisonResult.warnings.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Column schema differences detected</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
              {comparisonResult.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 100% Success Banner when both sheets match completely */}
        {comparisonResult && comparisonResult.summary.isExactMatch && (
          <section className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 lg:flex-row lg:items-center">
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
              <div>
                <h2 className="text-base font-semibold text-emerald-950">
                  All records match — No discrepancies found
                </h2>
                <p className="mt-0.5 text-sm text-emerald-800 tabular-nums">
                  Verified {comparisonResult.summary.totalRecords} records across{' '}
                  {comparisonResult.summary.columnCount} columns between{' '}
                  <span className="font-mono font-medium">{SHEET_NAMES.uploaded}</span> and{' '}
                  <span className="font-mono font-medium">{SHEET_NAMES.brc}</span> with 100%
                  agreement.
                </p>
              </div>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  exportRowComparisonCsv(comparisonResult, comparisonResult.rows, 'verified_match')
                }
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Export Verified CSV
              </button>
              <button
                type="button"
                onClick={() => exportAuditJsonReport(comparisonResult, comparisonResult.rows)}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-medium text-emerald-900 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
              >
                Export Audit JSON
              </button>
            </div>
          </section>
        )}

        {/* Summary KPI Strip */}
        {comparisonResult && (
          <section
            aria-label="Comparison metrics"
            className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0"
          >
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Total Records Compared</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {comparisonResult.summary.totalRecords}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Keyed by {comparisonResult.keyColumnLabel}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Exact Matches</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                {comparisonResult.summary.matchedCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {comparisonResult.summary.totalRecords > 0
                  ? `${Math.round(
                      (comparisonResult.summary.matchedCount /
                        comparisonResult.summary.totalRecords) *
                        100
                    )}% identical`
                  : '0%'}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Rows with Discrepancies</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  comparisonResult.summary.discrepancyRowCount > 0
                    ? 'text-rose-700'
                    : 'text-slate-900'
                }`}
              >
                {comparisonResult.summary.discrepancyRowCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {comparisonResult.summary.valueMismatchRows} value ·{' '}
                {comparisonResult.summary.caseWhitespaceRows} case/space
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Missing Rows</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  comparisonResult.summary.missingInBrcRows +
                    comparisonResult.summary.missingInUploadedRows >
                  0
                    ? 'text-orange-700'
                    : 'text-slate-900'
                }`}
              >
                {comparisonResult.summary.missingInBrcRows +
                  comparisonResult.summary.missingInUploadedRows}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {comparisonResult.summary.missingInBrcRows} in BRC ·{' '}
                {comparisonResult.summary.missingInUploadedRows} in uploaded
              </p>
            </div>

            <div className="col-span-2 p-4 sm:col-span-1">
              <p className="text-xs font-medium text-slate-500">Differing Cells</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  comparisonResult.summary.totalCellMismatches > 0
                    ? 'text-rose-700'
                    : 'text-slate-900'
                }`}
              >
                {comparisonResult.summary.totalCellMismatches}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Across {comparisonResult.summary.columnCount} columns
              </p>
            </div>
          </section>
        )}

        {/* Filter & Comparison Options Toolbar */}
        {comparisonResult && (
          <section className="no-print space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              {/* Mismatch Type Filter Segmented Controls */}
              <div
                role="group"
                aria-label="Filter by mismatch type"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                {filterOptions.map((opt) => {
                  const active = filterType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFilterType(opt.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`font-mono tabular-nums ${
                          active ? 'text-blue-700' : 'text-slate-400'
                        }`}
                      >
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search */}
              <div className="relative w-full xl:w-72 shrink-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search EB NO, name, mobile..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>Match Key:</span>
                  <select
                    value={keyColumnId}
                    onChange={(e) => setKeyColumnId(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                  >
                    {comparisonResult.columns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.displayName}
                      </option>
                    ))}
                    <option value="__row_index__">Row Index (Line by Line)</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>Column Focus:</span>
                  <select
                    value={columnFilter}
                    onChange={(e) => setColumnFilter(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="all">All Columns ({comparisonResult.columns.length})</option>
                    {comparisonResult.columns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.displayName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={ignoreCaseAndWhitespace}
                    onChange={(e) => setIgnoreCaseAndWhitespace(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Ignore case & extra whitespace</span>
                </label>
              </div>

              {(filterType !== 'all' || columnFilter !== 'all' || searchQuery.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterType('all');
                    setColumnFilter('all');
                    setSearchQuery('');
                  }}
                  className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                >
                  Reset filters
                </button>
              )}
            </div>
          </section>
        )}

        {/* Loading Skeleton */}
        {isLoading && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-500">
              Fetching {SHEET_NAMES.uploaded} and {SHEET_NAMES.brc} from Google Apps Script...
            </div>
            <div className="divide-y divide-slate-200 p-4 space-y-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="grid grid-cols-6 gap-4 pt-3 first:pt-0">
                  <div className="h-4 rounded bg-slate-200/80 animate-pulse" />
                  <div className="h-4 rounded bg-slate-200/60 animate-pulse" />
                  <div className="h-4 col-span-2 rounded bg-slate-200/70 animate-pulse" />
                  <div className="h-4 rounded bg-slate-200/60 animate-pulse" />
                  <div className="h-4 rounded bg-slate-200/80 animate-pulse" />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Main Workspace Table Views */}
        {!isLoading && comparisonResult && activeTab === 'rows' && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <p className="text-xs font-medium text-slate-600 tabular-nums">
                Showing {filteredRows.length} of {comparisonResult.rows.length} rows · Click any
                row to inspect all columns side-by-side
              </p>
              <span className="hidden sm:inline text-xs text-slate-500">
                Highlighted cells show {SHEET_NAMES.uploaded} vs {SHEET_NAMES.brc}
              </span>
            </div>

            {filteredRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <FileSpreadsheet className="h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  No rows match the active filters
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Try switching the mismatch type filter or clearing your search query.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFilterType('all');
                    setColumnFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Show All Rows
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-3 font-semibold whitespace-nowrap">
                        {comparisonResult.keyColumnLabel}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">Status</th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">Rows (U / B)</th>
                      {comparisonResult.columns.map((col) => (
                        <th
                          key={col.id}
                          className={`px-3.5 py-3 font-semibold whitespace-nowrap ${
                            columnFilter === col.id ? 'bg-blue-50 text-blue-900' : ''
                          }`}
                        >
                          {col.displayName}
                        </th>
                      ))}
                      <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                        Inspect
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedRow(row)}
                        className="group cursor-pointer transition-colors hover:bg-slate-50/90"
                      >
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-2.5 font-mono font-medium text-slate-900 group-hover:bg-slate-50 whitespace-nowrap tabular-nums">
                          {row.keyValue}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                          {row.uploadedRowNumber ?? '—'} / {row.brcRowNumber ?? '—'}
                        </td>
                        {row.cells.map((cell) => {
                          const isValDiff = cell.status === 'value_mismatch';
                          const isCaseDiff = cell.status === 'case_whitespace';
                          const isMissingSide = cell.status === 'missing_side';

                          return (
                            <td
                              key={cell.columnId}
                              className={`max-w-[220px] px-3.5 py-2.5 align-top ${
                                isValDiff
                                  ? 'bg-rose-50/80'
                                  : isCaseDiff
                                    ? 'bg-amber-50/80'
                                    : isMissingSide
                                      ? 'bg-slate-50/60'
                                      : ''
                              }`}
                            >
                              {isValDiff || isCaseDiff ? (
                                <div className="space-y-1 font-mono text-[11px]">
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="shrink-0 font-sans text-[10px] font-semibold text-rose-700">
                                      UP:
                                    </span>
                                    <span className="truncate text-rose-900" title={cell.uploadedValue}>
                                      {cell.uploadedValue || '(empty)'}
                                    </span>
                                  </div>
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="shrink-0 font-sans text-[10px] font-semibold text-emerald-700">
                                      BRC:
                                    </span>
                                    <span className="truncate text-emerald-900" title={cell.brcValue}>
                                      {cell.brcValue || '(empty)'}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <span
                                  className="block truncate text-slate-700"
                                  title={cell.uploadedValue || cell.brcValue}
                                >
                                  {row.uploadedRowNumber !== null
                                    ? cell.uploadedValue || '—'
                                    : cell.brcValue || '—'}
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right text-slate-400 group-hover:text-slate-700">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Cell-by-Cell Discrepancy Log View */}
        {!isLoading && comparisonResult && activeTab === 'cells' && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <p className="text-xs font-medium text-slate-600 tabular-nums">
                {cellDiscrepancies.length} cell & row discrepancies matching current filters
              </p>
              {cellDiscrepancies.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportCellDiscrepanciesCsv(comparisonResult, filteredRows)}
                  className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                >
                  Download Cell Diffs CSV
                </button>
              )}
            </div>

            {cellDiscrepancies.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  No cell discrepancies found
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Every cell in the current selection matches between {SHEET_NAMES.uploaded} and{' '}
                  {SHEET_NAMES.brc}.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 whitespace-nowrap">
                        {comparisonResult.keyColumnLabel}
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap">Rows (U / B)</th>
                      <th className="px-4 py-3 whitespace-nowrap">Column</th>
                      <th className="px-4 py-3 whitespace-nowrap">Mismatch Type</th>
                      <th className="px-4 py-3 whitespace-nowrap">{SHEET_NAMES.uploaded}</th>
                      <th className="px-4 py-3 whitespace-nowrap">{SHEET_NAMES.brc}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {cellDiscrepancies.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedRow(item.row)}
                        className="cursor-pointer transition-colors hover:bg-slate-50"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {item.row.keyValue}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {item.row.uploadedRowNumber ?? '—'} / {item.row.brcRowNumber ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                          {item.columnName}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge status={item.kind} />
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-rose-900 bg-rose-50/40">
                          {item.uploadedValue || <span className="italic text-slate-400">(empty)</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-emerald-900 bg-emerald-50/40">
                          {item.brcValue || <span className="italic text-slate-400">(empty)</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Column Audit Summary View */}
        {!isLoading && comparisonResult && activeTab === 'columns' && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-3">
              <p className="text-xs font-medium text-slate-600">
                Per-column agreement across paired records · Click any column to filter row
                discrepancies
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Column Name</th>
                    <th className="px-4 py-3 text-right">Paired Rows</th>
                    <th className="px-4 py-3 text-right">Exact Matches</th>
                    <th className="px-4 py-3 text-right">Value Mismatches</th>
                    <th className="px-4 py-3 text-right">Case / Whitespace</th>
                    <th className="px-5 py-3 text-right">Agreement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {comparisonResult.columnSummaries.map((col) => {
                    const pct =
                      col.totalCompared > 0
                        ? ((col.matchedCount / col.totalCompared) * 100).toFixed(1)
                        : '100.0';
                    const hasIssues = col.valueMismatchCount + col.caseWhitespaceCount > 0;
                    return (
                      <tr
                        key={col.columnId}
                        onClick={() => {
                          if (hasIssues) {
                            setColumnFilter(col.columnId);
                            setFilterType('all_discrepancies');
                            setActiveTab('rows');
                          }
                        }}
                        className={`transition-colors ${
                          hasIssues ? 'cursor-pointer hover:bg-slate-50' : ''
                        }`}
                      >
                        <td className="px-5 py-3 font-medium text-slate-900">{col.columnName}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {col.totalCompared}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                          {col.matchedCount}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${
                            col.valueMismatchCount > 0
                              ? 'font-semibold text-rose-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {col.valueMismatchCount}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${
                            col.caseWhitespaceCount > 0
                              ? 'font-semibold text-amber-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {col.caseWhitespaceCount}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          <span
                            className={
                              hasIssues ? 'text-rose-700' : 'text-emerald-700'
                            }
                          >
                            {pct}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      <AppsScriptGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
      <RowDetailPanel
        row={selectedRow}
        keyColumnLabel={comparisonResult?.keyColumnLabel ?? 'Key'}
        onClose={() => setSelectedRow(null)}
      />
    </div>
  );
}
