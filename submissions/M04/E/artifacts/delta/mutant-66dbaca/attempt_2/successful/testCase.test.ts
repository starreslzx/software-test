import Delta from "../../../../../../../../../../../../subject_repositories/delta/src/Delta";

describe("Delta CommonJS export", () => {
  it("sets module.exports to the Delta class when loaded as CommonJS", () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const required = require("../../../../../../../../../../../../subject_repositories/delta/src/Delta");
    // In the original code, module.exports is reassigned to the Delta class itself.
    // In the mutated code, module.exports remains the default exports object.
    expect(required).toBe(Delta);
    expect(typeof required).toBe("function");
    const instance = new required().insert("hello");
    expect(instance.ops).toEqual([{ insert: "hello" }]);
  });
});