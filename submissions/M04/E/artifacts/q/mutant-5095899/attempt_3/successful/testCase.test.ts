import * as fs from "fs";
import * as path from "path";
import * as vm from "vm";

describe("q.js global script branch", () => {
    it("registers Q on self when only self is defined (no window)", () => {
        const qPath = path.resolve(
            __dirname,
            "../../../../../../../../../../../../subject_repositories/q/q.js"
        );
        const source = fs.readFileSync(qPath, "utf8");

        // Sandbox with `self` defined but `window` NOT defined.
        // No CommonJS exports/module, no define/amd, no bootstrap, no ses.
        const sandbox: any = {
            setTimeout,
            clearTimeout,
            console,
        };
        sandbox.self = {};
        sandbox.self.self = sandbox.self;

        vm.createContext(sandbox);

        // Original code: `typeof window !== "undefined" || typeof self !== "undefined"`
        //   -> true (self is defined) -> enters script branch and sets self.Q.
        // Mutated code: `typeof window !== "undefined" || typeof self === "undefined"`
        //   -> false (window undefined, self defined) -> falls through to else
        //      and throws "This environment was not anticipated by Q."
        expect(() => vm.runInContext(source, sandbox)).not.toThrow();

        const Q = sandbox.self.Q;
        expect(Q).toBeDefined();
        expect(typeof Q).toBe("function");
        expect(typeof Q.noConflict).toBe("function");

        // Sanity check that Q works as a promise library.
        const fulfilled = Q(42);
        expect(Q.isFulfilled(fulfilled)).toBe(true);
        expect(fulfilled.inspect().value).toBe(42);
    });
});