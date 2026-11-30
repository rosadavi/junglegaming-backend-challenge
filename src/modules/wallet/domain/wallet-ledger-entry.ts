import { InvalidLedgerEntryError } from "./errors/ledger-error";
import type { Money } from "../../../shared/domain/money";

export enum LedgerDirection {
  Debit = "DEBIT",
  Credit = "CREDIT",
}

export interface CreateLedgerEntryProps {
  id: string;
  walletId: string;
  transactionId: string;
  direction: LedgerDirection;
  amount: Money;
  balanceBefore: Money;
  balanceAfter: Money;
  createdAt: Date;
}

export interface LedgerEntryState {
  id: string;
  walletId: string;
  transactionId: string;
  direction: LedgerDirection;
  amount: Money;
  balanceBefore: Money;
  balanceAfter: Money;
  createdAt: Date;
}

export class WalletLedgerEntry {
  private constructor(
    public readonly id: string,
    public readonly walletId: string,
    public readonly transactionId: string,
    public readonly direction: LedgerDirection,
    public readonly amount: Money,
    public readonly balanceBefore: Money,
    public readonly balanceAfter: Money,
    public readonly createdAt: Date,
  ) {}

  static create(props: CreateLedgerEntryProps): WalletLedgerEntry {
    if (
      props.amount.currency !== props.balanceBefore.currency ||
      props.amount.currency !== props.balanceAfter.currency
    ) {
      throw new InvalidLedgerEntryError(
        `Currency do amount '${props.amount.currency}', balanceBefore '${props.balanceBefore.currency}' e balanceAfter '${props.balanceAfter.currency}' devem ser iguais.`,
      );
    }

    if (!props.amount.isPositive()) {
      throw new InvalidLedgerEntryError(
        `Amount '${props.amount}' deve ser positivo e maior que zero.`,
      );
    }

    if (props.balanceBefore.isNegative()) {
      throw new InvalidLedgerEntryError(
        `Balance before '${props.balanceBefore}' deve ser positivo ou zero.`,
      );
    }

    if (props.balanceAfter.isNegative()) {
      throw new InvalidLedgerEntryError(
        `Balance after '${props.balanceAfter}' deve ser positivo ou zero.`,
      );
    }

    const entry = new WalletLedgerEntry(
      props.id,
      props.walletId,
      props.transactionId,
      props.direction,
      props.amount,
      props.balanceBefore,
      props.balanceAfter,
      props.createdAt,
    );

    if (!entry.isBalanced()) {
      throw new InvalidLedgerEntryError(
        `Ledger entry não está balanceado. O balanceAfter '${props.balanceAfter}' não corresponde ao balanceBefore '${props.balanceBefore}' ajustado pelo amount '${props.amount}' e direção '${props.direction}'.`,
      );
    }

    return entry;
  }
  static rehydrate(state: LedgerEntryState): WalletLedgerEntry {
    return new WalletLedgerEntry(
      state.id,
      state.walletId,
      state.transactionId,
      state.direction,
      state.amount,
      state.balanceBefore,
      state.balanceAfter,
      state.createdAt,
    );
  }

  isBalanced(): boolean {
    switch (this.direction) {
      case LedgerDirection.Debit:
        return this.balanceAfter.equals(
          this.balanceBefore.subtract(this.amount),
        );
      case LedgerDirection.Credit:
        return this.balanceAfter.equals(this.balanceBefore.add(this.amount));
      default: {
        const _exhaustiveCheck: never = this.direction;
        throw new InvalidLedgerEntryError(
          `Direção inválida: ${this.direction}. Deve ser 'DEBIT' ou 'CREDIT'.`,
        );
      }
    }
  }
}
