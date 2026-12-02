import { describe, it, expect } from "bun:test";
import { Money } from "../../../../../src/shared/domain/money";
import {
  type CreateWagerTransactionProps,
  FailureCode,
  WagerTransaction,
  WagerTransactionKind,
  type WagerTransactionState,
  WagerTransactionStatus,
} from "../../../../../src/modules/wallet/domain/wager-transaction";
import { InvalidTransactionError } from "../../../../../src/modules/wallet/domain/errors/wager-transaction-error";

// Helpers

function money(amount: string): Money {
  return Money.from({
    amount,
    currency: "BRL",
  });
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

function propsForKind(kind: WagerTransactionKind): CreateWagerTransactionProps {
  return validProps({
    kind,
    ...(kind === WagerTransactionKind.Refund ||
    kind === WagerTransactionKind.Rollback
      ? { referenceExternalTransactionId: "reference-123" }
      : {}),
  });
}

function transactionWithStatus(
  status: WagerTransactionStatus,
): WagerTransaction {
  const state: WagerTransactionState = {
    ...validProps(),
    status,
  };

  return WagerTransaction.rehydrate(state);
}

// create()

describe("WagerTransaction.create", () => {
  it("cria uma BET com status PENDING", () => {
    const props = validProps();

    const transaction = WagerTransaction.create(props);

    expect(transaction.status).toBe(WagerTransactionStatus.Pending);
    expect(transaction.kind).toBe(WagerTransactionKind.Bet);
  });

  it("inicializa os campos opcionais como undefined", () => {
    const transaction = WagerTransaction.create(validProps());

    expect(transaction.failureCode).toBeUndefined();
    expect(transaction.processedAt).toBeUndefined();
    expect(transaction.referenceTransactionId).toBeUndefined();
  });

  it("preserva os campos recebidos", () => {
    const props = validProps();

    const transaction = WagerTransaction.create(props);

    expect(transaction.id).toBe(props.id);
    expect(transaction.providerId).toBe(props.providerId);
    expect(transaction.externalTransactionId).toBe(props.externalTransactionId);
    expect(transaction.idempotencyKey).toBe(props.idempotencyKey);
    expect(transaction.payloadHash).toBe(props.payloadHash);
    expect(transaction.walletId).toBe(props.walletId);
    expect(transaction.playerId).toBe(props.playerId);
    expect(transaction.roundId).toBe(props.roundId);
    expect(transaction.gameId).toBe(props.gameId);
    expect(transaction.kind).toBe(props.kind);
    expect(transaction.money).toBe(props.money);
    expect(transaction.createdAt).toBe(props.createdAt);
  });
});

// Referências

describe("WagerTransaction.create - referências", () => {
  it.each([WagerTransactionKind.Refund, WagerTransactionKind.Rollback])(
    "rejeita %s sem referência",
    (kind) => {
      expect(() =>
        WagerTransaction.create(
          validProps({
            kind,
          }),
        ),
      ).toThrow(InvalidTransactionError);
    },
  );

  it.each([WagerTransactionKind.Refund, WagerTransactionKind.Rollback])(
    "permite %s com referência",
    (kind) => {
      const props = propsForKind(kind);

      const transaction = WagerTransaction.create(props);

      expect(transaction.referenceExternalTransactionId).toBe("reference-123");
    },
  );

  it.each([WagerTransactionKind.Bet, WagerTransactionKind.Opening])(
    "rejeita %s com referência",
    (kind) => {
      expect(() =>
        WagerTransaction.create(
          validProps({
            kind,
            referenceExternalTransactionId: "reference-123",
          }),
        ),
      ).toThrow(InvalidTransactionError);
    },
  );

  it("permite WIN com referência", () => {
    const transaction = WagerTransaction.create(
      validProps({
        kind: WagerTransactionKind.Win,
        referenceExternalTransactionId: "reference-123",
      }),
    );

    expect(transaction.referenceExternalTransactionId).toBe("reference-123");
  });

  it("permite WIN sem referência", () => {
    const transaction = WagerTransaction.create(
      validProps({
        kind: WagerTransactionKind.Win,
      }),
    );

    expect(transaction.referenceExternalTransactionId).toBeUndefined();
  });

  it("permite LOSS com referência", () => {
    const transaction = WagerTransaction.create(
      validProps({
        kind: WagerTransactionKind.Loss,
        referenceExternalTransactionId: "reference-123",
      }),
    );

    expect(transaction.referenceExternalTransactionId).toBe("reference-123");
  });

  it("permite LOSS sem referência", () => {
    const transaction = WagerTransaction.create(
      validProps({
        kind: WagerTransactionKind.Loss,
      }),
    );

    expect(transaction.referenceExternalTransactionId).toBeUndefined();
  });

  it("rejeita REFUND com referência vazia", () => {
    expect(() =>
      WagerTransaction.create(
        validProps({
          kind: WagerTransactionKind.Refund,
          referenceExternalTransactionId: "",
        }),
      ),
    ).toThrow(InvalidTransactionError);
  });
});

// Valores

describe("WagerTransaction.create - valores", () => {
  it("rejeita BET com valor zero", () => {
    expect(() =>
      WagerTransaction.create(
        validProps({
          money: Money.zero("BRL"),
        }),
      ),
    ).toThrow(InvalidTransactionError);
  });

  it.each([
    WagerTransactionKind.Bet,
    WagerTransactionKind.Win,
    WagerTransactionKind.Refund,
    WagerTransactionKind.Rollback,
    WagerTransactionKind.Opening,
  ])("rejeita %s com valor zero", (kind) => {
    expect(() =>
      WagerTransaction.create({
        ...propsForKind(kind),
        money: Money.zero("BRL"),
      }),
    ).toThrow(InvalidTransactionError);
  });

  it.each([
    WagerTransactionKind.Bet,
    WagerTransactionKind.Win,
    WagerTransactionKind.Refund,
    WagerTransactionKind.Rollback,
    WagerTransactionKind.Opening,
  ])("rejeita %s com valor negativo", (kind) => {
    expect(() =>
      WagerTransaction.create({
        ...propsForKind(kind),
        money: money("-25.00"),
      }),
    ).toThrow(InvalidTransactionError);
  });

  it("permite LOSS com valor zero", () => {
    const transaction = WagerTransaction.create(
      validProps({
        kind: WagerTransactionKind.Loss,
        money: Money.zero("BRL"),
      }),
    );

    expect(transaction.kind).toBe(WagerTransactionKind.Loss);
  });

  it("rejeita LOSS com valor negativo", () => {
    expect(() =>
      WagerTransaction.create(
        validProps({
          kind: WagerTransactionKind.Loss,
          money: money("-25.00"),
        }),
      ),
    ).toThrow(InvalidTransactionError);
  });
});

// isTerminal()

describe("WagerTransaction.isTerminal", () => {
  it.each([
    [WagerTransactionStatus.Pending, false],
    [WagerTransactionStatus.PendingReference, false],
    [WagerTransactionStatus.Processed, true],
    [WagerTransactionStatus.Rejected, true],
    [WagerTransactionStatus.Failed, true],
  ] as const)("retorna %s = %s", (status, expected) => {
    const transaction = transactionWithStatus(status);

    expect(transaction.isTerminal()).toBe(expected);
  });
});

// affectsBalance() e requiresReference()

describe("WagerTransaction - classificação", () => {
  it.each([
    [WagerTransactionKind.Opening, true, false],
    [WagerTransactionKind.Bet, true, false],
    [WagerTransactionKind.Win, true, false],
    [WagerTransactionKind.Loss, false, false],
    [WagerTransactionKind.Refund, true, true],
    [WagerTransactionKind.Rollback, true, true],
  ] as const)(
    "%s: affectsBalance = %s, requiresReference = %s",
    (kind, affectsBalance, requiresReference) => {
      const transaction = WagerTransaction.create(propsForKind(kind));

      expect(transaction.affectsBalance()).toBe(affectsBalance);
      expect(transaction.requiresReference()).toBe(requiresReference);
    },
  );
});

// matchesPayload()

describe("WagerTransaction.matchesPayload", () => {
  it("retorna true quando o hash é igual", () => {
    const transaction = WagerTransaction.create(validProps());

    expect(transaction.matchesPayload("hash-123")).toBe(true);
  });

  it("retorna false quando o hash é diferente", () => {
    const transaction = WagerTransaction.create(validProps());

    expect(transaction.matchesPayload("different-hash")).toBe(false);
  });
});

// rehydrate()

describe("WagerTransaction.rehydrate", () => {
  it("restaura uma transação PROCESSED", () => {
    const processedAt = new Date("2026-01-15T12:00:00.000Z");

    const state: WagerTransactionState = {
      ...validProps({
        kind: WagerTransactionKind.Refund,
        referenceExternalTransactionId: "reference-123",
      }),
      status: WagerTransactionStatus.Processed,
      referenceTransactionId: "transaction-reference-123",
      processedAt,
    };

    const transaction = WagerTransaction.rehydrate(state);

    expect(transaction.status).toBe(WagerTransactionStatus.Processed);
    expect(transaction.processedAt).toBe(processedAt);
    expect(transaction.referenceTransactionId).toBe(
      "transaction-reference-123",
    );
  });

  it("restaura uma transação REJECTED com failureCode", () => {
    const state: WagerTransactionState = {
      ...validProps(),
      status: WagerTransactionStatus.Rejected,
      failureCode: FailureCode.InsufficientFunds,
    };

    const transaction = WagerTransaction.rehydrate(state);

    expect(transaction.status).toBe(WagerTransactionStatus.Rejected);
    expect(transaction.failureCode).toBe(FailureCode.InsufficientFunds);
  });

  it("permite reidratar REFUND sem referência", () => {
    const state: WagerTransactionState = {
      ...validProps({
        kind: WagerTransactionKind.Refund,
      }),
      status: WagerTransactionStatus.Pending,
    };

    const transaction = WagerTransaction.rehydrate(state);

    expect(transaction.kind).toBe(WagerTransactionKind.Refund);
    expect(transaction.referenceExternalTransactionId).toBeUndefined();
  });
});
