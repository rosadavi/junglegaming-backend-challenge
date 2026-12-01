import { DomainError } from "../../../../shared/domain/errors/domain-error";

export class InsufficientFundsError extends DomainError {
  readonly code = "INSUFFICIENT_FUNDS";
}

export class InvalidWalletError extends DomainError {
  readonly code = "INVALID_WALLET";
}
