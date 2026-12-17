import { useEffect, useState, type FormEvent } from 'react';
import { toArabicDigits } from '../../lib/format';
import { Button, Sheet } from '../../ui';

export interface PageJumpSheetProps {
  open: boolean;
  onClose: () => void;
  firstPage: number;
  lastPage: number;
  currentPage: number;
  onGo: (page: number) => void;
}

export function PageJumpSheet({
  open,
  onClose,
  firstPage,
  lastPage,
  currentPage,
  onGo,
}: PageJumpSheetProps) {
  const [value, setValue] = useState(String(currentPage));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue(String(currentPage));
      setError(null);
    }
  }, [open, currentPage]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const page = Number.parseInt(value, 10);
    if (!Number.isInteger(page) || page < firstPage || page > lastPage) {
      setError(`أدخل رقم صفحة بين ${toArabicDigits(firstPage)} و${toArabicDigits(lastPage)}.`);
      return;
    }
    onGo(page);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="الانتقال إلى صفحة"
      description={`الصفحات المتاحة حاليًا ${toArabicDigits(firstPage)}–${toArabicDigits(lastPage)} من سورة البقرة.`}
    >
      {/* noValidate: the Arabic inline error below replaces the browser bubble. */}
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
        <label htmlFor="page-jump" className="text-sm font-medium text-ink">
          رقم صفحة المصحف
        </label>
        <input
          id="page-jump"
          name="page"
          type="number"
          inputMode="numeric"
          min={firstPage}
          max={lastPage}
          step={1}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'page-jump-error' : undefined}
          className="min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink shadow-sm"
        />
        {error ? (
          <p id="page-jump-error" role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary">
            انتقال
          </Button>
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
