package com.warehouse.picker;

import com.jayway.jsonpath.JsonPath;
import com.warehouse.picker.config.JwtConfig;
import com.warehouse.picker.security.JwtCookieResolver;
import jakarta.persistence.EntityManager;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
        "spring.flyway.user=test_user",
        "spring.flyway.password=test_password"
})
@AutoConfigureMockMvc
@Transactional
class JwtAuthenticationIntegrationTest {

    private static final String USERNAME = "jwt-test-picker";
    private static final String PASSWORD = "JwtTestPassword123!";
    private static final String ME = "/api/auth/me";
    private static final String LOGIN = "/api/auth/login";
    private static final String LOGOUT = "/api/auth/logout";
    private static final String CSRF = "/api/auth/csrf";
    private static final String TOKEN_COOKIE = JwtCookieResolver.COOKIE_NAME;

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PasswordEncoder passwords;
    @Autowired private EntityManager entityManager;
    @Autowired private JwtEncoder jwtEncoder;

    @BeforeEach
    void createUsers() {
        addUser(USERNAME, "PICKER");
        addUser("jwt-test-manager", "MANAGER");
    }

    private void addUser(String username, String role) {
        jdbc.update("""
                INSERT INTO public.users
                    (username, password_hash, full_name, role, is_active)
                VALUES (?, ?, ?, ?, true)
                """, username, passwords.encode(PASSWORD), "JWT Integration Test", role);
    }

