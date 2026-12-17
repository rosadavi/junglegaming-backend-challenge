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
import { WagerTransactionProcessed } from "../../../../../../src/modules/wallet/domain/events/wager-transaction-processed";

// Helpers

const createdAt = new Date("2026-01-15T10:00:00.000Z");
const processedAt = new Date("2026-01-15T10:00:01.000Z");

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
    createdAt,
    ...overrides,
  };
}

// Cria pelo caminho real do domínio: create() + markProcessed()
function processedTransaction(
  overrides: Partial<CreateWagerTransactionProps> = {},
  referenceTransactionId?: string,
): WagerTransaction {
  const transaction = WagerTransaction.create(validProps(overrides));
  transaction.markProcessed(referenceTransactionId, processedAt);
  return transaction;
}

// rehydrate() não valida transições: permite montar estados que o
// fluxo normal não produz (ex.: dado corrompido vindo do banco)
function rehydratedTransaction(
  status: WagerTransactionStatus,
  processedAtValue?: Date,
): WagerTransaction {
  return WagerTransaction.rehydrate({
    ...validProps(),
    status,
    processedAt: processedAtValue,
  });
}

function validContext(overrides: Partial<EventContext> = {}): EventContext {
  return {
    eventId: "event-123",
    correlationId: "correlation-123",
    causationId: "causation-123",
    // diferente de processedAt para provar que occurredAt vem do contexto
    occurredAt: new Date("2026-01-15T10:00:05.000Z"),
    ...overrides,
  };
}

// from()

describe("WagerTransactionProcessed.from", () => {
  it("descreve um BET processado", () => {
    const event = WagerTransactionProcessed.from(
      processedTransaction(),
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
      referenceTransactionId: undefined,
      processedAt: "2026-01-15T10:00:01.000Z",
    });
  });

  // LOSS não muda saldo (não gera WalletBalanceChanged), mas foi aplicada
  it("descreve um LOSS com valor zero", () => {
    const transaction = processedTransaction({
      kind: WagerTransactionKind.Loss,
      money: money("0.00"),
    });

    const event = WagerTransactionProcessed.from(transaction, validContext());

    expect(event.data.kind).toBe(WagerTransactionKind.Loss);
    expect(event.data.money).toEqual({ amount: "0.00", currency: "BRL" });
  });

  it("inclui a referência interna de um REFUND", () => {
    const transaction = processedTransaction(
      {
        kind: WagerTransactionKind.Refund,
        referenceExternalTransactionId: "external-bet-123",
      },
      "bet-transaction-123",
    );

    const event = WagerTransactionProcessed.from(transaction, validContext());

    expect(event.data.kind).toBe(WagerTransactionKind.Refund);
    expect(event.data.referenceTransactionId).toBe("bet-transaction-123");
  });

  it("preenche o envelope com o tipo, a transação e o contexto", () => {
    const ctx = validContext();

    const event = WagerTransactionProcessed.from(processedTransaction(), ctx);

    expect(event.eventType).toBe("WagerTransactionProcessed");
    expect(event.version).toBe(1);
    expect(event.aggregateId).toBe("transaction-123");
    expect(event.eventId).toBe("event-123");
    expect(event.correlationId).toBe("correlation-123");
    expect(event.causationId).toBe("causation-123");
    expect(event.occurredAt).toBe(ctx.occurredAt);
  });

  it("congela o data", () => {
    const event = WagerTransactionProcessed.from(
      processedTransaction(),
      validContext(),
    );

    expect(Object.isFrozen(event.data)).toBe(true);
  });

  it.each([
    WagerTransactionStatus.Pending,
    WagerTransactionStatus.PendingReference,
    WagerTransactionStatus.Rejected,
    WagerTransactionStatus.Failed,
  ])("rejeita transação com status %s", (status) => {
    const transaction = rehydratedTransaction(status);

    expect(() =>
      WagerTransactionProcessed.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });

  it("rejeita transação PROCESSED sem processedAt", () => {
    const transaction = rehydratedTransaction(
      WagerTransactionStatus.Processed,
      undefined,
    );

    expect(() =>
      WagerTransactionProcessed.from(transaction, validContext()),
    ).toThrow(InvalidTransactionStateError);
  });
});

// toJSON()

describe("WagerTransactionProcessed.toJSON", () => {
  // JSON.parse(JSON.stringify()) mostra o que será gravado de fato na outbox
  it("gera o JSON completo do evento", () => {
    const event = WagerTransactionProcessed.from(
      processedTransaction(),
      validContext(),
    );

    // toStrictEqual: referenceTransactionId undefined some no JSON,
    // então a chave não pode aparecer aqui
    expect(JSON.parse(JSON.stringify(event))).toStrictEqual({
      eventId: "event-123",
      eventType: "WagerTransactionProcessed",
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
        processedAt: "2026-01-15T10:00:01.000Z",
      },
    });
  });

  it("mantém referenceTransactionId no JSON quando ele existe", () => {
    const transaction = processedTransaction(
      {
        kind: WagerTransactionKind.Refund,
        referenceExternalTransactionId: "external-bet-123",
      },
      "bet-transaction-123",
    );
    const event = WagerTransactionProcessed.from(transaction, validContext());

    expect(JSON.parse(JSON.stringify(event)).data.referenceTransactionId).toBe(
      "bet-transaction-123",
    );
  });

  it("omite causationId quando ele não existe", () => {
    const event = WagerTransactionProcessed.from(
      processedTransaction(),
      validContext({ causationId: undefined }),
    );

    expect(JSON.parse(JSON.stringify(event))).not.toHaveProperty("causationId");
  });
});
