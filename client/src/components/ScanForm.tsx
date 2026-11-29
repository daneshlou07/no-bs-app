import { useState, useEffect } from 'react';
import { DEMO } from '../demo';

interface ScanFormProps {
  repoUrl: string;
  liveUrl: string;
  loading: boolean;
  onRepoUrlChange: (val: string) => void;
  onLiveUrlChange: (val: string) => void;
  onScan: () => void;
}

const LOADING_STEPS = ['Reading repo', 'Opening live site', 'Asking Gemini'];

export function ScanForm({
  repoUrl,
  liveUrl,
  loading,
  onRepoUrlChange,
  onLiveUrlChange,
  onScan,
}: ScanFormProps) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!loading) {
      setStepIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setStepIdx((prev) => (prev < LOADING_STEPS.length - 1 ? prev + 1 : prev));
    }, 2200);
    return () => clearInterval(timer);
  }, [loading]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onScan();
  }

  function handleLoadDemo() {
    onRepoUrlChange(DEMO.repoUrl);
    onLiveUrlChange(DEMO.liveUrl);
  }

  return (
    <section className="rounded-md border border-[#d0d7de] bg-[#f6f8fa] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-[#1f2328]">Scan a repository</h2>
        <button
          type="button"
          onClick={handleLoadDemo}
          disabled={loading}
          className="rounded-md border border-[#d0d7de] bg-[#ffffff] px-3 py-1.5 text-xs font-medium text-[#1f2328] hover:bg-[#f3f4f6] disabled:opacity-50 cursor-pointer"
        >
          Load demo
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="repo-url" className="block text-sm font-medium text-[#1f2328] mb-1.5">
              GitHub repo URL
            </label>
            <input
              id="repo-url"
              type="url"
              required
              value={repoUrl}
              onChange={(e) => onRepoUrlChange(e.target.value)}
              placeholder="https://github.com/owner/repo"
              className="w-full rounded-md border border-[#d0d7de] bg-[#ffffff] px-3 py-2 text-sm text-[#1f2328] placeholder:text-[#59636e]"
            />
          </div>

          <div>
            <label htmlFor="live-url" className="block text-sm font-medium text-[#1f2328] mb-1.5">
              Live site URL (optional)
            </label>
            <input
              id="live-url"
              type="url"
              value={liveUrl}
              onChange={(e) => onLiveUrlChange(e.target.value)}
              placeholder="https://your-site.example.com"
              className="w-full rounded-md border border-[#d0d7de] bg-[#ffffff] px-3 py-2 text-sm text-[#1f2328] placeholder:text-[#59636e]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={loading || !repoUrl.trim()}
            className="rounded-md bg-[#1f883d] px-4 py-2 text-sm font-semibold text-[#ffffff] hover:bg-[#1a7f37] disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Scanning' : 'Scan'}
          </button>

          {loading && (
            <span className="text-sm text-[#59636e]" aria-live="polite">
              {LOADING_STEPS[stepIdx]}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
