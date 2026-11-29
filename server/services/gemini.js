import { GoogleGenAI, Type } from '@google/genai';

const DEFAULT_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
];

function getClient(timeoutMs = 30000) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY missing. Add it to your .env file or Cloud Run environment variables.');
  }
  const configured = process.env.GEMINI_MODEL?.trim();
  const models = [...new Set([configured, ...DEFAULT_MODELS].filter(Boolean))];
  return {
    ai: new GoogleGenAI({ apiKey: apiKey.trim(), httpOptions: { timeout: timeoutMs } }),
    models,
  };
}

function isRetryableModelError(err) {
  const status = err?.status || err?.code;
  if (status === 504 || status === 503 || status === 429 || status === 404) return true;
  const name = String(err?.name || '');
  if (/TimeoutError|AbortError/i.test(name)) return true;
  const msg = String(err?.message || err || '');
  return /\b(504|503|429|404)\b|DEADLINE_EXCEEDED|UNAVAILABLE|RESOURCE_EXHAUSTED|NOT_FOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|fetch failed|timeout|socket/i.test(msg);
}

async function generateJsonWithFallback(ai, models, { contents, config, validate }) {
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({ model, contents, config });
      const parsed = JSON.parse(response.text);
      if (validate && !validate(parsed)) {
        console.warn(`Model ${model} returned invalid or minified output, trying next...`);
        continue;
      }
      return parsed;
    } catch (err) {
      if (isRetryableModelError(err)) {
        console.warn(`Model ${model} failed (${err?.status || err?.code || err?.name || 'error'}), trying next...`);
        continue;
      }
      throw err;
    }
  }
  throw new Error('All Gemini models are busy or rate-limited right now. Wait 30 seconds and try again.');
}

const SCAN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    score: {
      type: Type.INTEGER,
      description: 'Slop and ship-blocker score from 0 (clean) to 100 (heavy slop and critical bugs).',
    },
    summary: {
      type: Type.STRING,
      description: 'Short plain-English summary of the main problems found.',
    },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['dead-ui', 'visual-slop', 'security', 'accessibility'],
          },
          severity: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
          },
          file: { type: Type.STRING },
          title: { type: Type.STRING },
          reason: { type: Type.STRING },
          fixHint: { type: Type.STRING },
        },
        required: ['id', 'category', 'severity', 'file', 'title', 'reason', 'fixHint'],
      },
    },
  },
  required: ['score', 'summary', 'findings'],
};

const FIX_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    patches: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          file: { type: Type.STRING },
          after: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ['file', 'after', 'explanation'],
      },
    },
  },
  required: ['patches'],
};

export async function scanWithGemini({ files, dom, screenshots }) {
  const { ai, models } = getClient(30000);

  const fileText = files
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join('\n\n');

  const domText = dom
    ? `Live browser DOM checks:\n${JSON.stringify(dom, null, 2)}`
    : 'No live site URL provided or live browser check skipped.';

  const parts = [];
  if (screenshots?.desktop) {
    parts.push({ text: 'Desktop screenshot (1280x800):' });
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: screenshots.desktop,
      },
    });
  }
  if (screenshots?.mobile) {
    parts.push({ text: 'Mobile screenshot (390x844):' });
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: screenshots.mobile,
      },
    });
  }

  parts.push({
    text: `Inspect these repository files and live site data.\n\n${domText}\n\nRepository files:\n${fileText}`,
  });

  return generateJsonWithFallback(ai, models, {
    contents: parts,
    config: {
      systemInstruction: [
        'You are no-BS, a strict pre-ship QA and anti-slop code auditor for web apps.',
        'Inspect the repo files, DOM checks, and any screenshots provided.',
        'Find concrete, real problems across exactly 4 categories:',
        '1. "dead-ui": dead buttons with no working handler, empty "#" links, fake placeholder stats (like 99.9% uptime or 500K users), dummy forms. Note: buttonsWithoutInlineHandler only checks inline HTML onclick attributes (React/Vue apps bind click handlers in JS/TS), so only flag a button as dead if the source code confirms it has no click or submit handler.',
        '2. "visual-slop": AI glow blobs, purple-to-blue gradients, eyebrow pill badges, emojis in headings/nav/buttons, robotic buzzwords ("seamlessly", "leverage", "paradigms", "ecosystem", "crucially"), horizontal mobile overflow.',
        '3. "security": hardcoded API keys or secrets, committed .env files, obvious runtime bugs.',
        '4. "accessibility": low text contrast, images missing alt text, inputs missing labels, missing focus outlines.',
        'Write titles, reasons, and fix hints in short, plain English. Prefer reporting exact file paths from the provided repository files. Never invent files that do not exist.',
        'Score 0 to 100 where higher means more slop and ship blockers.',
      ].join(' '),
      responseMimeType: 'application/json',
      responseSchema: SCAN_SCHEMA,
    },
  });
}

export async function generateFixes({ files, findings }) {
  const { ai, models } = getClient(60000);

  const findingPaths = new Set((findings || []).map((f) => f.file).filter(Boolean));
  let targetFiles = files.filter((f) => findingPaths.has(f.path)).slice(0, 4);
  if (targetFiles.length === 0) {
    targetFiles = files.slice(0, 3);
  }

  const fileText = targetFiles
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join('\n\n');

  const origMap = new Map(targetFiles.map((f) => [f.path, f.content]));

  return generateJsonWithFallback(ai, models, {
    contents: [
      {
        text: `Findings to fix:\n${JSON.stringify(findings, null, 2)}\n\nOriginal files:\n${fileText}`,
      },
    ],
    config: {
      systemInstruction: [
        'You are no-BS, an automated code fixer.',
        'Return full, valid, ready-to-commit file contents in "after" for only the files that need changes (at most 4 files).',
        'Rules:',
        '- Preserve readable multi-line formatting and indentation with real newline characters (\\n). Never minify a file onto a single line and never truncate a file.',
        '- Keep the app working and preserve valid structure.',
        '- Make minimal, clean fixes for the reported findings.',
        '- Remove fake placeholder stats rather than inventing new fake numbers.',
        '- Replace hardcoded API keys or secrets with safe environment/config placeholders (do not leave secret strings in code).',
        '- Fix dead buttons by wiring a simple real handler or replacing dummy links/buttons cleanly, and fix accessibility (contrast, alt text, labels, responsive mobile width).',
        '- Remove AI gradients, glow blobs, eyebrow pills, UI emojis, and robotic buzzwords, replacing copy with clear plain English.',
        '- The "file" path must match the exact path from the original files list.',
      ].join(' '),
      responseMimeType: 'application/json',
      responseSchema: FIX_SCHEMA,
    },
    validate: (data) => {
      const patches = data?.patches;
      if (!Array.isArray(patches) || patches.length === 0) return false;
      for (const p of patches) {
        const before = origMap.get(p.file);
        if (before === undefined) continue;
        if (typeof p.after !== 'string' || p.after.trim().length < 20) return false;
        if (before.split('\n').length >= 8 && p.after.split('\n').length < 4) return false;
      }
      return true;
    },
  });
}
