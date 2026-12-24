package com.bankingledger.ledger;

import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;

@RestController
@CrossOrigin(origins = "*")
public class StressTestController {

    private static final String STRESS_EMAIL = "stress@system.ledger";

    private final AccountService service;
    private final StressTestRunRepository runRepository;
    private final UserRepository userRepository;
    private final AccountRepository accountRepository;

    public StressTestController(
            AccountService service,
            StressTestRunRepository runRepository,
            UserRepository userRepository,
            AccountRepository accountRepository) {
        this.service = service;
        this.runRepository = runRepository;
        this.userRepository = userRepository;
        this.accountRepository = accountRepository;
    }

    @GetMapping("/stress-test/runs")
    public List<StressTestRun> runs() {
        return runRepository.findAll(
                Sort.by(Sort.Direction.DESC, "runID")
        ).stream().limit(20).toList();
    }

    @PostMapping("/stress-test")
    public Map<String, Object> run(@RequestBody StressRequest req)
            throws InterruptedException {

        validate(req);

        Account account = pickDemoAccount();
        Long accNo = account.getAccountNumber();
        BigDecimal startBalance = service.getBalance(accNo);
        String customerName = userRepository.findById(account.getUserID())
                .map(User::getName).orElse("Unknown");

        AtomicInteger success = new AtomicInteger();
        AtomicInteger failed = new AtomicInteger();

        FailureTracker failureTracker = new FailureTracker();

        ExecutorService pool =
                Executors.newFixedThreadPool(req.threads());

        long start = System.currentTimeMillis();

        int[] amounts = new int[req.requests()];
        long totalAmount = 0;
        for (int i = 0; i < amounts.length; i++) {
            amounts[i] = ThreadLocalRandom.current().nextInt(100, 1001);
            totalAmount += amounts[i];
        }

        for (int i = 0; i < req.requests(); i++) {
            final int amt = amounts[i];
            pool.submit(() -> {
                StressContext.start();
                try {
                    if (req.lockOn()) {
                        service.deposit(accNo, BigDecimal.valueOf(amt));
                    } else {
                        service.depositUnsafe(accNo, BigDecimal.valueOf(amt));
                    }

                    success.incrementAndGet();

                } catch (Exception ex) {
                    failed.incrementAndGet();
                    failureTracker.record(ex);
                }
            });
        }

        pool.shutdown();

        boolean completed =
                pool.awaitTermination(1, TimeUnit.MINUTES);

        if (!completed) {
            pool.shutdownNow();
            completed = pool.awaitTermination(10, TimeUnit.SECONDS);
        }

        if (!completed) {
            throw new IllegalStateException(
                    "Deposit stress test did not finish within the allowed time."
            );
        }

        long duration = System.currentTimeMillis() - start;

        BigDecimal finalBalance = service.getBalance(accNo);
        BigDecimal actual = finalBalance.subtract(startBalance);
        BigDecimal expected = BigDecimal.valueOf(totalAmount);
        BigDecimal lost = expected.subtract(actual);

        boolean countsValid =
                success.get() + failed.get() == req.requests();

        boolean reasonsMatch =
                failureTracker.total() == failed.get();

        double throughput =
                req.requests() * 1000.0 / Math.max(duration, 1);

        boolean passed =
                completed
                        && countsValid
                        && reasonsMatch
                        && failed.get() == 0
                        && expected.compareTo(actual) == 0;

        StressTestRun run = runRepository.save(
                new StressTestRun(
                        req.requests(),
                        success.get(),
                        failed.get(),
                        duration,
                        req.lockOn(),
                        lost.intValue(),
                        failureTracker.summary()
                )
        );

        Map<String, Object> result = Map.ofEntries(
                Map.entry("runID", run.getRunID()),
                Map.entry("accountNumber", accNo),
                Map.entry("customerName", customerName),
                Map.entry("startingBalance", startBalance),
                Map.entry("finalBalance", finalBalance),
                Map.entry("expected", expected),
                Map.entry("actual", actual),
                Map.entry("lost", lost),
                Map.entry("successCount", success.get()),
                Map.entry("failedCount", failed.get()),
                Map.entry("durationMs", duration),
                Map.entry("throughput", throughput),
                Map.entry("failureReasons", failureTracker.summary()),
                Map.entry("failureReasonCounts", failureTracker.counts()),
                Map.entry("completed", completed),
                Map.entry("countsValid", countsValid),
                Map.entry("reasonsMatch", reasonsMatch),
                Map.entry("passed", passed)
        );

        run.setReportPayload(toJson(Map.of(
                "result", result,
                "type", "single",
                "threads", req.threads(),
                "requests", req.requests(),
                "lockOn", req.lockOn()
        )));
        runRepository.save(run);

        return result;
    }

