import find from "../../../../../../../../../../../../subject_repositories/pull-stream/sinks/find.js"

describe("find sink", () => {
  it("calls back with the error when the source errors", (done) => {
    const source = () => (end: any, cb: any) => {
      if (end) return cb(end === true ? null : end)
      cb(new Error("boom"))
    }

    find((x: number) => x === 1, (err: any, data: any) => {
      expect(err).toBeInstanceOf(Error)
      expect(err.message).toBe("boom")
      expect(data).toBeNull()
      done()
    })(source())
  })
})