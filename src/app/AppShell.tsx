import { Link, NavLink, Outlet } from 'react-router';
import { ATTRIBUTION, TANZIL_URL } from '../domain/attribution';
import { BookIcon } from '../ui';
import { cn } from '../lib/cn';

const navItems = [
  { to: '/learn', label: 'الدروس' },
  { to: '/mushaf/3', label: 'المصحف' },
  { to: '/sources', label: 'المصادر' },
] as const;

export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="skip-link">
        تخطَّ إلى المحتوى
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between gap-3 px-3 sm:px-4">
          <Link
            to="/mushaf/3"
            className="flex min-h-11 items-center gap-2 rounded-md font-semibold text-ink"
            aria-label="حفظ — الصفحة الرئيسية للمصحف"
          >
            <span className="grid size-8 place-items-center rounded-full bg-brand text-white">
              <BookIcon width={17} height={17} />
            </span>
            <span className="text-lg leading-none">حِفظ</span>
          </Link>

          <nav aria-label="التنقل الرئيسي">
            <ul className="flex items-center gap-1">
              {navItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        'inline-flex min-h-11 items-center rounded-md px-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-brand-soft text-brand-strong'
                          : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <div className="flex-1">
        <Outlet />
      </div>

      <footer className="border-t border-line px-3 py-4 text-center text-xs leading-relaxed text-ink-faint sm:px-4">
        <p>
          {ATTRIBUTION.tanzilTextAr}{' '}
          <a
            href={TANZIL_URL}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-ink"
          >
            tanzil.net
          </a>
        </p>
        <p className="mt-1">
          لا نجمع أي بيانات على خادم. تقدمك محفوظ في متصفحك فقط، والاستخدام مجاني بالكامل.
        </p>
      </footer>
    </div>
  );
}
