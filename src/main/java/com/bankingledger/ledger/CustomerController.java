package com.bankingledger.ledger;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Shared response DTO retained for administrator transaction listings. */
public final class CustomerController {
    private CustomerController() {}

    public record TransactionView(Long transID, TransactionType type, Long senderAcc, Long receiverAcc,
                                  BigDecimal amount, String status, String failReason, LocalDateTime timestamp) {}
}
