/**
 * Quran Foundation Content Sync audit / import (server-side only).
 *
 * Runs the documented client flow against the registered app's credentials:
 *   OAuth2 client_credentials -> GET /resources/sync (bootstrap or incremental)
 *   -> fetch every snapshot_url -> store the final next_sync_token.
 *
 * It deliberately does NOT touch quran.* or data/generated/quran-2.json: this
 * step only proves what Content Sync can deliver and records that evidence.
 * Credentials are read from the environment and never written anywhere.
 *
 * Required env: QF_CLIENT_ID, QF_CLIENT_SECRET (or QF_ACCESS_TOKEN), QF_ENV.
 * Missing credentials exit with code 2 and write nothing.
 */
import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  absoluteContentUrl,
  assessCapabilities,
  auditCoreSnapshot,
  auditMushafSnapshot,
  isSyncDue,
  parseSyncState,
  QF_ENDPOINTS,
  snapshotRefsFrom,
  SYNC_FILTER,
  syncAgeDays,
  syncDueAt,
  type Snapshot,
  type SyncEnvironment,
  type SyncMutation,
  type SyncState,
} from '../src/data/quran/contentSync';

const SYNC_DIR = join(process.cwd(), 'data/generated/qf-sync');
const STATE_PATH = join(SYNC_DIR, 'sync-state.json');
const MAX_PAGES = 50;

function fail(message: string, code = 1): never {
  console.error(`✖ ${message}`);
  process.exit(code);
}

function environment(): SyncEnvironment {
  const value = process.env.QF_ENV ?? 'production';
  if (value !== 'production' && value !== 'prelive') {
    fail(`QF_ENV must be production or prelive, got ${value}`, 2);
  }
  return value;
}

function readClient(): { clientId: string; clientSecret: string } {
  const clientId = process.env.QF_CLIENT_ID?.trim();
  const clientSecret = process.env.QF_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    fail(
      'QF_CLIENT_ID / QF_CLIENT_SECRET are not set. Register a Backend/server app in the Quran Foundation Developer Console, put the credentials in .env.local (never in git), then run again.',
      2,
    );
  }
  return { clientId, clientSecret };
}

async function readJson<T>(response: Response, label: string): Promise<T> {
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`${label}: HTTP ${response.status} ${body.slice(0, 300)}`);
  }
  return (await response.json()) as T;
}

async function getAccessToken(
  env: SyncEnvironment,
  client: { clientId: string; clientSecret: string },
): Promise<string> {
  const provided = process.env.QF_ACCESS_TOKEN?.trim();
  if (provided) return provided;
  const { authBase } = QF_ENDPOINTS[env];
  const basic = Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64');
  const response = await fetch(`${authBase}/oauth2/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${basic}`,
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: process.env.QF_SCOPE ?? 'content.quran.read',
    }).toString(),
  });
  const token = await readJson<{ access_token?: string; expires_in?: number }>(
    response,
    'OAuth2 token request',
  );
  if (!token.access_token) throw new Error('OAuth2 token response has no access_token');
  return token.access_token;
}

interface SyncRun {
  mutations: SyncMutation[];
  nextSyncToken: string;
  syncUntilSequence: number;
}

async function runSync(
  env: SyncEnvironment,
  token: string,
  clientId: string,
  syncToken: string | null,
): Promise<SyncRun> {
  const { apiRoot } = QF_ENDPOINTS[env];
  const headers = {
    accept: 'application/json',
    'x-auth-token': token,
    'x-client-id': clientId,
  };
  const params = new URLSearchParams({ resources: SYNC_FILTER, per_page: '100' });
  if (syncToken) params.set('sync_token', syncToken);
  else params.set('bootstrap', 'true');

  let url: string = `${apiRoot}/resources/sync?${params.toString()}`;
  const mutations: SyncMutation[] = [];
  let nextSyncToken: string | null = null;
  let syncUntilSequence = 0;
  let usedPages = 0;

  while (url) {
    usedPages += 1;
    if (usedPages > MAX_PAGES) throw new Error(`Sync exceeded ${MAX_PAGES} pages`);
    const page = await readJson<{
      sync: {
        sync_until_sequence?: number;
        has_more: boolean;
        next_page_url: string | null;
        next_sync_token: string | null;
        mutations?: SyncMutation[];
      };
    }>(await fetch(url, { headers }), 'Content Sync');
    mutations.push(...(page.sync.mutations ?? []));
    syncUntilSequence = page.sync.sync_until_sequence ?? syncUntilSequence;
    nextSyncToken = page.sync.next_sync_token ?? nextSyncToken;
    url = page.sync.has_more && page.sync.next_page_url
      ? absoluteContentUrl(`${QF_ENDPOINTS[env].contentRoot}`, page.sync.next_page_url)
      : '';
  }

  if (!nextSyncToken) throw new Error('Content Sync returned no next_sync_token');
  return { mutations, nextSyncToken, syncUntilSequence };
}

