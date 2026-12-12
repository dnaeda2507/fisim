import { CosmosClient, type Container } from "@azure/cosmos";
import { DefaultAzureCredential } from "@azure/identity";
import { config } from "./config.js";

export interface TransactionDoc {
  id: string;
  userId: string; // partition key
  type: "income" | "expense";
  amount: number;
  category: string;
  date: string;
  note: string;
  receiptKey?: string;
  receiptStatus?: "pending" | "verified" | "rejected";
  receiptSize?: number;
  receiptContentType?: string;
  createdAt: string;
}

let container: Container | undefined;

/** Cosmos DB is accessed with the app's managed identity (no keys). */
export function transactions(): Container {
  container ??= new CosmosClient({
    endpoint: config.cosmosEndpoint,
    aadCredentials: new DefaultAzureCredential(),
  })
    .database(config.cosmosDatabase)
    .container("transactions");
  return container;
}
