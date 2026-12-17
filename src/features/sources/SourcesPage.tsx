import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  AL_QURAN_CLOUD_URL,
  ATTRIBUTION,
  QURAN_FOUNDATION_URL,
  TANZIL_COPYRIGHT_NOTICE,
  TANZIL_LICENSE_URL,
  TANZIL_URL,
} from '../../domain/attribution';
import { Button, Card, CopyIcon, Toast } from '../../ui';

const SHORT_SOURCE_SHA = '7f30c647331a6110';
const SHORT_DATA_SHA = 'a8db3d2454a7b008';

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
    >
      {children}
    </a>
  );
}

export default function SourcesPage() {
  const [toast, setToast] = useState<string | null>(null);

  const attributionText = useMemo(
    () =>
      [
        ATTRIBUTION.tanzilTextAr,
        ATTRIBUTION.tanzilLicenseAr,
        TANZIL_COPYRIGHT_NOTICE,
        ATTRIBUTION.mushafAr,
        ATTRIBUTION.audioDataAr,
        ATTRIBUTION.recitationAr,
        `المصدر: ${TANZIL_URL} — الترخيص: ${TANZIL_LICENSE_URL}`,
      ].join('\n'),
    [],
  );

  async function copyAttribution() {
    try {
      await navigator.clipboard.writeText(attributionText);
      setToast('تم نسخ نص الإسناد.');
    } catch {
      setToast('لم يتمكن المتصفح من النسخ؛ يمكنك تحديد النص ونسخه يدويًا.');
    }
  }

  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-6 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold leading-snug text-ink">عن المنصة والمصادر</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          نعرض النص القرآني كما ورد من مصدره، دون تعديل، ونذكر المصادر والتراخيص بوضوح. هذه
          الصفحة هي المرجع الظاهر للإسناد المطلوب.
        </p>
      </header>

      <div className="space-y-4">
        <Card title="النص القرآني" className="p-4 sm:p-5">
          <p className="text-sm leading-relaxed text-ink">{ATTRIBUTION.tanzilTextAr}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{ATTRIBUTION.tanzilLicenseAr}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{ATTRIBUTION.mushafAr}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            المصدر: <ExternalLink href={TANZIL_URL}>مشروع تنزيل (Tanzil)</ExternalLink> —{' '}
            <ExternalLink href={TANZIL_LICENSE_URL}>شروط استخدام النص</ExternalLink>.
          </p>
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="text-sm font-semibold text-ink">
              {ATTRIBUTION.tanzilNoticeTitleAr}
            </h3>
            <pre
              dir="ltr"
              className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-md bg-surface-muted p-3 text-left font-mono text-[11px] leading-relaxed text-ink"
            >
              {TANZIL_COPYRIGHT_NOTICE}
            </pre>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              الإشعار الكامل محفوظ أيضًا في ملف <span className="font-mono">NOTICE</span> في
              مستودع المشروع. وهو مرتبط بنص القرآن في{' '}
              <span className="font-mono">data/generated/quran-2.json</span>، وببيانات المصدر
              والإصدار والبصمات والإحصائيات في{' '}
              <span className="font-mono">data/generated/manifest.json</span> (الذي لا يحتوي نص
              الآيات).
            </p>
          </div>
          <dl className="mt-4 space-y-2 border-t border-line pt-3 text-xs text-ink-muted">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <dt>بصمة ملف المصدر (SHA-256)</dt>
              <dd className="font-mono text-[11px] text-ink" dir="ltr">
                {SHORT_SOURCE_SHA}…
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <dt>بصمة بيانات السورة</dt>
              <dd className="font-mono text-[11px] text-ink" dir="ltr">
                {SHORT_DATA_SHA}…
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="الصوت" className="p-4 sm:p-5">
          <p className="text-sm leading-relaxed text-ink">{ATTRIBUTION.audioDataAr}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{ATTRIBUTION.recitationAr}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            <ExternalLink href={QURAN_FOUNDATION_URL}>Quran Foundation</ExternalLink> · البديل:{' '}
            <ExternalLink href={AL_QURAN_CLOUD_URL}>Al Quran Cloud</ExternalLink>.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-ink-faint">{ATTRIBUTION.streamingNoteAr}</p>
        </Card>

        <Card title="الخطوط" className="p-4 sm:p-5">
          <ul className="space-y-2 text-sm leading-relaxed text-ink-muted">
            <li>
              <span className="font-medium text-ink">Amiri Quran</span> لنص المصحف — رخصة SIL Open
              Font License 1.1.
            </li>
            <li>
              <span className="font-medium text-ink">IBM Plex Sans Arabic</span> لواجهة التطبيق —
              رخصة SIL Open Font License 1.1.
            </li>
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-ink-faint">
            تُستضاف الخطوط داخل التطبيق (public/fonts) ولا تُطلب من خدمة خارجية وقت التشغيل.
          </p>
        </Card>

        <Card title="مجاني وبلا حساب" className="p-4 sm:p-5">
          <p className="text-sm leading-relaxed text-ink">
            استخدام المنصة مجاني بالكامل: لا اشتراك ولا حساب، ولا تُجمع أي بيانات شخصية. النص
            والخطوط مُستضافة داخل التطبيق ولا تُطلب من خدمة خارجية أثناء القراءة.
          </p>
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={copyAttribution} startIcon={<CopyIcon />}>
            نسخ نص الإسناد
          </Button>
          <Link
            to="/mushaf/3"
            className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-brand underline decoration-brand/40 underline-offset-4"
          >
            العودة إلى المصحف
          </Link>
        </div>
      </div>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </main>
  );
}
