import find from "../../../../../../../../../../../../subject_repositories/pull-stream/sinks/find.js"

describe("find", () => {
  it("treats the first argument as a callback when only one function is given", (done) => {
    const values = [1, 2, 3, 4]
    let i = 0

    const source = (end: any, cb: any) => {
      if (end) return cb(end === true ? true : end)
      if (i >= values.length) return cb(true)
      cb(null, values[i++])
    }

    find((err: any, data: any) => {
      expect(err).toBe(null)
      expect(data).toBe(1)
      done()
    })(source)
  })
})