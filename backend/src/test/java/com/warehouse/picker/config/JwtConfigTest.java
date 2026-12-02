package com.warehouse.picker.config;

import com.warehouse.picker.security.TokenRevocationService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;

import java.security.KeyPair;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;

class JwtConfigTest {

    private static JwtConfig config;
    private static KeyPair keys;
    private static JwtEncoder encoder;

    @BeforeAll
    static void createKeys() throws Exception {
        config = new JwtConfig();
        keys = config.jwtKeyPair();
        encoder = config.jwtEncoder(keys);
    }

    @Test
    void signsAndValidatesExpectedClaims() {
        JwtDecoder decoder = config.jwtDecoder(keys, new TokenRevocationService());
        Jwt token = issue(builder -> {});
        Jwt decoded = decoder.decode(token.getTokenValue());
        assertEquals("picker", decoded.getSubject());
        assertEquals("PICKER", decoded.getClaimAsString("role"));
        assertEquals(List.of(JwtConfig.AUDIENCE), decoded.getAudience());
    }

    @Test
    void requiresSubjectIdentifierExpiryIssuedAtAudienceAndRole() {
        JwtDecoder decoder = config.jwtDecoder(keys, new TokenRevocationService());
        for (String claim : List.of("sub", "jti", "exp", "iat", "aud", "role")) {
            Jwt token = issue(builder -> builder.claims(claims -> claims.remove(claim)));
            assertThrows(JwtException.class, () -> decoder.decode(token.getTokenValue()), claim);
        }
        Jwt blankSubject = issue(builder -> builder.subject(" "));
        assertThrows(JwtException.class, () -> decoder.decode(blankSubject.getTokenValue()));
        Jwt blankId = issue(builder -> builder.id(" "));
        assertThrows(JwtException.class, () -> decoder.decode(blankId.getTokenValue()));
    }

    @Test
    void rejectsFutureNotBeforeAndInvalidSignatureAfterRestart() throws Exception {
        JwtDecoder decoder = config.jwtDecoder(keys, new TokenRevocationService());
        Jwt future = issue(builder -> builder.notBefore(Instant.now().plusSeconds(120)));
        assertThrows(JwtException.class, () -> decoder.decode(future.getTokenValue()));
        JwtDecoder restarted = config.jwtDecoder(config.jwtKeyPair(), new TokenRevocationService());
        Jwt old = issue(builder -> {});
        assertThrows(JwtException.class, () -> restarted.decode(old.getTokenValue()));
    }

    @Test
    void revocationRejectsReplayButDoesNotRevokeOtherTokens() {
        TokenRevocationService revocations = new TokenRevocationService();
        JwtDecoder decoder = config.jwtDecoder(keys, revocations);
        Jwt first = issue(builder -> {});
        Jwt second = issue(builder -> {});
        revocations.revoke(first);
        assertTrue(revocations.isRevoked(first.getId()));
        assertThrows(JwtException.class, () -> decoder.decode(first.getTokenValue()));
        assertEquals(second.getId(), decoder.decode(second.getTokenValue()).getId());
    }

    private Jwt issue(Consumer<JwtClaimsSet.Builder> customize) {
        Instant now = Instant.now();
        JwtClaimsSet.Builder builder = JwtClaimsSet.builder()
                .issuer(JwtConfig.ISSUER).audience(List.of(JwtConfig.AUDIENCE))
                .subject("picker").id(UUID.randomUUID().toString())
                .issuedAt(now).expiresAt(now.plusSeconds(600)).claim("role", "PICKER");
        customize.accept(builder);
        return encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(SignatureAlgorithm.RS256).build(), builder.build()));
    }
}
