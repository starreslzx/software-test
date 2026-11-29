import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import Dirty from '../../../../../../../../../../../../subject_repositories/node-dirty/lib/dirty/dirty.js';

describe('Dirty flush continues writing queued keys when buffer is not full', () => {
  it('persists all keys that were queued while waiting for drain', (done) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dirty-test-'));
    const dbPath = path.join(dir, 'test.db');

    const db = new Dirty(dbPath);

    db.on('load', () => {
      const big = 'x'.repeat(1024 * 1024);
      db.set('big', big);

      for (let i = 0; i < 10; i++) {
        db.set('k' + i, i);
      }

      setTimeout(() => {
        db.set('trigger', 1);
        setTimeout(() => {
          try {
            const content = fs.readFileSync(dbPath, 'utf-8');
            const lines = content.split('\n').filter((l) => l.length > 0);
            expect(lines.length).toBe(12);
            fs.rmSync(dir, { recursive: true, force: true });
            done();
          } catch (e) {
            fs.rmSync(dir, { recursive: true, force: true });
            done(e);
          }
        }, 500);
      }, 500);
    });
  }, 15000);
});