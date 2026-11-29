import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import Dirty from "../../../../../../../../../../../../subject_repositories/node-dirty/lib/dirty/dirty.js";

describe("Dirty close defers while writes are in flight", () => {
  it("keeps the write stream usable after close() when a write is pending", (done) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dirty-close-"));
    const dbPath = path.join(tmpDir, "test.db");
    const db = new Dirty(dbPath);

    let finished = false;

    const cleanup = () => {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch (e) {
        // ignore
      }
    };

    const finish = (err?: Error) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (err) done(err);
      else done();
    };

    db.on("error", (err: Error) => finish(err));

    db.on("load", () => {
      let secondCbFired = false;
      let secondErr: any = null;
      let writeThrew = false;

      // Queue a write so there is an in-flight write / queued callback.
      db.set("a", 1);

      // With the original close(), this defers (does not end the write stream)
      // because a write is still in flight. With the mutated close(), the
      // write stream is ended immediately.
      db.close();

      // A subsequent write should still succeed on the original because the
      // stream was not ended. On the mutated version the stream has been
      // ended, so this write fails (throws or reports an error).
      try {
        db.set("b", 2, (err?: any) => {
          secondCbFired = true;
          secondErr = err;
        });
      } catch (e) {
        writeThrew = true;
      }

      setTimeout(() => {
        if (writeThrew) {
          finish(new Error("second set() threw after close()"));
          return;
        }
        if (!secondCbFired) {
          finish(new Error("second write callback never fired after close()"));
          return;
        }
        if (secondErr) {
          finish(new Error("second write errored after close(): " + secondErr.message));
          return;
        }
        finish();
      }, 1000);
    });
  }, 10000);
});