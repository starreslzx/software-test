import drain from "../../../../../../../../../../../../subject_repositories/pull-stream/sinks/drain.js";

describe("drain sink error handling", () => {
  it("throws the error when no done callback is supplied and the source ends with an error", () => {
    const error = new Error("boom");

    const source = (_end: any, cb: (end: any, data?: any) => void) => {
      cb(error);
    };

    const sink = drain(() => {});

    expect(() => sink(source)).toThrow(error);
  });
});