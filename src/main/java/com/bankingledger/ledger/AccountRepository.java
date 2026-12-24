package com.bankingledger.ledger;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface AccountRepository extends JpaRepository<Account, Long> {
    List<Account> findByUserIDGreaterThan(Long userID);
    long countByUserIDGreaterThan(Long userID);
    List<Account> findByUserID(Long userID);
    List<Account> findByUserIDIn(List<Long> userIDs);
}