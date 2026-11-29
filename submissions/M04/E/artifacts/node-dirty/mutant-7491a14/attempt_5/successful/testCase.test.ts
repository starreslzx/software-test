import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import Dirty from "../../../../../../../../../../../../subject_repositories/node-dirty/lib/dirty/dirty.js";

describe("Dirty read stream encoding", () => {
  it("loads multi-byte UTF-8 characters that straddle a read chunk boundary", (done) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dirty-test-"));
    const file = path.join(dir, "db.dirty");

    // Build a row whose multi-byte character starts exactly at byte 65535,
    // so its bytes are split across the default 64KB read-stream chunks.
    const prefix = '{"key":"k","val":"';
    const padding = "a".repeat(65535 - prefix.length);
    const snowman = "\u2603"; // 3-byte UTF-8 char: E2 98 83
    const value = padding + snowman;
    const row = JSON.stringify({ key: "k", val: value }) + "\n";
    fs.writeFileSync(file, row, "utf-8");

    const db = new Dirty(file);

    db.on("load", (count: number) => {
      try {
        expect(count).toBe(1);
        expect(db.get("k")).toBe(value);
        db.close();
        fs.rmSync(dir, { recursive: true, force: true });
        done();
      } catch (e) {
        fs.rmSync(dir, { recursive: true, force: true });
        done(e);
      }
    });

    db.on("error", (err: Error) => {
      fs.rmSync(dir, { recursive: true, force: true });
      done(err);
    });
  });
});