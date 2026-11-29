import { describe, expect, it } from "vitest";
import { gridLayout } from "./gridLayout";

describe("gridLayout", () => {
  it("shares a narrow grid's width between four columns", () => {
    expect(gridLayout(356)).toEqual({ columns: 4, columnWidth: 80, gap: 12 });
    expect(gridLayout(448).columns).toBe(4);
  });

  it("fits as many 120px columns as there is room for in a wider grid", () => {
    expect(gridLayout(449)).toEqual({ columns: 3, columnWidth: 120, gap: 20 });
    expect(gridLayout(700)).toEqual({ columns: 5, columnWidth: 120, gap: 20 });
  });
});
