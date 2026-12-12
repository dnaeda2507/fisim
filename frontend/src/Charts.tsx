import { Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Summary } from "./api";

const COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#db2777"];

export default function Charts({ summary }: { summary: Summary }) {
  const pie = Object.entries(summary.expenseByCategory).map(([name, value]) => ({ name, value }));
  return (
    <section className="charts">
      <div className="card">
        <h3>Son 6 ay</h3>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={summary.months}>
            <XAxis dataKey="month" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Bar dataKey="income" name="Gelir" fill="#16a34a" />
            <Bar dataKey="expense" name="Gider" fill="#dc2626" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="card">
        <h3>Gider dağılımı ({summary.currentMonth})</h3>
        {pie.length === 0 ? (
          <p>Bu ay henüz gider yok.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={pie} dataKey="value" nameKey="name" outerRadius={90} label>
                {pie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
