package com.bankingledger.ledger;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.math.BigDecimal;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class AccountService {

    // Transfers above this amount wait for admin approval instead of moving money at once.
    public static final BigDecimal PENDING_LIMIT = new BigDecimal("200000");

    // Deposits and withdrawals above this amount wait for admin approval.
    public static final BigDecimal CASH_PENDING_LIMIT = new BigDecimal("100000");

    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final TransactionTemplate tx;

    // Locks live in this map, not inside Account: every DB read returns a new
    // Account object, so a lock stored there would be different on each call.
    private final ConcurrentHashMap<Long, ReentrantLock> locks = new ConcurrentHashMap<>();

    public AccountService(AccountRepository accountRepository,
                          TransactionRepository transactionRepository,
                          TransactionTemplate tx) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.tx = tx;
    }

    private ReentrantLock lockFor(Long accountNumber) {
        return locks.computeIfAbsent(accountNumber, k -> new ReentrantLock());
    }

    private void checkAmount(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount must be positive");
        }
    }

    private Account findAccount(Long accountNumber) {
        return accountRepository.findById(accountNumber)
                .orElseThrow(() -> new IllegalArgumentException("Account not found"));
    }

    // Money can only move in or out of an Active account.
    private Account findActiveAccount(Long accountNumber) {
        Account account = findAccount(accountNumber);
        if (!"Active".equals(account.getStatus())) {
            throw new IllegalArgumentException("Account is closed");
        }
        return account;
    }

    public Account addAccount(Account account) {
        return accountRepository.save(account);
    }

    public BigDecimal getBalance(Long accountNumber) {
        return findAccount(accountNumber).getCurrentBalance();
    }

    public void deposit(Long accountNumber, BigDecimal amount) {
        checkAmount(amount);
        ReentrantLock lock = lockFor(accountNumber);
        lock.lock();
        try {
            // The lock wraps the whole DB transaction. Unlocking before the commit
            // would let the next thread read the old balance and lose an update.
            String failure = tx.execute(status -> {
                Account account = findAccount(accountNumber);
                if (!"Active".equals(account.getStatus())) {
                    transactionRepository.save(new Transaction(null, accountNumber, amount,
                            TransactionType.DEPOSIT, "Failed", "Account is closed", null));
                    return "Account is closed";
                }
                account.setCurrentBalance(account.getCurrentBalance().add(amount));
                accountRepository.save(account);
                transactionRepository.save(new Transaction(null, accountNumber, amount,
                        TransactionType.DEPOSIT, "Success", null, null));
                return null;
            });
            if (failure != null) {
                throw new IllegalArgumentException(failure);
            }
        } finally {
            lock.unlock();
        }
    }

    // Deliberately has no lock: used only to demonstrate the race condition.
    public void depositUnsafe(Long accountNumber, BigDecimal amount) {
        tx.executeWithoutResult(status -> {
            Account account = findAccount(accountNumber);
            account.setCurrentBalance(account.getCurrentBalance().add(amount));
            accountRepository.save(account);
            transactionRepository.save(new Transaction(null, accountNumber, amount,
                    TransactionType.DEPOSIT, "Success", null, null));
        });
    }

    public void withdraw(Long accountNumber, BigDecimal amount) {
        checkAmount(amount);
        ReentrantLock lock = lockFor(accountNumber);
        lock.lock();
        boolean ok;
        String[] failureReason = {null};
        try {
            // The balance check is inside the lock, so two threads can't both
            // see "enough balance" and both withdraw.
            ok = Boolean.TRUE.equals(tx.execute(status -> {
                Account account = findAccount(accountNumber);
                if (!"Active".equals(account.getStatus())) {
                    transactionRepository.save(new Transaction(accountNumber, null, amount,
                            TransactionType.WITHDRAW, "Failed", "Account is closed", null));
                    failureReason[0] = "Account is closed";
                    return false;
                }
                if (account.getCurrentBalance().compareTo(amount) < 0) {
                    transactionRepository.save(new Transaction(accountNumber, null, amount,
                            TransactionType.WITHDRAW, "Failed", "Insufficient balance", null));
                    return false;
                }
                account.setCurrentBalance(account.getCurrentBalance().subtract(amount));
                accountRepository.save(account);
                transactionRepository.save(new Transaction(accountNumber, null, amount,
                        TransactionType.WITHDRAW, "Success", null, null));
                return true;
            }));
        } finally {
            lock.unlock();
        }
        // Thrown after the commit so the "Failed" ledger row is kept in the DB.
        if (!ok) {
            throw new IllegalArgumentException(failureReason[0] != null
                    ? failureReason[0] : "Insufficient balance");
        }
    }

    // Returns "Success", or "Pending" when the amount is above CASH_PENDING_LIMIT.
    public String depositWithApproval(Long accountNumber, BigDecimal amount) {
        checkAmount(amount);
        if (amount.compareTo(CASH_PENDING_LIMIT) <= 0) {
            deposit(accountNumber, amount);
            return "Success";
        }
        holdForApproval(accountNumber, amount, TransactionType.DEPOSIT);
        return "Pending";
    }

    // Returns "Success", or "Pending" when the amount is above CASH_PENDING_LIMIT.
    public String withdrawWithApproval(Long accountNumber, BigDecimal amount) {
        checkAmount(amount);
        if (amount.compareTo(CASH_PENDING_LIMIT) <= 0) {
            withdraw(accountNumber, amount);
            return "Success";
        }
        holdForApproval(accountNumber, amount, TransactionType.WITHDRAW);
        return "Pending";
    }

    // Saves a Pending ledger row. No money moves until an admin approves it.
    private void holdForApproval(Long accountNumber, BigDecimal amount, TransactionType type) {
        boolean isDeposit = type == TransactionType.DEPOSIT;
        ReentrantLock lock = lockFor(accountNumber);
        String failure;
        lock.lock();
        try {
            failure = tx.execute(status -> {
                Account account = findAccount(accountNumber);
                Long sender = isDeposit ? null : accountNumber;
                Long receiver = isDeposit ? accountNumber : null;

                if (!"Active".equals(account.getStatus())) {
                    transactionRepository.save(new Transaction(sender, receiver, amount,
                            type, "Failed", "Account is closed", null));
                    return "Account is closed";
                }
                if (!isDeposit && account.getCurrentBalance().compareTo(amount) < 0) {
                    transactionRepository.save(new Transaction(sender, receiver, amount,
                            type, "Failed", "Insufficient balance", null));
                    return "Insufficient balance";
                }
                transactionRepository.save(new Transaction(sender, receiver, amount,
                        type, "Pending", null, null));
                return null;
            });
        } finally {
            lock.unlock();
        }
        // Thrown after the commit so the Failed row is kept in the database.
        if (failure != null) {
            throw new IllegalArgumentException(failure);
        }
    }

    // Returns "Success", or "Pending" when the amount is above PENDING_LIMIT.
    public String transfer(Long fromNo, Long toNo, BigDecimal amount) {
        checkAmount(amount);
        if (fromNo.equals(toNo)) {
            throw new IllegalArgumentException("Cannot transfer to the same account");
        }

        // Always lock the lower account number first, so opposite transfers
        // (1->2 and 2->1) can never wait on each other forever.
        Long low = (fromNo < toNo) ? fromNo : toNo;
        Long high = (fromNo < toNo) ? toNo : fromNo;
        ReentrantLock first = lockFor(low);
        ReentrantLock second = lockFor(high);

        String[] outcome = {"Success"};
        String failure;
        first.lock();
        try {
            second.lock();
            try {
                failure = tx.execute(status -> {
                    Account from = accountRepository.findById(fromNo).orElse(null);
                    Account to = accountRepository.findById(toNo).orElse(null);

                    String reason = null;
                    if (from == null || to == null) {
                        reason = "Account not found";
                    } else if (!"Active".equals(from.getStatus())) {
                        reason = "Sender's account is closed";
                    } else if (!"Active".equals(to.getStatus())) {
                        reason = "Receiver's account is closed";
                    } else if (from.getCurrentBalance().compareTo(amount) < 0) {
                        reason = "Insufficient balance";
                    }

                    if (reason != null) {
                        // Every rejected transfer is recorded in the ledger with its reason.
                        transactionRepository.save(new Transaction(fromNo, toNo, amount,
                                TransactionType.TRANSFER, "Failed", reason, null));
                        return reason;
                    }

                    if (amount.compareTo(PENDING_LIMIT) > 0) {
                        // Large transfer: nothing moves until an admin approves it.
                        transactionRepository.save(new Transaction(fromNo, toNo, amount,
                                TransactionType.TRANSFER, "Pending", null, null));
                        outcome[0] = "Pending";
                        return null;
                    }

                    from.setCurrentBalance(from.getCurrentBalance().subtract(amount));
                    to.setCurrentBalance(to.getCurrentBalance().add(amount));
                    accountRepository.save(from);
                    accountRepository.save(to);
                    transactionRepository.save(new Transaction(fromNo, toNo, amount,
                            TransactionType.TRANSFER, "Success", null, null));
                    return null;
                });
            } finally {
                second.unlock();
            }
        } finally {
            first.unlock();
        }

        // Thrown after the commit, so the Failed row is kept in the database.
        if (failure != null) {
            throw new IllegalArgumentException(failure);
        }
        return outcome[0];
    }

    // Admin approves or rejects a Pending transaction (transfer, deposit or withdrawal).
    // Returns null on success, or the reason when an approved one could not be completed.
    public String resolvePending(Long transID, boolean approve) {
        Transaction pending = transactionRepository.findById(transID)
                .orElseThrow(() -> new IllegalArgumentException("Transaction not found"));
        if (!"Pending".equals(pending.getStatus())) {
            throw new IllegalArgumentException("Transaction is not pending");
        }

        // Deposits and withdrawals touch one account, so they are handled separately.
        if (pending.getType() != TransactionType.TRANSFER) {
            return resolveCashPending(transID, approve);
        }

        Long fromNo = pending.getSenderAcc();
        Long toNo = pending.getReceiverAcc();
        BigDecimal amount = pending.getAmount();

        Long low = (fromNo < toNo) ? fromNo : toNo;
        Long high = (fromNo < toNo) ? toNo : fromNo;
        ReentrantLock first = lockFor(low);
        ReentrantLock second = lockFor(high);

        String[] problem = {null};
        first.lock();
        try {
            second.lock();
            try {
                tx.executeWithoutResult(status -> {
                    Transaction t = transactionRepository.findById(transID).orElseThrow();
                    // Re-checked inside the lock, so a double click cannot approve twice.
                    if (!"Pending".equals(t.getStatus())) {
                        throw new IllegalArgumentException("Transaction is not pending");
                    }
                    if (!approve) {
                        t.resolve("Failed", "Rejected by admin");
                        transactionRepository.save(t);
                        return;
                    }

                    Account from = accountRepository.findById(fromNo).orElse(null);
                    Account to = accountRepository.findById(toNo).orElse(null);
                    String reason = null;
                    if (from == null || to == null) {
                        reason = "Account not found";
                    } else if (!"Active".equals(from.getStatus()) || !"Active".equals(to.getStatus())) {
                        reason = "Account is closed";
                    } else if (from.getCurrentBalance().compareTo(amount) < 0) {
                        reason = "Insufficient balance";
                    }
                    if (reason != null) {
                        t.resolve("Failed", reason);
                        transactionRepository.save(t);
                        problem[0] = reason;
                        return;
                    }

                    from.setCurrentBalance(from.getCurrentBalance().subtract(amount));
                    to.setCurrentBalance(to.getCurrentBalance().add(amount));
                    accountRepository.save(from);
                    accountRepository.save(to);
                    t.resolve("Success", null);
                    transactionRepository.save(t);
                });
            } finally {
                second.unlock();
            }
        } finally {
            first.unlock();
        }
        return problem[0];
    }

    // Admin approves or rejects a Pending deposit or withdrawal.
    private String resolveCashPending(Long transID, boolean approve) {
        Transaction first = transactionRepository.findById(transID)
                .orElseThrow(() -> new IllegalArgumentException("Transaction not found"));
        boolean isDeposit = first.getType() == TransactionType.DEPOSIT;
        Long accNo = isDeposit ? first.getReceiverAcc() : first.getSenderAcc();
        BigDecimal amount = first.getAmount();

        String[] problem = {null};
        ReentrantLock lock = lockFor(accNo);
        lock.lock();
        try {
            tx.executeWithoutResult(status -> {
                Transaction t = transactionRepository.findById(transID).orElseThrow();
                // Re-checked inside the lock, so a double click cannot approve twice.
                if (!"Pending".equals(t.getStatus())) {
                    throw new IllegalArgumentException("Transaction is not pending");
                }
                if (!approve) {
                    t.resolve("Failed", "Admin rejected the transaction.");
                    transactionRepository.save(t);
                    return;
                }

                Account a = accountRepository.findById(accNo).orElse(null);
                String reason = null;
                if (a == null) {
                    reason = "Account not found";
                } else if (!"Active".equals(a.getStatus())) {
                    reason = "Account is closed";
                } else if (!isDeposit && a.getCurrentBalance().compareTo(amount) < 0) {
                    reason = "Insufficient balance";
                }
                if (reason != null) {
                    t.resolve("Failed", reason);
                    transactionRepository.save(t);
                    problem[0] = reason;
                    return;
                }

                a.setCurrentBalance(isDeposit
                        ? a.getCurrentBalance().add(amount)
                        : a.getCurrentBalance().subtract(amount));
                accountRepository.save(a);
                t.resolve("Success", null);
                transactionRepository.save(t);
            });
        } finally {
            lock.unlock();
        }
        return problem[0];
    }

    // action: request (customer), approve, reject, close, reactivate (admin)
    public void changeStatus(Long accountNumber, String action) {
        ReentrantLock lock = lockFor(accountNumber);
        lock.lock();
        try {
            tx.executeWithoutResult(status -> {
                Account a = findAccount(accountNumber);
                boolean zero = a.getCurrentBalance().compareTo(BigDecimal.ZERO) == 0;
                switch (action) {
                    case "request" -> {
                        if (!"Active".equals(a.getStatus())) {
                            throw new IllegalArgumentException("Only an Active account can request closure");
                        }
                        if (!zero) {
                            throw new IllegalArgumentException("Withdraw or transfer out the balance before requesting closure");
                        }
                        a.setStatus("Closure Requested");
                    }
                    case "approve", "close" -> {
                        boolean allowed = "Closure Requested".equals(a.getStatus())
                                || ("close".equals(action) && "Active".equals(a.getStatus()));
                        if (!allowed) {
                            throw new IllegalArgumentException("This account cannot be closed from its current status");
                        }
                        if (!zero) {
                            throw new IllegalArgumentException("Balance must be 0 before closing");
                        }
                        a.setStatus("Closed");
                    }
                    case "reject" -> {
                        if (!"Closure Requested".equals(a.getStatus())) {
                            throw new IllegalArgumentException("There is no closure request on this account");
                        }
                        a.setStatus("Active");
                    }
                    case "reactivate" -> {
                        if (!"Closed".equals(a.getStatus())) {
                            throw new IllegalArgumentException("Only a Closed account can be reactivated");
                        }
                        a.setStatus("Active");
                    }
                    default -> throw new IllegalArgumentException("Unknown action");
                }
                accountRepository.save(a);
            });
        } finally {
            lock.unlock();
        }
    }
}