import { useState } from "react";
import type { Api } from "./api";
import { track } from "./analytics";

const CATEGORIES = ["Maaş", "Burs", "Market", "Fatura", "Ulaşım", "Eğlence", "Kira", "Diğer"];

export default function TransactionForm({ api, onSaved }: { api: Api; onSaved: () => void }) {
  const [type, setType] = useState<"income" | "expense">("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(CATEGORIES[2]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const tx = await api.add({ type, amount: Number(amount), category, date, note });
      track("add_transaction", { type, category });
      if (file) {
        await api.uploadReceipt(tx.id, file);
        track("upload_receipt", { content_type: file.type });
      }
      setAmount("");
      setNote("");
      setFile(null);
      (e.target as HTMLFormElement).reset();
      onSaved();
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Yeni işlem</h3>
      <select value={type} onChange={(e) => setType(e.target.value as "income" | "expense")}>
        <option value="expense">Gider</option>
        <option value="income">Gelir</option>
      </select>
      <input type="number" step="0.01" min="0.01" placeholder="Tutar" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      <select value={category} onChange={(e) => setCategory(e.target.value)}>
        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      <input placeholder="Not" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button disabled={busy}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
      {msg && <p className="error">{msg}</p>}
    </form>
  );
}
