package com.bankingledger.ledger;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import jakarta.persistence.*;

@Entity
@Table(name = "transaction")
public class Transaction {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long transID;

    private Long senderAcc;             //null for DEPOSIT
    private Long receiverAcc;           //null for WITHDRAW

    @Column(precision = 19, scale = 2)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    private TransactionType type;

    private LocalDateTime timestamp;
    private String status;              //Success / Failed
    private String failReason;

    @Column(nullable = false)
    private boolean approvalRequired;

    private Long runID;                // nullable, links to StressTestRun

    protected Transaction() {}         // JPA requires this

    public Transaction(Long senderAcc, Long receiverAcc, BigDecimal amount, TransactionType type, String status, String failReason, Long runID) {

        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount must be positive");
        }

        this.senderAcc = senderAcc;
        this.receiverAcc = receiverAcc;
        this.amount = amount;
        this.type = type;
        this.timestamp = LocalDateTime.now();
        this.status = status;
        this.failReason = failReason;
        this.approvalRequired = "Pending".equals(status);
        this.runID = runID != null ? runID : StressContext.tag();
    }

    public Long getTransID() {
        return transID;
    }
    public Long getSenderAcc() {
        return senderAcc;
    }
    public Long getReceiverAcc() {
        return receiverAcc;
    }
    public BigDecimal getAmount() {
        return amount;
    }
    public TransactionType getType() {
        return type;
    }
    public LocalDateTime getTimestamp() {
        return timestamp;
    }
    public Long getRunID() {
        return runID;
    }

    public String getStatus() {
        return status;
    }

    public String getFailReason() {
        return failReason;
    }

    public boolean isApprovalRequired() {
        return approvalRequired;
    }

    // The only allowed change to a ledger row: resolving a Pending transfer.
    public void resolve(String newStatus, String newFailReason) {
        if (!"Pending".equals(this.status)) {
            throw new IllegalStateException("Only a pending transaction can be resolved");
        }
        this.status = newStatus;
        this.failReason = newFailReason;
    }

    @Override
    public String toString() {
        return "Transaction Details  \n Transaction ID = " + transID + ", \n Amount = " + amount + ", \n Type = " + type + ", \n Time Stamp = " + timestamp
                + ", \n Sender Account ID = " + senderAcc + ", \n" + "Receiver Account ID = " + receiverAcc + ",\n Status: " + status + ", \n Failed Reason: " + failReason + " \n Run ID = " + runID;
    }

}