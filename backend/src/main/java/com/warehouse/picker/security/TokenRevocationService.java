package com.warehouse.picker.security;

import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Service
public class TokenRevocationService {

    private final ConcurrentMap<String, Instant> revoked = new ConcurrentHashMap<>();

    public void revoke(Jwt token) {
        Instant now = Instant.now();
        revoked.entrySet().removeIf(entry -> !entry.getValue().isAfter(now));
        if (token.getExpiresAt() != null && token.getExpiresAt().isAfter(now)) {
            revoked.put(token.getId(), token.getExpiresAt());
        }
    }

    public boolean isRevoked(String id) {
        Instant expires = revoked.get(id);
        return expires != null && expires.isAfter(Instant.now());
    }
}
