import {
  IntegrationEvent,
  type EventContext,
} from "../../../../shared/domain/integration-event";
import type { MoneyProps } from "../../../../shared/domain/money";
import { InvalidTransactionStateError } from "../errors/wager-transaction-error";
import {
  WagerTransactionStatus,
  type WagerTransaction,
  type WagerTransactionKind,
} from "../wager-transaction";

export interface WagerTransactionPendingReferenceData {
  transactionId: string;
  externalTransactionId: string;
  providerId: string;
  walletId: string;
  playerId: string;
  roundId: string;
  gameId: string;
  kind: WagerTransactionKind;
  money: MoneyProps;
  referenceExternalTransactionId: string;
}

export class WagerTransactionPendingReference extends IntegrationEvent<WagerTransactionPendingReferenceData> {
  readonly eventType = "WagerTransactionPendingReference";
  readonly version = 1;

  static from(
    transaction: WagerTransaction,
    ctx: EventContext,
  ): WagerTransactionPendingReference {
    if (transaction.status !== WagerTransactionStatus.PendingReference) {
      throw new InvalidTransactionStateError(
        "A transação de aposta não está no estado pendente de referência.",
      );
    }

    if (!transaction.referenceExternalTransactionId) {
      throw new InvalidTransactionStateError(
        "A transação de aposta não possui o ID da transação externa de referência.",
      );
    }

    return new WagerTransactionPendingReference({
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
        referenceExternalTransactionId:
          transaction.referenceExternalTransactionId,
      },
    });
  }
}
