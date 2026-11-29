import { useState } from 'react';
import type { Finding, ScanResponse } from '../types';

interface SlopReportProps {
  report: ScanResponse;
}

const CATEGORY_LABELS: Record<Finding['category'], string> = {
  'security': 'Security and bugs',
  'dead-ui': 'Dead UI and fake data',
  'accessibility': 'Accessibility',
  'visual-slop': 'Visual and copy slop',
};

const CATEGORY_ORDER: Finding['category'][] = [
  'security',
  'dead-ui',
  'accessibility',
  'visual-slop',
];

function scoreLabel(score: number): string {
  if (score >= 70) return 'Heavy slop and blockers';
  if (score >= 35) return 'Needs cleanup before shipping';
  return 'Mostly clean';
}

function scoreColorClass(score: number): string {
  if (score >= 70) return 'text-[#f85149]';
  if (score >= 35) return 'text-[#d29922]';
  return 'text-[#3fb950]';
}

function severityColorClass(severity: Finding['severity']): string {
  if (severity === 'high') return 'text-[#f85149]';
  if (severity === 'medium') return 'text-[#d29922]';
  return 'text-[#8b949e]';
}

export function SlopReport({ report }: SlopReportProps) {
  const [tab, setTab] = useState<'desktop' | 'mobile'>('desktop');

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    items: report.findings.filter((f) => f.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <section className="space-y-6">
      <div className="rounded-md border border-[#30363d] bg-[#0d1117] p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#30363d] pb-4 mb-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[#f0f6fc]">Audit report</h2>
            <p className="mt-1 text-sm text-[#8b949e]">{report.summary}</p>
            {report.scannedFiles.length > 0 && (
              <p className="mt-2 text-xs text-[#8b949e]">
                Scanned files:{' '}
                <span className="font-mono text-[#e6edf3]">
                  {report.scannedFiles.map((f) => f.path).join(', ')}
                </span>
              </p>
            )}
          </div>
          <div className="shrink-0 rounded-md border border-[#30363d] bg-[#161b22] px-4 py-2 text-left sm:text-right">
            <div className={`text-2xl font-bold ${scoreColorClass(report.score)}`}>
              {report.score} / 100
            </div>
            <div className="text-xs text-[#8b949e]">{scoreLabel(report.score)}</div>
          </div>
        </div>

        {report.browserError && (
          <div className="mb-4 rounded-md border border-[#30363d] bg-[#161b22] p-3 text-sm text-[#8b949e]">
            Live browser check skipped: {report.browserError}
          </div>
        )}

        {report.dom && (
          <div className="mb-6">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8b949e] mb-2">
              Live browser checks
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-[#30363d] bg-[#161b22] p-3">
                <div className="text-xs text-[#8b949e]">Buttons without handlers</div>
                <div className="mt-1 text-lg font-semibold text-[#f0f6fc]">
                  {report.dom.buttonsWithoutInlineHandler.length}
                </div>
              </div>
              <div className="rounded-md border border-[#30363d] bg-[#161b22] p-3">
                <div className="text-xs text-[#8b949e]">Empty # links</div>
                <div className="mt-1 text-lg font-semibold text-[#f0f6fc]">
                  {report.dom.emptyLinks.length}
                </div>
              </div>
              <div className="rounded-md border border-[#30363d] bg-[#161b22] p-3">
                <div className="text-xs text-[#8b949e]">Images missing alt</div>
                <div className="mt-1 text-lg font-semibold text-[#f0f6fc]">
                  {report.dom.imagesWithoutAlt.length}
                </div>
              </div>
              <div className="rounded-md border border-[#30363d] bg-[#161b22] p-3">
                <div className="text-xs text-[#8b949e]">Mobile overflow</div>
                <div
                  className={`mt-1 text-lg font-semibold ${
                    report.dom.mobileHorizontalOverflow ? 'text-[#f85149]' : 'text-[#3fb950]'
                  }`}
                >
                  {report.dom.mobileHorizontalOverflow ? 'Yes' : 'No'}
                </div>
              </div>
            </div>
          </div>
        )}

        {report.screenshots && (
          <div className="mb-6">
            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={() => setTab('desktop')}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  tab === 'desktop'
                    ? 'border-[#58a6ff] bg-[#1f6feb] text-[#ffffff]'
                    : 'border-[#30363d] bg-[#21262d] text-[#e6edf3] hover:bg-[#30363d]'
                }`}
              >
                Desktop screenshot
              </button>
              <button
                type="button"
                onClick={() => setTab('mobile')}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  tab === 'mobile'
                    ? 'border-[#58a6ff] bg-[#1f6feb] text-[#ffffff]'
                    : 'border-[#30363d] bg-[#21262d] text-[#e6edf3] hover:bg-[#30363d]'
                }`}
              >
                Mobile screenshot
              </button>
            </div>

            <div className="overflow-hidden rounded-md border border-[#30363d] bg-[#161b22] p-2">
              <img
                src={`data:image/jpeg;base64,${tab === 'desktop' ? report.screenshots.desktop : report.screenshots.mobile}`}
                alt={tab === 'desktop' ? 'Desktop preview of scanned site' : 'Mobile preview of scanned site'}
                className={tab === 'mobile' ? 'mx-auto max-h-96 rounded border border-[#30363d]' : 'w-full max-h-96 object-contain rounded border border-[#30363d]'}
              />
            </div>
          </div>
        )}

        <div className="space-y-6">
          {grouped.map((group) => (
            <div key={group.category}>
              <h3 className="text-sm font-semibold text-[#f0f6fc] mb-2">
                {group.label} ({group.items.length})
              </h3>
              <div className="divide-y divide-[#30363d] rounded-md border border-[#30363d]">
                {group.items.map((item) => (
                  <div key={item.id} className="p-3 sm:p-4 bg-[#0d1117]">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold text-[#f0f6fc]">{item.title}</span>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="font-mono text-[#8b949e]">{item.file}</span>
                        <span className={`font-semibold uppercase ${severityColorClass(item.severity)}`}>
                          {item.severity}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-[#e6edf3]">{item.reason}</p>
                    <p className="mt-1 text-xs text-[#8b949e]">Fix: {item.fixHint}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {grouped.length === 0 && (
            <p className="text-sm text-[#8b949e]">No issues found in the scanned files.</p>
          )}
        </div>
      </div>
    </section>
  );
}
