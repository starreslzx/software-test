import reduce from "../../../../../../../../../../../../subject_repositories/pull-stream/sinks/reduce.js"

describe("reduce sink with immediate end", () => {
  it("passes null error to callback when source ends immediately with true", (done) => {
    const source = (end: any, cb: any) => {
      cb(true)
    }

    const sink = reduce(
      (acc: any, data: any) => acc + data,
      (err: any, acc: any) => {
        expect(err).toBeNull()
        done()
      }
    )

    sink(source)
  })
})