import Delta from "../../../../../../../../../../../../subject_repositories/delta/src/Delta";

describe("Delta.insert", () => {
  it("should push an object insert whose length property is zero", () => {
    const delta = new Delta();
    delta.insert({ length: 0 });
    expect(delta.ops).toEqual([{ insert: { length: 0 } }]);
  });
});