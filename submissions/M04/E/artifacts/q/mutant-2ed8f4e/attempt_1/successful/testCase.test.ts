import * as path from "path";

describe("Q generator return value shim", () => {
    it("uses the global ReturnValue constructor when one is defined", () => {
        const qPath = path.resolve(
            __dirname,
            "../../../../../../../../../../../../subject_repositories/q/q.js"
        );

        // Simulate a SpiderMonkey-style environment that provides a global
        // ReturnValue constructor. Q should pick it up and use it for the
        // Q.return / Q["return"] mechanism.
        class FakeReturnValue {
            public value: any;
            constructor(value: any) {
                this.value = value;
            }
        }

        const globalAny = global as any;
        const hadReturnValue = Object.prototype.hasOwnProperty.call(
            globalAny,
            "ReturnValue"
        );
        const previousReturnValue = globalAny.ReturnValue;
        globalAny.ReturnValue = FakeReturnValue;

        try {
            // Fresh module load so the shim initialization runs with the
            // global ReturnValue in place.
            jest.resetModules();
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const Q = require(qPath);

            let thrown: any;
            try {
                Q["return"]("sentinel-value");
            } catch (e) {
                thrown = e;
            }

            expect(thrown).toBeInstanceOf(FakeReturnValue);
            expect(thrown.value).toBe("sentinel-value");
        } finally {
            if (hadReturnValue) {
                globalAny.ReturnValue = previousReturnValue;
            } else {
                delete globalAny.ReturnValue;
            }
            jest.resetModules();
        }
    });
});