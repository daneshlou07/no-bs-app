import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTwoFilesPatch } from 'diff';
import { parseRepoUrl, fetchRepoFiles, fetchSpecificFiles, createFixPR } from './services/github.js';
import { auditLiveSite } from './services/browser.js';
import { scanWithGemini, generateFixes } from './services/gemini.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
app.use(express.json({ limit: '10mb' }));

app.post('/api/scan', async (req, res) => {
  try {
    const { repoUrl, liveUrl, githubToken } = req.body || {};
    if (!repoUrl || typeof repoUrl !== 'string' || !repoUrl.trim()) {
      return res.status(400).json({ error: 'GitHub repo URL is required.' });
    }

    let parsed;
    try {
      parsed = parseRepoUrl(repoUrl);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    const { owner, repo } = parsed;
    const token = typeof githubToken === 'string' && githubToken.trim() ? githubToken.trim() : undefined;

    const [repoResult, browserResult] = await Promise.all([
      fetchRepoFiles(owner, repo, token),
      auditLiveSite(liveUrl),
    ]);

    if (!repoResult.files || repoResult.files.length === 0) {
      return res.status(400).json({ error: 'No readable source files found in this repo.' });
    }

    const aiResult = await scanWithGemini({
      files: repoResult.files,
      dom: browserResult?.dom || null,
      screenshots: browserResult?.screenshots || null,
    });

    return res.json({
      score: aiResult.score,
      summary: aiResult.summary,
      findings: aiResult.findings,
      screenshots: browserResult?.screenshots || null,
      dom: browserResult?.dom || null,
      browserError: browserResult?.error || null,
      scannedFiles: repoResult.files,
      branch: repoResult.branch,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Scan failed.' });
  }
});

app.post('/api/fix', async (req, res) => {
  try {
    const { repoUrl, branch, files, findings, githubToken } = req.body || {};
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'Scanned files are required to generate fixes.' });
    }
    if (!Array.isArray(findings) || findings.length === 0) {
      return res.status(400).json({ error: 'Findings are required to generate fixes.' });
    }

    const fileMap = new Map(files.map((f) => [f.path, f.content]));
    const findingPaths = [...new Set(findings.map((f) => f?.file).filter(Boolean))];
    const missingPaths = findingPaths.filter((p) => !fileMap.has(p));

    if (missingPaths.length > 0 && typeof repoUrl === 'string' && repoUrl.trim()) {
      try {
        const { owner, repo } = parseRepoUrl(repoUrl);
        const token = typeof githubToken === 'string' && githubToken.trim() ? githubToken.trim() : undefined;
        const extraFiles = await fetchSpecificFiles(owner, repo, branch || 'main', missingPaths, token);
        for (const f of extraFiles) {
          fileMap.set(f.path, f.content);
        }
      } catch {
        // proceed with already-scanned files if extra fetch fails
      }
    }

    const allFiles = Array.from(fileMap.entries()).map(([filePath, content]) => ({ path: filePath, content }));
    let targetFiles = findingPaths
      .filter((p) => fileMap.has(p))
      .slice(0, 4)
      .map((p) => ({ path: p, content: fileMap.get(p) }));
    if (targetFiles.length === 0) {
      targetFiles = allFiles.slice(0, 3);
    }

    const aiFixes = await generateFixes({ files: targetFiles, findings });

    const patches = (aiFixes.patches || [])
      .filter((p) => fileMap.has(p.file) && typeof p.after === 'string' && p.after !== fileMap.get(p.file))
      .map((p) => {
        const before = fileMap.get(p.file);
        const diff = createTwoFilesPatch(p.file, p.file, before, p.after, 'before', 'after');
        return {
          file: p.file,
          before,
          after: p.after,
          diff,
          explanation: p.explanation,
        };
      });

    return res.json({ patches });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Could not generate fixes.' });
  }
});

app.post('/api/create-pr', async (req, res) => {
  try {
    const { repoUrl, githubToken, patches, summary } = req.body || {};
    if (!repoUrl || !githubToken || !Array.isArray(patches) || patches.length === 0) {
      return res.status(400).json({ error: 'Repo URL, GitHub token, and patches are required.' });
    }

    let parsed;
    try {
      parsed = parseRepoUrl(repoUrl);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    const { owner, repo } = parsed;
    const repoResult = await fetchRepoFiles(owner, repo, githubToken.trim());

    const prBody = [
      '## Pre-ship fixes by no-BS',
      '',
      summary || 'Cleaned up pre-ship issues and AI slop.',
      '',
      '### Changed files',
      ...patches.map((p) => `- \`${p.file}\`: ${p.explanation}`),
    ].join('\n');

    const result = await createFixPR({
      owner,
      repo,
      token: githubToken.trim(),
      branch: repoResult.branch,
      patches,
      title: 'fix: clean pre-ship issues via no-BS',
      body: prBody,
    });

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to create Pull Request.' });
  }
});

const distDir = path.resolve(__dirname, '../client/dist');
app.use(express.static(distDir));
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => {
  console.log(`no-BS server running on http://localhost:${port}`);
});
