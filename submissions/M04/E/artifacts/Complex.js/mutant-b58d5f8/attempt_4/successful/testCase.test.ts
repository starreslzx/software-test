import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex string parsing with empty string", () => {
  it("throws a SyntaxError (not a TypeError) when the string produces no tokens", () => {
    let error: any = null;
    try {
      new Complex("");
    } catch (e) {
      error = e;
    }
    expect(error).not.toBeNull();
    expect(error.name).toBe("SyntaxError");
  });
});