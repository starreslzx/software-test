import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex.csc", () => {
  it("computes the cosecant of a complex number with nonzero real part", () => {
    // csc(z) = 2i / (e^(iz) - e^(-iz))
    // For z = 1 + 1i, the real part of csc(z) is sin(1)*cosh(1)/d
    // where d = 0.5*cosh(2) - 0.5*cos(2).
    const z = new Complex(1, 1);
    const result = z.csc();

    const a = 1;
    const b = 1;
    const d = 0.5 * Math.cosh(2 * b) - 0.5 * Math.cos(2 * a);

    const expectedRe = (Math.sin(a) * Math.cosh(b)) / d;
    const expectedIm = (-Math.cos(a) * Math.sinh(b)) / d;

    expect(result.re).toBeCloseTo(expectedRe, 10);
    expect(result.im).toBeCloseTo(expectedIm, 10);
  });
});