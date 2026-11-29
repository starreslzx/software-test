import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.keys", () => {
  it("returns a promise for the own keys of an object", async () => {
    const result = await Q.keys({ a: 1, b: 2 });
    expect(result.sort()).toEqual(["a", "b"]);
  });
});