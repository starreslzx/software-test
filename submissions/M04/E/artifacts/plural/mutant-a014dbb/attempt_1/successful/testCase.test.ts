import plural from "../../../../../../../../../../../../subject_repositories/plural/index.js";

describe("plural", () => {
  it("pluralizes 'roof' as 'roofs' rather than 'rooves'", () => {
    expect(plural("roof")).toBe("roofs");
    expect(plural("dwarf")).toBe("dwarfs");
  });
});