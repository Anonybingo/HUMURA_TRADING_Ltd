import { z } from 'zod';

// Zod compiles object parsers with `new Function` when it can. Our strict CSP forbids that, and even
// zod's probe for it is reported as a violation, so compiling is off. Import `z` from here in any
// module the browser may load: the setting must be in place before a schema is built.
z.config({ jitless: true });

export { z };
