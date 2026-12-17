import {
  IntegrationEvent,
  type EventContext,
} from "../../../../shared/domain/integration-event";
import type { MoneyProps } from "../../../../shared/domain/money";
import {
  WagerTransactionStatus,
  type WagerTransaction,
  type WagerTransactionKind,
} from "../wager-transaction";
import { InvalidTransactionStateError } from "../errors/wager-transaction-error";

export interface WagerTransactionProcessedData {
  transactionId: string;
  externalTransactionId: string;
  providerId: string;
  walletId: string;
  playerId: string;
  roundId: string;
  gameId: string;
  kind: WagerTransactionKind;
  money: MoneyProps;
  referenceTransactionId?: string;
  processedAt: string;
}

export class WagerTransactionProcessed extends IntegrationEvent<WagerTransactionProcessedData> {
  readonly eventType = "WagerTransactionProcessed";
  readonly version = 1;

  static from(
    transaction: WagerTransaction,
    ctx: EventContext,
  ): WagerTransactionProcessed {
    if (transaction.status !== WagerTransactionStatus.Processed) {
      throw new InvalidTransactionStateError(
        "A transação de aposta não está no estado processado.",
      );
    }

    if (!transaction.processedAt) {
      throw new InvalidTransactionStateError(
        "A transação de aposta não possui a data de processamento.",
      );
    }

    return new WagerTransactionProcessed({
      eventId: ctx.eventId,
      aggregateId: transaction.id,
      correlationId: ctx.correlationId,
      causationId: ctx.causationId,
      occurredAt: ctx.occurredAt,
      data: {
        transactionId: transaction.id,
        externalTransactionId: transaction.externalTransactionId,
        providerId: transaction.providerId,
        walletId: transaction.walletId,
        playerId: transaction.playerId,
        roundId: transaction.roundId,
        gameId: transaction.gameId,
        kind: transaction.kind,
        money: transaction.money.toJSON(),
        referenceTransactionId: transaction.referenceTransactionId,
        processedAt: transaction.processedAt.toISOString(),
      },
    });
  }
}
