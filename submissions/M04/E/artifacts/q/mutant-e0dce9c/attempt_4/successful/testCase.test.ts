import Q = require("../../../../../../../../../../../../subject_repositories/q/q.js");

describe("Q promise valueOf behavior", () => {
    it("returns the fulfillment value (not the promise) for a fulfilled promise via valueOf", () => {
        const promise = Q(42);

        // For a fulfilled promise, inspect().state === "fulfilled".
        // Original: neither "pending" nor "rejected" → returns inspected.value (42).
        // Mutated: state !== "rejected" is true → returns the promise itself.
        const value = promise.valueOf();

        expect(value).toBe(42);
    });
});