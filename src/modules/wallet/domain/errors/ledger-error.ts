import { DomainError } from "../../../../shared/domain/errors/domain-error";

export class InvalidLedgerEntryError extends DomainError {
  readonly code = "INVALID_LEDGER_ENTRY";
}
