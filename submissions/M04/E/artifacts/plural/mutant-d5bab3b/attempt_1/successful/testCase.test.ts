import plural from "../../../../../../../../../../../../subject_repositories/plural/index.js";

describe("plural", () => {
  it("does not apply the man -> men rule to words that merely start with 'man'", () => {
    expect(plural("man")).toBe("men");
    expect(plural("woman")).toBe("women");
    expect(plural("manifest")).toBe("manifests");
    expect(plural("manager")).toBe("managers");
  });
});