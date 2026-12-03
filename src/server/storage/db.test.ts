import { describe, test, expect } from 'bun:test';
import { Database } from 'bun:sqlite';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, openDb } from './db';
import { insertMarketSeries, getMarketSeries } from './repository';

describe('openDb', () => {
  test('设了 busy_timeout(股票/加密 job 同点触发并发写)', () => {
    const db = openDb(':memory:');
    const row = db.query('PRAGMA busy_timeout').get() as { timeout: number };
    expect(row.timeout).toBe(30_000);
    db.close();
  });

  test('真实文件库:busy_timeout 让并发写等待,而非 0ms 撞锁瞬崩', () => {
    const path = join(tmpdir(), `mtv-busy-${process.pid}-${Date.now()}.db`);
    const cleanup = () => {
      ['', '-wal', '-shm'].forEach((s) => {
        rmSync(path + s, { force: true });
      });
    };
    const holder = new Database(path);
    try {
      holder.exec('PRAGMA journal_mode = WAL;');
      holder.exec('CREATE TABLE t (x)');
      holder.exec('BEGIN IMMEDIATE'); // holder 持有写锁,直到本测试结束都不放
      holder.run('INSERT INTO t VALUES (1)');

      // 无 busy_timeout:第二个写者立刻崩(~0ms)
      const nb = new Database(path);
      const t0 = Date.now();
      expect(() => nb.run('INSERT INTO t VALUES (2)')).toThrow(/lock|busy/i);
      expect(Date.now() - t0).toBeLessThan(100);
      nb.close();

      // 有 busy_timeout=400:等约 400ms(holder 不放锁)才崩 —— 证明是「等待」而非瞬崩
      const wb = new Database(path);
      wb.exec('PRAGMA busy_timeout = 400;');
      const t1 = Date.now();
      expect(() => wb.run('INSERT INTO t VALUES (3)')).toThrow(/lock|busy/i);
      expect(Date.now() - t1).toBeGreaterThanOrEqual(300);
      wb.close();
    } finally {
      holder.close();
      cleanup();
    }
  });
});

describe('migrate 的历史迁移 gate 在版本上,不每日重跑', () => {
  test('重跑 migrate 不丢 job 写入的序列', () => {
    const db = new Database(':memory:');
    migrate(db); // 首跑:建表 + 一次性迁移,库升到当前版本

    // daily job 抓取写库的常态
    insertMarketSeries(db, [{ seriesId: 'VX2', obsDate: '2026-06-01', value: 18.9 }]);
    migrate(db); // 每天 daily job 启动都再跑一次

    expect(getMarketSeries(db, 'VX2')).toHaveLength(1);
  });
});

describe('v6:删 Computable GPU 数据', () => {
  test('从 v5 升上来:CGI_* 与 computable_gpu 的运行记录删掉,别的不动', () => {
    const db = new Database(':memory:');
    migrate(db);
    db.run('DELETE FROM schema_version'); // 装作停在 v5
    db.run("INSERT INTO schema_version (version, applied_at) VALUES (5, '2026-12-01')");
    insertMarketSeries(db, [
      { seriesId: 'CGI_H100', obsDate: '2026-12-01', value: 4.05 },
      { seriesId: 'CGIX', obsDate: '2026-12-01', value: 1 }, // 只删 CGI_ 前缀,下划线不当通配
      { seriesId: 'ORNN_H100', obsDate: '2026-12-01', value: 2.87 },
    ]);
    db.run("INSERT INTO job_run (job_name, started_at, status) VALUES ('computable_gpu', '2026-12-01', 'success')");

    migrate(db);

    expect(getMarketSeries(db, 'CGI_H100')).toEqual([]);
    expect(getMarketSeries(db, 'CGIX')).toHaveLength(1);
    expect(getMarketSeries(db, 'ORNN_H100')).toHaveLength(1);
    expect(db.query("SELECT COUNT(*) AS n FROM job_run WHERE job_name = 'computable_gpu'").get()).toEqual({ n: 0 });
    // 删除量登记进 pruned,Actions 上传前的行数校验靠它放行
    expect(db.query('SELECT version, tbl, n FROM pruned ORDER BY tbl').all()).toEqual([
      { version: 6, tbl: 'job_run', n: 1 },
      { version: 6, tbl: 'market_series', n: 1 },
    ]);

    migrate(db); // 已在 v6:不重跑,也不重复登记
    expect(db.query('SELECT COUNT(*) AS n FROM pruned').get()).toEqual({ n: 2 });
  });
});
