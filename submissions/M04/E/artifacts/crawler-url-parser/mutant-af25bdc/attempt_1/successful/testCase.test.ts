import { extract } from "../../../../../../../../../../../../subject_repositories/crawler-url-parser/crawler-url-parser.js";

describe("extract", () => {
  it("should preserve the anchor text of extracted links", () => {
    const html = `
      <html>
        <body>
          <a href="http://www.example.com/page1">First Link</a>
          <a href="http://www.example.com/page2">Second Link</a>
        </body>
      </html>
    `;

    const result = extract(html, "http://www.example.com/");

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: "http://www.example.com/page1",
          text: "First Link",
        }),
        expect.objectContaining({
          url: "http://www.example.com/page2",
          text: "Second Link",
        }),
      ])
    );
  });
});