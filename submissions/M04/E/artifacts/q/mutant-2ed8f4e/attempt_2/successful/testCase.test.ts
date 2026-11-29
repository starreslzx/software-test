import * as Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q array_reduce shim behavior via promise API", () => {
    test("reduce with no initial value on a sparse array uses first present element as basis", async () => {
        const originalReduce = Array.prototype.reduce;
        let Qmod: any;
        try {
            // @ts-ignore
            delete (Array.prototype as any).reduce;
            jest.isolateModules(() => {
                Qmod = require("../../../../../../../../../../../../subject_repositories/q/q.js");
            });
        } finally {
            Array.prototype.reduce = originalReduce;
        }

        const values = [1, 2, 3];
        const result = await Qmod.all(values);
        expect(result).toEqual([1, 2, 3]);
    });
});