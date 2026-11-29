import Delta from "../../../../../../../../../../../../subject_repositories/delta/src/Delta";

describe("Delta compose with embed handlers", () => {
  it("passes keepNull=true to the embed handler when composing a retain with a retain", () => {
    const calls: Array<{ a: unknown; b: unknown; keepNull: boolean }> = [];

    Delta.registerEmbed("counter", {
      compose(a: any, b: any, keepNull: boolean) {
        calls.push({ a, b, keepNull });
        return { value: a.value + b.value };
      },
      invert(a: any, b: any) {
        return { value: b.value - a.value };
      },
      transform(a: any) {
        return a;
      },
    });

    try {
      const base = new Delta().retain({ counter: { value: 1 } });
      const change = new Delta().retain({ counter: { value: 2 } });

      const result = base.compose(change);

      expect(calls.length).toBe(1);
      expect(calls[0].keepNull).toBe(true);
      expect(result.ops).toEqual([{ retain: { counter: { value: 3 } } }]);
    } finally {
      Delta.unregisterEmbed("counter");
    }
  });
});