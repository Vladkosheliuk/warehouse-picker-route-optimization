package com.warehouse.picker.config;

import com.warehouse.picker.entity.Role;
import com.warehouse.picker.security.BrowserTransportFilter;
import com.warehouse.picker.security.JwtAccountFilter;
import com.warehouse.picker.security.JwtCookieResolver;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationProvider;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.context.SecurityContextHolderFilter;

import java.util.List;

@Configuration
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(UserDetailsService users, PasswordEncoder encoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        return new ProviderManager(provider);
    }

    @Bean
    CookieCsrfTokenRepository csrfTokenRepository() {
        CookieCsrfTokenRepository repository = new CookieCsrfTokenRepository();
        repository.setCookieCustomizer(cookie -> cookie.httpOnly(true).sameSite("Strict").path("/api"));
        return repository;
    }


    @Bean
    @Order(1)
    SecurityFilterChain basicApiSecurity(HttpSecurity http, AuthenticationManager authenticationManager)
            throws Exception {
        http.securityMatcher(SecurityConfig::isExplicitBasicRequest)
                .authenticationManager(authenticationManager)
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                .logout(logout -> logout.disable())
                .httpBasic(basic -> {
                })
                .addFilterAfter(new BrowserTransportFilter(), SecurityContextHolderFilter.class);
        configurePermissions(http);
        return http.build();
    }

    @Bean
    @Order(2)
    SecurityFilterChain browserSecurity(HttpSecurity http, JwtDecoder decoder,
                                        CookieCsrfTokenRepository csrfTokens, UserDetailsService users)
            throws Exception {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(token -> List.of(
                new SimpleGrantedAuthority(Role.valueOf(token.getClaimAsString("role")).authority())));
        JwtAuthenticationProvider provider = new JwtAuthenticationProvider(decoder);
        provider.setJwtAuthenticationConverter(converter);
        BearerTokenAuthenticationConverter requestConverter = new BearerTokenAuthenticationConverter();
        requestConverter.setBearerTokenResolver(new JwtCookieResolver());
        BearerTokenAuthenticationFilter jwtFilter = new BearerTokenAuthenticationFilter(
                new ProviderManager(provider), requestConverter);
        jwtFilter.setAuthenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED));

        // The resource-server DSL normally exempts bearer requests from CSRF.
        // Here the browser sends credentials automatically in a cookie, so CSRF must remain enabled.
        http.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                .csrf(csrf -> csrf.csrfTokenRepository(csrfTokens))
                .logout(logout -> logout.disable())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED))
                        .accessDeniedHandler((request, response, cause) -> {
                            if (cause instanceof CsrfException) {
                                response.setHeader("X-CSRF-Error", "true");
                                boolean anonymous = JwtCookieResolver.readCookie(request) == null;
                                response.setStatus(anonymous && !JwtCookieResolver.LOGIN.equals(JwtCookieResolver.path(request))
                                        ? HttpStatus.UNAUTHORIZED.value() : HttpStatus.FORBIDDEN.value());
                            } else {
                                response.setStatus(HttpStatus.FORBIDDEN.value());
                            }
                        }))
                .addFilterAfter(new BrowserTransportFilter(), SecurityContextHolderFilter.class)
                .addFilterAfter(jwtFilter, CsrfFilter.class)
                .addFilterBefore(new JwtAccountFilter(users), AuthorizationFilter.class);
        configurePermissions(http);
        return http.build();
    }

    private static void configurePermissions(HttpSecurity http) throws Exception {
        http.authorizeHttpRequests(auth -> auth
                .requestMatchers("/", "/index.html", "/assets/**", "/favicon.svg",
                        "/actuator/health", "/swagger-ui.html", "/swagger-ui/**",
                        "/v3/api-docs", "/v3/api-docs/**", "/v3/api-docs.yaml",
                        JwtCookieResolver.LOGIN, JwtCookieResolver.CSRF).permitAll()
                .requestMatchers("/api/warehouses/**").hasAuthority(Role.MANAGER.authority())
                .requestMatchers("/api/routes/**").hasAnyAuthority(Role.MANAGER.authority(), Role.PICKER.authority())
                .requestMatchers("/api/users", "/api/users/**").hasAuthority(Role.MANAGER.authority())
                .requestMatchers("/api/tasks", "/api/tasks/**").hasAnyAuthority(Role.MANAGER.authority(), Role.PICKER.authority())
                .requestMatchers("/api/catalog/**").hasAuthority(Role.MANAGER.authority())
                .anyRequest().authenticated());
    }

    private static boolean isExplicitBasicRequest(HttpServletRequest request) {
        String path = JwtCookieResolver.path(request);
        if (JwtCookieResolver.LOGIN.equals(path) || JwtCookieResolver.LOGOUT.equals(path)
                || JwtCookieResolver.CSRF.equals(path)) {
            return false;
        }
        // Do not let a cached Basic header override an active browser JWT.
        if (JwtCookieResolver.readCookie(request) != null
                || request.getHeader("X-Session-User") != null) {
            return false;
        }
        String authorization = request.getHeader("Authorization");
        if (authorization == null || !authorization.regionMatches(true, 0, "Basic ", 0, 6)) {
            return false;
        }
        // Browser Basic credentials may be cached; only allow same-origin browser requests.
        String fetchSite = request.getHeader("Sec-Fetch-Site");
        if (fetchSite != null) {
            return "same-origin".equals(fetchSite);
        }
        if ("XMLHttpRequest".equals(request.getHeader("X-Requested-With"))) {
            return true;
        }
        String userAgent = request.getHeader("User-Agent");
        return request.getHeader("Origin") == null && request.getHeader("Referer") == null
                && (userAgent == null || !userAgent.startsWith("Mozilla/"));
    }
}
