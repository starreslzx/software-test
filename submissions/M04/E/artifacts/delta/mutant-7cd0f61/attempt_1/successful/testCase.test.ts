import Delta from "../../../../../../../../../../../../subject_repositories/delta/src/Delta";

describe("Delta.diff error message", () => {
  it("reports 'with' when the receiver is a non-document delta", () => {
    const nonDocument = new Delta().retain(1);
    const other = new Delta().insert("a");

    expect(() => nonDocument.diff(other)).toThrow("diff() called with non-document");
  });
});