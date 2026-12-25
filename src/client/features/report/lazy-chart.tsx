import { Suspense, type ReactNode } from 'react';
import { ChunkErrorBoundary } from '@/components/error-boundary';

/** Holds the room of a chart whose code loads later, and says so when that code cannot load. */
export function LazyChart({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div className="min-w-0" style={{ minHeight: height }}>
      <ChunkErrorBoundary
        fallback={
          <p className="py-6 text-[15px]">
            โหลดกราฟไม่สำเร็จ{' '}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-10 rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            >
              โหลดหน้านี้ใหม่
            </button>
          </p>
        }
      >
        <Suspense fallback={null}>{children}</Suspense>
      </ChunkErrorBoundary>
    </div>
  );
}
