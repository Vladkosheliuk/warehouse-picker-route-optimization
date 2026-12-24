package com.warehouse.picker.service;

import com.warehouse.picker.entity.Role;
import com.warehouse.picker.config.JwtConfig;
import com.warehouse.picker.dto.LoginRequest;
import com.warehouse.picker.security.TokenRevocationService;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class AuthenticationService {

    private final AuthenticationManager authenticationManager;
    private final JwtEncoder encoder;
    private final JwtDecoder decoder;
    private final TokenRevocationService revocations;

    public AuthenticationService(AuthenticationManager authenticationManager, JwtEncoder encoder,
                                 JwtDecoder decoder, TokenRevocationService revocations) {
        this.authenticationManager = authenticationManager;
        this.encoder = encoder;
        this.decoder = decoder;
        this.revocations = revocations;
    }

    public Jwt login(LoginRequest request, String previousToken) {
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BadCredentialsException("Invalid credentials");
        }
        Authentication authentication = authenticationManager.authenticate(
                UsernamePasswordAuthenticationToken.unauthenticated(
                        request.username().trim(), request.password()));
        String role = roleOf(authentication);
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(JwtConfig.ISSUER)
                .audience(List.of(JwtConfig.AUDIENCE))
                .subject(authentication.getName())
                .id(UUID.randomUUID().toString())
                .issuedAt(now)
                .expiresAt(now.plus(JwtConfig.TOKEN_LIFETIME))
                .claim("role", role)
                .build();
        Jwt token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(SignatureAlgorithm.RS256).build(), claims));
        // Switching accounts also revokes the previous browser token when still valid.
        if (previousToken != null) {
            try {
                revocations.revoke(decoder.decode(previousToken));
            } catch (JwtException ignored) {
                // Expired, revoked or otherwise invalid tokens need no further action.
            }
        }
        return token;
    }

    public void logout(Jwt token) {
        revocations.revoke(token);
    }

    public static String roleOf(Authentication authentication) {
        if (authentication.getAuthorities().stream().anyMatch(a -> Role.MANAGER.authority().equals(a.getAuthority()))) {
            return Role.MANAGER.name();
        }
        if (authentication.getAuthorities().stream().anyMatch(a -> Role.PICKER.authority().equals(a.getAuthority()))) {
            return Role.PICKER.name();
        }
        throw new BadCredentialsException("Unsupported user role");
    }
}
