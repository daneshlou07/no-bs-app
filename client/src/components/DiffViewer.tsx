import { useEffect, useState } from 'react';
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
  onCreatePr: (githubToken: string, selectedPatches: PatchItem[]) => void;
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
  const [selectedFiles, setSelectedFiles] = useState<Record<string, boolean>>({});
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  useEffect(() => {
    const next: Record<string, boolean> = {};
    for (const p of patches) {
      next[p.file] = true;
    }
    setSelectedFiles(next);
  }, [patches]);

  const activePatches = patches.filter((p) => selectedFiles[p.file]);

  function toggleFile(file: string) {
    setSelectedFiles((prev) => ({ ...prev, [file]: !prev[file] }));
  }

  async function handleCopyDiff(patch: PatchItem) {
    try {
      await navigator.clipboard.writeText(patch.diff);
      setCopiedFile(patch.file);
      setTimeout(() => {
        setCopiedFile((cur) => (cur === patch.file ? null : cur));
      }, 1500);
    } catch {
      // ignore clipboard restrictions
    }
  }

  function handleDownloadAll() {
    for (const patch of activePatches) {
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
    onCreatePr(githubToken, activePatches);
  }

  return (
    <section className="rounded-md border border-[#30363d] bg-[#0d1117] p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold text-[#f0f6fc]">Code fixes</h2>
          {generating && (
            <span className="text-sm text-[#8b949e]" aria-live="polite">
              Rewriting files with Gemini...
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {patches.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadAll}
              disabled={activePatches.length === 0}
              className="rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-sm font-medium text-[#e6edf3] hover:bg-[#30363d] hover:border-[#8b949e] disabled:opacity-50 cursor-pointer"
            >
              Download fixed files
            </button>
          )}
          <button
            type="button"
            onClick={onGenerateFixes}
            disabled={generating}
            className="rounded-md border border-[#2ea043] bg-[#238636] px-4 py-1.5 text-sm font-semibold text-[#ffffff] hover:bg-[#2ea043] disabled:opacity-50 cursor-pointer"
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
              const isSelected = Boolean(selectedFiles[patch.file]);
              return (
                <div key={patch.file} className="overflow-hidden rounded-md border border-[#30363d]">
                  <div className="border-b border-[#30363d] bg-[#161b22] px-4 py-2.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleFile(patch.file)}
                          className="h-4 w-4 accent-[#238636]"
                        />
                        <span className="font-mono text-xs font-semibold text-[#f0f6fc]">
                          {patch.file}
                        </span>
                      </label>
                      <div className="mt-1 text-xs text-[#8b949e]">{patch.explanation}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyDiff(patch)}
                      className="shrink-0 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs font-medium text-[#e6edf3] hover:bg-[#30363d] hover:border-[#8b949e] cursor-pointer"
                    >
                      {copiedFile === patch.file ? 'Copied' : 'Copy diff'}
                    </button>
                  </div>
                  <div className="overflow-x-auto bg-[#0d1117] font-mono text-xs leading-5">
                    {lines.map((line, i) => {
                      let rowClass = 'px-4 py-0.5 whitespace-pre text-[#e6edf3]';
                      if (line.startsWith('+') && !line.startsWith('+++')) {
                        rowClass = 'px-4 py-0.5 whitespace-pre bg-[#12261e] text-[#e6edf3]';
                      } else if (line.startsWith('-') && !line.startsWith('---')) {
                        rowClass = 'px-4 py-0.5 whitespace-pre bg-[#2d1619] text-[#e6edf3]';
                      } else if (line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++') || line.startsWith('===')) {
                        rowClass = 'px-4 py-0.5 whitespace-pre bg-[#161b22] text-[#8b949e]';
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

          <form onSubmit={handlePrSubmit} className="rounded-md border border-[#30363d] bg-[#161b22] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#f0f6fc]">Open a Pull Request on GitHub</h3>
            <p className="text-xs text-[#8b949e]">
              Your token stays in browser memory only and is used once to push {activePatches.length} selected file(s) for: {summary}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="gh-token" className="block text-xs font-medium text-[#e6edf3] mb-1">
                  GitHub Personal Access Token (repo scope)
                </label>
                <input
                  id="gh-token"
                  type="password"
                  required
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder="ghp_..."
                  className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-sm text-[#e6edf3] placeholder:text-[#8b949e]"
                />
              </div>
              <button
                type="submit"
                disabled={creatingPr || !githubToken.trim() || activePatches.length === 0}
                className="rounded-md border border-[#2ea043] bg-[#238636] px-4 py-2 text-sm font-semibold text-[#ffffff] hover:bg-[#2ea043] disabled:opacity-50 cursor-pointer"
              >
                {creatingPr ? 'Opening PR' : 'Open fix PR'}
              </button>
            </div>

            {prError && (
              <div className="rounded-md border border-[#f85149] bg-[#2b1417] p-3 text-sm text-[#f0f6fc]">
                {prError}
              </div>
            )}

            {prResult && (
              <div className="rounded-md border border-[#2ea043] bg-[#12261e] p-3 text-sm text-[#f0f6fc]">
                Opened Pull Request on branch <span className="font-mono">{prResult.branchName}</span>:{' '}
                <a
                  href={prResult.prUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline text-[#58a6ff]"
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
