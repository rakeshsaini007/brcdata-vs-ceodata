import { AlertTriangle, CheckCircle2, FileWarning, X } from 'lucide-react';
import { SHEET_NAMES } from '../config/appsScriptConfig';
import { RowComparison } from '../types/comparison';
import { formatMismatchLabel } from '../utils/exportReport';

interface RowDetailPanelProps {
  row: RowComparison | null;
  keyColumnLabel: string;
  onClose: () => void;
}

export function RowDetailPanel({ row, keyColumnLabel, onClose }: RowDetailPanelProps) {
  if (!row) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="row-detail-title"
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              {keyColumnLabel} · {formatMismatchLabel(row.status)}
            </p>
            <h2
              id="row-detail-title"
              className="mt-1 truncate font-mono text-xl font-semibold text-slate-900 tabular-nums"
            >
              {row.keyValue}
            </h2>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {SHEET_NAMES.uploaded}:{' '}
              {row.uploadedRowNumber ? `Row ${row.uploadedRowNumber}` : 'Absent'} ·{' '}
              {SHEET_NAMES.brc}: {row.brcRowNumber ? `Row ${row.brcRowNumber}` : 'Absent'} ·{' '}
              {row.mismatchCount} field {row.mismatchCount === 1 ? 'difference' : 'differences'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close row details"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-2.5">Column</th>
                  <th className="px-4 py-2.5">{SHEET_NAMES.uploaded}</th>
                  <th className="px-4 py-2.5">{SHEET_NAMES.brc}</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {row.cells.map((cell) => {
                  const isMismatch = cell.status === 'value_mismatch';
                  const isCaseDiff = cell.status === 'case_whitespace';
                  const isMissingSide = cell.status === 'missing_side';

                  return (
                    <tr
                      key={cell.columnId}
                      className={
                        isMismatch
                          ? 'bg-rose-50/60'
                          : isCaseDiff
                            ? 'bg-amber-50/60'
                            : isMissingSide
                              ? 'bg-slate-50/70'
                              : 'bg-white'
                      }
                    >
                      <td className="px-4 py-3 align-top font-medium text-slate-800">
                        {cell.columnName}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-xs text-slate-900 break-words">
                        {row.uploadedRowNumber === null ? (
                          <span className="italic text-slate-400">Row missing</span>
                        ) : cell.uploadedValue.length > 0 ? (
                          <span
                            className={
                              isMismatch
                                ? 'rounded bg-rose-100 px-1.5 py-0.5 text-rose-900'
                                : isCaseDiff
                                  ? 'rounded bg-amber-100 px-1.5 py-0.5 text-amber-900'
                                  : ''
                            }
                          >
                            {cell.uploadedValue}
                          </span>
                        ) : (
                          <span className="italic text-slate-400">(Empty)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-xs text-slate-900 break-words">
                        {row.brcRowNumber === null ? (
                          <span className="italic text-slate-400">Row missing</span>
                        ) : cell.brcValue.length > 0 ? (
                          <span
                            className={
                              isMismatch
                                ? 'rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-900'
                                : isCaseDiff
                                  ? 'rounded bg-amber-100 px-1.5 py-0.5 text-amber-900'
                                  : ''
                            }
                          >
                            {cell.brcValue}
                          </span>
                        ) : (
                          <span className="italic text-slate-400">(Empty)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        {cell.status === 'matched' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Match
                          </span>
                        )}
                        {cell.status === 'value_mismatch' && (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Mismatch
                          </span>
                        )}
                        {cell.status === 'case_whitespace' && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                            <FileWarning className="h-3.5 w-3.5" />
                            Case / Space
                          </span>
                        )}
                        {cell.status === 'missing_side' && (
                          <span className="text-xs font-medium text-slate-500">
                            Row absent
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
