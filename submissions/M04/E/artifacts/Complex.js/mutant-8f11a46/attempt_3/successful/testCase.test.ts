import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex string parsing validation", () => {
  it("throws SyntaxError when the string contains an invalid token", () => {
    expect(() => new Complex("1+2x")).toThrow(SyntaxError);
  });
});