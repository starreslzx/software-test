import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("Q.denodeify undefined callback", () => {
    it("throws an error with a descriptive message when callback is undefined", () => {
        let caught: any;
        try {
            (Q as any).denodeify(undefined);
        } catch (e) {
            caught = e;
        }
        expect(caught).toBeInstanceOf(Error);
        expect(caught.message).toBe("Q can't wrap an undefined function");
    });
});