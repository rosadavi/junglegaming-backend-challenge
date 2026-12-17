import {
  IntegrationEvent,
  type EventContext,
} from "../../../../shared/domain/integration-event";
import type { MoneyProps } from "../../../../shared/domain/money";
import { InvalidTransactionStateError } from "../errors/wager-transaction-error";
import {
  type FailureCode,
  WagerTransactionStatus,
  type WagerTransaction,
  type WagerTransactionKind,
} from "../wager-transaction";

export interface WagerTransactionRejectedData {
  transactionId: string;
  externalTransactionId: string;
  providerId: string;
  walletId: string;
  playerId: string;
  roundId: string;
  gameId: string;
  kind: WagerTransactionKind;
  money: MoneyProps;
  failureCode: FailureCode;
}

export class WagerTransactionRejected extends IntegrationEvent<WagerTransactionRejectedData> {
  readonly eventType = "WagerTransactionRejected";
  readonly version = 1;

  static from(
    transaction: WagerTransaction,
    ctx: EventContext,
  ): WagerTransactionRejected {
    if (transaction.status !== WagerTransactionStatus.Rejected) {
      throw new InvalidTransactionStateError(
        "A transação de aposta não está no estado rejeitado.",
      );
    }

    if (!transaction.failureCode) {
      throw new InvalidTransactionStateError(
        "A transação de aposta não possui um código de falha.",
      );
    }

    return new WagerTransactionRejected({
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
        failureCode: transaction.failureCode,
      },
    });
  }
}
