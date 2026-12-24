package com.bankingledger.ledger;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface TransactionRepository extends JpaRepository<Transaction, Long> {
    List<Transaction> findBySenderAccOrReceiverAccOrderByTimestampDesc(Long senderAcc, Long receiverAcc);
}