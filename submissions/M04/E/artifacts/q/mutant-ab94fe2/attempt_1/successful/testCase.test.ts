import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.done", () => {
    it("should invoke the fulfilled callback when the promise is fulfilled", (done) => {
        let called = false;
        Q.done(Q(42), (value: number) => {
            called = true;
            expect(value).toBe(42);
            done();
        });
        // If Q.done is a no-op, the callback never runs and the test times out.
        setTimeout(() => {
            if (!called) {
                done(new Error("Q.done did not invoke the fulfilled callback"));
            }
        }, 100);
    });
});