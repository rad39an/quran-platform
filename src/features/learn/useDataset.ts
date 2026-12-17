import { useEffect, useState } from 'react';
import type { ImportDataset } from '../../domain/quran/types';
import { loadDataset } from '../mushaf/loadDataset';

export type DatasetState =
  | { status: 'loading' }
  | { status: 'ready'; dataset: ImportDataset }
  | { status: 'error'; message: string };

/**
 * Shared, cached dataset reader. Phase 1 already validates and caches the
 * build artefact; the learning screens reuse that same promise instead of
 * downloading or parsing the 1 MB file twice.
 */
export function useDataset(): DatasetState {
  const [state, setState] = useState<DatasetState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    loadDataset().then(
      (dataset) => {
        if (active) setState({ status: 'ready', dataset });
      },
      (error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'تعذّر تحميل البيانات.';
        setState({ status: 'error', message });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return state;
}

