import { describe, it, expect } from "bun:test";
import { Money } from "../../../../../../src/shared/domain/money";
import type { EventContext } from "../../../../../../src/shared/domain/integration-event";
import {
  type CreateWagerTransactionProps,
  WagerTransaction,
  WagerTransactionKind,
  WagerTransactionStatus,
} from "../../../../../../src/modules/wallet/domain/wager-transaction";
import { InvalidTransactionStateError } from "../../../../../../src/modules/wallet/domain/errors/wager-transaction-error";
import { WagerTransactionPendingReference } from "../../../../../../src/modules/wallet/domain/events/wager-transaction-pending-reference";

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
    kind: WagerTransactionKind.Refund,
    money: money("25.00"),
    referenceExternalTransactionId: "external-bet-123",
    createdAt: new Date("2026-01-15T10:00:00.000Z"),
    ...overrides,
  };
}

// Caminho real do domínio: create() + markPendingReference()
function pendingTransaction(
  overrides: Partial<CreateWagerTransactionProps> = {},
): WagerTransaction {
  const transaction = WagerTransaction.create(validProps(overrides));
  transaction.markPendingReference();
  return transaction;
}

// rehydrate() não valida transições: permite montar estados que o
// fluxo normal não produz (ex.: dado corrompido vindo do banco)
// Atenção: um parâmetro com valor padrão (`ref = "external-bet-123"`) não
// serviria aqui, porque passar `undefined` explícito faz o JS usar o padrão.
// Por isso a referência vem dentro de overrides.
function rehydratedTransaction(
  status: WagerTransactionStatus,
  overrides: Partial<CreateWagerTransactionProps> = {},
): WagerTransaction {
  return WagerTransaction.rehydrate({
    ...validProps(overrides),
    status,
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

describe("WagerTransactionPendingReference.from", () => {
  it("descreve um REFUND esperando a BET referenciada", () => {
    const event = WagerTransactionPendingReference.from(
      pendingTransaction(),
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
      kind: WagerTransactionKind.Refund,
      money: { amount: "25.00", currency: "BRL" },
      referenceExternalTransactionId: "external-bet-123",
    });
  });

  // Qualquer kind com referência pode esperar por ela.
  // WIN não exige referência, mas pode ter uma (README 7: referencia a BET)
  it.each([
    WagerTransactionKind.Win,
    WagerTransactionKind.Refund,
    WagerTransactionKind.Rollback,
  ])("aceita %s esperando referência", (kind) => {
    const event = WagerTransactionPendingReference.from(
      pendingTransaction({ kind }),
      validContext(),
    );

    expect(event.data.kind).toBe(kind);
    expect(event.data.referenceExternalTransactionId).toBe("external-bet-123");
  });

  // PENDING_REFERENCE → PENDING_REFERENCE é permitido (worker tentou e a
  // referência ainda não chegou). Se o evento sai uma vez ou a cada tentativa
  // é decisão do use case, não do evento.
  it("aceita transação que continua esperando depois de nova tentativa", () => {
    const transaction = pendingTransaction();
    transaction.markPendingReference();

    expect(() =>
      WagerTransactionPendingReference.from(transaction, validContext()),
    ).not.toThrow();
  });

  it("preenche o envelope com o tipo, a transação e o contexto", () => {
    const ctx = validContext();

    const event = WagerTransactionPendingReference.from(
      pendingTransaction(),
      ctx,
    );

    expect(event.eventType).toBe("WagerTransactionPendingReference");
    expect(event.version).toBe(1);
    expect(event.aggregateId).toBe("transaction-123");
    expect(event.eventId).toBe("event-123");
    expect(event.correlationId).toBe("correlation-123");
    expect(event.causationId).toBe("causation-123");
    expect(event.occurredAt).toBe(ctx.occurredAt);
  });

  it("congela o data", () => {
    const event = WagerTransactionPendingReference.from(
      pendingTransaction(),
      validContext(),
    );

    expect(Object.isFrozen(event.data)).toBe(true);
  });

  // Todas com referência preenchida: prova que a guarda olha o status,
  // e não apenas a presença da referência
  it.each([
    WagerTransactionStatus.Pending,
    WagerTransactionStatus.Processed,
    WagerTransactionStatus.Rejected,
    WagerTransactionStatus.Failed,
  ])("rejeita transação com status %s", (status) => {
    const transaction = rehydratedTransaction(status);

    expect(() =>
      WagerTransactionPendingReference.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });

  it("rejeita transação PENDING_REFERENCE sem referência externa", () => {
    const transaction = rehydratedTransaction(
      WagerTransactionStatus.PendingReference,
      { referenceExternalTransactionId: undefined },
    );

    expect(() =>
      WagerTransactionPendingReference.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });
});

// toJSON()

describe("WagerTransactionPendingReference.toJSON", () => {
  // JSON.parse(JSON.stringify()) mostra o que será gravado de fato na outbox
  it("gera o JSON completo do evento", () => {
    const event = WagerTransactionPendingReference.from(
      pendingTransaction(),
      validContext(),
    );

    expect(JSON.parse(JSON.stringify(event))).toStrictEqual({
      eventId: "event-123",
      eventType: "WagerTransactionPendingReference",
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
        kind: "REFUND",
        money: { amount: "25.00", currency: "BRL" },
        referenceExternalTransactionId: "external-bet-123",
      },
    });
  });

  it("omite causationId quando ele não existe", () => {
    const event = WagerTransactionPendingReference.from(
      pendingTransaction(),
      validContext({ causationId: undefined }),
    );

    expect(JSON.parse(JSON.stringify(event))).not.toHaveProperty("causationId");
  });
});
