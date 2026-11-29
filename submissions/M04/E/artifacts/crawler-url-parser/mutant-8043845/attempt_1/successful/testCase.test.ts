import { extract } from "../../../../../../../../../../../../subject_repositories/crawler-url-parser/crawler-url-parser.js";

describe("extract", () => {
  it("should ignore javascript:, mailto:, and ftp: links and links shorter than 3 chars", () => {
    const html = `
      <html>
        <body>
          <a href="javascript:void(0)">js link</a>
          <a href="mailto:test@example.com">mail link</a>
          <a href="ftp://example.com/file.txt">ftp link</a>
          <a href="ab">short link</a>
          <a href="http://example.com/page">valid link</a>
        </body>
      </html>
    `;

    const result = extract(html, "http://example.com/");

    const urls = result.map((r: any) => r.url);

    expect(urls).not.toContain("javascript:void(0)");
    expect(urls).not.toContain("mailto:test@example.com");
    expect(urls).not.toContain("ftp://example.com/file.txt");
    expect(urls).toContain("http://example.com/page");

    expect(result.length).toBe(1);
    expect(result[0].url).toBe("http://example.com/page");
    expect(result[0].text).toBe("valid link");
  });
});