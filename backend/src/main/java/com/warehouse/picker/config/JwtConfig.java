package com.warehouse.picker.config;

import com.warehouse.picker.entity.Role;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.warehouse.picker.security.TokenRevocationService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Duration;
import java.util.Map;
import java.util.Set;

@Configuration
public class JwtConfig {

    public static final String ISSUER = "https://pickerroute.example";
    public static final String AUDIENCE = "pickerroute-api";
    public static final Duration TOKEN_LIFETIME = Duration.ofHours(1);
    private static final Set<String> ROLES = Set.of(Role.MANAGER.name(), Role.PICKER.name());

    @Bean
    KeyPair jwtKeyPair() throws NoSuchAlgorithmException {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        return generator.generateKeyPair();
    }

    @Bean
    JwtEncoder jwtEncoder(KeyPair jwtKeyPair) {
        RSAKey key = new RSAKey.Builder((RSAPublicKey) jwtKeyPair.getPublic())
                .privateKey((RSAPrivateKey) jwtKeyPair.getPrivate())
                .build();
        return new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(key)));
    }

    @Bean
    JwtDecoder jwtDecoder(KeyPair jwtKeyPair, TokenRevocationService revocations) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder
                .withPublicKey((RSAPublicKey) jwtKeyPair.getPublic())
                .signatureAlgorithm(SignatureAlgorithm.RS256)
                .build();

        MappedJwtClaimSetConverter claimConverter =
                MappedJwtClaimSetConverter.withDefaults(Map.of());

        decoder.setClaimSetConverter(rawClaims -> {
            // Validate required timestamps before Spring applies defaults.
            if (rawClaims.get(JwtClaimNames.IAT) == null
                    || rawClaims.get(JwtClaimNames.EXP) == null) {
                throw new BadJwtException("Missing required JWT timestamp");
            }
            return claimConverter.convert(rawClaims);
        });

        OAuth2TokenValidator<Jwt> claims = token -> {
            if (token.getSubject() == null || token.getSubject().isBlank()
                    || token.getId() == null || token.getId().isBlank()
                    || token.getExpiresAt() == null || token.getIssuedAt() == null
                    || !token.getExpiresAt().isAfter(token.getIssuedAt())
                    || token.getAudience() == null || !token.getAudience().contains(AUDIENCE)
                    || token.getClaimAsString("role") == null
                    || !ROLES.contains(token.getClaimAsString("role"))
                    || revocations.isRevoked(token.getId())) {
                return OAuth2TokenValidatorResult.failure(
                        new OAuth2Error("invalid_token", "Invalid or revoked access token", null));
            }
            return OAuth2TokenValidatorResult.success();
        };
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(Duration.ZERO),
                new JwtIssuerValidator(ISSUER),
                claims));
        return decoder;
    }
}
