import tester from "../../../../../../../../../../../../subject_repositories/pull-stream/util/tester.js"

describe("tester", () => {
  it("uses the object's test function when given an object with a test method", () => {
    const regexp = /foo/
    const wrapped = tester(regexp)
    expect(wrapped("foo")).toBe(true)
    expect(wrapped("bar")).toBe(false)
  })
})