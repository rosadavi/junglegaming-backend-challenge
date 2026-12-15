import type { Money } from "../../../shared/domain/money";
import {
  InvalidTransactionError,
  InvalidTransactionStateError,
} from "./errors/wager-transaction-error";
import { LedgerDirection } from "./wallet-ledger-entry";

export enum WagerTransactionKind {
  Opening = "OPENING",
  Bet = "BET",
  Win = "WIN",
  Loss = "LOSS",
  Refund = "REFUND",
  Rollback = "ROLLBACK",
}

export enum WagerTransactionStatus {
  Pending = "PENDING",
  PendingReference = "PENDING_REFERENCE",
  Processed = "PROCESSED",
  Rejected = "REJECTED",
  Failed = "FAILED",
}

export enum FailureCode {
  InsufficientFunds = "INSUFFICIENT_FUNDS",
  InsufficientFundsForReversal = "INSUFFICIENT_FUNDS_FOR_REVERSAL",
  ReferenceNotFound = "REFERENCE_NOT_FOUND",
  ReferenceMismatch = "REFERENCE_MISMATCH",
  InvalidReferenceKind = "INVALID_REFERENCE_KIND",
  ReferenceAlreadyReversed = "REFERENCE_ALREADY_REVERSED",
  AmountMismatch = "AMOUNT_MISMATCH",
  CurrencyMismatch = "CURRENCY_MISMATCH",
}

export interface CreateWagerTransactionProps {
  id: string;
  providerId: string;
  externalTransactionId: string;
  idempotencyKey: string;
  payloadHash: string;
  walletId: string;
  playerId: string;
  roundId: string;
  gameId: string;
  kind: WagerTransactionKind;
  money: Money;
  referenceExternalTransactionId?: string;
  createdAt: Date;
}

export interface WagerTransactionState {
  id: string;
  providerId: string;
  externalTransactionId: string;
  idempotencyKey: string;
  payloadHash: string;
  walletId: string;
  playerId: string;
  roundId: string;
  gameId: string;
  kind: WagerTransactionKind;
  money: Money;
  referenceExternalTransactionId?: string;
  createdAt: Date;
  status: WagerTransactionStatus;
  referenceTransactionId?: string;
  failureCode?: FailureCode;
  processedAt?: Date;
}

export class WagerTransaction {
  private constructor(
    public readonly id: string,
    public readonly providerId: string,
    public readonly externalTransactionId: string,
    public readonly idempotencyKey: string,
    public readonly payloadHash: string,
    public readonly walletId: string,
    public readonly playerId: string,
    public readonly roundId: string,
    public readonly gameId: string,
    public readonly kind: WagerTransactionKind,
    public readonly money: Money,
    public readonly referenceExternalTransactionId: string | undefined,
    public readonly createdAt: Date,
    private _status: WagerTransactionStatus,
    private _referenceTransactionId?: string,
    private _failureCode?: FailureCode,
    private _processedAt?: Date,
  ) {}

  static create(props: CreateWagerTransactionProps): WagerTransaction {
    if (
      (props.kind === WagerTransactionKind.Bet ||
        props.kind === WagerTransactionKind.Opening) &&
      props.referenceExternalTransactionId
    ) {
      throw new InvalidTransactionError(
        `A transaction do tipo ${props.kind} não pode ter um referenceExternalTransactionId`,
      );
    }

    if (props.kind !== WagerTransactionKind.Loss && !props.money.isPositive()) {
      throw new InvalidTransactionError(
        `A transaction do tipo ${props.kind} deve ter um valor positivo`,
      );
    }

    if (props.kind === WagerTransactionKind.Loss && props.money.isNegative()) {
      throw new InvalidTransactionError(
        `A transaction do tipo ${props.kind} não pode ter um valor negativo`,
      );
    }

    const wagerTransaction = new WagerTransaction(
      props.id,
      props.providerId,
      props.externalTransactionId,
      props.idempotencyKey,
      props.payloadHash,
      props.walletId,
      props.playerId,
      props.roundId,
      props.gameId,
      props.kind,
      props.money,
      props.referenceExternalTransactionId,
      props.createdAt,
      WagerTransactionStatus.Pending,
    );

    if (
      wagerTransaction.requiresReference() &&
      !wagerTransaction.referenceExternalTransactionId
    ) {
      throw new InvalidTransactionError(
        `A transaction do tipo ${props.kind} requer referenceExternalTransactionId`,
      );
    }

    return wagerTransaction;
  }

