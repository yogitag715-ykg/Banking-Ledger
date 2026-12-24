package com.bankingledger.ledger;

import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@CrossOrigin(origins = "*")
public class AdminOperationsController {

    private final AccountService accountService;

    public AdminOperationsController(AccountService accountService) {
        this.accountService = accountService;
    }

    public record AccountOperationRequest(Long accountNumber, BigDecimal amount) {}

    public record TransferOperationRequest(Long fromAccount, Long toAccount, BigDecimal amount) {}

    @PostMapping("/admin/operations/deposit")
    public Map<String, Object> deposit(@RequestBody AccountOperationRequest request) {
        validateAccountOperation(request.accountNumber(), request.amount());
        String status = accountService.depositWithApproval(
                request.accountNumber(), request.amount());
        return cashResponse("DEPOSIT", "Deposit", status, request);
    }

    @PostMapping("/admin/operations/withdrawal")
    public Map<String, Object> withdrawal(@RequestBody AccountOperationRequest request) {
        validateAccountOperation(request.accountNumber(), request.amount());
        String status = accountService.withdrawWithApproval(
                request.accountNumber(), request.amount());
        return cashResponse("WITHDRAWAL", "Withdrawal", status, request);
    }

    private Map<String, Object> cashResponse(String operation, String label,
                                             String status, AccountOperationRequest request) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("operation", operation);
        response.put("status", status);
        response.put("accountNumber", request.accountNumber());
        response.put("amount", request.amount());

        if ("Success".equals(status)) {
            response.put("balanceAfter", accountService.getBalance(request.accountNumber()));
            response.put("message", label + " completed and recorded in the ledger.");
        } else {
            response.put("message", label + " is above the approval limit and is waiting for admin approval. No balance has changed yet.");
        }
        return response;
    }

    @PostMapping("/admin/operations/transfer")
    public Map<String, Object> transfer(
            @RequestBody TransferOperationRequest request) {

        if (request.fromAccount() == null || request.toAccount() == null) {
            throw new IllegalArgumentException(
                    "Select both sender and receiver accounts");
        }

        if (request.amount() == null || request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException(
                    "Amount must be positive");
        }

        String status = accountService.transfer(
                request.fromAccount(),
                request.toAccount(),
                request.amount());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("operation", "TRANSFER");
        response.put("status", status);
        response.put("fromAccount", request.fromAccount());
        response.put("toAccount", request.toAccount());
        response.put("amount", request.amount());

        if ("Success".equals(status)) {
            response.put("senderBalanceAfter",
                    accountService.getBalance(request.fromAccount()));
            response.put("receiverBalanceAfter",
                    accountService.getBalance(request.toAccount()));
            response.put("message",
                    "Transfer completed and recorded in the ledger.");
        } else {
            response.put("message",
                    "Transfer is pending admin approval. No balance has moved yet.");
        }

        return response;
    }

    private void validateAccountOperation(
            Long accountNumber, BigDecimal amount) {

        if (accountNumber == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException(
                    "Amount must be positive");
        }
    }
}
