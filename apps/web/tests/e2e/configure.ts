import { expect, type Locator, type Page } from '@playwright/test';

export async function openMachine(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^Máquina/ }).click();
  return page.getByRole('dialog', { name: 'Máquina' });
}

export async function applyMachine(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: 'Aplicar' }).click();
  await expect(dialog).toBeHidden();
}

const PROCESSORS: Record<string, string> = { multicycle: 'Multiciclo', pipeline: 'Pipeline', 'pipeline-stalls': 'Pipeline sin forwarding' };

/** Changes a setting of the machine, as a user does. */
export async function configure(page: Page, name: 'Procesador' | 'Espera' | 'Caché', value: string): Promise<void> {
  const dialog = await openMachine(page);
  if (name === 'Procesador') await dialog.getByLabel('Procesador', { exact: true }).selectOption({ label: PROCESSORS[value]! });
  else if (name === 'Espera') await dialog.getByLabel('Espera de la RAM').fill(value);
  else for (const cache of await dialog.getByLabel('Instalada').all()) await cache.setChecked(value === 'si');
  await applyMachine(dialog);
}
