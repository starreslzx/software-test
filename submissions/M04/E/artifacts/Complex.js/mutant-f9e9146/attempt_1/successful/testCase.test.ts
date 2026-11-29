import Complex from "../../../../../../../../../../../../subject_repositories/Complex.js/complex.js";

describe("Complex.js ESM interop marker", () => {
  it("exposes __esModule as a non-enumerable true-valued property", () => {
    const descriptor = Object.getOwnPropertyDescriptor(Complex, "__esModule");

    expect(descriptor).toBeDefined();
    expect(descriptor!.value).toBe(true);
    expect(descriptor!.enumerable).toBe(false);
  });
});