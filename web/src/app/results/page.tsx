import { Suspense } from 'react';
import ResultsPage from '@/components/results/ResultsPage';

export default function Page() {
  return (
    // useSearchParams requires a Suspense boundary during prerender
    <Suspense>
      <ResultsPage />
    </Suspense>
  );
}
