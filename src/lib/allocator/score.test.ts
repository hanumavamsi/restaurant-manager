import { describe, expect, it } from "vitest";
import { bucketFor } from "./score";

describe("bucketFor", () => {
  it("buckets party sizes per §5.1", () => {
    expect(bucketFor(1)).toBe("1-2");
    expect(bucketFor(2)).toBe("1-2");
    expect(bucketFor(3)).toBe("3-4");
    expect(bucketFor(4)).toBe("3-4");
    expect(bucketFor(5)).toBe("5-6");
    expect(bucketFor(6)).toBe("5-6");
    expect(bucketFor(7)).toBe("7+");
    expect(bucketFor(20)).toBe("7+");
  });
});
