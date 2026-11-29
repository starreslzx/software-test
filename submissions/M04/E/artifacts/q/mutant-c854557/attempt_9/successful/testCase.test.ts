import * as path from "path";

describe("q.js stack trace line parsing", () => {
    it("filters anonymous internal frames with multi-digit line numbers from stack traces", async () => {
        const qPath = path.resolve(
            __dirname,
            "../../../../../../../../../../../../subject_repositories/q/q.js"
        );

        jest.resetModules();
        const Q = require(qPath);
        Q.longStackSupport = true;

        // Create an error whose stack contains an anonymous frame pointing
        // to q.js at a multi-digit line number. This is the exact format
        // that attempt2 in getFileNameAndLineNumber is meant to parse.
        const error = new Error("boom");
        const fakeStack = [
            "Error: boom",
            "    at someUserFunction (/some/user/file.js:10:5)",
            "    at " + qPath + ":500:20",
            "    at anotherUserFunction (/some/user/file.js:20:5)"
        ].join("\n");
        Object.defineProperty(error, "stack", {
            value: fakeStack,
            configurable: true,
            writable: true
        });

        // Create a promise with a stack so makeStackTraceLong processes it.
        const deferred = Q.defer();
        // Give the deferred's promise a stack so makeStackTraceLong triggers.
        (deferred.promise as any).stack = "Promise stack\n    at userCode (/user/code.js:5:1)";
        (deferred.promise as any).stackCounter = 1;

        deferred.reject(error);

        let caught: any;
        try {
            await deferred.promise;
        } catch (e) {
            caught = e;
        }

        expect(caught).toBe(error);

        const stack: string = caught.stack;

        // With correct parsing (attempt2 uses \d+), the anonymous frame
        // "at <qPath>:500:20" is recognized as internal and filtered out.
        // With the mutation (attempt2 uses \d), the multi-digit line number
        // 500 is not matched, so the frame remains in the stack.
        expect(stack).not.toContain(qPath + ":500:20");
    });
});