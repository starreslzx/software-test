import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex.sub infinity handling", () => {
  it("subtracts a finite number from infinity and yields infinity, not NaN", () => {
    const inf = new Complex(Infinity, Infinity);
    const finite = new Complex(1, 2);

    const result = inf.sub(finite);

    expect(result.isNaN()).toBe(false);
    expect(result.isInfinite()).toBe(true);
    expect(result.toString()).toBe("Infinity");
  });
});