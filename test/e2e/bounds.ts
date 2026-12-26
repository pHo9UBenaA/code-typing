import type { Locator } from '@playwright/test';

export async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`Expected a visible element: ${String(locator)}`);
  return box;
}
