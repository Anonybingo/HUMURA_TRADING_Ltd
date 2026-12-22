'use client';

/** Last resort when the root layout itself fails, so translations are not available. */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{ fontFamily: 'system-ui, sans-serif', padding: '4rem 1rem', textAlign: 'center' }}
      >
        <h1>Something went wrong</h1>
        <p>Habaye ikibazo. Une erreur est survenue.</p>
        <button type="button" onClick={() => reset()} style={{ padding: '0.75rem 1.5rem' }}>
          Try again
        </button>
      </body>
    </html>
  );
}
