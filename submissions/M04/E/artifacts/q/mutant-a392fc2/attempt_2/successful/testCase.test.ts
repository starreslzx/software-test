import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.finally", () => {
  it("invokes the finally callback and forwards the fulfillment value", async () => {
    let called = false;
    const result = await (Q as any)(42)["finally"](function () {
      called = true;
    });
    expect(called).toBe(true);
    expect(result).toBe(42);
  });
});