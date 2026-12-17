/**
 * Quran Foundation Content Sync protocol helpers (pure; no I/O).
 *
 * Content Sync is the only permitted way to keep an offline copy of a resource
 * that is published through it (Developer Terms + Content Sync guide). This
 * module models the documented v4 sync envelope and snapshot envelope so the
 * import can be tested without touching the network, and so capability gaps
 * (for example QPC Hafs word text) are reported explicitly.
 */

export const SYNC_FILTER = 'quran_core:1;mushafs:1';
export const MAX_SYNC_AGE_DAYS = 7;

export type SyncEnvironment = 'production' | 'prelive';

export const QF_ENDPOINTS: Record<
  SyncEnvironment,
  { contentRoot: string; apiRoot: string; authBase: string }
> = {
  production: {
    contentRoot: 'https://apis.quran.foundation/content',
    apiRoot: 'https://apis.quran.foundation/content/api/v4',
    authBase: 'https://oauth2.quran.foundation',
  },
  prelive: {
    contentRoot: 'https://apis-prelive.quran.foundation/content',
    apiRoot: 'https://apis-prelive.quran.foundation/content/api/v4',
    authBase: 'https://prelive-oauth2.quran.foundation',
  },
};

export type MutationType =
  | 'RESOURCE_CREATE'
  | 'RESOURCE_INVALIDATE'
  | 'RESOURCE_DELETE'
  | 'RESOURCE_UPDATE'
  | 'ROW_CREATE'
  | 'ROW_UPDATE'
  | 'ROW_DELETE';

export interface SyncMutation {
  sequence: number;
  type: MutationType;
  resource_group: string;
  resource_id: number;
  record_type?: string | null;
  record_key?: string | null;
  snapshot_url?: string | null;
  data?: unknown;
}

export interface SyncPage {
  sync: {
    sync_until_sequence?: number;
    has_more: boolean;
    next_page_url: string | null;
    next_sync_token: string | null;
    mutations: SyncMutation[];
  };
}

export interface SnapshotRecord {
  record_type?: string;
  [field: string]: unknown;
}

export interface Snapshot {
  resource_group: string;
  resource_id: number;
  resource_content_id?: number | null;
  schema_version?: number;
  sync_sequence?: number;
  records: SnapshotRecord[];
}

export interface SyncState {
  filter: string;
  environment: SyncEnvironment;
  syncToken: string;
  lastSyncedAt: string;
  lastSyncSequence: number;
}

export function parseSyncState(raw: unknown): SyncState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (
    typeof value.syncToken !== 'string' ||
    value.syncToken.length === 0 ||
    typeof value.lastSyncedAt !== 'string' ||
    Number.isNaN(Date.parse(value.lastSyncedAt)) ||
    value.filter !== SYNC_FILTER ||
    (value.environment !== 'production' && value.environment !== 'prelive')
  ) {
    return null;
  }
  return {
    filter: SYNC_FILTER,
    environment: value.environment,
    syncToken: value.syncToken,
    lastSyncedAt: value.lastSyncedAt,
    lastSyncSequence:
      typeof value.lastSyncSequence === 'number' && Number.isFinite(value.lastSyncSequence)
        ? value.lastSyncSequence
        : 0,
  };
}

/** Age of the last successful sync in whole days. */
export function syncAgeDays(lastSyncedAt: string, now: Date = new Date()): number {
  const at = Date.parse(lastSyncedAt);
  if (Number.isNaN(at)) throw new Error(`Invalid sync timestamp: ${lastSyncedAt}`);
  return (now.getTime() - at) / 86_400_000;
}

/** A sync is due when the last one is at/over the 7-day limit. */
export function isSyncDue(lastSyncedAt: string, now: Date = new Date()): boolean {
  return syncAgeDays(lastSyncedAt, now) >= MAX_SYNC_AGE_DAYS;
}

export function syncDueAt(lastSyncedAt: string): Date {
  const at = Date.parse(lastSyncedAt);
  if (Number.isNaN(at)) throw new Error(`Invalid sync timestamp: ${lastSyncedAt}`);
  return new Date(at + MAX_SYNC_AGE_DAYS * 86_400_000);
}

/**
 * Snapshot and page links come back as relative `/api/v4/...` paths; they must
 * be resolved against the same environment that returned them.
 */
export function absoluteContentUrl(contentRoot: string, relative: string): string {
  if (/^https?:\/\//i.test(relative)) {
    throw new Error(`Expected a relative Content Sync path, got ${relative}`);
  }
  if (!relative.startsWith('/')) {
    throw new Error(`Expected a rooted Content Sync path, got ${relative}`);
  }
  return `${contentRoot.replace(/\/$/, '')}${relative}`;
}

export interface SnapshotRef {
  resourceGroup: string;
  resourceId: number;
  url: string;
}

/** Snapshot links that must be fetched before the new sync token is stored. */
export function snapshotRefsFrom(mutations: readonly SyncMutation[]): SnapshotRef[] {
  const refs = new Map<string, SnapshotRef>();
  for (const mutation of mutations) {
    if (!mutation.snapshot_url) continue;
    if (mutation.type !== 'RESOURCE_CREATE' && mutation.type !== 'RESOURCE_INVALIDATE') continue;
    const key = `${mutation.resource_group}:${mutation.resource_id}`;
    refs.set(key, {
      resourceGroup: mutation.resource_group,
      resourceId: mutation.resource_id,
      url: mutation.snapshot_url,
    });
  }
  return [...refs.values()];
}