    @PostMapping("/stress-test/withdrawals")
    public Map<String, Object> runWithdrawals(
            @RequestBody StressRequest req)
            throws InterruptedException {

        validate(req);

        Account account = pickDemoAccount();
        Long accNo = account.getAccountNumber();
        BigDecimal opening = service.getBalance(accNo);
        String customerName = userRepository.findById(account.getUserID())
                .map(User::getName).orElse("Unknown");

        AtomicInteger success = new AtomicInteger();
        AtomicInteger failed = new AtomicInteger();
        AtomicInteger insufficient = new AtomicInteger();
        AtomicLong withdrawn = new AtomicLong();

        FailureTracker failureTracker = new FailureTracker();

        ExecutorService pool =
                Executors.newFixedThreadPool(req.threads());

        long start = System.currentTimeMillis();

        for (int i = 0; i < req.requests(); i++) {
            pool.submit(() -> {
                StressContext.start();
                try {
                    int amt = ThreadLocalRandom.current().nextInt(100, 1001);
                    service.withdraw(accNo, BigDecimal.valueOf(amt));
                    withdrawn.addAndGet(amt);
                    success.incrementAndGet();

                } catch (IllegalArgumentException ex) {
                    failed.incrementAndGet();

                    if ("Insufficient balance".equals(ex.getMessage())) {
                        insufficient.incrementAndGet();
                    }

                    failureTracker.record(ex);

                } catch (Exception ex) {
                    failed.incrementAndGet();
                    failureTracker.record(ex);
                }
            });
        }

        pool.shutdown();

        boolean completed =
                pool.awaitTermination(2, TimeUnit.MINUTES);

        if (!completed) {
            pool.shutdownNow();
            completed = pool.awaitTermination(10, TimeUnit.SECONDS);
        }

        if (!completed) {
            throw new IllegalStateException(
                    "Withdrawal stress test did not finish within the allowed time."
            );
        }

        long duration = System.currentTimeMillis() - start;

        BigDecimal actual = service.getBalance(accNo);

        BigDecimal expected =
                opening.subtract(BigDecimal.valueOf(withdrawn.get()));

        BigDecimal mismatch =
                actual.subtract(expected).abs();

        boolean countsValid =
                success.get() + failed.get() == req.requests();

        boolean reasonsMatch =
                failureTracker.total() == failed.get();

        boolean passed =
                completed
                        && countsValid
                        && reasonsMatch
                        && mismatch.signum() == 0
                        && actual.signum() >= 0;

        StressTestRun run = runRepository.save(
                new StressTestRun(
                        req.requests(),
                        success.get(),
                        failed.get(),
                        duration,
                        true,
                        0,
                        failureTracker.summary()
                )
        );

        Map<String, Object> result = Map.ofEntries(
                Map.entry("runID", run.getRunID()),
                Map.entry("accountNumber", accNo),
                Map.entry("customerName", customerName),
                Map.entry("openingBalance", opening),
                Map.entry("finalBalance", actual),
                Map.entry("expectedBalance", expected),
                Map.entry("balanceMismatch", mismatch),
                Map.entry("successCount", success.get()),
                Map.entry("failedCount", failed.get()),
                Map.entry("insufficientBalanceCount", insufficient.get()),
                Map.entry("failureReasons", failureTracker.summary()),
                Map.entry("failureReasonCounts", failureTracker.counts()),
                Map.entry("durationMs", duration),
                Map.entry(
                        "throughput",
                        req.requests() * 1000.0 / Math.max(duration, 1)
                ),
                Map.entry("completed", completed),
                Map.entry("countsValid", countsValid),
                Map.entry("reasonsMatch", reasonsMatch),
                Map.entry("passed", passed)
        );

        run.setReportPayload(toJson(Map.of(
                "result", result,
                "type", "withdrawal",
                "threads", req.threads(),
                "requests", req.requests(),
                "lockOn", true
        )));
        runRepository.save(run);

        return result;
    }

    // Picks a random Active demo customer account for the stress test.
    private Account pickDemoAccount() {
        List<Long> ids = userRepository.findByEmailEndingWith("@demo.ledger")
                .stream().map(User::getUserID).toList();

        List<Account> active = accountRepository.findByUserIDIn(ids)
                .stream()
                .filter(a -> "Active".equals(a.getStatus()))
                .toList();

        if (active.isEmpty()) {
            throw new IllegalStateException(
                    "No active demo customer accounts found.");
        }

        return active.get(ThreadLocalRandom.current().nextInt(active.size()));
    }

    private User getStressUser() {
        return userRepository.findByEmail(STRESS_EMAIL)
                .orElseGet(() -> userRepository.save(
                        new User(
                                "Stress Test",
                                STRESS_EMAIL,
                                "0000000000",
                                "SYSTEM",
                                "none"
                        )
                ));
    }

    private void validate(StressRequest req) {
        if (req == null
                || req.threads() < 1
                || req.threads() > 100
                || req.requests() < 1
                || req.requests() > 2000) {

            throw new IllegalArgumentException(
                    "Threads must be 1-100 and requests must be 1-2000"
            );
        }
    }

    static String toJson(Object val) {
        if (val == null) return "null";
        if (val instanceof Number || val instanceof Boolean) return val.toString();
        if (val instanceof Map<?, ?> map) {
            return map.entrySet().stream()
                    .map(e -> toJson(String.valueOf(e.getKey())) + ":" + toJson(e.getValue()))
                    .collect(Collectors.joining(",", "{", "}"));
        }
        if (val instanceof Iterable<?> list) {
            StringBuilder sb = new StringBuilder("[");
            boolean first = true;
            for (Object item : list) {
                if (!first) sb.append(',');
                sb.append(toJson(item));
                first = false;
            }
            return sb.append(']').toString();
        }
        String s = String.valueOf(val)
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
        return "\"" + s + "\"";
    }

    public record StressRequest(
            int threads,
            int requests,
            boolean lockOn) {
    }
}