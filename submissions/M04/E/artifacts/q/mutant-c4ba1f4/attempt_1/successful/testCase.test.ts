import * as path from "path";

describe("Q nextTick scheduling", () => {
  it("schedules tasks asynchronously via setImmediate when available", (done) => {
    // Load a fresh copy of Q with setImmediate available but process.nextTick
    // disabled, so the setImmediate branch is the one that must be used.
    const qPath = path.resolve(__dirname, "../../../../../../../../../../../../subject_repositories/q/q.js");

    const originalNextTick = process.nextTick;
    const originalToString = process.toString;

    // Make Q believe it is not running in a real Node environment so that
    // the process.nextTick branch is skipped.
    (process as any).toString = () => "[object Object]";

    let q: any;
    try {
      delete require.cache[require.resolve(qPath)];
      q = require(qPath);
    } finally {
      (process as any).toString = originalToString;
    }

    const order: string[] = [];

    q.nextTick(() => {
      order.push("task");
    });

    // The task must not run synchronously.
    expect(order).toEqual([]);

    // It must run in a future turn of the event loop.
    setTimeout(() => {
      try {
        expect(order).toEqual(["task"]);
        done();
      } catch (e) {
        done(e);
      }
    }, 20);
  });
});