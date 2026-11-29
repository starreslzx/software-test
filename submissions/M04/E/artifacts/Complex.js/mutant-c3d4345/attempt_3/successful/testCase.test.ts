import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex asec", () => {
  it("computes asec for purely imaginary input where a === 0 and b !== 0", () => {
    // For z = 2i (a = 0, b = 2), the original code does NOT short-circuit
    // (since b !== 0) and computes acos(1/z) = acos(-0.5i).
    // The mutated code short-circuits whenever b === 0 is false... wait,
    // mutated condition is (true && b === 0), i.e. b === 0.
    // For z = 2i, b = 2 !== 0, so mutated also does NOT short-circuit.
    // We need a case where original short-circuits but mutated does not,
    // OR where original does not but mutated does.
    // Original: short-circuit iff a===0 && b===0.
    // Mutated: short-circuit iff b===0.
    // Difference: a !== 0 && b === 0 (e.g. z = 3).
    // Original: computes acos(1/3). Mutated: returns Complex(0, Infinity).
    const actual = new Complex(3, 0).asec();
    const expected = new Complex(1 / 3, 0).acos();

    expect(actual.re).toBeCloseTo(expected.re, 10);
    expect(actual.im).toBeCloseTo(expected.im, 10);
    expect(actual.isFinite()).toBe(true);
  });
});