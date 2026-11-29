import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex acsc", () => {
  it("computes acsc for a non-zero complex number correctly", () => {
    // acsc(2) should equal asin(1/2) = pi/6 (real)
    const result = new Complex(2, 0).acsc();
    expect(result.re).toBeCloseTo(Math.PI / 6, 10);
    expect(result.im).toBeCloseTo(0, 10);

    // acsc(0) should be pi/2 + Infinity*i
    const zero = new Complex(0, 0).acsc();
    expect(zero.re).toBeCloseTo(Math.PI / 2, 10);
    expect(zero.im).toBe(Infinity);

    // A generic non-zero complex input must not return the zero-case value
    const generic = new Complex(1, 1).acsc();
    expect(generic.re).not.toBeCloseTo(Math.PI / 2, 10);
    expect(Number.isFinite(generic.re)).toBe(true);
    expect(Number.isFinite(generic.im)).toBe(true);
  });
});