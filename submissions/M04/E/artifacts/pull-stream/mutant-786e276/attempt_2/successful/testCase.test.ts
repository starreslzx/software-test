import pull from "../../../../../../../../../../../../subject_repositories/pull-stream/pull.js"

describe("pull with a source-like read function", () => {
  it("unwraps read.source when it is a function", () => {
    const innerSource = function () {}
    const read: any = function () {}
    read.source = innerSource

    const result = pull(read)

    expect(result).toBe(innerSource)
  })
})