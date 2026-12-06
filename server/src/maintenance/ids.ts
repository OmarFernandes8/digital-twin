import { randomUUID } from 'node:crypto';

/** Short readable ids such as ALT-3F9A1C. */
export const newId = (prefix: string) => `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
