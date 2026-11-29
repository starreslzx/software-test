import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex.floor", () => {
  it("floors the real part of a complex number", () => {
    const c = new Complex(2.7, 3.2);
    const result = c.floor();
    expect(result.re).toBe(2);
    expect(result.im).toBe(3);
  });
});