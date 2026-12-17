import { describe, expect, it } from 'vitest';
import {
  absoluteContentUrl,
  assessCapabilities,
  auditCoreSnapshot,
  auditMushafSnapshot,
  isSyncDue,
  parseSyncState,
  snapshotRefsFrom,
  syncDueAt,
  SYNC_FILTER,
  type Snapshot,
  type SyncMutation,
} from '../src/data/quran/contentSync';

/**
 * Fixtures below are copied from the published Content Sync schema examples
 * (Quran Foundation API docs). They test our parser/protocol handling only —
 * they are not imported content and are never written to the dataset.
 */
const mushafSnapshot: Snapshot = {
  resource_group: 'mushafs',
  resource_id: 1,
  resource_content_id: 382,
  schema_version: 1,
  sync_sequence: 98234,
  records: [
    {
      record_type: 'mushaf',
      id: 1,
      name: 'QCF V2',
      pages_count: 604,
      lines_per_page: 15,
      qirat: { id: 1, name: 'Hafs' },
    },
    {
      record_type: 'mushaf_page',
      id: 10,
      page_number: 1,
      verse_mapping: { '1': '1:1' },
    },
    {
      record_type: 'mushaf_word',
      id: 30,
      word_id: 1,
      text: 'ﱁ',
      page_number: 1,
      line_number: 1,
      position_in_verse: 1,
      position_in_line: 1,
    },
  ],
};

const coreSnapshot: Snapshot = {
  resource_group: 'quran_core',
  resource_id: 1,
  resource_content_id: null,
  schema_version: 1,
  records: [
    { record_type: 'chapter', id: 1, chapter_number: 1, verses_count: 7 },
    {
      record_type: 'verse',
      id: 1,
      chapter_id: 1,
      verse_number: 1,
      verse_key: '1:1',
      text_uthmani: 'بِسْمِ ٱللَّهِ',
    },
    {
      record_type: 'word',
      id: 1,
      verse_id: 1,
      position: 1,
      verse_key: '1:1',
      text_indopak_nastaleeq: 'بِسْمِ',
      text_indopak: 'بِسْمِ',
      text_uthmani_tajweed: 'بِسْمِ',
      text_imlaei: 'بِسْمِ',
    },
  ],
};

describe('Content Sync protocol helpers', () => {
  it('resolves relative snapshot links against the environment root', () => {
    expect(
      absoluteContentUrl(
        'https://apis.quran.foundation/content',
        '/api/v4/resources/snapshots/mushafs/1',
      ),
    ).toBe('https://apis.quran.foundation/content/api/v4/resources/snapshots/mushafs/1');
    expect(() => absoluteContentUrl('https://x/content', 'https://evil.example/a')).toThrow();
    expect(() => absoluteContentUrl('https://x/content', 'api/v4/a')).toThrow();
  });

  it('collects unique snapshot links only for create/invalidate mutations', () => {
    const mutations: SyncMutation[] = [
      {
        sequence: 1,
        type: 'RESOURCE_CREATE',
        resource_group: 'mushafs',
        resource_id: 1,
        snapshot_url: '/api/v4/resources/snapshots/mushafs/1',
      },
      {
        sequence: 2,
        type: 'RESOURCE_CREATE',
        resource_group: 'mushafs',
        resource_id: 1,
        snapshot_url: '/api/v4/resources/snapshots/mushafs/1',
      },
      {
        sequence: 3,
        type: 'ROW_UPDATE',
        resource_group: 'quran_core',
        resource_id: 1,
        record_type: 'verse',
        record_key: '2:1',
      },
      {
        sequence: 4,
        type: 'RESOURCE_INVALIDATE',
        resource_group: 'quran_core',
        resource_id: 1,
        snapshot_url: '/api/v4/resources/snapshots/quran_core/1',
      },
    ];
    expect(snapshotRefsFrom(mutations)).toEqual([
      {
        resourceGroup: 'mushafs',
        resourceId: 1,
        url: '/api/v4/resources/snapshots/mushafs/1',
      },
      {
        resourceGroup: 'quran_core',
        resourceId: 1,
        url: '/api/v4/resources/snapshots/quran_core/1',
      },
    ]);
  });

  it('enforces the 7-day sync window', () => {
    const last = '2026-11-20T00:00:00.000Z';
    expect(isSyncDue(last, new Date('2026-11-26T23:59:00.000Z'))).toBe(false);
    expect(isSyncDue(last, new Date('2026-11-27T00:00:00.000Z'))).toBe(true);
    expect(syncDueAt(last).toISOString()).toBe('2026-11-27T00:00:00.000Z');
  });

  it('rejects a state file whose filter or shape does not match', () => {
    expect(parseSyncState(null)).toBeNull();
    expect(parseSyncState({ syncToken: 'abc' })).toBeNull();
    expect(
      parseSyncState({
        filter: SYNC_FILTER,
        environment: 'production',
        syncToken: 'abc',
        lastSyncedAt: '2026-11-29T00:00:00.000Z',
        lastSyncSequence: 10,
      }),
    ).toMatchObject({ syncToken: 'abc', filter: SYNC_FILTER });
    expect(
      parseSyncState({
        filter: 'translations:19',
        environment: 'production',
        syncToken: 'abc',
        lastSyncedAt: '2026-11-29T00:00:00.000Z',
      }),
    ).toBeNull();
  });

  it('detects that mushafs:1 word text is glyph codes and quran_core has no QPC field', () => {
    const mushaf = auditMushafSnapshot(mushafSnapshot);
    expect(mushaf).toMatchObject({
      pagesCount: 604,
      linesPerPage: 15,
      qirat: 'Hafs',
      wordRecords: 1,
      unicodeWordText: 0,
      glyphWordText: 1,
    });

    const core = auditCoreSnapshot(coreSnapshot);
    expect(core.hasUthmaniText).toBe(true);
    expect(core.qpcFieldNames).toEqual([]);
    expect(core.wordFieldNames).toContain('text_imlaei');

    const verdict = assessCapabilities({ core, mushaf });
    expect(verdict.qpcHafsUnicodeAvailable).toBe(false);
    expect(verdict.mushafLayoutAvailable).toBe(true);
    expect(verdict.notes.join(' ')).toMatch(/glyph codes/);
  });

  it('flags Unicode word text when a future snapshot provides it', () => {
    const mushaf = auditMushafSnapshot({
      ...mushafSnapshot,
      records: [
        ...mushafSnapshot.records.filter((r) => r.record_type !== 'mushaf_word'),
        { record_type: 'mushaf_word', id: 30, text: 'بِسْمِ', line_number: 1 },
      ],
    });
    expect(mushaf.unicodeWordText).toBe(1);
    expect(mushaf.glyphWordText).toBe(0);
  });
});
