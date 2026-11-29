import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q unhandled rejection tracking", () => {
    it("records the stack of an unhandled rejection reason", () => {
        Q.resetUnhandledRejections();

        const error = new Error("boom");
        Q.reject(error);

        const reasons = Q.getUnhandledReasons();
        expect(reasons.length).toBe(1);
        expect(reasons[0]).toBe(error.stack);
    });
});