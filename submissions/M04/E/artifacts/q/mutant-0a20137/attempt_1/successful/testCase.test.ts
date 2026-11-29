import Q from "../../../../../../../../../../../../subject_repositories/q/q.js";

describe("makeNodeResolver", () => {
  it("resolves with an array of values when more than two arguments are provided", async () => {
    const deferred = Q.defer();
    const nodeback = deferred.makeNodeResolver();

    nodeback(null, "a", "b", "c");

    const value = await deferred.promise;
    expect(value).toEqual(["a", "b", "c"]);
  });
});