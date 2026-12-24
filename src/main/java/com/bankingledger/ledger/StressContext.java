package com.bankingledger.ledger;

public final class StressContext {
    private static final ThreadLocal<Boolean> ACTIVE = ThreadLocal.withInitial(() -> false);
    private StressContext() {}
    public static void start() { ACTIVE.set(true); }
    public static Long tag() { return ACTIVE.get() ? 0L : null; }
}