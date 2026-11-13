import { describe, expect, it } from "vitest";
import { groupByPeriod } from "./completed";

describe("groupByPeriod", () => {
  it("ordena por período, com 'sem período' por último e códigos em ordem", () => {
    const groups = groupByPeriod([
      { code: "INF1010", period: 3 },
      { code: "MAT4161", period: null },
      { code: "INF1037", period: 2 },
      { code: "INF1018", period: 3 },
    ]);
    expect(groups).toEqual([
      { period: 2, codes: ["INF1037"] },
      { period: 3, codes: ["INF1010", "INF1018"] },
      { period: null, codes: ["MAT4161"] },
    ]);
  });

  it("lista vazia não tem grupos", () => {
    expect(groupByPeriod([])).toEqual([]);
  });
});
