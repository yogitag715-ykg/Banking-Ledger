package com.bankingledger.ledger;

import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@CrossOrigin(origins = "*")
public class AdminController {

    private static final String STRESS_EMAIL = "stress@system.ledger";

    private final TransactionRepository transactionRepository;
    private final AccountRepository accountRepository;
    private final UserRepository userRepository;
    private final AccountService service;

    public AdminController(TransactionRepository transactionRepository,
                           AccountRepository accountRepository,
                           UserRepository userRepository,
                           AccountService service) {
        this.transactionRepository = transactionRepository;
        this.accountRepository = accountRepository;
        this.userRepository = userRepository;
        this.service = service;
    }

    private CustomerController.TransactionView view(Transaction t) {
        return new CustomerController.TransactionView(
                t.getTransID(),
                t.getType(),
                t.getSenderAcc(),
                t.getReceiverAcc(),
                t.getAmount(),
                t.getStatus(),
                t.getFailReason(),
                t.getTimestamp()
        );
    }

    // Only real customers; the admin and stress-test system user are excluded.
    private Map<Long, User> customersById() {
        return userRepository.findAll().stream()
                .filter(u -> "CUSTOMER".equals(u.getRole()))
                .collect(Collectors.toMap(User::getUserID, u -> u));
    }

    // Exclude transactions involving stress-test system accounts.
    private Set<Long> systemAccounts() {
        return userRepository.findByEmail(STRESS_EMAIL)
                .map(u -> accountRepository.findByUserID(u.getUserID()).stream()
                        .map(Account::getAccountNumber)
                        .collect(Collectors.toSet()))
                .orElse(Collections.emptySet());
    }

    private boolean isReal(Transaction t, Set<Long> system) {
        return !(system.contains(t.getSenderAcc())
                || system.contains(t.getReceiverAcc()));
    }

    @GetMapping("/admin/summary")
    public Map<String, Object> summary() {
        Map<Long, User> customers = customersById();

        List<Account> accounts = accountRepository.findAll().stream()
                .filter(a -> customers.containsKey(a.getUserID()))
                .toList();

        BigDecimal totalMoney = accounts.stream()
                .map(Account::getCurrentBalance)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Set<Long> system = systemAccounts();

        List<Transaction> all = transactionRepository.findAll().stream()
                .filter(t -> isReal(t, system))
                .filter(t -> t.getRunID() == null)
                .toList();

        LocalDate today = LocalDate.now();

        List<Transaction> todayTransactions = all.stream()
                .filter(t -> t.getTimestamp() != null)
                .filter(t -> t.getTimestamp().toLocalDate().equals(today))
                .toList();

        List<Transaction> todayFailed = todayTransactions.stream()
                .filter(t -> "Failed".equals(t.getStatus()))
                .toList();

        Map<String, Long> byStatus = all.stream()
                .collect(Collectors.groupingBy(
                        Transaction::getStatus,
                        Collectors.counting()
                ));

        Map<String, Long> byType = all.stream()
                .collect(Collectors.groupingBy(
                        t -> t.getType().name(),
                        Collectors.counting()
                ));

        // Group today's failed customer transactions by their saved failReason.
        Map<String, Long> groupedReasons = todayFailed.stream()
                .collect(Collectors.groupingBy(t -> {
                    String reason = t.getFailReason();

                    return reason == null || reason.isBlank()
                            ? "Unspecified reason"
                            : reason.trim();
                }, Collectors.counting()));

        // Sort by frequency, highest first.
        Map<String, Long> failuresByReason = new LinkedHashMap<>();

        groupedReasons.entrySet().stream()
                .sorted((a, b) -> {
                    int countCompare = Long.compare(
                            b.getValue(), a.getValue()
                    );

                    if (countCompare != 0) {
                        return countCompare;
                    }

                    return a.getKey().compareToIgnoreCase(b.getKey());
                })
                .forEach(e -> failuresByReason.put(
                        e.getKey(), e.getValue()
                ));

        Map<String, Object> m = new LinkedHashMap<>();

        m.put("customers", customers.size());
        m.put("accounts", accounts.size());

        m.put("activeAccounts", accounts.stream()
                .filter(a -> "Active".equals(a.getStatus()))
                .count());

        m.put("closedAccounts", accounts.stream()
                .filter(a -> "Closed".equals(a.getStatus()))
                .count());

        m.put("closureRequests", accounts.stream()
                .filter(a -> "Closure Requested".equals(a.getStatus()))
                .count());

        m.put("totalMoney", totalMoney);
        m.put("transactionsToday", todayTransactions.size());

        // Existing all-time failed count is retained for other consumers.
        m.put("failedTransactions",
                byStatus.getOrDefault("Failed", 0L));

        // New dashboard monitoring data.
        m.put("failedTransactionsToday", todayFailed.size());
        m.put("failuresByReason", failuresByReason);

        m.put("pendingCount",
                byStatus.getOrDefault("Pending", 0L));

        m.put("byStatus", byStatus);
        m.put("byType", byType);

        return m;
    }

    // One row per customer account, plus customers without an account.
    @GetMapping("/admin/users")
    public List<Map<String, Object>> users() {
        Map<Long, User> customers = customersById();

        List<Account> accounts = accountRepository.findAll(
                        Sort.by(Sort.Direction.DESC, "accountNumber")
                ).stream()
                .filter(a -> customers.containsKey(a.getUserID()))
                .toList();

        Set<Long> withAccount = accounts.stream()
                .map(Account::getUserID)
                .collect(Collectors.toSet());

        List<Map<String, Object>> rows = new ArrayList<>();

        customers.values().stream()
                .filter(u -> !withAccount.contains(u.getUserID()))
                .sorted(Comparator.comparing(User::getUserID).reversed())
                .forEach(u -> rows.add(row(u, null)));

        accounts.forEach(a -> rows.add(row(
                customers.get(a.getUserID()), a
        )));

        return rows;
    }

