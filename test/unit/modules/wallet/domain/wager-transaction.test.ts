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
import {
  InvalidTransactionError,
  InvalidTransactionStateError,
} from "../../../../../src/modules/wallet/domain/errors/wager-transaction-error";
import { LedgerDirection } from "../../../../../src/modules/wallet/domain/wallet-ledger-entry";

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
  overrides: Partial<CreateWagerTransactionProps> = {},
): WagerTransaction {
  const state: WagerTransactionState = {
    ...validProps(overrides),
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
        money: money("25.00").negate(),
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
          money: money("25.00").negate(),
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

// Transições de estado

describe("WagerTransaction - transições", () => {
  const processedAt = new Date("2026-01-15T12:00:00.000Z");

  // REFUND tem referência, então pode passar por todos os estados
  const refundProps = propsForKind(WagerTransactionKind.Refund);

  const openStatuses = [
    WagerTransactionStatus.Pending,
    WagerTransactionStatus.PendingReference,
  ];

  const terminalStatuses = [
    WagerTransactionStatus.Processed,
    WagerTransactionStatus.Rejected,
    WagerTransactionStatus.Failed,
  ];

  describe.each(openStatuses)("a partir de %s", (status) => {
    it("markProcessed muda para PROCESSED e guarda referência e data", () => {
      const transaction = transactionWithStatus(status, refundProps);

      transaction.markProcessed("transaction-original", processedAt);

      expect(transaction.status).toBe(WagerTransactionStatus.Processed);
      expect(transaction.referenceTransactionId).toBe("transaction-original");
      expect(transaction.processedAt).toBe(processedAt);
      expect(transaction.failureCode).toBeUndefined();
    });

    it("markPendingReference deixa em PENDING_REFERENCE", () => {
      const transaction = transactionWithStatus(status, refundProps);

      transaction.markPendingReference();

      expect(transaction.status).toBe(WagerTransactionStatus.PendingReference);
    });

    it("reject muda para REJECTED e guarda o failureCode", () => {
      const transaction = transactionWithStatus(status, refundProps);

      transaction.reject(FailureCode.ReferenceNotFound);

      expect(transaction.status).toBe(WagerTransactionStatus.Rejected);
      expect(transaction.failureCode).toBe(FailureCode.ReferenceNotFound);
      expect(transaction.processedAt).toBeUndefined();
    });

    it("fail muda para FAILED e guarda o failureCode", () => {
      const transaction = transactionWithStatus(status, refundProps);

      transaction.fail(FailureCode.ReferenceNotFound);

      expect(transaction.status).toBe(WagerTransactionStatus.Failed);
      expect(transaction.failureCode).toBe(FailureCode.ReferenceNotFound);
      expect(transaction.processedAt).toBeUndefined();
    });
  });

  describe.each(terminalStatuses)("a partir de %s (terminal)", (status) => {
    it.each([
      [
        "markProcessed",
        (t: WagerTransaction) =>
          t.markProcessed("transaction-original", processedAt),
      ],
      ["markPendingReference", (t: WagerTransaction) => t.markPendingReference()],
      [
        "reject",
        (t: WagerTransaction) => t.reject(FailureCode.ReferenceNotFound),
      ],
      ["fail", (t: WagerTransaction) => t.fail(FailureCode.ReferenceNotFound)],
    ] as const)("%s lança erro e não altera a transação", (_name, transition) => {
      const transaction = transactionWithStatus(status, refundProps);

      expect(() => transition(transaction)).toThrow(
        InvalidTransactionStateError,
      );

      expect(transaction.status).toBe(status);
      expect(transaction.referenceTransactionId).toBeUndefined();
      expect(transaction.failureCode).toBeUndefined();
      expect(transaction.processedAt).toBeUndefined();
    });
  });

  it("markProcessed aceita BET sem referência", () => {
    const transaction = WagerTransaction.create(validProps());

    transaction.markProcessed(undefined, processedAt);

    expect(transaction.status).toBe(WagerTransactionStatus.Processed);
    expect(transaction.referenceTransactionId).toBeUndefined();
  });

  it("markPendingReference rejeita transação sem referência para esperar", () => {
    const transaction = WagerTransaction.create(validProps());

    expect(() => transaction.markPendingReference()).toThrow(
      InvalidTransactionStateError,
    );
    expect(transaction.status).toBe(WagerTransactionStatus.Pending);
  });
});

// ledgerDirectionFor()

describe("WagerTransaction.ledgerDirectionFor", () => {
  it.each([
    [WagerTransactionKind.Opening, LedgerDirection.Credit],
    [WagerTransactionKind.Bet, LedgerDirection.Debit],
    [WagerTransactionKind.Win, LedgerDirection.Credit],
    [WagerTransactionKind.Refund, LedgerDirection.Credit],
  ] as const)("%s retorna %s", (kind, expected) => {
    const transaction = WagerTransaction.create(propsForKind(kind));

    expect(transaction.ledgerDirectionFor()).toBe(expected);
  });

  it("LOSS lança erro porque não movimenta saldo", () => {
    const loss = WagerTransaction.create(
      propsForKind(WagerTransactionKind.Loss),
    );

    expect(() => loss.ledgerDirectionFor()).toThrow(InvalidTransactionError);
  });

  it.each([
    [WagerTransactionKind.Bet, LedgerDirection.Credit],
    [WagerTransactionKind.Win, LedgerDirection.Debit],
    [WagerTransactionKind.Refund, LedgerDirection.Debit],
  ] as const)("ROLLBACK de %s retorna %s", (referenceKind, expected) => {
    const reference = WagerTransaction.create(propsForKind(referenceKind));
    const rollback = WagerTransaction.create(
      propsForKind(WagerTransactionKind.Rollback),
    );

    expect(rollback.ledgerDirectionFor(reference)).toBe(expected);
  });

  it("ROLLBACK sem a transação original lança erro", () => {
    const rollback = WagerTransaction.create(
      propsForKind(WagerTransactionKind.Rollback),
    );

    expect(() => rollback.ledgerDirectionFor()).toThrow(
      InvalidTransactionError,
    );
  });

  it.each([
    WagerTransactionKind.Opening,
    WagerTransactionKind.Loss,
    WagerTransactionKind.Rollback,
  ])("ROLLBACK de %s lança erro", (referenceKind) => {
    const reference = WagerTransaction.create(propsForKind(referenceKind));
    const rollback = WagerTransaction.create(
      propsForKind(WagerTransactionKind.Rollback),
    );

    expect(() => rollback.ledgerDirectionFor(reference)).toThrow(
      `ROLLBACK não pode reverter ${referenceKind}`,
    );
  });
});
