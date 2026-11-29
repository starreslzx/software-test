import Q = require("../../../../../../../../../../../../subject_repositories/q/q.js");

describe("Q.join", () => {
  it("returns a promise fulfilled with the value when both arguments are equal", async () => {
    const result = await Q.join(42, 42);
    expect(result).toBe(42);
  });
});