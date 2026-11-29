import nock from "nock";
import * as path from "path";
import * as os from "os";
import * as fs from "fs";
import request from "../../../../../../../../../../../../subject_repositories/image-downloader/lib/request.js";

describe("request", () => {
  it("includes the status code in the error message when the response is not 200", async () => {
    const dest = path.join(os.tmpdir(), `image-downloader-test-${Date.now()}.bin`);

    nock("https://example.com")
      .get("/image.png")
      .reply(404, "not found");

    let error: Error | undefined;
    try {
      await request({ url: "https://example.com/image.png", dest });
    } catch (e) {
      error = e as Error;
    }

    nock.cleanAll();

    expect(error).toBeInstanceOf(Error);
    expect(error!.message).toContain("Status Code: 404");

    if (fs.existsSync(dest)) {
      fs.unlinkSync(dest);
    }
  });
});