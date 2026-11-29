import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex acosh", () => {
  it("computes acosh for a value that exercises the positive-imaginary branch", () => {
    // acos(0 - 0.5i) has a positive imaginary part, so acosh takes the
    // branch that negates the real part into the imaginary component.
    const z = new Complex(0, -0.5);
    const result = z.acosh();

    // The imaginary part must be a real number (not NaN) and equal -pi/2.
    expect(result.im).not.toBeNaN();
    expect(Number.isFinite(result.im)).toBe(true);
    expect(result.im).toBeCloseTo(-Math.PI / 2, 10);
  });
});