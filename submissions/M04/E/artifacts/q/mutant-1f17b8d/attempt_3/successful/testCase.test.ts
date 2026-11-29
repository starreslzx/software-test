import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.all with a pending promise", () => {
    it("does not resolve until the pending promise settles", async () => {
        const deferred = Q.defer();
        let resolved = false;

        const allPromise = Q.all([deferred.promise]);
        allPromise.then(() => {
            resolved = true;
        });

        // Give the event loop several turns; the all-promise must remain
        // pending because the single contained promise has not settled.
        await new Promise<void>((resolve) => setTimeout(resolve, 20));

        expect(resolved).toBe(false);

        deferred.resolve("done");
        const result = await allPromise;
        expect(result).toEqual(["done"]);
    });
});