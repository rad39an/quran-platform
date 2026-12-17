import { Modal } from '../../ui';

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const shortcuts = [
  { keys: ['←'], label: 'الصفحة التالية' },
  { keys: ['→'], label: 'الصفحة السابقة' },
  { keys: ['Home'], label: 'أول صفحة متاحة' },
  { keys: ['End'], label: 'آخر صفحة متاحة' },
  { keys: ['Esc'], label: 'إغلاق النافذة' },
] as const;

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="اختصارات لوحة المفاتيح">
      <dl className="divide-y divide-line text-sm">
        {shortcuts.map((shortcut) => (
          <div key={shortcut.label} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-ink-muted">{shortcut.label}</dt>
            <dd className="flex gap-1">
              {shortcut.keys.map((key) => (
                <kbd
                  key={key}
                  dir="ltr"
                  className="min-w-8 rounded-sm border border-line bg-surface-muted px-2 py-1 text-center font-sans text-xs text-ink"
                >
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-ink-faint">
        الاتجاهات تتبع اتجاه القراءة في العربية: الصفحة التالية إلى اليسار.
      </p>
    </Modal>
  );
}
