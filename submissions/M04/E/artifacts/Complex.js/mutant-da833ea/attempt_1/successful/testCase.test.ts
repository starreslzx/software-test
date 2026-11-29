import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex asech", () => {
  it("computes asech for a complex number with nonzero imaginary part", () => {
    const z = new Complex(0.5, 0.5);
    const result = z.asech();

    // Reference value computed independently:
    // asech(z) = acosh(1/z), where 1/z = (a/d, -b/d), d = a^2 + b^2
    const a = 0.5;
    const b = 0.5;
    const d = a * a + b * b;
    const invRe = a / d;
    const invIm = -b / d;

    // acosh(w) = log(w + sqrt(w^2 - 1))
    const w2Re = invRe * invRe - invIm * invIm - 1;
    const w2Im = 2 * invRe * invIm;
    const r = Math.sqrt(Math.sqrt(w2Re * w2Re + w2Im * w2Im));
    const theta = Math.atan2(w2Im, w2Re);
    const sqrtRe = r * Math.cos(theta / 2);
    const sqrtIm = r * Math.sin(theta / 2);

    const sumRe = invRe + sqrtRe;
    const sumIm = invIm + sqrtIm;

    const expectedRe = 0.5 * Math.log(sumRe * sumRe + sumIm * sumIm);
    const expectedIm = Math.atan2(sumIm, sumRe);

    expect(result.re).toBeCloseTo(expectedRe, 10);
    expect(result.im).toBeCloseTo(expectedIm, 10);
  });
});