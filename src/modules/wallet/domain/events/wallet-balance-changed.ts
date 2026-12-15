import { InvalidLedgerEntryError } from "../errors/ledger-error";
import type { Wallet } from "../wallet";
import type {
  LedgerDirection,
  WalletLedgerEntry,
} from "../wallet-ledger-entry";
import { IntegrationEvent, type EventContext } from "../../../../shared/domain/integration-event";
import type { MoneyProps } from "../../../../shared/domain/money";

export interface WalletBalanceChangedData {
  walletId: string;
  transactionId: string;
  direction: LedgerDirection;
  money: MoneyProps;
  balanceBefore: MoneyProps;
  balanceAfter: MoneyProps;
  walletVersion: number;
}

export class WalletBalanceChanged extends IntegrationEvent<WalletBalanceChangedData> {
  readonly eventType = "WalletBalanceChanged";
  readonly version = 1;

  static from(
    wallet: Wallet,
    entry: WalletLedgerEntry,
    ctx: EventContext,
  ): WalletBalanceChanged {
    if (wallet.id !== entry.walletId) {
      throw new InvalidLedgerEntryError(
        "O id da carteira no evento não corresponde ao id da carteira no lançamento do livro razão.",
      );
    }

    return new WalletBalanceChanged({
      eventId: ctx.eventId,
      aggregateId: wallet.id,
      correlationId: ctx.correlationId,
      causationId: ctx.causationId,
      occurredAt: ctx.occurredAt,
      data: {
        walletId: wallet.id,
        transactionId: entry.transactionId,
        direction: entry.direction,
        money: entry.amount.toJSON(),
        balanceBefore: entry.balanceBefore.toJSON(),
        balanceAfter: entry.balanceAfter.toJSON(),
        walletVersion: wallet.version,
      },
    });
  }
}
