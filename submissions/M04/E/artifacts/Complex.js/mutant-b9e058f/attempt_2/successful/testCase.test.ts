import { Complex } from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex.add infinity handling", () => {
  it("returns Infinity when adding an infinite number to a finite number", () => {
    const inf = new Complex(Infinity, Infinity);
    const finite = new Complex(1, 2);

    const result = inf.add(finite);

    expect(result.isInfinite()).toBe(true);
    expect(result.isNaN()).toBe(false);
  });
});