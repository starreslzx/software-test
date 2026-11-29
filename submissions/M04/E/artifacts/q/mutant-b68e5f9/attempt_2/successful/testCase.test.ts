import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.done unhandled error propagation", () => {
    it("forwards the rejection reason to Q.onerror when set", (done) => {
        const error = new Error("boom");
        const received: any[] = [];

        const previousOnError = (Q as any).onerror;
        (Q as any).onerror = (e: any) => {
            received.push(e);
        };

        Q.reject(error).done();

        setTimeout(() => {
            (Q as any).onerror = previousOnError;
            try {
                expect(received.length).toBe(1);
                expect(received[0]).toBe(error);
                done();
            } catch (e) {
                done(e);
            }
        }, 50);
    });
});