import { CurrencyMismatchError } from "../../../shared/domain/errors/money-error";
import { Money } from "../../../shared/domain/money";
import {
  InsufficientFundsError,
  InvalidWalletError,
} from "./errors/wallet-error";
import { LedgerDirection, WalletLedgerEntry } from "./wallet-ledger-entry";

export interface WalletState {
  id: string;
  playerId: string;
  currency: string;
  balance: Money;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MovementContext {
  entryId: string;
  transactionId: string;
  now: Date;
}

export class Wallet {
  private constructor(
    public readonly id: string,
    public readonly playerId: string,
    public readonly currency: string,
    private _balance: Money,
    private _version: number,
    public readonly createdAt: Date,
    private _updatedAt: Date,
  ) {}

  static open(props: {
    id: string;
    playerId: string;
    initialBalance: Money;
    openingTransactionId: string;
    openingEntryId: string;
    now: Date;
  }): { wallet: Wallet; openingEntry: WalletLedgerEntry | null } {
    if (props.initialBalance.isNegative()) {
      throw new InvalidWalletError(
        `Initial balance '${props.initialBalance}' deve ser positivo ou zero.`,
      );
    }

    const wallet = new Wallet(
      props.id,
      props.playerId,
      props.initialBalance.currency,
      props.initialBalance,
      1,
      props.now,
      props.now,
    );

    if (props.initialBalance.isZero()) {
      return {
        wallet,
        openingEntry: null,
      };
    }

    return {
      wallet,
      openingEntry: WalletLedgerEntry.create({
        id: props.openingEntryId,
        walletId: props.id,
        transactionId: props.openingTransactionId,
        direction: LedgerDirection.Credit,
        amount: props.initialBalance,
        balanceBefore: Money.zero(props.initialBalance.currency),
        balanceAfter: props.initialBalance,
        createdAt: props.now,
      }),
    };
  }

  static rehydrate(state: WalletState): Wallet {
    return new Wallet(
      state.id,
      state.playerId,
      state.currency,
      state.balance,
      state.version,
      state.createdAt,
      state.updatedAt,
    );
  }

  get balance(): Money {
    return this._balance;
  }
  get version(): number {
    return this._version;
  }
  get updatedAt(): Date {
    return this._updatedAt;
  }

  debit(amount: Money, ctx: MovementContext): WalletLedgerEntry {
    this.assertSameCurrency(amount);

    if (!amount.isPositive()) {
      throw new InvalidWalletError(
        `Amount '${amount}' deve ser positivo e maior que zero.`,
      );
    }

    const newBalance = this._balance.subtract(amount);

    if (newBalance.isNegative()) {
      throw new InsufficientFundsError(
        `Saldo insuficiente: saldo ${this._balance}, débito ${amount}`,
      );
    }

    const entry = WalletLedgerEntry.create({
      id: ctx.entryId,
      walletId: this.id,
      transactionId: ctx.transactionId,
      direction: LedgerDirection.Debit,
      amount,
      balanceBefore: this._balance,
      balanceAfter: newBalance,
      createdAt: ctx.now,
    });

    this._balance = entry.balanceAfter;
    this._version = this._version + 1;
    this._updatedAt = ctx.now;

    return entry;
  }
  credit(amount: Money, ctx: MovementContext): WalletLedgerEntry {
    this.assertSameCurrency(amount);

    if (!amount.isPositive()) {
      throw new InvalidWalletError(
        `Amount '${amount}' deve ser positivo e maior que zero.`,
      );
    }

    const newBalance = this._balance.add(amount);

    const entry = WalletLedgerEntry.create({
      id: ctx.entryId,
      walletId: this.id,
      transactionId: ctx.transactionId,
      direction: LedgerDirection.Credit,
      amount,
      balanceBefore: this._balance,
      balanceAfter: newBalance,
      createdAt: ctx.now,
    });

    this._balance = entry.balanceAfter;
    this._version = this._version + 1;
    this._updatedAt = ctx.now;

    return entry;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(
        `Moedas diferentes: ${this.currency} e ${other.currency}`,
      );
    }
  }
}
