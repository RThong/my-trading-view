import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dashboardRoute } from './dashboard';

test('没文件 → null;正常 → 原样;坏 JSON / 外形不对 → 500(不当成空)', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'dash-')), 'dashboard.json');
  const app = dashboardRoute(path);

  expect(await (await app.request('/')).json()).toEqual({ doc: null });

  const doc = { v: 1, perspectives: [{ id: 'p', label: '宽度', tabs: [] }] };
  await Bun.write(path, JSON.stringify(doc));
  expect(await (await app.request('/')).json()).toEqual({ doc });

  await Bun.write(path, '{坏');
  expect((await app.request('/')).status).toBe(500);

  await Bun.write(path, JSON.stringify({ v: 2 }));
  expect((await app.request('/')).status).toBe(500);
});
