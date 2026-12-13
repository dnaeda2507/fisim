import { AuthenticatedTemplate, UnauthenticatedTemplate, useMsal } from "@azure/msal-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiScopes } from "./authConfig";
import { makeApi, type Summary, type Transaction } from "./api";
import { track } from "./analytics";
import Charts from "./Charts";
import TransactionForm from "./TransactionForm";
import TransactionList from "./TransactionList";

function Dashboard() {
  const { instance, accounts } = useMsal();
  const api = useMemo(() => makeApi(instance), [instance]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setError("");
      const [l, s] = await Promise.all([api.list(month), api.summary()]);
      setTxs(l);
      setSummary(s);
    } catch (e) {
      setError(String(e));
    }
  }, [api, month]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // While a receipt is still being checked by the AWS Lambda, poll until its status changes.
  const hasPending = txs.some((t) => t.receiptKey && (t.receiptStatus ?? "pending") === "pending");
  useEffect(() => {
    if (!hasPending) return;
    const id = setInterval(() => void refresh(), 3000);
    return () => clearInterval(id);
  }, [hasPending, refresh]);

  const cur = summary?.months.at(-1);
  return (
    <>
      <header>
        <h1>Fişim</h1>
        <span>{accounts[0]?.name}</span>
        <button onClick={() => instance.logoutRedirect()}>Çıkış</button>
      </header>
      {error && <p className="error">{error}</p>}
      <section className="cards">
        <div className="card"><small>Bu ay gelir</small><b className="inc">{cur?.income.toFixed(2) ?? "—"}</b></div>
        <div className="card"><small>Bu ay gider</small><b className="exp">{cur?.expense.toFixed(2) ?? "—"}</b></div>
        <div className="card"><small>Net bakiye</small><b>{cur?.net.toFixed(2) ?? "—"}</b></div>
      </section>
      {summary && <Charts summary={summary} />}
      <TransactionForm api={api} onSaved={refresh} />
      <div className="filter">
        <label>Ay: <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
      </div>
      <TransactionList api={api} items={txs} onChanged={refresh} />
    </>
  );
}

export default function App() {
  const { instance } = useMsal();
  return (
    <main>
      <UnauthenticatedTemplate>
        <div className="login">
          <h1>Fişim</h1>
          <p>Gelir ve giderlerini kaydet, fişlerini sakla, aylık durumunu analiz et.</p>
          <button
            onClick={() => {
              track("login_click");
              void instance.loginRedirect({ scopes: apiScopes });
            }}
          >
            Microsoft ile giriş yap
          </button>
        </div>
      </UnauthenticatedTemplate>
      <AuthenticatedTemplate>
        <Dashboard />
      </AuthenticatedTemplate>
    </main>
  );
}
