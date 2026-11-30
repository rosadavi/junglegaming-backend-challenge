import { describe, it, expect } from "bun:test";
import { Money } from "../../../../src/shared/domain/money";
import {
  CurrencyMismatchError,
  InvalidMoneyError,
} from "../../../../src/shared/domain/errors/money-error";

describe("Money", () => {
  describe("from()", () => {
    it("cria a partir de um amount valido", () => {
      const money = Money.from({ amount: "10.00", currency: "BRL" });

      expect(money.toJSON()).toEqual({ amount: "10.00", currency: "BRL" });
    });

    it("rejeita mais de 18 dígitos inteiros", () => {
      expect(() =>
        Money.from({
          amount: "1234567890123456789.00",
          currency: "BRL",
        }),
      ).toThrow(InvalidMoneyError);
    });

    it("aceita exatamente 18 dígitos inteiros", () => {
      const money = Money.from({
        amount: "123456789012345678.99",
        currency: "BRL",
      });

      expect(money.toJSON().amount).toBe("123456789012345678.99");
    });

    it.each(["NaN", "Infinity", "1e3", "", "-10.00", "10.123"])(
      "rejeita amount inválido: %s",
      (amount) => {
        expect(() => Money.from({ amount, currency: "BRL" })).toThrow(
          InvalidMoneyError,
        );
      },
    );

    it.each(["brl", "BR"])("rejeita moeda inválida: %s", (currency) => {
      expect(() => Money.from({ amount: "10.00", currency })).toThrow(
        InvalidMoneyError,
      );
    });
  });

  describe("add()", () => {
    it("soma dois valores corretamente", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "5.50", currency: "BRL" });

      const result = first.add(second);

      expect(result.toJSON()).toEqual({
        amount: "15.50",
        currency: "BRL",
      });
    });

    it("não modifica as instâncias originais", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "5.00", currency: "BRL" });

      first.add(second);

      expect(first.toJSON().amount).toBe("10.00");
      expect(second.toJSON().amount).toBe("5.00");
    });
  });

  describe("subtract()", () => {
    it("subtrai dois valores corretamente", () => {
      const first = Money.from({ amount: "20.00", currency: "BRL" });
      const second = Money.from({ amount: "8.50", currency: "BRL" });

      const result = first.subtract(second);

      expect(result.toJSON()).toEqual({
        amount: "11.50",
        currency: "BRL",
      });
    });

    it("não modifica as instâncias originais", () => {
      const first = Money.from({ amount: "20.00", currency: "BRL" });
      const second = Money.from({ amount: "8.00", currency: "BRL" });

      first.subtract(second);

      expect(first.toJSON().amount).toBe("20.00");
      expect(second.toJSON().amount).toBe("8.00");
    });
  });

  describe("negate()", () => {
    it("inverte o sinal do valor", () => {
      const money = Money.from({ amount: "15.00", currency: "BRL" });

      const result = money.negate();

      expect(result.toString()).toBe("-15.00 BRL");
    });

    it("não modifica a instância original", () => {
      const money = Money.from({ amount: "15.00", currency: "BRL" });

      money.negate();

      expect(money.toString()).toBe("15.00 BRL");
    });
  });

  describe("CurrencyMismatchError", () => {
    const brl = Money.from({ amount: "10.00", currency: "BRL" });
    const usd = Money.from({ amount: "5.00", currency: "USD" });

    it.each([
      ["add", () => brl.add(usd)],
      ["subtract", () => brl.subtract(usd)],
      ["isLessThan", () => brl.isLessThan(usd)],
    ])("lança CurrencyMismatchError em %s", (_, operation) => {
      expect(operation).toThrow(CurrencyMismatchError);
    });
  });

  describe("zero()", () => {
    it("cria um Money com valor zero", () => {
      const money = Money.zero("BRL");

      expect(money.toJSON()).toEqual({
        amount: "0.00",
        currency: "BRL",
      });
    });

    it("rejeita moeda inválida", () => {
      expect(() => Money.zero("brl")).toThrow(InvalidMoneyError);
    });
  });

  describe("isZero()", () => {
    it("retorna true quando o valor é zero", () => {
      expect(Money.zero("BRL").isZero()).toBe(true);
    });

    it("retorna false quando o valor não é zero", () => {
      const money = Money.from({ amount: "10.00", currency: "BRL" });

      expect(money.isZero()).toBe(false);
    });
  });

  describe("isPositive()", () => {
    it("retorna true para valores positivos", () => {
      const money = Money.from({ amount: "10.00", currency: "BRL" });

      expect(money.isPositive()).toBe(true);
    });

    it("retorna false para zero", () => {
      expect(Money.zero("BRL").isPositive()).toBe(false);
    });
  });

  describe("isNegative()", () => {
    it("retorna false para valores positivos", () => {
      const money = Money.from({ amount: "10.00", currency: "BRL" });

      expect(money.isNegative()).toBe(false);
    });

    it("retorna false para zero", () => {
      expect(Money.zero("BRL").isNegative()).toBe(false);
    });

    it("retorna true para valores negativos", () => {
      const money = Money.from({ amount: "10.00", currency: "BRL" });
      const negative = money.negate();

      expect(negative.isNegative()).toBe(true);
    });
  });

  describe("isLessThan()", () => {
    it("retorna true quando o valor é menor", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "20.00", currency: "BRL" });

      expect(first.isLessThan(second)).toBe(true);
    });

    it("retorna false quando o valor é maior", () => {
      const first = Money.from({ amount: "20.00", currency: "BRL" });
      const second = Money.from({ amount: "10.00", currency: "BRL" });

      expect(first.isLessThan(second)).toBe(false);
    });

    it("retorna false quando os valores são iguais", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "10.00", currency: "BRL" });

      expect(first.isLessThan(second)).toBe(false);
    });
  });

  describe("equals()", () => {
    it("retorna true para valores e moedas iguais", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "10.00", currency: "BRL" });

      expect(first.equals(second)).toBe(true);
    });

    it("retorna false para valores diferentes", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "20.00", currency: "BRL" });

      expect(first.equals(second)).toBe(false);
    });

    it("retorna false para moedas diferentes", () => {
      const first = Money.from({ amount: "10.00", currency: "BRL" });
      const second = Money.from({ amount: "10.00", currency: "USD" });

      expect(first.equals(second)).toBe(false);
    });
  });

  describe("toString()", () => {
    it("retorna o valor formatado com a moeda", () => {
      const money = Money.from({ amount: "25.50", currency: "BRL" });

      expect(money.toString()).toBe("25.50 BRL");
    });

    it("formata valores inteiros com duas casas decimais", () => {
      const money = Money.from({ amount: "25.00", currency: "BRL" });

      expect(money.toString()).toBe("25.00 BRL");
    });
  });
});
