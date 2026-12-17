import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Skeleton } from '../ui';
import { AppShell } from './AppShell';

const MushafPage = lazy(() => import('../features/mushaf/MushafPage'));
const SourcesPage = lazy(() => import('../features/sources/SourcesPage'));
const LearnPage = lazy(() => import('../features/learn/LearnPage'));
const LessonPage = lazy(() => import('../features/learn/LessonPage'));

function RouteFallback() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8" role="status" aria-label="جارٍ التحميل">
      <Skeleton className="mb-4 h-6 w-40" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function NotFound() {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-ink">الصفحة غير موجودة</h1>
      <p className="mt-2 text-sm text-ink-muted">
        يمكنك العودة إلى{' '}
        <a href="/mushaf/3" className="font-medium text-brand underline">
          صفحة المصحف
        </a>
        .
      </p>
    </main>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/mushaf/3" replace />} />
          <Route path="mushaf/:page" element={<MushafPage />} />
          <Route path="learn" element={<LearnPage />} />
          <Route path="learn/:lessonIndex" element={<LessonPage />} />
          <Route path="sources" element={<SourcesPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
