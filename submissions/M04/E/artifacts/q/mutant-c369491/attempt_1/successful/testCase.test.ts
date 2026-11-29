import Q = require("../../../../../../../../../../../../subject_repositories/q/q.js");

describe("Q progress notifications", () => {
    it("delivers progress notifications from a deferred to a progress listener", (done) => {
        const deferred = Q.defer();
        const progressValues: number[] = [];

        deferred.promise.then(
            (value: number) => {
                try {
                    expect(value).toBe(42);
                    expect(progressValues).toEqual([1, 2, 3]);
                    done();
                } catch (e) {
                    done(e);
                }
            },
            (err: any) => done(err),
            (progress: number) => {
                progressValues.push(progress);
            }
        );

        deferred.notify(1);
        deferred.notify(2);
        deferred.notify(3);
        deferred.resolve(42);
    });
});