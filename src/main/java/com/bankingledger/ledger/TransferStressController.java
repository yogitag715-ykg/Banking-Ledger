package com.bankingledger.ledger;

import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

@RestController
@CrossOrigin(origins = "*")
public class TransferStressController {

    // Number of real demo customer accounts that take part in the test.
    private static final int ACCOUNT_COUNT = 10;

    private final AccountService service;
    private final StressTestRunRepository runRepository;
    private final UserRepository userRepository;
    private final AccountRepository accountRepository;

    public TransferStressController(
            AccountService service,
            StressTestRunRepository runRepository,
            UserRepository userRepository,
            AccountRepository accountRepository) {

        this.service = service;
        this.runRepository = runRepository;
        this.userRepository = userRepository;
        this.accountRepository = accountRepository;
    }

    @PostMapping("/stress-test/transfers")
    public Map<String, Object> runTransfers(
            @RequestBody TransferStressRequest req)
            throws InterruptedException {

        validate(req);

        // Pick random Active demo customer accounts.
        List<Long> demoUserIds =
                userRepository.findByEmailEndingWith("@demo.ledger")
                        .stream()
                        .map(User::getUserID)
                        .toList();

        List<Account> active = new ArrayList<>(
                accountRepository.findByUserIDIn(demoUserIds)
                        .stream()
                        .filter(a -> "Active".equals(a.getStatus()))
                        .toList());

        if (active.size() < ACCOUNT_COUNT) {
            throw new IllegalStateException(
                    "Not enough active demo customer accounts for the transfer test.");
        }

        Collections.shuffle(active);

        List<Long> accountNumbers = new ArrayList<>();

        for (int i = 0; i < ACCOUNT_COUNT; i++) {
            accountNumbers.add(active.get(i).getAccountNumber());
        }

        BigDecimal totalBefore = totalOf(accountNumbers);

        AtomicInteger success = new AtomicInteger();
        AtomicInteger failed = new AtomicInteger();
        AtomicInteger insufficient = new AtomicInteger();
        AtomicInteger pending = new AtomicInteger();

        FailureTracker failureTracker = new FailureTracker();

        ExecutorService pool =
                Executors.newFixedThreadPool(req.threads());

        long start = System.currentTimeMillis();

        for (int i = 0; i < req.requests(); i++) {
            pool.submit(() -> {
                StressContext.start();
                try {
                    ThreadLocalRandom random =
                            ThreadLocalRandom.current();

                    int fromIndex = random.nextInt(ACCOUNT_COUNT);
                    int toIndex;

                    do {
                        toIndex = random.nextInt(ACCOUNT_COUNT);
                    } while (toIndex == fromIndex);

                    Long fromNo = accountNumbers.get(fromIndex);
                    Long toNo = accountNumbers.get(toIndex);

                    BigDecimal amount = BigDecimal.valueOf(
                            random.nextInt(100, 1001)
                    );

                    String result =
                            service.transfer(fromNo, toNo, amount);

                    if ("Pending".equals(result)) {
                        pending.incrementAndGet();
                    } else {
                        success.incrementAndGet();
                    }

                } catch (IllegalArgumentException ex) {
                    failed.incrementAndGet();
                    failureTracker.record(ex);

                    if ("Insufficient balance".equals(ex.getMessage())) {
                        insufficient.incrementAndGet();
                    }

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
                    "Transfer stress test did not finish within the allowed time."
            );
        }

        long duration = System.currentTimeMillis() - start;

        BigDecimal totalAfter = totalOf(accountNumbers);

        BigDecimal difference =
                totalBefore.subtract(totalAfter);

        boolean countsValid =
                success.get() + failed.get() + pending.get()
                        == req.requests();

        boolean reasonsMatch =
                failureTracker.total() == failed.get();

        boolean passed =
                completed
                        && countsValid
                        && reasonsMatch
                        && difference.compareTo(BigDecimal.ZERO) == 0;

        // Pending outcomes are stored with successful outcomes to satisfy
        // StressTestRun's successCount + failedCount = requestNo constraint.
        StressTestRun run = runRepository.save(
                new StressTestRun(
                        req.requests(),
                        success.get() + pending.get(),
                        failed.get(),
                        duration,
                        true,
                        difference.abs().intValue(),
                        failureTracker.summary()
                )
        );

        Map<String, Object> result = Map.ofEntries(
                Map.entry("runID", run.getRunID()),
                Map.entry("accountsUsed", accountNumbers),
                Map.entry("totalBefore", totalBefore),
                Map.entry("totalAfter", totalAfter),
                Map.entry("difference", difference),
                Map.entry("successCount", success.get()),
                Map.entry("failedCount", failed.get()),
                Map.entry("insufficientBalanceCount", insufficient.get()),
                Map.entry("pendingCount", pending.get()),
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

        run.setReportPayload(StressTestController.toJson(Map.of(
                "result", result,
                "type", "transfer",
                "threads", req.threads(),
                "requests", req.requests(),
                "lockOn", true
        )));
        runRepository.save(run);

        return result;
    }

    private BigDecimal totalOf(List<Long> accountNumbers) {
        BigDecimal total = BigDecimal.ZERO;

        for (Long accountNumber : accountNumbers) {
            total = total.add(service.getBalance(accountNumber));
        }

        return total;
    }

    private void validate(TransferStressRequest req) {
        if (req == null
                || req.threads() < 1
                || req.threads() > 100
                || req.requests() < 1
                || req.requests() > 1000) {

            throw new IllegalArgumentException(
                    "Threads must be 1-100 and requests must be 1-1000"
            );
        }
    }

    public record TransferStressRequest(
            int threads,
            int requests) {
    }
}