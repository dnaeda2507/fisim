import assert from "node:assert/strict";
import { test } from "node:test";
import { expenseByCategory, lastMonths, monthlyTotals } from "../src/summary.js";

const txs = [
  { type: "income" as const, amount: 1000, category: "Salary", date: "2026-11-01" },
  { type: "expense" as const, amount: 120.5, category: "Food", date: "2026-11-05" },
  { type: "expense" as const, amount: 30, category: "Food", date: "2026-11-09" },
  { type: "expense" as const, amount: 50, category: "Transport", date: "2026-10-09" },
];

test("monthlyTotals computes income, expense and net", () => {
  const [oct, nov] = monthlyTotals(txs, ["2026-10", "2026-11"]);
  assert.deepEqual(oct, { month: "2026-10", income: 0, expense: 50, net: -50 });
  assert.deepEqual(nov, { month: "2026-11", income: 1000, expense: 150.5, net: 849.5 });
});

test("expenseByCategory sums only expenses of the month", () => {
  assert.deepEqual(expenseByCategory(txs, "2026-11"), { Food: 150.5 });
});

test("lastMonths returns oldest first and crosses year boundary", () => {
  assert.deepEqual(lastMonths(3, new Date(Date.UTC(2027, 0, 15))), ["2026-11", "2026-12", "2027-01"]);
});
