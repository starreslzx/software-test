import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex asech", () => {
  it("computes asech of a complex number with nonzero imaginary part", () => {
    // z = 0.5 + 0.5i has d = a^2 + b^2 = 0.5, so a/d = 1, -b/d = -1
    // asech(z) = acosh(1 - i)
    const result = new Complex(0.5, 0.5).asech();
    const expected = new Complex(1, -1).acosh();

    expect(result.re).toBeCloseTo(expected.re, 10);
    expect(result.im).toBeCloseTo(expected.im, 10);
  });
});