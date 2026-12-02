import { describe, it, expect, afterEach } from "vitest";
import { dailyLimit } from "../src/lib/access";

describe("dailyLimit", () => {
  afterEach(() => { delete process.env.DAILY_REPLY_LIMIT; });
  it("is unlimited unless DAILY_REPLY_LIMIT is a positive number", () => {
    delete process.env.DAILY_REPLY_LIMIT; expect(dailyLimit()).toBe(Infinity);
    process.env.DAILY_REPLY_LIMIT = "0"; expect(dailyLimit()).toBe(Infinity);
    process.env.DAILY_REPLY_LIMIT = "abc"; expect(dailyLimit()).toBe(Infinity);
    process.env.DAILY_REPLY_LIMIT = "40"; expect(dailyLimit()).toBe(40);
  });
});
