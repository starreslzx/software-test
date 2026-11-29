import AttributeMap from "../../../../../../../../../../../../subject_repositories/delta/src/AttributeMap.ts";

describe("AttributeMap.compose", () => {
  it("treats a non-object second argument as an empty attribute map", () => {
    const result = AttributeMap.compose({ bold: true }, "not-an-object" as any);
    expect(result).toEqual({ bold: true });
  });
});