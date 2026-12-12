export interface Tx {
  type: "income" | "expense";
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
}

export interface MonthSummary {
  month: string;
  income: number;
  expense: number;
  net: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function monthlyTotals(txs: Tx[], months: string[]): MonthSummary[] {
  return months.map((month) => {
    const inMonth = txs.filter((t) => t.date.startsWith(month));
    const income = inMonth.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expense = inMonth.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    return { month, income: round(income), expense: round(expense), net: round(income - expense) };
  });
}

export function expenseByCategory(txs: Tx[], month: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of txs) {
    if (t.type === "expense" && t.date.startsWith(month)) {
      out[t.category] = round((out[t.category] ?? 0) + t.amount);
    }
  }
  return out;
}

/** Last `count` months ending at `now`, oldest first, as YYYY-MM. */
export function lastMonths(count: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}