async function fetchSnapshot(
  env: SyncEnvironment,
  token: string,
  clientId: string,
  relativeUrl: string,
  expected: { group: string; id: number },
): Promise<Snapshot> {
  const url = absoluteContentUrl(QF_ENDPOINTS[env].contentRoot, relativeUrl);
  const snapshot = await readJson<Snapshot>(
    await fetch(url, {
      headers: {
        accept: 'application/json',
        'x-auth-token': token,
        'x-client-id': clientId,
      },
    }),
    `Snapshot ${expected.group}:${expected.id}`,
  );
  if (snapshot.resource_group !== expected.group || snapshot.resource_id !== expected.id) {
    throw new Error(
      `Snapshot mismatch: asked ${expected.group}:${expected.id}, got ${snapshot.resource_group}:${snapshot.resource_id}`,
    );
  }
  return snapshot;
}

async function main(): Promise<void> {
  const env = environment();
  const client = readClient();
  const bootstrap = process.argv.includes('--bootstrap');
  const auditOnly = process.argv.includes('--audit');
  const endpoints = QF_ENDPOINTS[env];

  let previous: SyncState | null = null;
  if (!bootstrap && existsSync(STATE_PATH)) {
    previous = parseSyncState(JSON.parse(readFileSync(STATE_PATH, 'utf8')));
    if (previous && previous.environment !== env) {
      console.log(`! stored sync token belongs to ${previous.environment}; bootstrapping ${env}`);
      previous = null;
    }
  }

  console.log(`Quran Foundation Content Sync — ${env}`);
  console.log(`filter: ${SYNC_FILTER}`);
  if (previous) {
    const age = syncAgeDays(previous.lastSyncedAt).toFixed(2);
    console.log(
      `incremental sync from ${previous.lastSyncedAt} (${age} days old; due ${syncDueAt(previous.lastSyncedAt).toISOString()})`,
    );
    if (isSyncDue(previous.lastSyncedAt)) {
      console.log('! last sync is over 7 days old — the terms require syncing at least weekly');
    }
  } else {
    console.log('bootstrap sync (no stored token for this filter/environment)');
  }

  const token = await getAccessToken(env, client);
  const run = await runSync(env, token, client.clientId, previous?.syncToken ?? null);
  console.log(
    `sync ok: ${run.mutations.length} mutations, sequence bound ${run.syncUntilSequence}`,
  );

  const refs = snapshotRefsFrom(run.mutations);
  if (refs.length === 0 && !bootstrap) {
    console.log('no snapshot required by this incremental sync');
  }

  const needed = [
    { group: 'mushafs', id: 1, url: '/api/v4/resources/snapshots/mushafs/1' },
    { group: 'quran_core', id: 1, url: '/api/v4/resources/snapshots/quran_core/1' },
  ];
  const snapshots = new Map<string, Snapshot>();
  for (const item of needed) {
    const fromSync = refs.find(
      (ref) => ref.resourceGroup === item.group && ref.resourceId === item.id,
    );
    const relative = fromSync?.url ?? item.url;
    if (fromSync || bootstrap) {
      console.log(`fetching snapshot ${item.group}:${item.id}`);
      snapshots.set(
        item.group,
        await fetchSnapshot(env, token, client.clientId, relative, {
          group: item.group,
          id: item.id,
        }),
      );
    }
  }

  const mushafSnapshot = snapshots.get('mushafs') ?? null;
  const coreSnapshot = snapshots.get('quran_core') ?? null;
  const mushafAudit = mushafSnapshot ? auditMushafSnapshot(mushafSnapshot) : null;
  const coreAudit = coreSnapshot ? auditCoreSnapshot(coreSnapshot) : null;
  const verdict = assessCapabilities({ core: coreAudit, mushaf: mushafAudit });

  const report = {
    environment: env,
    filter: SYNC_FILTER,
    syncedAt: new Date().toISOString(),
    mutations: run.mutations.length,
    syncUntilSequence: run.syncUntilSequence,
    mushaf: mushafAudit,
    core: coreAudit,
    verdict,
  };

  console.log('\nCapability audit');
  console.log(JSON.stringify(report, null, 2));

  if (auditOnly) {
    console.log('\n--audit: no files written, sync token not advanced');
    return;
  }

  mkdirSync(SYNC_DIR, { recursive: true });
  if (mushafSnapshot) {
    writeFileSync(
      join(SYNC_DIR, 'mushafs-1.json'),
      `${JSON.stringify(mushafSnapshot, null, 2)}\n`,
      'utf8',
    );
  }
  if (coreSnapshot) {
    writeFileSync(
      join(SYNC_DIR, 'quran_core-1.json'),
      `${JSON.stringify(coreSnapshot, null, 2)}\n`,
      'utf8',
    );
  }
  writeFileSync(join(SYNC_DIR, 'capability-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(
    STATE_PATH,
    `${JSON.stringify(
      {
        filter: SYNC_FILTER,
        environment: env,
        syncToken: run.nextSyncToken,
        lastSyncedAt: new Date().toISOString(),
        lastSyncSequence: run.syncUntilSequence,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  if (!verdict.qpcHafsUnicodeAvailable) {
    console.log(
      '\n! Content Sync did not expose Unicode QPC Hafs word text. The imported dataset still needs the regular Content API or another licensed source; this is reported, not silently substituted.',
    );
  }
  console.log(`\nStored snapshots + sync token in ${SYNC_DIR} (gitignored).`);
}

main().catch((error: unknown) => {
  console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
