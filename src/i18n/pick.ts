import account from '@/messages/account/en';
import type { Messages } from '@/messages/en';

/** Phase 3 namespaces. Only the sign-in, portal and admin routes send these to the browser. */
const ACCOUNT_NAMESPACES = Object.keys(account) as (keyof typeof account)[];

export function pickMessages<K extends keyof Messages>(
  messages: Messages,
  namespaces: readonly K[],
) {
  return Object.fromEntries(namespaces.map((key) => [key, messages[key]])) as Pick<Messages, K>;
}

/** Everything the public pages need, without the account screens. */
export function publicMessages(messages: Messages) {
  const names = (Object.keys(messages) as (keyof Messages)[]).filter(
    (name) => !(ACCOUNT_NAMESPACES as string[]).includes(name),
  );
  return pickMessages(messages, names);
}
