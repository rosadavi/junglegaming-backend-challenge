import { describe, it, expect } from "bun:test";
import { Money } from "../../../../../../src/shared/domain/money";
import type { EventContext } from "../../../../../../src/shared/domain/integration-event";
import { Wallet } from "../../../../../../src/modules/wallet/domain/wallet";
import { LedgerDirection } from "../../../../../../src/modules/wallet/domain/wallet-ledger-entry";
import { InvalidLedgerEntryError } from "../../../../../../src/modules/wallet/domain/errors/ledger-error";
import { WalletBalanceChanged } from "../../../../../../src/modules/wallet/domain/events/wallet-balance-changed";

// Helpers

const now = new Date("2026-01-15T10:00:00.000Z");

function money(amount: string): Money {
  return Money.from({ amount, currency: "BRL" });
}

function openWallet(id = "wallet-123"): Wallet {
  return Wallet.open({
    id,
    playerId: "player-123",
    initialBalance: money("100.00"),
    openingTransactionId: "opening-transaction-123",
    openingEntryId: "opening-entry-123",
    now,
  }).wallet;
}

const movement = {
  entryId: "entry-123",
  transactionId: "transaction-123",
  now,
};

function validContext(overrides: Partial<EventContext> = {}): EventContext {
  return {
    eventId: "event-123",
    correlationId: "correlation-123",
    causationId: "causation-123",
    // diferente de `now` para provar que a data vem do contexto
    occurredAt: new Date("2026-01-15T10:00:05.000Z"),
    ...overrides,
  };
}

// from()

describe("WalletBalanceChanged.from", () => {
  it("descreve um débito", () => {
    const wallet = openWallet();
    const entry = wallet.debit(money("30.00"), movement);

    const event = WalletBalanceChanged.from(wallet, entry, validContext());

    expect(event.data).toEqual({
      walletId: "wallet-123",
      transactionId: "transaction-123",
      direction: LedgerDirection.Debit,
      money: { amount: "30.00", currency: "BRL" },
      balanceBefore: { amount: "100.00", currency: "BRL" },
      balanceAfter: { amount: "70.00", currency: "BRL" },
      walletVersion: 2,
    });
  });

  it("descreve um crédito", () => {
    const wallet = openWallet();
    const entry = wallet.credit(money("50.00"), movement);

    const event = WalletBalanceChanged.from(wallet, entry, validContext());

    expect(event.data).toEqual({
      walletId: "wallet-123",
      transactionId: "transaction-123",
      direction: LedgerDirection.Credit,
      money: { amount: "50.00", currency: "BRL" },
      balanceBefore: { amount: "100.00", currency: "BRL" },
      balanceAfter: { amount: "150.00", currency: "BRL" },
      walletVersion: 2,
    });
  });

  it("preenche o envelope com o tipo, a carteira e o contexto", () => {
    const wallet = openWallet();
    const entry = wallet.debit(money("30.00"), movement);
    const ctx = validContext();

    const event = WalletBalanceChanged.from(wallet, entry, ctx);

    expect(event.eventType).toBe("WalletBalanceChanged");
    expect(event.version).toBe(1);
    expect(event.aggregateId).toBe("wallet-123");
    expect(event.eventId).toBe("event-123");
    expect(event.correlationId).toBe("correlation-123");
    expect(event.causationId).toBe("causation-123");
    expect(event.occurredAt).toBe(ctx.occurredAt);
  });

  it("walletVersion acompanha a carteira, mas version continua 1", () => {
    const wallet = openWallet();
    wallet.debit(money("10.00"), movement);
    const secondEntry = wallet.debit(money("10.00"), {
      ...movement,
      entryId: "entry-456",
      transactionId: "transaction-456",
    });

    const event = WalletBalanceChanged.from(
      wallet,
      secondEntry,
      validContext(),
    );

    expect(event.data.walletVersion).toBe(3);
    expect(event.version).toBe(1);
  });

  it("rejeita lançamento de outra carteira", () => {
    const wallet = openWallet("wallet-123");
    const otherWallet = openWallet("wallet-456");
    const otherEntry = otherWallet.debit(money("30.00"), movement);

    expect(() =>
      WalletBalanceChanged.from(wallet, otherEntry, validContext()),
    ).toThrow(InvalidLedgerEntryError);
  });
});

// toJSON()

describe("WalletBalanceChanged.toJSON", () => {
  // JSON.parse(JSON.stringify()) mostra o que será gravado de fato na outbox
  it("gera o JSON completo do evento", () => {
    const wallet = openWallet();
    const entry = wallet.debit(money("30.00"), movement);
    const event = WalletBalanceChanged.from(wallet, entry, validContext());

    expect(JSON.parse(JSON.stringify(event))).toStrictEqual({
      eventId: "event-123",
      eventType: "WalletBalanceChanged",
      aggregateId: "wallet-123",
      correlationId: "correlation-123",
      causationId: "causation-123",
      occurredAt: "2026-01-15T10:00:05.000Z",
      version: 1,
      data: {
        walletId: "wallet-123",
        transactionId: "transaction-123",
        direction: "DEBIT",
        money: { amount: "30.00", currency: "BRL" },
        balanceBefore: { amount: "100.00", currency: "BRL" },
        balanceAfter: { amount: "70.00", currency: "BRL" },
        walletVersion: 2,
      },
    });
  });

  it("omite causationId quando ele não existe", () => {
    const wallet = openWallet();
    const entry = wallet.debit(money("30.00"), movement);
    const event = WalletBalanceChanged.from(
      wallet,
      entry,
      validContext({ causationId: undefined }),
    );

    expect(JSON.parse(JSON.stringify(event))).not.toHaveProperty("causationId");
  });
});