    @Test
    void restoresAuthenticationWithoutPasswordOrHttpSession() throws Exception {
        Cookie token = login(USERNAME, false);
        assertTrue(token.isHttpOnly());
        assertFalse(token.getSecure());
        assertEquals("/api", token.getPath());
        assertEquals(3600, token.getMaxAge());
        assertEquals(3, token.getValue().split("\\.").length);
        var result = mvc.perform(get(ME).cookie(token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(USERNAME))
                .andExpect(jsonPath("$.role").value("PICKER")).andReturn();
        assertNull(result.getRequest().getSession(false));
        mvc.perform(get(ME)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/warehouses").cookie(token)).andExpect(status().isForbidden());
    }

    @Test
    void managerHasCorrectRoleAndHttpsCookieIsSecure() throws Exception {
        Cookie token = login("jwt-test-manager", true);
        assertTrue(token.getSecure());
        mvc.perform(get("/api/warehouses").secure(true).cookie(token))
                .andExpect(status().isOk());
        mvc.perform(get(ME).secure(true).cookie(token))
                .andExpect(jsonPath("$.role").value("MANAGER"));
    }

    @Test
    void insecureNonLocalRequestsAreRejected() throws Exception {
        mvc.perform(get(CSRF).with(request -> {
            request.setServerName("example.org");
            request.setRemoteAddr("203.0.113.8");
            return request;
        })).andExpect(status().isForbidden());
        mvc.perform(get(ME).with(httpBasic(USERNAME, PASSWORD)).with(request -> {
            request.setServerName("example.org");
            request.setRemoteAddr("203.0.113.8");
            return request;
        })).andExpect(status().isForbidden());
    }

    @Test
    void loginRequiresCsrfAndRejectsBadCredentials() throws Exception {
        mvc.perform(post(LOGIN).contentType(MediaType.APPLICATION_JSON).content(body(USERNAME, PASSWORD)))
                .andExpect(status().isForbidden());
        Csrf csrf = csrf(false);
        mvc.perform(withCsrf(post(LOGIN), csrf).contentType(MediaType.APPLICATION_JSON)
                        .content(body(USERNAME, "wrong-password")))
                .andExpect(status().isUnauthorized());
        mvc.perform(withCsrf(post(LOGIN), csrf).contentType(MediaType.APPLICATION_JSON)
                        .content(body("unknown-account", PASSWORD)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void jwtCookieMutationsRequireRealCsrfToken() throws Exception {
        Cookie token = login(USERNAME, false);
        String route = "/api/routes/calculate/999999999";
        mvc.perform(post(route).cookie(token))
                .andExpect(status().isForbidden()).andExpect(header().string("X-CSRF-Error", "true"));
        Csrf csrf = csrf(false);
        mvc.perform(post(route).cookie(token, csrf.cookie()).header(csrf.headerName(), "invalid"))
                .andExpect(status().isForbidden());
        mvc.perform(withCsrf(post(route), csrf).cookie(token))
                .andExpect(status().isNotFound());
    }

    @Test
    void logoutRevokesTokenEvenWhenOldCookieIsReplayed() throws Exception {
        Cookie token = login(USERNAME, false);
        mvc.perform(post(LOGOUT).cookie(token)).andExpect(status().isForbidden());
        Csrf csrf = csrf(false);
        var result = mvc.perform(withCsrf(post(LOGOUT), csrf).cookie(token))
                .andExpect(status().isNoContent()).andReturn();
        Cookie cleared = result.getResponse().getCookie(TOKEN_COOKIE);
        assertNotNull(cleared);
        assertEquals(0, cleared.getMaxAge());
        mvc.perform(get(ME).cookie(token)).andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsExpiredTamperedAndIncorrectClaims() throws Exception {
        Cookie token = login(USERNAME, false);
        String[] parts = token.getValue().split("\\.");
        String altered = parts[0] + "." + parts[1] + "."
                + (parts[2].startsWith("A") ? "B" : "A") + parts[2].substring(1);
        mvc.perform(get(ME).cookie(new Cookie(TOKEN_COOKIE, altered)))
                .andExpect(status().isUnauthorized());
        Instant now = Instant.now();
        rejectSigned(JwtConfig.ISSUER, JwtConfig.AUDIENCE, "PICKER", now.minusSeconds(120), now.minusSeconds(60));
        rejectSigned("https://other.example", JwtConfig.AUDIENCE, "PICKER", now, now.plusSeconds(60));
        rejectSigned(JwtConfig.ISSUER, "other-api", "PICKER", now, now.plusSeconds(60));
        rejectSigned(JwtConfig.ISSUER, JwtConfig.AUDIENCE, "ADMIN", now, now.plusSeconds(60));
        rejectSigned(JwtConfig.ISSUER, JwtConfig.AUDIENCE, "MANAGER", now, now.plusSeconds(60));
    }

    @Test
    void staleTabAndDisabledAccountCannotUseToken() throws Exception {
        Cookie token = login(USERNAME, false);
        mvc.perform(get(ME).cookie(token).header("X-Session-User", "another-user"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get(ME).cookie(token).header("X-Session-User", "%GG"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get(ME).cookie(token).header("X-Session-User", USERNAME))
                .andExpect(status().isOk());
        jdbc.update("UPDATE public.users SET is_active = false WHERE username = ?", USERNAME);
        entityManager.clear();
        mvc.perform(get(ME).cookie(token)).andExpect(status().isUnauthorized());
    }

    @Test
    void oldBasicApiRemainsCompatibleWithoutBypassingJwtCookie() throws Exception {
        mvc.perform(get(ME).with(httpBasic(USERNAME, PASSWORD))).andExpect(status().isOk());
        mvc.perform(post("/api/routes/calculate/999999999").with(httpBasic(USERNAME, PASSWORD)))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/routes/calculate/999999999").with(httpBasic(USERNAME, PASSWORD))
                        .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isUnauthorized());
        Cookie token = login(USERNAME, false);
        mvc.perform(post("/api/routes/calculate/999999999").cookie(token)
                        .with(httpBasic(USERNAME, PASSWORD)))
                .andExpect(status().isForbidden());
    }

    @Test
    void newLoginRevokesPreviousBrowserToken() throws Exception {
        Cookie oldToken = login(USERNAME, false);
        Csrf csrf = csrf(false);
        mvc.perform(withCsrf(post(LOGIN), csrf).cookie(oldToken)
                        .contentType(MediaType.APPLICATION_JSON).content(body("jwt-test-manager", PASSWORD)))
                .andExpect(status().isNoContent());
        mvc.perform(get(ME).cookie(oldToken)).andExpect(status().isUnauthorized());
    }

    private void rejectSigned(String issuer, String audience, String role, Instant issued, Instant expires)
            throws Exception {
        String value = jwtEncoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(),
                        JwtClaimsSet.builder().issuer(issuer).audience(List.of(audience)).subject(USERNAME)
                                .id(UUID.randomUUID().toString()).issuedAt(issued).expiresAt(expires).claim("role", role).build()))
                .getTokenValue();
        mvc.perform(get(ME).cookie(new Cookie(TOKEN_COOKIE, value))).andExpect(status().isUnauthorized());
    }

    private Cookie login(String username, boolean secure) throws Exception {
        Csrf csrf = csrf(secure);
        var result = mvc.perform(withCsrf(post(LOGIN).secure(secure), csrf)
                        .contentType(MediaType.APPLICATION_JSON).content(body(username, PASSWORD)))
                .andExpect(status().isNoContent()).andReturn();
        assertNull(result.getRequest().getSession(false));
        Cookie token = result.getResponse().getCookie(TOKEN_COOKIE);
        assertNotNull(token);
        assertTrue(result.getResponse().getHeaders("Set-Cookie").stream()
                .anyMatch(value -> value.startsWith(TOKEN_COOKIE + "=") && value.contains("SameSite=Strict")));
        return token;
    }

    private Csrf csrf(boolean secure) throws Exception {
        MvcResult result = mvc.perform(get(CSRF).secure(secure)).andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isString()).andReturn();
        Cookie cookie = result.getResponse().getCookie("XSRF-TOKEN");
        assertNotNull(cookie);
        assertTrue(cookie.isHttpOnly());
        assertEquals(secure, cookie.getSecure());
        String json = result.getResponse().getContentAsString();
        return new Csrf(cookie, JsonPath.read(json, "$.headerName"), JsonPath.read(json, "$.token"));
    }

    private static MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request, Csrf csrf) {
        return request.cookie(csrf.cookie()).header(csrf.headerName(), csrf.token());
    }

    private static String body(String username, String password) {
        // Test literals only. Real requests are serialized with JSON.stringify.
        return "{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}";
    }

    private record Csrf(Cookie cookie, String headerName, String token) {}
}
