/**
 * src/data/d1TransactionLedgerAdapter.ts — issue #7980
 * (#7456 PR3): the D1 implementation of
 * AsyncTransactionLedgerPort over mas_transactions, binding
 * the generic D1 repository engine to the family's drizzle
 * table. The four #2360 status transitions carry EXACTLY
 * the legacy field sets and WHERE shapes, no status guard
 * added (pinned as found, as on the DO leg), and return the
 * verified matched count. findByTenant excludes null-tenant
 * legacy rows by construction (tenant_id = ?), #3182.
 */
import { masTransactions } from "./drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "./d1RepositoryAdapter";
import type {
  AsyncTransactionLedgerPort,
  TransactionCompletionFields,
  TransactionRejectionFields,
} from "./transactionLedgerPorts";
import type { TransactionRecord } from "../types";

export class D1TransactionLedgerAdapter
  extends D1RepositoryAdapter<TransactionRecord>
  implements AsyncTransactionLedgerPort
{
  constructor(db: D1RepositoryDb) {
    super(db, {
      tableName: "mas_transactions",
      table: masTransactions,
      idField: "id",
    });
  }

  async replace(record: TransactionRecord): Promise<TransactionRecord> {
    return this.createOrReplace(record);
  }

  async findByTenant(tenantId: string): Promise<TransactionRecord[]> {
    return this.findMany({ where: { tenantId }, orderBy: "created_at DESC" });
  }

  async completeWithGateway(
    id: string,
    fields: TransactionCompletionFields,
  ): Promise<number> {
    return this.updateWhere(
      { id },
      {
        status: "completed",
        gatewayRef: fields.gatewayRef,
        checkoutUrl: fields.checkoutUrl,
        authorizerDid: fields.authorizerDid,
        note: fields.note,
        updatedAt: fields.updatedAt,
      },
    );
  }

  async rejectWithNote(
    id: string,
    fields: TransactionRejectionFields,
  ): Promise<number> {
    return this.updateWhere(
      { id },
      {
        status: "rejected",
        authorizerDid: fields.authorizerDid,
        note: fields.note,
        updatedAt: fields.updatedAt,
      },
    );
  }

  async completeByIdOrGatewayRef(
    ref: string,
    updatedAt: string,
  ): Promise<number> {
    return this.updateWhere(
      { $or: [{ id: ref }, { gatewayRef: ref }] },
      { status: "completed", updatedAt },
    );
  }

  async completeById(id: string, updatedAt: string): Promise<number> {
    return this.updateWhere({ id }, { status: "completed", updatedAt });
  }
}
