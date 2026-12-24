package com.bankingledger.ledger;

import java.math.BigDecimal;
import java.util.concurrent.locks.ReentrantLock;
import jakarta.persistence.*;

@Entity
@Table(name = "account")
public class Account {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long accountNumber;
    private Long userID;
    private BigDecimal currentBalance;
    private String status;

    @Transient
    private final ReentrantLock lock = new ReentrantLock();

    protected Account() {}      //JPA requries this

    public Account(Long userID, BigDecimal currentBalance, String status) {
        
        this.userID = userID;
        this.currentBalance = currentBalance;
        this.status = status;
    }

    public Long getAccountNumber() {
        return accountNumber;
    }

    public Long getUserID() {
        return userID;
    }

    public BigDecimal getCurrentBalance() {
        return currentBalance;
    }

    public void setCurrentBalance(BigDecimal currentBalance) {
        this.currentBalance = currentBalance;
    }

    public ReentrantLock getLock() {
        return lock;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    @Override
    public String toString() {
        return "Account Details  \n Account ID = '" + accountNumber + "', \n User ID = '" + userID + "', \n balance = " + currentBalance + ", \n Status = " + status;
    }

}
