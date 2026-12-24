package com.bankingledger.ledger;

import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

@Component
public class DataSeeder implements CommandLineRunner {

    private static final String DEMO_DOMAIN = "@demo.ledger";

    private static final String[] FIRST = {
            "Aarav", "Vivaan", "Aditya", "Arjun", "Rohan", "Kabir",
            "Ishaan", "Rahul", "Karan", "Siddharth", "Priya",
            "Ananya", "Diya", "Isha", "Kavya", "Meera", "Neha",
            "Riya", "Sneha", "Tanvi"
    };

    private static final String[] LAST = {
            "Sharma", "Patil", "Deshmukh", "Kulkarni", "Joshi",
            "Jadhav", "More", "Pawar", "Shinde", "Bhosale",
            "Iyer", "Nair", "Reddy", "Gupta", "Singh"
    };

    private final AccountRepository accountRepository;
    private final UserRepository userRepository;
    private final TransactionRepository transactionRepository;
    private final AccountService accountService;

    @Value("${admin.password}")
    private String adminPassword;

    public DataSeeder(
            AccountRepository accountRepository,
            UserRepository userRepository,
            TransactionRepository transactionRepository,
            AccountService accountService) {

        this.accountRepository = accountRepository;
        this.userRepository = userRepository;
        this.transactionRepository = transactionRepository;
        this.accountService = accountService;
    }

    @Override
    public void run(String... args) {
        seedUsers();
        seedDemoCustomers();
        // Disabled so demo transactions are not re-seeded on startup
        // seedDemoTransactions();
    }

    private void seedUsers() {
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

        if (userRepository.findByEmail("admin@ledger.com").isEmpty()) {
            userRepository.save(new User(
                    "Bank Admin", "admin@ledger.com", "9876543212",
                    "ADMIN", encoder.encode(adminPassword)));
        }

        if (userRepository.findByEmail("priya@ledger.com").isEmpty()) {
            userRepository.save(new User(
                    "Priya Patil", "priya@ledger.com", "9876543210",
                    "CUSTOMER", encoder.encode("Demo@123")));
        }

        if (userRepository.findByEmail("aarav@ledger.com").isEmpty()) {
            userRepository.save(new User(
                    "Aarav Sharma", "aarav@ledger.com", "9876543211",
                    "CUSTOMER", encoder.encode("Demo@123")));
        }
    }

    private void seedDemoCustomers() {

        if (userRepository.countByEmailEndingWith(DEMO_DOMAIN) >= 200) {
            return;
        }

        ThreadLocalRandom r = ThreadLocalRandom.current();

        String hash = new BCryptPasswordEncoder().encode("Demo@123");

        List<User> users = new ArrayList<>();

        for (int i = 1; i <= 300; i++) {

            String first = FIRST[r.nextInt(FIRST.length)];
            String last = LAST[r.nextInt(LAST.length)];

            String email = (
                    first + "." + last + i
            ).toLowerCase() + DEMO_DOMAIN;

            String mobile = String.valueOf(
                    r.nextLong(6_000_000_000L, 10_000_000_000L)
            );

            users.add(new User(
                    first + " " + last,
                    email,
                    mobile,
                    "CUSTOMER",
                    hash
            ));
        }

        List<User> saved = userRepository.saveAll(users);

        List<Account> accounts = new ArrayList<>();

        for (User u : saved) {

            String status = (r.nextInt(10) == 0)
                    ? "Closed"
                    : "Active";

            BigDecimal balance = "Closed".equals(status)
                    ? new BigDecimal("0.00")
                    : BigDecimal.valueOf(
                    r.nextInt(1000, 500001)
            ).setScale(2);

            accounts.add(new Account(
                    u.getUserID(),
                    balance,
                    status
            ));
        }

        accountRepository.saveAll(accounts);
    }
}