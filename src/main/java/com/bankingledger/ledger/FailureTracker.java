package com.bankingledger.ledger;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

/** Collects classified failure counts and one representative message per category. */
public class FailureTracker {
    private final ConcurrentHashMap<String, AtomicInteger> counts = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, String> examples = new ConcurrentHashMap<>();

    public void record(Exception ex) {
        String message = ex.getMessage() == null ? ex.getClass().getSimpleName() : ex.getMessage();
        String lower = message.toLowerCase();
        String category;
        if (lower.contains("insufficient balance")) category = "Insufficient balance";
        else if (lower.contains("account") && (lower.contains("not found") || lower.contains("does not exist"))) category = "Invalid account";
        else if (lower.contains("inactive") || lower.contains("closed")) category = "Inactive account";
        else if (lower.contains("amount") && (lower.contains("invalid") || lower.contains("positive") || lower.contains("greater"))) category = "Invalid amount";
        else if (lower.contains("lock") || lower.contains("deadlock") || lower.contains("concurrent")) category = "Lock/concurrency error";
        else if (ex instanceof org.springframework.dao.DataAccessException
                || lower.contains("database") || lower.contains("sql")) category = "Database error";
        else if (ex instanceof IllegalArgumentException) category = "Business validation";
        else category = "Unexpected error";

        counts.computeIfAbsent(category, k -> new AtomicInteger()).incrementAndGet();
        examples.putIfAbsent(category, message);
    }

    public int total() {
        return counts.values().stream().mapToInt(AtomicInteger::get).sum();
    }

    /** Human-readable persistent summary, one category per line. */
    public String summary() {
        return counts.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(e -> e.getKey() + " (" + e.getValue().get() + "): " + examples.getOrDefault(e.getKey(), "No message"))
                .collect(Collectors.joining("\n"));
    }

    public Map<String, Integer> counts() {
        return counts.entrySet().stream().collect(Collectors.toMap(
                Map.Entry::getKey, e -> e.getValue().get()));
    }
}
