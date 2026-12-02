package com.warehouse.picker.controller;

import com.warehouse.picker.config.JwtConfig;
import com.warehouse.picker.dto.LoginRequest;
import com.warehouse.picker.security.JwtCookieResolver;
import com.warehouse.picker.service.AuthenticationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import io.swagger.v3.oas.annotations.Parameter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Authentication", description = "Authentication and current user information.")
public class AuthController {

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final AuthenticationService authentication;
    private final CookieCsrfTokenRepository csrfTokens;

    public AuthController(AuthenticationService authentication, CookieCsrfTokenRepository csrfTokens) {
        this.authentication = authentication;
        this.csrfTokens = csrfTokens;
    }

    @GetMapping("/csrf")
    @SecurityRequirements
    @Operation(
            summary = "Get a CSRF token for browser requests",
            description = """
                    Returns a CSRF token and its header name.

                    The browser must retain the corresponding CSRF cookie
                    and include the returned token in subsequent requests
                    that modify application data.

                    Authentication is not required.
                    No query parameters are needed.
                    """
    )
    @ApiResponse(
            responseCode = "200",
            description = "CSRF token retrieved"
    )
    public ResponseEntity<CsrfResponse> getCsrf(
            @Parameter(hidden = true) CsrfToken token
    ) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(new CsrfResponse(
                        token.getHeaderName(),
                        token.getToken()
                ));
    }

    @PostMapping("/login")
    @SecurityRequirements
    @Operation(summary = "Sign in and issue an HttpOnly JWT cookie",
            description = "Requires the CSRF cookie and header from GET /api/auth/csrf.")
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Authenticated; JWT cookie issued", content = @Content),
            @ApiResponse(responseCode = "400", description = "Invalid login request"),
            @ApiResponse(responseCode = "401", description = "Invalid credentials", content = @Content),
            @ApiResponse(responseCode = "403", description = "Missing or invalid CSRF token", content = @Content)
    })
    public ResponseEntity<Void> login(@Valid @RequestBody LoginRequest credentials,
                                      HttpServletRequest request, HttpServletResponse response) {
        try {
            var token = authentication.login(credentials, JwtCookieResolver.readCookie(request));
            csrfTokens.saveToken(null, request, response);
            log.atInfo().addKeyValue("event", "authentication_succeeded").log("Browser login succeeded");
            return cookieResponse(token.getTokenValue(), JwtConfig.TOKEN_LIFETIME, request);
        } catch (AuthenticationException ex) {
            log.atWarn().addKeyValue("event", "authentication_failed").log("Browser login rejected");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
    }

    @GetMapping("/me")
    @Operation(summary = "Get current authenticated user",
            description = "Returns username and role from a valid JWT cookie or HTTP Basic authentication.")
    public CurrentUser getCurrentUser(Authentication user) {
        try {
            return new CurrentUser(user.getName(), AuthenticationService.roleOf(user));
        } catch (AuthenticationException ex) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Unsupported user role");
        }
    }

    @PostMapping("/logout")
    @Operation(summary = "Revoke the browser access token and clear its cookie")
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Token revoked and cookie removed", content = @Content),
            @ApiResponse(responseCode = "401", description = "Authentication required", content = @Content),
            @ApiResponse(responseCode = "403", description = "Missing or invalid CSRF token", content = @Content)
    })
    public ResponseEntity<Void> logout(JwtAuthenticationToken user, HttpServletRequest request,
                                       HttpServletResponse response) {
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        authentication.logout(user.getToken());
        log.atInfo().addKeyValue("event", "authentication_logout").log("Browser token revoked");
        csrfTokens.saveToken(null, request, response);
        return cookieResponse("", Duration.ZERO, request);
    }

    private static ResponseEntity<Void> cookieResponse(String value, Duration age, HttpServletRequest request) {
        ResponseCookie cookie = ResponseCookie.from(JwtCookieResolver.COOKIE_NAME, value)
                .httpOnly(true)
                .secure(request.isSecure())
                .sameSite("Strict")
                .path("/api")
                .maxAge(age)
                .build();
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .build();
    }

    public record CurrentUser(String username, String role) {
    }

    public record CsrfResponse(String headerName, String token) {
    }
}
