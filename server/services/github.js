const GH_API = 'https://api.github.com';

const IGNORED_DIRS = ['node_modules/', 'dist/', 'build/', '.git/', '.next/', 'coverage/', 'vendor/'];
const IGNORED_FILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb'];
const ALLOWED_EXT = /\.(html|css|js|jsx|ts|tsx|json|md)$/i;

export function parseRepoUrl(input) {
  if (!input || typeof input !== 'string') {
    throw new Error('GitHub repo URL is required.');
  }
  const trimmed = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const match = trimmed.match(/(?:https?:\/\/github\.com\/|^)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/.*)?$/);
  if (!match) {
    throw new Error('Invalid GitHub repo URL. Use https://github.com/owner/repo');
  }
  return { owner: match[1], repo: match[2] };
}

function ghHeaders(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'no-bs-scanner',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function scoreFilePriority(path) {
  const lower = path.toLowerCase();
  if (lower === 'index.html' || lower.endsWith('/index.html')) return 100;
  if (lower.includes('.env')) return 95;
  if (/src\/app\.(tsx|jsx|ts|js)$/.test(lower) || /^app\.(js|ts)$/.test(lower)) return 90;
  if (/(^|\/)pages\/.*\.(tsx|jsx|ts|js)$/.test(lower)) return 86;
  if (/\.html$/.test(lower)) return 85;
  if (/\.css$/.test(lower)) return 82;
  if (/\.(tsx|jsx)$/.test(lower)) return 78;
  if (/\.(ts|js)$/.test(lower)) return 70;
  if (lower === 'package.json') return 60;
  return 20;
}

function isCandidateFile(item) {
  if (item.type !== 'blob') return false;
  if (item.size && item.size > 60000) return false;
  const lower = item.path.toLowerCase();
  if (IGNORED_DIRS.some((d) => lower.includes(d))) return false;
  const filename = lower.split('/').pop() || '';
  if (IGNORED_FILES.includes(filename)) return false;
  if (filename.startsWith('.env')) return true;
  return ALLOWED_EXT.test(lower);
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
    } catch (err) {
      lastErr = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 250 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

async function ghFetch(url, token) {
  const res = await fetchWithRetry(url, { headers: ghHeaders(token) });
  if (!res.ok) {
    const text = await res.text();
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      if (parsed.message) msg = parsed.message;
    } catch {
      // keep raw text
    }
    if (res.status === 401) throw new Error('GitHub token is invalid or expired.');
    if (res.status === 403) throw new Error(`GitHub API permission or rate limit error: ${msg}`);
    if (res.status === 404) throw new Error('GitHub repo or branch not found. Make sure it is public or supply a token.');
    throw new Error(`GitHub API error (${res.status}): ${msg}`);
  }
  return res.json();
}

async function fetchRawFile(owner, repo, branch, filePath, token) {
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encodedPath}`;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetchWithRetry(rawUrl, { headers });
  if (!res.ok) {
    return null;
  }
  const content = await res.text();
  return { path: filePath, content };
}

export async function fetchSpecificFiles(owner, repo, branch, paths, token) {
  const unique = [...new Set(paths.map((p) => String(p || '').trim()).filter(Boolean))].slice(0, 4);
  if (unique.length === 0) return [];
  const settled = await Promise.allSettled(
    unique.map((filePath) => fetchRawFile(owner, repo, branch, filePath, token))
  );
  return settled
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value);
}

export async function fetchRepoFiles(owner, repo, token) {
  const repoInfo = await ghFetch(`${GH_API}/repos/${owner}/${repo}`, token);
  const branch = repoInfo.default_branch || 'main';
  const treeData = await ghFetch(`${GH_API}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, token);

  const candidates = (treeData.tree || [])
    .filter(isCandidateFile)
    .sort((a, b) => scoreFilePriority(b.path) - scoreFilePriority(a.path))
    .slice(0, 8);

  const settled = await Promise.allSettled(
    candidates.map((item) => fetchRawFile(owner, repo, branch, item.path, token))
  );

  const files = settled
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value);

  return {
    branch,
    files,
  };
}

export async function createFixPR({ owner, repo, token, branch, patches, title, body }) {
  if (!token) {
    throw new Error('GitHub token is required to open a Pull Request.');
  }
  if (!patches || patches.length === 0) {
    throw new Error('No file fixes to commit.');
  }

  const refData = await ghFetch(`${GH_API}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, token);
  const baseSha = refData.object.sha;
  const branchName = `nobs-fixes-${Date.now()}`;

  const createRefRes = await fetch(`${GH_API}/repos/${owner}/${repo}/git/refs`, {
    method: 'POST',
    headers: { ...ghHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref: `refs/heads/${branchName}`,
      sha: baseSha,
    }),
  });
  if (!createRefRes.ok) {
    const errText = await createRefRes.text();
    if (createRefRes.status === 401) throw new Error('GitHub token is invalid or expired.');
    if (createRefRes.status === 403 || createRefRes.status === 404) {
      throw new Error('GitHub token cannot push to this repo. Check repo write permissions (repo scope).');
    }
    throw new Error(`Failed to create branch: ${errText}`);
  }

  for (const patch of patches) {
    const encodedPath = patch.file.split('/').map(encodeURIComponent).join('/');
    let existingSha;
    const getFileRes = await fetch(
      `${GH_API}/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branchName)}`,
      { headers: ghHeaders(token) }
    );
    if (getFileRes.ok) {
      const fileJson = await getFileRes.json();
      existingSha = fileJson.sha;
    }

    const putBody = {
      message: `fix: clean ${patch.file} via no-BS`,
      content: Buffer.from(patch.after, 'utf8').toString('base64'),
      branch: branchName,
    };
    if (existingSha) {
      putBody.sha = existingSha;
    }

    const putRes = await fetch(`${GH_API}/repos/${owner}/${repo}/contents/${encodedPath}`, {
      method: 'PUT',
      headers: { ...ghHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(putBody),
    });
    if (!putRes.ok) {
      const errText = await putRes.text();
      throw new Error(`Failed to update ${patch.file}: ${errText}`);
    }
  }

  const prRes = await fetch(`${GH_API}/repos/${owner}/${repo}/pulls`, {
    method: 'POST',
    headers: { ...ghHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: title || 'fix: clean pre-ship issues found by no-BS',
      body: body || 'Automated pre-ship fixes generated by no-BS.',
      head: branchName,
      base: branch,
    }),
  });
  if (!prRes.ok) {
    const errText = await prRes.text();
    throw new Error(`Failed to open Pull Request: ${errText}`);
  }
  const prJson = await prRes.json();
  return {
    prUrl: prJson.html_url,
    branchName,
    filesChanged: patches.length,
  };
}
