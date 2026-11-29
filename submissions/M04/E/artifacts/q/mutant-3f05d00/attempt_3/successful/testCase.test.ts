import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.any progress notifications", () => {
    it("forwards progress notifications with index and value from pending promises", (done) => {
        const deferred = Q.defer();
        const progressEvents: Array<{ index: number; value: any }> = [];

        const anyPromise = Q.any([deferred.promise]);

        anyPromise.then(
            () => {
                done(new Error("Should not fulfill before progress is observed"));
            },
            () => {
                done(new Error("Should not reject"));
            },
            (progress: any) => {
                progressEvents.push(progress);
            }
        );

        // Allow the progress listener to attach, then emit progress.
        setTimeout(() => {
            deferred.notify("halfway");

            setTimeout(() => {
                try {
                    expect(progressEvents.length).toBe(1);
                    expect(progressEvents[0]).toEqual({ index: 0, value: "halfway" });
                    done();
                } catch (e) {
                    done(e);
                }
            }, 10);
        }, 10);
    });
});