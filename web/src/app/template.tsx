'use client';

// Next re-mounts a template on every navigation — this gives each route a
// subtle entrance without per-page wiring.
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full min-h-0 flex-1 flex flex-col animate-fade-in motion-reduce:animate-none">
      {children}
    </div>
  );
}
