import { describe, it, expect } from "bun:test";

import { Money } from "../../../../../src/shared/domain/money";
import { Wallet } from "../../../../../src/modules/wallet/domain/wallet";
import { LedgerDirection } from "../../../../../src/modules/wallet/domain/wallet-ledger-entry";
import {
  InsufficientFundsError,
  InvalidWalletError,
} from "../../../../../src/modules/wallet/domain/errors/wallet-error";
import { CurrencyMismatchError } from "../../../../../src/shared/domain/errors/money-error";

function money(amount: string, currency = "BRL"): Money {
  return Money.from({ amount, currency });
}

const now = new Date("2026-11-30T12:00:00.000Z");

function openWallet(initialBalance = money("100.00")) {
  return Wallet.open({
    id: "wallet-123",
    playerId: "player-123",
    initialBalance,
    openingTransactionId: "opening-transaction-123",
    openingEntryId: "opening-entry-123",
    now,
  });
}

function validContext(overrides = {}) {
  return {
    entryId: "entry-123",
    transactionId: "transaction-123",
    now: new Date("2026-12-01T12:00:00.000Z"),
    ...overrides,
  };
}

describe("Wallet", () => {
  describe("open()", () => {
    it("abre uma wallet com saldo inicial zero", () => {
      const { wallet, openingEntry } = openWallet(Money.zero("BRL"));

      expect(wallet.version).toBe(1);
      expect(wallet.balance.toJSON()).toEqual({
        amount: "0.00",
        currency: "BRL",
      });
      expect(openingEntry).toBeNull();
    });

    it("abre uma wallet com saldo inicial de 1000", () => {
      const { wallet, openingEntry } = openWallet(money("1000.00"));

      expect(wallet.version).toBe(1);
      expect(wallet.balance.toJSON()).toEqual({
        amount: "1000.00",
        currency: "BRL",
      });

      expect(openingEntry).not.toBeNull();
      expect(openingEntry?.direction).toBe(LedgerDirection.Credit);
      expect(openingEntry?.amount.toJSON()).toEqual(money("1000.00").toJSON());
      expect(openingEntry?.balanceBefore.toJSON()).toEqual(
        Money.zero("BRL").toJSON(),
      );
      expect(openingEntry?.balanceAfter.toJSON()).toEqual(
        money("1000.00").toJSON(),
      );
      expect(openingEntry?.transactionId).toBe("opening-transaction-123");
    });

    it("obtém a moeda a partir do initialBalance", () => {
      const { wallet } = openWallet(money("100.00", "BRL"));

      expect(wallet.currency).toBe("BRL");
    });

    it("define createdAt e updatedAt com a data recebida", () => {
      const { wallet } = openWallet();

      expect(wallet.createdAt).toBe(now);
      expect(wallet.updatedAt).toBe(now);
    });

    it("rejeita saldo inicial negativo", () => {
      const negativeBalance = money("100.00").negate();

      expect(() => openWallet(negativeBalance)).toThrow(InvalidWalletError);
    });
  });

  describe("rehydrate()", () => {
    it("recupera exatamente os valores do estado recebido", () => {
      const createdAt = new Date("2025-01-10T10:00:00.000Z");
      const updatedAt = new Date("2025-06-15T15:30:00.000Z");

      const wallet = Wallet.rehydrate({
        id: "wallet-old",
        playerId: "player-old",
        currency: "BRL",
        balance: money("500.00"),
        version: 7,
        createdAt,
        updatedAt,
      });

      expect(wallet.id).toBe("wallet-old");
      expect(wallet.playerId).toBe("player-old");
      expect(wallet.currency).toBe("BRL");
      expect(wallet.balance.toJSON()).toEqual(money("500.00").toJSON());
      expect(wallet.version).toBe(7);
      expect(wallet.createdAt).toBe(createdAt);
      expect(wallet.updatedAt).toBe(updatedAt);
    });
  });

  describe("debit()", () => {
    it("debita 30 de um saldo de 100", () => {
      const { wallet } = openWallet();
      const previousVersion = wallet.version;
      const context = validContext();

      wallet.debit(money("30.00"), context);

      expect(wallet.balance.toJSON()).toEqual(money("70.00").toJSON());
      expect(wallet.version).toBe(previousVersion + 1);
      expect(wallet.updatedAt).toBe(context.now);
    });

    it("retorna um lançamento DEBIT com os valores corretos", () => {
      const { wallet } = openWallet();
      const context = validContext();

      const entry = wallet.debit(money("30.00"), context);

      expect(entry.direction).toBe(LedgerDirection.Debit);
      expect(entry.walletId).toBe(wallet.id);
      expect(entry.transactionId).toBe(context.transactionId);
      expect(entry.id).toBe(context.entryId);
      expect(entry.amount.toJSON()).toEqual(money("30.00").toJSON());
      expect(entry.balanceBefore.toJSON()).toEqual(money("100.00").toJSON());
      expect(entry.balanceAfter.toJSON()).toEqual(money("70.00").toJSON());
      expect(entry.createdAt).toBe(context.now);
    });

    it("permite zerar completamente o saldo", () => {
      const { wallet } = openWallet();

      expect(() => wallet.debit(money("100.00"), validContext())).not.toThrow();

      expect(wallet.balance.toJSON()).toEqual(Money.zero("BRL").toJSON());
    });

    it("rejeita débito com saldo insuficiente", () => {
      const { wallet } = openWallet();

      expect(() => wallet.debit(money("150.00"), validContext())).toThrow(
        InsufficientFundsError,
      );
    });

    it("mantém a wallet intacta após saldo insuficiente", () => {
      const { wallet } = openWallet();
      const previousBalance = wallet.balance.toJSON();
      const previousVersion = wallet.version;
      const previousUpdatedAt = wallet.updatedAt;

      expect(() => wallet.debit(money("150.00"), validContext())).toThrow(
        InsufficientFundsError,
      );

      expect(wallet.balance.toJSON()).toEqual(previousBalance);
      expect(wallet.version).toBe(previousVersion);
      expect(wallet.updatedAt).toBe(previousUpdatedAt);
    });

    it("rejeita débito com moeda diferente sem modificar a wallet", () => {
      const { wallet } = openWallet();
      const previousBalance = wallet.balance.toJSON();
      const previousVersion = wallet.version;

      expect(() => wallet.debit(money("30.00", "USD"), validContext())).toThrow(
        CurrencyMismatchError,
      );

      expect(wallet.balance.toJSON()).toEqual(previousBalance);
      expect(wallet.version).toBe(previousVersion);
    });

    it("rejeita amount zero", () => {
      const { wallet } = openWallet();
      const previousBalance = wallet.balance.toJSON();
      const previousVersion = wallet.version;

      expect(() => wallet.debit(Money.zero("BRL"), validContext())).toThrow(
        InvalidWalletError,
      );

      expect(wallet.balance.toJSON()).toEqual(previousBalance);
      expect(wallet.version).toBe(previousVersion);
    });
  });

  describe("credit()", () => {
    it("credita 50 em um saldo de 100", () => {
      const { wallet } = openWallet();
      const previousVersion = wallet.version;
      const context = validContext();

      wallet.credit(money("50.00"), context);

      expect(wallet.balance.toJSON()).toEqual(money("150.00").toJSON());
      expect(wallet.version).toBe(previousVersion + 1);
      expect(wallet.updatedAt).toBe(context.now);
    });

    it("retorna um lançamento CREDIT com os valores corretos", () => {
      const { wallet } = openWallet();
      const context = validContext();

      const entry = wallet.credit(money("50.00"), context);

      expect(entry.direction).toBe(LedgerDirection.Credit);
      expect(entry.walletId).toBe(wallet.id);
      expect(entry.transactionId).toBe(context.transactionId);
      expect(entry.id).toBe(context.entryId);
      expect(entry.amount.toJSON()).toEqual(money("50.00").toJSON());
      expect(entry.balanceBefore.toJSON()).toEqual(money("100.00").toJSON());
      expect(entry.balanceAfter.toJSON()).toEqual(money("150.00").toJSON());
      expect(entry.createdAt).toBe(context.now);
    });

    it("rejeita crédito com moeda diferente sem modificar a wallet", () => {
      const { wallet } = openWallet();
      const previousBalance = wallet.balance.toJSON();
      const previousVersion = wallet.version;

      expect(() =>
        wallet.credit(money("50.00", "USD"), validContext()),
      ).toThrow(CurrencyMismatchError);

      expect(wallet.balance.toJSON()).toEqual(previousBalance);
      expect(wallet.version).toBe(previousVersion);
    });

    it("rejeita crédito com amount zero", () => {
      const { wallet } = openWallet();
      const previousBalance = wallet.balance.toJSON();
      const previousVersion = wallet.version;

      expect(() => wallet.credit(Money.zero("BRL"), validContext())).toThrow(
        InvalidWalletError,
      );

      expect(wallet.balance.toJSON()).toEqual(previousBalance);
      expect(wallet.version).toBe(previousVersion);
    });
  });

  describe("sequência de operações", () => {
    it("executa open(100) → credit(50) → debit(30)", () => {
      const { wallet } = openWallet();

      const creditEntry = wallet.credit(
        money("50.00"),
        validContext({ entryId: "credit-entry" }),
      );

      const debitEntry = wallet.debit(
        money("30.00"),
        validContext({ entryId: "debit-entry" }),
      );

      expect(wallet.version).toBe(3);
      expect(wallet.balance.toJSON()).toEqual(money("120.00").toJSON());

      expect(creditEntry.balanceAfter.toJSON()).toEqual(
        debitEntry.balanceBefore.toJSON(),
      );
    });

    it("mantém os lançamentos encadeados", () => {
      const { wallet, openingEntry } = openWallet();

      const creditEntry = wallet.credit(
        money("50.00"),
        validContext({ entryId: "credit-entry" }),
      );

      const debitEntry = wallet.debit(
        money("30.00"),
        validContext({ entryId: "debit-entry" }),
      );

      expect(openingEntry).not.toBeNull();

      expect(openingEntry!.balanceAfter.toJSON()).toEqual(
        creditEntry.balanceBefore.toJSON(),
      );

      expect(creditEntry.balanceAfter.toJSON()).toEqual(
        debitEntry.balanceBefore.toJSON(),
      );

      expect(debitEntry.balanceAfter.toJSON()).toEqual(wallet.balance.toJSON());
    });

    it("permite apenas o primeiro débito de 80 em dois débitos consecutivos", () => {
      const { wallet } = openWallet();

      const firstEntry = wallet.debit(
        money("80.00"),
        validContext({ entryId: "first-entry" }),
      );

      expect(firstEntry.balanceAfter.toJSON()).toEqual(money("20.00").toJSON());

      expect(() =>
        wallet.debit(money("80.00"), validContext({ entryId: "second-entry" })),
      ).toThrow(InsufficientFundsError);

      expect(wallet.balance.toJSON()).toEqual(money("20.00").toJSON());
      expect(wallet.version).toBe(2);
    });
  });
});
