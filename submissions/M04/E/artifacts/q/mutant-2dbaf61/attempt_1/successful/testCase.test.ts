import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q long stack traces", () => {
    it("should include the source promise's stack when long stack support is enabled", () => {
        const originalLongStackSupport = Q.longStackSupport;
        Q.longStackSupport = true;

        return new Promise<void>((resolve, reject) => {
            const deferred = Q.defer();

            const outer = deferred.promise.then(function stepOne() {
                throw new Error("boom");
            });

            const chained = outer.then(void 0, function (error: Error) {
                try {
                    expect(typeof error.stack).toBe("string");
                    // The stack should be augmented with the stack of the
                    // originating promise, which is marked by the separator.
                    expect(error.stack).toContain("From previous event:");
                    resolve();
                } catch (assertionError) {
                    reject(assertionError);
                }
            });

            deferred.resolve(1);

            // Ensure the chain is observed so rejections are handled.
            chained.then(void 0, function () {
                // swallow
            });
        }).finally(() => {
            Q.longStackSupport = originalLongStackSupport;
        });
    });
});