import { notFound } from 'next/navigation';
import { connection } from 'next/server';

/**
 * Unknown paths under a locale render the localized 404. Rendering per request (not at build time) is
 * what lets protected prefixes keep their nonce-based CSP on the 404 page too.
 */
export default async function CatchAllPage() {
  await connection();
  notFound();
}
