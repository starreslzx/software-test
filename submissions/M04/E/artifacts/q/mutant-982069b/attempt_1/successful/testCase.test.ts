import * as path from "path";

describe("Q long stack traces", () => {
    it("filters internal Q frames from the concatenated stack trace", () => {
        const qPath = path.resolve(
            __dirname,
            "../../../../../../../../../../../../subject_repositories/q/q.js"
        );
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const Q = require(qPath);

        Q.longStackSupport = true;

        const deferred = Q.defer();
        const error = new Error("boom");

        // Force a rejection that will be observed, triggering
        // makeStackTraceLong which uses filterStackString.
        let captured: any;
        deferred.promise.then(null, function (reason: any) {
            captured = reason;
        });

        deferred.reject(error);

        return Q.delay(10).then(function () {
            expect(captured).toBe(error);
            expect(typeof error.stack).toBe("string");
            // The filtered stack should still contain the user error message
            // line, proving that non-internal lines were retained.
            expect(error.stack).toContain("Error: boom");
            // The filtered stack should not contain raw Q internal frames
            // (e.g. lines referencing q.js itself) since they are filtered.
            const lines = error.stack.split("\n");
            const qInternalLines = lines.filter(function (line: string) {
                return line.indexOf("q.js") !== -1;
            });
            expect(qInternalLines.length).toBe(0);
        });
    });
});