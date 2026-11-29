import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import Dirty from "../../../../../../../../../../../../subject_repositories/node-dirty/lib/dirty/dirty.js";

describe("Dirty drain event count when write stream drains with empty queue", () => {
  it("emits exactly one drain event for a single large write", (done) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dirty-test-"));
    const dbPath = path.join(dir, "db");

    const db = new Dirty(dbPath);

    let finished = false;
    let loadSeen = false;

    const finish = (err?: Error) => {
      if (finished) return;
      finished = true;
      try {
        db.close();
      } catch (e) {
        // ignore
      }
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (e) {
        // ignore
      }
      if (err) done(err);
      else done();
    };

    db.on("error", (err: Error) => finish(err));

    db.on("load", () => {
      if (loadSeen) return;
      loadSeen = true;

      // Write a single large value so the write stream buffers it and later
      // emits 'drain' while the queue is empty and the write callback is
      // still pending (in-flight writes > 0).
      //
      // Original: `if (this._inFlightWrites <= 0) this.emit('drain');`
      //   -> no drain emitted from the write-stream drain handler.
      // Mutated:  `if (this._inFlightWrites > 0) this.emit('drain');`
      //   -> an EXTRA drain emitted from the write-stream drain handler.
      //
      // In both cases the write callback path emits one drain once the
      // write completes, so the original emits exactly one drain total,
      // while the mutated emits two.
      const bigValue = "x".repeat(64 * 1024 * 1024);

      let drainCount = 0;
      let setDone = false;

      db.on("drain", () => {
        drainCount++;
      });

      db.set("big", bigValue, () => {
        setDone = true;
      });

      const check = () => {
        if (!setDone) {
          setTimeout(check, 20);
          return;
        }
        setTimeout(() => {
          if (drainCount !== 1) {
            finish(new Error(`Expected exactly 1 drain event, got ${drainCount}`));
            return;
          }
          finish();
        }, 200);
      };

      setTimeout(check, 20);
    });
  }, 30000);
});