  static rehydrate(state: WagerTransactionState): WagerTransaction {
    return new WagerTransaction(
      state.id,
      state.providerId,
      state.externalTransactionId,
      state.idempotencyKey,
      state.payloadHash,
      state.walletId,
      state.playerId,
      state.roundId,
      state.gameId,
      state.kind,
      state.money,
      state.referenceExternalTransactionId,
      state.createdAt,
      state.status,
      state.referenceTransactionId,
      state.failureCode,
      state.processedAt,
    );
  }

  get status(): WagerTransactionStatus {
    return this._status;
  }
  get referenceTransactionId(): string | undefined {
    return this._referenceTransactionId;
  }
  get failureCode(): FailureCode | undefined {
    return this._failureCode;
  }
  get processedAt(): Date | undefined {
    return this._processedAt;
  }

  markProcessed(referenceTransactionId: string | undefined, at: Date): void {
    if (this.isTerminal()) {
      throw new InvalidTransactionStateError(
        `A transaction já está em estado terminal: ${this._status}`,
      );
    }
    this._status = WagerTransactionStatus.Processed;
    this._referenceTransactionId = referenceTransactionId;
    this._processedAt = at;
  }
  markPendingReference(): void {
    if (this.isTerminal()) {
      throw new InvalidTransactionStateError(
        `A transaction já está em estado terminal: ${this._status}`,
      );
    }
    if (!this.referenceExternalTransactionId) {
      throw new InvalidTransactionStateError(
        `A transaction do tipo ${this.kind} não requer referência.`,
      );
    }
    this._status = WagerTransactionStatus.PendingReference;
  }
  reject(code: FailureCode): void {
    if (this.isTerminal()) {
      throw new InvalidTransactionStateError(
        `A transaction já está em estado terminal: ${this._status}`,
      );
    }
    this._status = WagerTransactionStatus.Rejected;
    this._failureCode = code;
  }
  fail(code: FailureCode): void {
    if (this.isTerminal()) {
      throw new InvalidTransactionStateError(
        `A transaction já está em estado terminal: ${this._status}`,
      );
    }
    this._status = WagerTransactionStatus.Failed;
    this._failureCode = code;
  }

  isTerminal(): boolean {
    return (
      this._status === WagerTransactionStatus.Processed ||
      this._status === WagerTransactionStatus.Rejected ||
      this._status === WagerTransactionStatus.Failed
    );
  }
  affectsBalance(): boolean {
    return this.kind !== WagerTransactionKind.Loss;
  }
  requiresReference(): boolean {
    return (
      this.kind === WagerTransactionKind.Refund ||
      this.kind === WagerTransactionKind.Rollback
    );
  }
  matchesPayload(payloadHash: string): boolean {
    return this.payloadHash === payloadHash;
  }
  ledgerDirectionFor(reference?: WagerTransaction): LedgerDirection {
    switch (this.kind) {
      case WagerTransactionKind.Bet:
        return LedgerDirection.Debit;

      case WagerTransactionKind.Opening:
      case WagerTransactionKind.Win:
      case WagerTransactionKind.Refund:
        return LedgerDirection.Credit;

      case WagerTransactionKind.Loss:
        throw new InvalidTransactionError("LOSS não movimenta o saldo.");

      case WagerTransactionKind.Rollback:
        return this.rollbackDirection(reference);

      default: {
        const _exhaustiveCheck: never = this.kind;
        throw new InvalidTransactionError(`Tipo inválido: ${this.kind}`);
      }
    }
  }

  private rollbackDirection(reference?: WagerTransaction): LedgerDirection {
    if (!reference) {
      throw new InvalidTransactionError(
        "ROLLBACK precisa da transação original.",
      );
    }

    const canBeRolledBack =
      reference.kind === WagerTransactionKind.Bet ||
      reference.kind === WagerTransactionKind.Win ||
      reference.kind === WagerTransactionKind.Refund;

    if (!canBeRolledBack) {
      throw new InvalidTransactionError(
        `ROLLBACK não pode reverter ${reference.kind}.`,
      );
    }

    const original = reference.ledgerDirectionFor();

    return original === LedgerDirection.Debit
      ? LedgerDirection.Credit
      : LedgerDirection.Debit;
  }
}
