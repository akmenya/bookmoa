// A value copied from a .env file into a hosting dashboard can retain its quotes.
export function setting(value?: string) {
  return value?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export const DEFAULT_READING_MODEL = 'gpt-5.4-nano';

// This organization cannot use either identifier. Resolve it before sending
// any text, including when an older deployment still sets an explicit alias.
export function readingModel(override?: string, environment?: string, fallback = DEFAULT_READING_MODEL) {
  const model = setting(override) || setting(environment);
  if (!model) return fallback;
  if (model === 'gpt-5-mini' || model === 'gpt-5-mini-2025-08-07') return DEFAULT_READING_MODEL;
  return model;
}
