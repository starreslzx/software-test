import Delta from "../../../../../../../../../../../../subject_repositories/delta/src/Delta";

describe("Delta compose", () => {
  it("composes with an empty delta without throwing", () => {
    const a = new Delta().insert("Hello");
    const b = new Delta();

    const result = a.compose(b);

    expect(result.ops).toEqual([{ insert: "Hello" }]);
  });
});