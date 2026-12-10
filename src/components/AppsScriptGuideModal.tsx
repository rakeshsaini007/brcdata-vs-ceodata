import { Check, Copy, X } from 'lucide-react';
import { useState } from 'react';
import { APPS_SCRIPT_URL, SHEET_NAMES } from '../config/appsScriptConfig';
import { APPS_SCRIPT_CODE_GS } from '../config/appsScriptTemplate';

interface AppsScriptGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AppsScriptGuideModal({ isOpen, onClose }: AppsScriptGuideModalProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);

  if (!isOpen) return null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE_GS);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API fallback ignored if denied
    }
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText('src/config/appsScriptConfig.ts');
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      // Clipboard API fallback ignored if denied
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apps-script-guide-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="apps-script-guide-title"
              className="text-lg font-semibold text-slate-900"
            >
              Google Apps Script Setup
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Deploy this script inside your Google Spreadsheet, then paste the Web App URL into{' '}
              <code className="font-mono text-xs text-slate-800">
                src/config/appsScriptConfig.ts
              </code>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Target configuration file in this project
                </p>
                <p className="mt-1 font-mono text-sm font-medium text-slate-900">
                  src/config/appsScriptConfig.ts
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyPath}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied path
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy path
                  </>
                )}
              </button>
            </div>
            <div className="mt-3 border-t border-slate-200 pt-3">
              <p className="text-xs text-slate-500">Current hardcoded URL value:</p>
              <p className="mt-1 break-all font-mono text-xs text-slate-700">
                {APPS_SCRIPT_URL}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              1. Paste this Code.gs into Extensions &rarr; Apps Script
            </h3>
            <p className="text-sm text-slate-600">
              Reads both <code className="font-mono text-xs text-slate-800">{SHEET_NAMES.uploaded}</code>{' '}
              and <code className="font-mono text-xs text-slate-800">{SHEET_NAMES.brc}</code> using{' '}
              <code className="font-mono text-xs text-slate-800">getDisplayValues()</code> so leading
              zeros like <code className="font-mono text-xs text-slate-800">000101</code> and
              duplicate column headers are preserved accurately.
            </p>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
                <span className="font-mono text-xs text-slate-400">Code.gs</span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy script
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
                <code>{APPS_SCRIPT_CODE_GS}</code>
              </pre>
            </div>
          </div>

          <div className="space-y-2.5 text-sm text-slate-700">
            <h3 className="font-semibold text-slate-900">2. Deploy as Web App</h3>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                In the Apps Script editor, click <strong>Deploy &rarr; New deployment</strong>.
              </li>
              <li>
                Select type <strong>Web app</strong>.
              </li>
              <li>
                Set <strong>Execute as</strong> to <strong>Me</strong>, and{' '}
                <strong>Who has access</strong> to <strong>Anyone</strong>.
              </li>
              <li>
                Copy the generated <code className="font-mono text-xs">/exec</code> URL and replace{' '}
                <code className="font-mono text-xs">APPS_SCRIPT_URL</code> in{' '}
                <code className="font-mono text-xs">src/config/appsScriptConfig.ts</code>.
              </li>
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