    private Map<String, Object> row(User u, Account a) {
        Map<String, Object> r = new LinkedHashMap<>();

        r.put("userID", u.getUserID());
        r.put("name", u.getName());
        r.put("email", u.getEmail());
        r.put("accountNumber",
                a == null ? null : a.getAccountNumber());
        r.put("balance",
                a == null ? null : a.getCurrentBalance());
        r.put("status",
                a == null ? "No account" : a.getStatus());

        return r;
    }

    // action: close, reactivate, approve, reject
    @PostMapping("/admin/accounts/{id}/{action}")
    public Map<String, Object> accountAction(
            @PathVariable Long id,
            @PathVariable String action) {

        service.changeStatus(id, action);

        Account a = accountRepository.findById(id).orElseThrow();

        return Map.of(
                "accountNumber", id,
                "status", a.getStatus()
        );
    }

    public record CreateAccountRequest(
            Long userID,
            String name,
            String email,
            String mobile,
            String password,
            BigDecimal initialDeposit
    ) {}

    @PostMapping("/admin/accounts")
    public Map<String, Object> createAccount(@RequestBody CreateAccountRequest req) {
        if (req == null) {
            throw new IllegalArgumentException("Request body is required");
        }
        BigDecimal deposit = req.initialDeposit() == null ? BigDecimal.ZERO : req.initialDeposit();
        if (deposit.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Initial deposit cannot be negative");
        }

        User user;
        if (req.userID() != null) {
            user = userRepository.findById(req.userID())
                    .orElseThrow(() -> new IllegalArgumentException("Customer not found"));
            if (!accountRepository.findByUserID(user.getUserID()).isEmpty()) {
                throw new IllegalArgumentException("Customer already has an account");
            }
        } else {
            if (req.name() == null || req.name().isBlank()) {
                throw new IllegalArgumentException("Customer name is required");
            }
            if (req.email() == null || req.email().isBlank()) {
                throw new IllegalArgumentException("Email is required");
            }
            String email = req.email().trim().toLowerCase();
            if (userRepository.findByEmail(email).isPresent()) {
                throw new IllegalArgumentException("Email is already registered");
            }
            String mobile = (req.mobile() == null || req.mobile().isBlank()) ? "0000000000" : req.mobile().trim();
            String rawPass = (req.password() == null || req.password().isBlank()) ? "Demo@123" : req.password();
            String hash = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(rawPass);

            user = userRepository.save(new User(
                    req.name().trim(),
                    email,
                    mobile,
                    "CUSTOMER",
                    hash
            ));
        }

        Account account = service.addAccount(new Account(
                user.getUserID(),
                BigDecimal.ZERO.setScale(2),
                "Active"
        ));

        if (deposit.compareTo(BigDecimal.ZERO) > 0) {
            service.deposit(account.getAccountNumber(), deposit);
        }

        Account saved = accountRepository.findById(account.getAccountNumber()).orElseThrow();
        return Map.of(
                "userID", user.getUserID(),
                "name", user.getName(),
                "accountNumber", saved.getAccountNumber(),
                "balance", saved.getCurrentBalance(),
                "status", saved.getStatus()
        );
    }

    @GetMapping("/admin/pending")
    public List<CustomerController.TransactionView> pending() {
        return transactionRepository.findAll(
                        Sort.by(Sort.Direction.DESC, "transID")
                ).stream()
                .filter(t -> "Pending".equals(t.getStatus()))
                .map(this::view)
                .toList();
    }

    @PostMapping("/admin/pending/{transID}/{decision}")
    public Map<String, Object> decide(
            @PathVariable Long transID,
            @PathVariable String decision) {

        if (!decision.equals("approve")
                && !decision.equals("reject")) {
            throw new IllegalArgumentException("Unknown action");
        }

        String problem = service.resolvePending(
                transID, decision.equals("approve")
        );

        String result = problem != null
                ? "Could not complete: " + problem
                : decision.equals("approve")
                  ? "Approved and completed"
                  : "Rejected";

        return Map.of("transID", transID, "result", result);
    }

    // Latest 200 customer transactions, newest first, with optional filters.
    @GetMapping("/admin/transactions")
    public List<CustomerController.TransactionView> allTransactions(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) Long account,
            @RequestParam(required = false, defaultValue = "false") boolean includeTests) {

        Set<Long> system = systemAccounts();

        return transactionRepository.findAll(
                        Sort.by(Sort.Direction.DESC, "timestamp")
                ).stream()
                .filter(t -> isReal(t, system))
                .filter(t -> includeTests || t.getRunID() == null)
                .filter(t -> status == null || status.isBlank()
                        || status.equals(t.getStatus()))
                .filter(t -> type == null || type.isBlank()
                        || type.equals(t.getType().name()))
                .filter(t -> account == null
                        || account.equals(t.getSenderAcc())
                        || account.equals(t.getReceiverAcc()))
                .limit(200)
                .map(this::view)
                .toList();
    }

    // Returns all transactions that required administrator approval,
    // including Pending, Success and Failed records.
    @GetMapping("/admin/approval-history")
    public List<CustomerController.TransactionView> approvalHistory() {
        Set<Long> system = systemAccounts();

        return transactionRepository.findAll(
                        Sort.by(Sort.Direction.DESC, "timestamp")
                ).stream()
                .filter(Transaction::isApprovalRequired)
                .filter(t -> isReal(t, system))
                .map(this::view)
                .toList();
    }
}
