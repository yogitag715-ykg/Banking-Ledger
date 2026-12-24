package com.bankingledger.ledger;

import jakarta.persistence.*;

@Entity
@Table(name = "users")      //"users" is a risky table name in some databases
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long userID;

    private String name;

    @Column(unique = true)
    private String email;

    private String mobile;
    private String role;
    private String credentialHash;

    protected User() {}

    public User(String name, String email, String mobile, String role, String credentialHash) {
        this.name = name;
        this.email = email;
        this.mobile = mobile;
        this.role = role;
        this.credentialHash = credentialHash;
    }

    public Long getUserID() { return userID;}
    public String getName() { return name; }
    public String getEmail() { return email; }
    public String getMobile() { return mobile; }
    public String getRole() { return role; }
    public String getCredentialHash() {return credentialHash; }
}