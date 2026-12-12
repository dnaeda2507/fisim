import { EventType, PublicClientApplication } from "@azure/msal-browser";
import { MsalProvider } from "@azure/msal-react";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initAnalytics } from "./analytics";
import { msalConfig } from "./authConfig";
import "./style.css";

initAnalytics();
const msal = new PublicClientApplication(msalConfig);
await msal.initialize();
await msal.handleRedirectPromise();
const first = msal.getAllAccounts()[0];
if (first) msal.setActiveAccount(first);
msal.addEventCallback((e) => {
  if (e.eventType === EventType.LOGIN_SUCCESS && e.payload && "account" in e.payload && e.payload.account) {
    msal.setActiveAccount(e.payload.account);
  }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MsalProvider instance={msal}>
      <App />
    </MsalProvider>
  </React.StrictMode>,
);
