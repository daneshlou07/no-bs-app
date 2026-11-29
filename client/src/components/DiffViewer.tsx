import { useState } from 'react';
import type { PatchItem } from '../types';

interface DiffViewerProps {
  repoUrl: string;
  summary: string;
  patches: PatchItem[];
  generating: boolean;
  creatingPr: boolean;
  prResult: { prUrl: string; branchName: string; filesChanged: number } | null;
  prError: string | null;
  onGenerateFixes: () => void;
  onCreatePr: (githubToken: string) => void;
}

export function DiffViewer({
  summary,
  patches,
  generating,
  creatingPr,
  prResult,
  prError,
  onGenerateFixes,
  onCreatePr,
}: DiffViewerProps) {
  const [githubToken, setGithubToken] = useState('');

  function handleDownloadAll() {
    for (const patch of patches) {
      const blob = new Blob([patch.after], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = patch.file.split('/').pop() || patch.file;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  }

  function handlePrSubmit(e: React.FormEvent) {
    e.preventDefault();
    onCreatePr(githubToken);
  }

  return (
    <section className="rounded-md border border-[#d0d7de] bg-[#ffffff] p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[#1f2328]">Code fixes</h2>
        <div className="flex flex-wrap items-center gap-3">
          {patches.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadAll}
              className="rounded-md border border-[#d0d7de] bg-[#f6f8fa] px-3 py-1.5 text-sm font-medium text-[#1f2328] hover:bg-[#eaeef2] cursor-pointer"
            >
              Download fixed files
            </button>
          )}
          <button
            type="button"
            onClick={onGenerateFixes}
            disabled={generating}
            className="rounded-md bg-[#1f883d] px-4 py-1.5 text-sm font-semibold text-[#ffffff] hover:bg-[#1a7f37] disabled:opacity-50 cursor-pointer"
          >
            {generating ? 'Generating fixes' : patches.length > 0 ? 'Regenerate fixes' : 'Generate fixes'}
          </button>
        </div>
      </div>

      {patches.length > 0 && (
        <>
          <div className="space-y-4">
            {patches.map((patch) => {
              const lines = patch.diff.split('\n');
              return (
                <div key={patch.file} className="overflow-hidden rounded-md border border-[#d0d7de]">
                  <div className="border-b border-[#d0d7de] bg-[#f6f8fa] px-4 py-2.5">
                    <div className="font-mono text-xs font-semibold text-[#1f2328]">{patch.file}</div>
                    <div className="mt-0.5 text-xs text-[#59636e]">{patch.explanation}</div>
                  </div>
                  <div className="overflow-x-auto bg-[#ffffff] font-mono text-xs leading-5">
                    {lines.map((line, i) => {
                      let rowClass = 'px-4 py-0.5 whitespace-pre text-[#1f2328]';
                      if (line.startsWith('+') && !line.startsWith('+++')) {
                        rowClass = 'px-4 py-0.5 whitespace-pre bg-[#dafbe1] text-[#1f2328]';
                      } else if (line.startsWith('-') && !line.startsWith('---')) {
                        rowClass = 'px-4 py-0.5 whitespace-pre bg-[#ffebe9] text-[#1f2328]';
                      } else if (line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++') || line.startsWith('===')) {
                        rowClass = 'px-4 py-0.5 whitespace-pre bg-[#f6f8fa] text-[#59636e]';
                      }
                      return (
                        <div key={i} className={rowClass}>
                          {line || ' '}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handlePrSubmit} className="rounded-md border border-[#d0d7de] bg-[#f6f8fa] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#1f2328]">Open a Pull Request on GitHub</h3>
            <p className="text-xs text-[#59636e]">
              Your token stays in browser memory only and is used once to push branch fixes for: {summary}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="gh-token" className="block text-xs font-medium text-[#1f2328] mb-1">
                  GitHub Personal Access Token (repo scope)
                </label>
                <input
                  id="gh-token"
                  type="password"
                  required
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder="ghp_..."
                  className="w-full rounded-md border border-[#d0d7de] bg-[#ffffff] px-3 py-2 text-sm text-[#1f2328] placeholder:text-[#59636e]"
                />
              </div>
              <button
                type="submit"
                disabled={creatingPr || !githubToken.trim()}
                className="rounded-md bg-[#1f883d] px-4 py-2 text-sm font-semibold text-[#ffffff] hover:bg-[#1a7f37] disabled:opacity-50 cursor-pointer"
              >
                {creatingPr ? 'Opening PR' : 'Open fix PR'}
              </button>
            </div>

            {prError && (
              <div className="rounded-md border border-[#cf222e] bg-[#ffebe9] p-3 text-sm text-[#1f2328]">
                {prError}
              </div>
            )}

            {prResult && (
              <div className="rounded-md border border-[#1f883d] bg-[#dafbe1] p-3 text-sm text-[#1f2328]">
                Opened Pull Request on branch <span className="font-mono">{prResult.branchName}</span>:{' '}
                <a
                  href={prResult.prUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline text-[#0969da]"
                >
                  {prResult.prUrl}
                </a>
              </div>
            )}
          </form>
        </>
      )}
    </section>
  );
}
