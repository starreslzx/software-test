import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex.acsch real branch", () => {
  it("computes acsch for a positive real number", () => {
    const result = new Complex(2, 0).acsch();
    const expected = Math.log(2 + Math.sqrt(2 * 2 + 1));
    expect(result.re).toBeCloseTo(expected, 12);
    expect(result.im).toBeCloseTo(0, 12);
  });
});