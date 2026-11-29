import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q rejection tracking", () => {
    it("removes a rejection from unhandled reasons once it is handled", async () => {
        Q.resetUnhandledRejections();

        const reason = new Error("boom");
        const rejected = Q.reject(reason);

        // Attach a rejection handler, which should untrack the rejection.
        const handled = rejected.then(
            () => "fulfilled",
            (err: any) => "caught:" + err.message
        );

        const result = await handled;
        expect(result).toBe("caught:boom");

        // Give Q's nextTick queue a chance to run any pending tasks.
        await new Promise<void>((resolve) => setTimeout(resolve, 10));

        const reasons = Q.getUnhandledReasons();
        expect(reasons).toEqual([]);
    });
});