export interface Finding {
  id: string;
  category: 'dead-ui' | 'visual-slop' | 'security' | 'accessibility';
  severity: 'high' | 'medium' | 'low';
  file: string;
  title: string;
  reason: string;
  fixHint: string;
}

export interface ScannedFile {
  path: string;
  content: string;
}

export interface ScanResponse {
  score: number;
  summary: string;
  findings: Finding[];
  screenshots: {
    desktop: string;
    mobile: string;
  } | null;
  dom: {
    title: string;
    buttonsWithoutInlineHandler: { text: string }[];
    emptyLinks: string[];
    imagesWithoutAlt: string[];
    inputsWithoutLabel: string[];
    mobileHorizontalOverflow: boolean;
    consoleErrors: string[];
  } | null;
  browserError: string | null;
  scannedFiles: ScannedFile[];
  branch: string;
}

export interface PatchItem {
  file: string;
  before: string;
  after: string;
  diff: string;
  explanation: string;
}
