import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex string parsing with imaginary unit followed by a coefficient", () => {
  it("parses '2+i3' as 2 + 3i", () => {
    const c = new Complex("2+i3");
    expect(c.re).toBe(2);
    expect(c.im).toBe(3);
    expect(c.toString()).toBe("2 + 3i");
  });
});