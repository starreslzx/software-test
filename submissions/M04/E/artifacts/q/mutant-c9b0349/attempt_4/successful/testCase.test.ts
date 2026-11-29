import * as path from "path";

describe("Q long stack traces", () => {
    it("preserves q.js frames from before the module body in long stack traces", async () => {
        const qPath = path.resolve(
            __dirname,
            "../../../../../../../../../../../../subject_repositories/q/q.js"
        );
        const resolvedQPath = require.resolve(qPath);
        const Q = require(resolvedQPath);

        Q.longStackSupport = true;

        const deferred = Q.defer();
        const error = new Error("boom");
        error.stack =
            "Error: boom\n    at fake (" + resolvedQPath + ":1:1)\n    at test (testfile.js:10:5)";

        const resultPromise = deferred.promise
            .then(function inner() {
                throw error;
            })
            .then(null, function onReject(e: any) {
                throw e;
            });

        deferred.resolve();

        let caught: any;
        try {
            await resultPromise;
        } catch (e) {
            caught = e;
        }

        expect(caught).toBe(error);
        expect(typeof caught.stack).toBe("string");

        expect(caught.stack).toContain(resolvedQPath + ":1:1");
    });
});