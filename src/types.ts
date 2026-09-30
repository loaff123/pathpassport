export type Profile = 'windows' | 'portable';
export type Entry = { path: string; kind?: 'file' | 'directory' | 'symlink'; rawNameHex?: string };
export type Finding = {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  paths: string[];
  recommendation: string;
};
export type InputResult = {
  entries: Entry[];
  complete: boolean;
  problems: string[];
  source: 'manifest' | 'zip' | 'directory' | 'git';
};
export type AuditOptions = { profile?: Profile; root?: string; maxEntries?: number };
export type AuditReport = {
  schemaVersion: 1;
  toolVersion: '0.1.0';
  profile: Profile;
  root?: string;
  complete: boolean;
  status: 'incomplete' | 'issues' | 'warnings' | 'clear';
  source: InputResult['source'];
  entryCount: number;
  directoryCount: number;
  errorCount: number;
  warningCount: number;
  findings: Finding[];
  problems: string[];
  entries: Entry[];
  limitations: string[];
};
