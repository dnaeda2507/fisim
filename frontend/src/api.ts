import { type IPublicClientApplication } from "@azure/msal-browser";
import { apiScopes } from "./authConfig";

export interface Transaction {
  id: string;
  type: "income" | "expense";
  amount: number;
  category: string;
  date: string;
  note: string;
  receiptKey?: string;
  receiptStatus?: "pending" | "verified" | "rejected";
}

export interface Summary {
  months: { month: string; income: number; expense: number; net: number }[];
  expenseByCategory: Record<string, number>;
  currentMonth: string;
}

const base = import.meta.env.VITE_API_URL as string;

export function makeApi(msal: IPublicClientApplication) {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const account = msal.getActiveAccount() ?? msal.getAllAccounts()[0];
    const { accessToken } = await msal.acquireTokenSilent({ scopes: apiScopes, account });
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}`, ...init.headers },
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  return {
    list: (month?: string) => call<Transaction[]>(`/api/transactions${month ? `?month=${month}` : ""}`),
    summary: () => call<Summary>("/api/summary"),
    add: (t: Omit<Transaction, "id">) => call<Transaction>("/api/transactions", { method: "POST", body: JSON.stringify(t) }),
    remove: (id: string) => call<void>(`/api/transactions/${id}`, { method: "DELETE" }),
    async uploadReceipt(id: string, file: File) {
      const { url } = await call<{ url: string }>(`/api/transactions/${id}/receipt-url`, {
        method: "POST",
        body: JSON.stringify({ contentType: file.type }),
      });
      const put = await fetch(url, { method: "PUT", headers: { "content-type": file.type }, body: file });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
    },
    async receiptUrl(id: string) {
      return (await call<{ url: string }>(`/api/transactions/${id}/receipt`)).url;
    },
  };
}
export type Api = ReturnType<typeof makeApi>;
