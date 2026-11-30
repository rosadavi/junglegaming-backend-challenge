import { Decimal } from "decimal.js";
import { CurrencyMismatchError, InvalidMoneyError } from "./errors/money-error";

export interface MoneyProps {
  amount: string;
  currency: string;
}

export class Money {
  private constructor(
    private readonly value: Decimal,
    public readonly currency: string,
  ) {}

  private static validateCurrency(currency: string): void {
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new InvalidMoneyError(`Moeda inválida: ${currency}`);
    }
  }

  static from(props: MoneyProps): Money {
    if (typeof props.amount !== "string" || props.amount.trim() === "") {
      throw new InvalidMoneyError("Amount deve ser uma string não vazia.");
    }

    if (!/^\d{1,18}\.\d{2}$/.test(props.amount)) {
      throw new InvalidMoneyError(
        `Amount deve possuir até 18 dígitos inteiros e exatamente 2 casas decimais: ${props.amount}`,
      );
    }

    Money.validateCurrency(props.currency);

    return new Money(new Decimal(props.amount), props.currency);
  }

  static zero(currency: string): Money {
    Money.validateCurrency(currency);
    return new Money(new Decimal(0), currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.value.plus(other.value), this.currency);
  }
  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.value.minus(other.value), this.currency);
  }
  negate(): Money {
    return new Money(this.value.negated(), this.currency);
  }

  isZero(): boolean {
    return this.value.isZero();
  }
  isPositive(): boolean {
    return this.value.greaterThan(new Decimal(0));
  }
  isNegative(): boolean {
    return this.value.lessThan(new Decimal(0));
  }
  isLessThan(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.value.lessThan(other.value);
  }
  equals(other: Money): boolean {
    return this.value.equals(other.value) && this.currency === other.currency;
  }

  toJSON(): MoneyProps {
    return {
      amount: this.value.toFixed(2),
      currency: this.currency,
    };
  }
  toString(): string {
    return `${this.value.toFixed(2)} ${this.currency}`;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(
        `Moedas diferentes: ${this.currency} e ${other.currency}`,
      );
    }
  }
}
