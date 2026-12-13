import type { Api, Transaction } from "./api";

const STATUS = {
  pending: { label: "⏳ doğrulanıyor", cls: "pending" },
  verified: { label: "✅ doğrulandı", cls: "verified" },
  rejected: { label: "❌ reddedildi", cls: "rejected" },
} as const;

export default function TransactionList({ api, items, onChanged }: { api: Api; items: Transaction[]; onChanged: () => void }) {
  if (items.length === 0) return <p>Bu ay için işlem yok.</p>;
  return (
    <table>
      <thead><tr><th>Tarih</th><th>Kategori</th><th>Not</th><th>Tutar</th><th>Fiş</th><th /></tr></thead>
      <tbody>
        {items.map((t) => {
          const st = STATUS[t.receiptStatus ?? "pending"];
          return (
            <tr key={t.id}>
              <td>{t.date}</td>
              <td>{t.category}</td>
              <td>{t.note}</td>
              <td className={`amount ${t.type === "income" ? "inc" : "exp"}`}>{t.type === "income" ? "+" : "−"}{t.amount.toFixed(2)}</td>
              <td>
                {t.receiptKey ? (
                  <>
                    <span className={`badge ${st.cls}`}>{st.label}</span>
                    <button className="ghost" onClick={async () => window.open(await api.receiptUrl(t.id), "_blank")}>Aç</button>
                  </>
                ) : "—"}
              </td>
              <td><button className="danger" onClick={async () => { await api.remove(t.id); onChanged(); }}>Sil</button></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
