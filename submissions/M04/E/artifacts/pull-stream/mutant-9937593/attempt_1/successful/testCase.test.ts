import prop from "../../../../../../../../../../../../subject_repositories/pull-stream/util/prop.js";

describe("prop", () => {
  it("should extract matches from a regexp key", () => {
    const getMatch = prop(/a(b+)c/);
    expect(getMatch("xxabbbcyy")).toBe("abbbc");
    expect(getMatch("no match here")).toBe(null);
  });
});