export interface MushafAudit {
  pagesCount: number | null;
  linesPerPage: number | null;
  qirat: string | null;
  wordRecords: number;
  /** Word rows whose `text` contains real Arabic letters (Unicode text). */
  unicodeWordText: number;
  /** Word rows whose `text` is a QCF glyph code (presentation-form/private use). */
  glyphWordText: number;
  qpcFieldNames: string[];
  textFieldSample: string | null;
}

const ARABIC_LETTER = /[\u0621-\u064A]/;
const PRIVATE_USE_OR_PRESENTATION = /[\uFB50-\uFDFF\uFE70-\uFEFF\u{F0000}-\u{FFFFD}]/u;

export function auditMushafSnapshot(snapshot: Snapshot): MushafAudit {
  const mushaf = snapshot.records.find((record) => record.record_type === 'mushaf');
  const words = snapshot.records.filter((record) => record.record_type === 'mushaf_word');
  const qpcFields = new Set<string>();
  let unicodeWordText = 0;
  let glyphWordText = 0;
  let textFieldSample: string | null = null;

  for (const word of words) {
    for (const field of Object.keys(word)) {
      if (/qpc|hafs/i.test(field)) qpcFields.add(field);
    }
    const text = typeof word.text === 'string' ? word.text : '';
    if (text) {
      textFieldSample ??= text;
      if (ARABIC_LETTER.test(text)) unicodeWordText += 1;
      else if (PRIVATE_USE_OR_PRESENTATION.test(text)) glyphWordText += 1;
    }
  }

  const qirat = mushaf?.qirat as { name?: string } | undefined;
  return {
    pagesCount: typeof mushaf?.pages_count === 'number' ? mushaf.pages_count : null,
    linesPerPage: typeof mushaf?.lines_per_page === 'number' ? mushaf.lines_per_page : null,
    qirat: typeof qirat?.name === 'string' ? qirat.name : null,
    wordRecords: words.length,
    unicodeWordText,
    glyphWordText,
    qpcFieldNames: [...qpcFields].sort(),
    textFieldSample,
  };
}

export interface CoreAudit {
  recordCounts: Record<string, number>;
  wordFieldNames: string[];
  qpcFieldNames: string[];
  hasUthmaniText: boolean;
}

export function auditCoreSnapshot(snapshot: Snapshot): CoreAudit {
  const recordCounts: Record<string, number> = {};
  const wordFields = new Set<string>();
  const qpcFields = new Set<string>();
  let hasUthmaniText = false;

  for (const record of snapshot.records) {
    const type = record.record_type ?? 'unknown';
    recordCounts[type] = (recordCounts[type] ?? 0) + 1;
    if (type === 'word') {
      for (const field of Object.keys(record)) {
        wordFields.add(field);
        if (/qpc.*hafs/i.test(field)) qpcFields.add(field);
        if (/^text_uthmani/.test(field)) hasUthmaniText = true;
      }
    }
  }

  return {
    recordCounts,
    wordFieldNames: [...wordFields].sort(),
    qpcFieldNames: [...qpcFields].sort(),
    hasUthmaniText,
  };
}

export interface CapabilityVerdict {
  quranCoreAvailable: boolean;
  qpcHafsUnicodeAvailable: boolean;
  mushafLayoutAvailable: boolean;
  notes: string[];
}

/**
 * Decide whether Content Sync can feed the current pipeline, which needs
 * Unicode QPC Hafs word text (verse = words joined) plus page/line layout.
 */
export function assessCapabilities(input: {
  core: CoreAudit | null;
  mushaf: MushafAudit | null;
}): CapabilityVerdict {
  const notes: string[] = [];
  const qpcHafsUnicodeAvailable = Boolean(input.core?.qpcFieldNames.length);
  const mushafLayoutAvailable = Boolean(
    input.mushaf && input.mushaf.wordRecords > 0 && input.mushaf.linesPerPage !== null,
  );

  if (!input.core) notes.push('quran_core:1 snapshot was not fetched');
  if (!input.mushaf) notes.push('mushafs:1 snapshot was not fetched');
  if (input.core && !qpcHafsUnicodeAvailable) {
    notes.push(
      'quran_core word rows expose no QPC Hafs field; documented fields are text_uthmani_tajweed / text_indopak / text_imlaei',
    );
  }
  if (input.mushaf && input.mushaf.wordRecords > 0) {
    if (input.mushaf.glyphWordText > 0 && input.mushaf.unicodeWordText === 0) {
      notes.push(
        'mushafs:1 word text is QCF glyph codes, not Unicode QPC Hafs text; it needs the QCF font to render',
      );
    }
    if (input.mushaf.unicodeWordText > 0) {
      notes.push('mushafs:1 returned Unicode word text; inspect the field before relying on it');
    }
  }
  if (!mushafLayoutAvailable) notes.push('mushaf page/line layout was not proven');

  return {
    quranCoreAvailable: Boolean(input.core),
    qpcHafsUnicodeAvailable,
    mushafLayoutAvailable,
    notes,
  };
}
