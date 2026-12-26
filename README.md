# Banking Ledger 

An admin back-office banking system that keeps balances correct when many transactions hit the same account at once.

## The Problem
If two transactions update one account at the same time, both can read the same old balance. One update overwrites the other, and money is lost.

## The Solution
- Each account has its own `ReentrantLock`, so only one thread can change its balance at a time. Different accounts can still be processed in parallel.
- Transfers lock the lower account number first to avoid deadlocks.

## Proof
The **System Verification** page runs a stress test and reports lost updates and throughput.
- Lock OFF: updates get lost.
- Lock ON: the final balance equals the expected balance.

## Tech Stack 
Java, Spring Boot, Spring Data JPA, MySQL, HTML, CSS, JavaScript

## How to Run
1. Create a MySQL database named `banking_ledger`.
2. Set environment variables `DB_PASSWORD` (MySQL root password) and `ADMIN_PASSWORD`.
3. Run `LedgerApplication`.
4. Open `Frontend/login.html` and log in as `admin@ledger.com` with your `ADMIN_PASSWORD`.