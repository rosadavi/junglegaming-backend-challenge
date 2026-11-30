import { describe, it, expect } from "bun:test";
import { Money } from "../../../../../src/shared/domain/money";
import { InvalidLedgerEntryError } from "../../../../../src/modules/wallet/domain/errors/ledger-error";
import {
  WalletLedgerEntry,
  LedgerDirection,
  type CreateLedgerEntryProps,
} from "../../../../../src/modules/wallet/domain/wallet-ledger-entry";

function money(amount: string): Money {
  return Money.from({
    amount,
    currency: "BRL",
  });
}

function validDebitProps(
  overrides: Partial<CreateLedgerEntryProps> = {},
): CreateLedgerEntryProps {
  return {
    id: "ledger-123",
    walletId: "wallet-123",
    transactionId: "transaction-123",
    direction: LedgerDirection.Debit,
    amount: money("30.00"),
    balanceBefore: money("100.00"),
    balanceAfter: money("70.00"),
    createdAt: new Date("2026-11-30T12:00:00.000Z"),
    ...overrides,
  };
}

describe("WalletLedgerEntry", () => {
  describe("create()", () => {
    it.each([
      {
        description: "DEBIT válido",
        props: validDebitProps(),
        expectedAfter: "70.00",
      },
      {
        description: "CREDIT válido",
        props: validDebitProps({
          direction: LedgerDirection.Credit,
          balanceAfter: money("130.00"),
        }),
        expectedAfter: "130.00",
      },
      {
        description: "CREDIT com saldo inicial zero",
        props: validDebitProps({
          direction: LedgerDirection.Credit,
          balanceBefore: Money.zero("BRL"),
          amount: money("50.00"),
          balanceAfter: money("50.00"),
        }),
        expectedAfter: "50.00",
      },
      {
        description: "DEBIT que zera o saldo",
        props: validDebitProps({
          amount: money("100.00"),
          balanceAfter: Money.zero("BRL"),
        }),
        expectedAfter: "0.00",
      },
    ])("cria um lançamento: $description", ({ props, expectedAfter }) => {
      const entry = WalletLedgerEntry.create(props);

      expect(entry).toBeInstanceOf(WalletLedgerEntry);

      expect(entry.id).toBe(props.id);
      expect(entry.walletId).toBe(props.walletId);
      expect(entry.transactionId).toBe(props.transactionId);
      expect(entry.direction).toBe(props.direction);
      expect(entry.amount.toJSON()).toEqual(props.amount.toJSON());
      expect(entry.balanceBefore.toJSON()).toEqual(
        props.balanceBefore.toJSON(),
      );
      expect(entry.balanceAfter.toJSON()).toEqual({
        amount: expectedAfter,
        currency: "BRL",
      });
      expect(entry.createdAt).toBe(props.createdAt);
    });

    describe("rejeições", () => {
      it.each([
        {
          description: "amount com moeda diferente",
          field: "amount",
        },
        {
          description: "balanceBefore com moeda diferente",
          field: "balanceBefore",
        },
        {
          description: "balanceAfter com moeda diferente",
          field: "balanceAfter",
        },
      ])("rejeita $description", ({ field }) => {
        const usd = Money.from({
          amount: "30.00",
          currency: "USD",
        });

        const props = validDebitProps({
          [field]: usd,
        } as Partial<CreateLedgerEntryProps>);

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita amount zero", () => {
        const props = validDebitProps({
          amount: Money.zero("BRL"),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita amount negativo", () => {
        const props = validDebitProps({
          amount: money("30.00").negate(),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita balanceBefore negativo", () => {
        const props = validDebitProps({
          balanceBefore: money("100.00").negate(),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita balanceAfter negativo", () => {
        const props = validDebitProps({
          balanceAfter: money("70.00").negate(),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita DEBIT com cálculo incorreto", () => {
        const props = validDebitProps({
          balanceAfter: money("80.00"),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita CREDIT com cálculo incorreto", () => {
        const props = validDebitProps({
          direction: LedgerDirection.Credit,
          balanceAfter: money("120.00"),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });

      it("rejeita DEBIT calculado como soma", () => {
        const props = validDebitProps({
          balanceAfter: money("130.00"),
        });

        expect(() => WalletLedgerEntry.create(props)).toThrow(
          InvalidLedgerEntryError,
        );
      });
    });
  });

  describe("rehydrate()", () => {
    it("rehidrata um lançamento desbalanceado sem lançar erro", () => {
      const props = validDebitProps({
        balanceAfter: money("80.00"),
      });

      expect(() => WalletLedgerEntry.rehydrate(props)).not.toThrow();
    });

    it("permite verificar que o lançamento reidratado está desbalanceado", () => {
      const props = validDebitProps({
        balanceAfter: money("80.00"),
      });

      const entry = WalletLedgerEntry.rehydrate(props);

      expect(entry.isBalanced()).toBe(false);
    });
  });

  describe("isBalanced()", () => {
    it("retorna true para um lançamento válido", () => {
      const entry = WalletLedgerEntry.create(validDebitProps());

      expect(entry.isBalanced()).toBe(true);
    });

    it("lança erro para uma direção inválida", () => {
      const props = validDebitProps({
        direction: "XYZ" as LedgerDirection,
      });

      const entry = WalletLedgerEntry.rehydrate(props);

      expect(() => entry.isBalanced()).toThrow(InvalidLedgerEntryError);
    });
  });
});
