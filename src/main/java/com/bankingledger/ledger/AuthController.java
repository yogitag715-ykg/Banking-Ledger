package com.bankingledger.ledger;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@CrossOrigin(origins = "*")
public class AuthController {

    private static final ConcurrentHashMap<String, Long> ADMIN_TOKENS = new ConcurrentHashMap<>();

    public static boolean isValidAdminToken(String token) {
        return token != null && ADMIN_TOKENS.containsKey(token);
    }

    private final UserRepository userRepository;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    public AuthController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @PostMapping("/auth/login")
    public UserView login(@RequestBody LoginRequest req) {
        // One generic message for every failure, so attackers can't tell which part was wrong.
        String fail = "Invalid email, password";
        if (req.email() == null || req.password() == null || req.role() == null) {
            throw new IllegalArgumentException(fail);
        }
        User user = userRepository.findByEmail(req.email().trim().toLowerCase())
                .orElseThrow(() -> new IllegalArgumentException(fail));
        if (!encoder.matches(req.password(), user.getCredentialHash())
                || !"ADMIN".equalsIgnoreCase(user.getRole())) {
            throw new IllegalArgumentException(fail);
        }
        String token = UUID.randomUUID().toString();
        ADMIN_TOKENS.put(token, user.getUserID());
        return toView(user, token);
    }

    @PostMapping("/auth/logout")
    public Map<String, String> logout(@RequestHeader(value = "Authorization", required = false) String header) {
        if (header != null && header.startsWith("Bearer ")) {
            ADMIN_TOKENS.remove(header.substring(7));
        }
        return Map.of("message", "Logged out");
    }

    private static UserView toView(User u, String token) {
        return new UserView(u.getUserID(), u.getName(), u.getEmail(), u.getRole(), token);
    }

    public record LoginRequest(String role, String email, String password) {}
    public record UserView(Long userID, String name, String email, String role, String token) {}
}
