import { describe, it, expect } from "bun:test";
import { Money } from "../../../../../../src/shared/domain/money";
import type { EventContext } from "../../../../../../src/shared/domain/integration-event";
import {
  type CreateWagerTransactionProps,
  FailureCode,
  WagerTransaction,
  WagerTransactionKind,
  WagerTransactionStatus,
} from "../../../../../../src/modules/wallet/domain/wager-transaction";
import { InvalidTransactionStateError } from "../../../../../../src/modules/wallet/domain/errors/wager-transaction-error";
import { WagerTransactionRejected } from "../../../../../../src/modules/wallet/domain/events/wager-transaction-rejected";

// Helpers

function money(amount: string): Money {
  return Money.from({ amount, currency: "BRL" });
}

function validProps(
  overrides: Partial<CreateWagerTransactionProps> = {},
): CreateWagerTransactionProps {
  return {
    id: "transaction-123",
    providerId: "provider-123",
    externalTransactionId: "external-123",
    idempotencyKey: "idempotency-123",
    payloadHash: "hash-123",
    walletId: "wallet-123",
    playerId: "player-123",
    roundId: "round-123",
    gameId: "game-123",
    kind: WagerTransactionKind.Bet,
    money: money("25.00"),
    createdAt: new Date("2026-01-15T10:00:00.000Z"),
    ...overrides,
  };
}

// Caminho real do domínio: create() + reject().
// Não usar rehydrate() aqui: ele aceitaria um estado que o reject() nunca
// produz (ex.: com processedAt) e esconderia bugs.
function rejectedTransaction(
  code: FailureCode = FailureCode.InsufficientFunds,
  overrides: Partial<CreateWagerTransactionProps> = {},
): WagerTransaction {
  const transaction = WagerTransaction.create(validProps(overrides));
  transaction.reject(code);
  return transaction;
}

// rehydrate() não valida transições: permite montar estados que o
// fluxo normal não produz (ex.: dado corrompido vindo do banco)
function rehydratedTransaction(
  status: WagerTransactionStatus,
  failureCode?: FailureCode,
): WagerTransaction {
  return WagerTransaction.rehydrate({
    ...validProps(),
    status,
    failureCode,
  });
}

function validContext(overrides: Partial<EventContext> = {}): EventContext {
  return {
    eventId: "event-123",
    correlationId: "correlation-123",
    causationId: "causation-123",
    occurredAt: new Date("2026-01-15T10:00:05.000Z"),
    ...overrides,
  };
}

// from()

describe("WagerTransactionRejected.from", () => {
  it("descreve um BET rejeitado por saldo insuficiente", () => {
    const event = WagerTransactionRejected.from(
      rejectedTransaction(FailureCode.InsufficientFunds),
      validContext(),
    );

    expect(event.data).toEqual({
      transactionId: "transaction-123",
      externalTransactionId: "external-123",
      providerId: "provider-123",
      walletId: "wallet-123",
      playerId: "player-123",
      roundId: "round-123",
      gameId: "game-123",
      kind: WagerTransactionKind.Bet,
      money: { amount: "25.00", currency: "BRL" },
      failureCode: FailureCode.InsufficientFunds,
    });
  });

  // README 7.1: esgotadas as tentativas, PENDING_REFERENCE vira REJECTED
  // e o evento correspondente precisa ser publicado
  it("descreve um REFUND rejeitado depois de esperar a referência", () => {
    const transaction = WagerTransaction.create(
      validProps({
        kind: WagerTransactionKind.Refund,
        referenceExternalTransactionId: "external-bet-123",
      }),
    );
    transaction.markPendingReference();
    transaction.reject(FailureCode.ReferenceNotFound);

    const event = WagerTransactionRejected.from(transaction, validContext());

    expect(event.data.kind).toBe(WagerTransactionKind.Refund);
    expect(event.data.failureCode).toBe(FailureCode.ReferenceNotFound);
  });

  // Cada código precisa chegar intacto: é com ele que o provedor decide
  // se reenvia, corrige o payload ou desiste (README 7.2)
  it.each(Object.values(FailureCode))(
    "carrega o failureCode %s",
    (code) => {
      const event = WagerTransactionRejected.from(
        rejectedTransaction(code),
        validContext(),
      );

      expect(event.data.failureCode).toBe(code);
    },
  );

  it("preenche o envelope com o tipo, a transação e o contexto", () => {
    const ctx = validContext();

    const event = WagerTransactionRejected.from(rejectedTransaction(), ctx);

    expect(event.eventType).toBe("WagerTransactionRejected");
    expect(event.version).toBe(1);
    expect(event.aggregateId).toBe("transaction-123");
    expect(event.eventId).toBe("event-123");
    expect(event.correlationId).toBe("correlation-123");
    expect(event.causationId).toBe("causation-123");
    expect(event.occurredAt).toBe(ctx.occurredAt);
  });

  it("congela o data", () => {
    const event = WagerTransactionRejected.from(
      rejectedTransaction(),
      validContext(),
    );

    expect(Object.isFrozen(event.data)).toBe(true);
  });

  it.each([
    WagerTransactionStatus.Pending,
    WagerTransactionStatus.PendingReference,
    WagerTransactionStatus.Processed,
  ])("rejeita transação com status %s", (status) => {
    const transaction = rehydratedTransaction(status);

    expect(() =>
      WagerTransactionRejected.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });

  // FAILED também tem failureCode: prova que a guarda olha o status,
  // e não apenas a presença do código
  it("rejeita transação FAILED mesmo com failureCode", () => {
    const transaction = WagerTransaction.create(validProps());
    transaction.fail(FailureCode.InsufficientFunds);

    expect(() =>
      WagerTransactionRejected.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });

  it("rejeita transação REJECTED sem failureCode", () => {
    const transaction = rehydratedTransaction(
      WagerTransactionStatus.Rejected,
      undefined,
    );

    expect(() =>
      WagerTransactionRejected.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });
});

// toJSON()

describe("WagerTransactionRejected.toJSON", () => {
  // JSON.parse(JSON.stringify()) mostra o que será gravado de fato na outbox
  it("gera o JSON completo do evento", () => {
    const event = WagerTransactionRejected.from(
      rejectedTransaction(FailureCode.InsufficientFunds),
      validContext(),
    );

    expect(JSON.parse(JSON.stringify(event))).toStrictEqual({
      eventId: "event-123",
      eventType: "WagerTransactionRejected",
      aggregateId: "transaction-123",
      correlationId: "correlation-123",
      causationId: "causation-123",
      occurredAt: "2026-01-15T10:00:05.000Z",
      version: 1,
      data: {
        transactionId: "transaction-123",
        externalTransactionId: "external-123",
        providerId: "provider-123",
        walletId: "wallet-123",
        playerId: "player-123",
        roundId: "round-123",
        gameId: "game-123",
        kind: "BET",
        money: { amount: "25.00", currency: "BRL" },
        failureCode: "INSUFFICIENT_FUNDS",
      },
    });
  });

  it("omite causationId quando ele não existe", () => {
    const event = WagerTransactionRejected.from(
      rejectedTransaction(),
      validContext({ causationId: undefined }),
    );

    expect(JSON.parse(JSON.stringify(event))).not.toHaveProperty("causationId");
  });
});
