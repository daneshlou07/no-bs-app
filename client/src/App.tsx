import { useState } from 'react';
import { ScanForm } from './components/ScanForm';
import { SlopReport } from './components/SlopReport';
import { DiffViewer } from './components/DiffViewer';
import type { PatchItem, ScanResponse } from './types';

export function App() {
  const [repoUrl, setRepoUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [report, setReport] = useState<ScanResponse | null>(null);

  const [generating, setGenerating] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  const [patches, setPatches] = useState<PatchItem[]>([]);

  const [creatingPr, setCreatingPr] = useState(false);
  const [prError, setPrError] = useState<string | null>(null);
  const [prResult, setPrResult] = useState<{ prUrl: string; branchName: string; filesChanged: number } | null>(null);

  async function handleScan() {
    setScanning(true);
    setScanError(null);
    setReport(null);
    setPatches([]);
    setFixError(null);
    setPrResult(null);
    setPrError(null);

    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl, liveUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Scan failed.');
      }
      setReport(data);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function handleGenerateFixes() {
    if (!report) return;
    setGenerating(true);
    setFixError(null);
    setPrResult(null);
    setPrError(null);

    try {
      const res = await fetch('/api/fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl,
          branch: report.branch,
          files: report.scannedFiles,
          findings: report.findings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate fixes.');
      }
      const nextPatches = data.patches || [];
      setPatches(nextPatches);
      if (nextPatches.length === 0) {
        setFixError('No code changes were generated for the scanned files.');
      }
    } catch (err) {
      setFixError(err instanceof Error ? err.message : 'Could not generate fixes.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleCreatePr(githubToken: string, selectedPatches: PatchItem[]) {
    if (!report || selectedPatches.length === 0) return;
    setCreatingPr(true);
    setPrError(null);
    setPrResult(null);

    try {
      const res = await fetch('/api/create-pr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl,
          githubToken,
          patches: selectedPatches,
          summary: report.summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create Pull Request.');
      }
      setPrResult(data);
    } catch (err) {
      setPrError(err instanceof Error ? err.message : 'Failed to create Pull Request.');
    } finally {
      setCreatingPr(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0d1117] text-[#e6edf3]">
      <header className="border-b border-[#30363d] bg-[#010409]">
        <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
          <h1 className="text-lg font-semibold text-[#f0f6fc]">no-BS</h1>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <ScanForm
          repoUrl={repoUrl}
          liveUrl={liveUrl}
          loading={scanning}
          onRepoUrlChange={setRepoUrl}
          onLiveUrlChange={setLiveUrl}
          onScan={handleScan}
        />

        {scanError && (
          <div className="rounded-md border border-[#f85149] bg-[#2b1417] p-4 text-sm text-[#f0f6fc]">
            {scanError}
          </div>
        )}

        {report && (
          <>
            <SlopReport report={report} />

            {fixError && (
              <div className="rounded-md border border-[#f85149] bg-[#2b1417] p-4 text-sm text-[#f0f6fc]">
                {fixError}
              </div>
            )}

            <DiffViewer
              repoUrl={repoUrl}
              summary={report.summary}
              patches={patches}
              generating={generating}
              creatingPr={creatingPr}
              prResult={prResult}
              prError={prError}
              onGenerateFixes={handleGenerateFixes}
              onCreatePr={handleCreatePr}
            />
          </>
        )}
      </main>
    </div>
  );
}

export default App;
