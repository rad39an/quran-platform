import { validateImportDataset, DatasetValidationError } from '../../domain/quran/dataset';
import type { ImportDataset } from '../../domain/quran/types';

/**
 * The dataset is a build artefact (`npm run import:quran`) and is not committed
 * to git. It is loaded lazily as its own chunk so the reading screen does not
 * weigh down the first paint, and validated before any verse is rendered.
 */
let cache: Promise<ImportDataset> | null = null;

export function loadDataset(): Promise<ImportDataset> {
  cache ??= import('../../../data/generated/quran-2.json')
    .then((module) => validateImportDataset(module.default))
    .catch((error: unknown) => {
      cache = null;
      if (error instanceof DatasetValidationError) {
        throw new Error(`بيانات المصحف لم تجتز فحص السلامة: ${error.message}`);
      }
      throw new Error(
        'تعذّر تحميل بيانات المصحف. شغّل «npm run import:quran» ثم أعد المحاولة.',
      );
    });
  return cache;
}
