package com.warehouse.picker.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

public final class JwtAccountFilter extends OncePerRequestFilter {

    private final UserDetailsService users;

    public JwtAccountFilter(UserDetailsService users) {
        this.users = users;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication instanceof JwtAuthenticationToken jwt)) {
            chain.doFilter(request, response);
            return;
        }

        String expected = request.getHeader("X-Session-User");
        if (expected != null && !matchesUser(expected, jwt.getName())) {
            reject(response);
            return;
        }
        try {
            var user = users.loadUserByUsername(jwt.getName());
            String role = "ROLE_" + jwt.getToken().getClaimAsString("role");
            if (!user.isEnabled() || !user.isAccountNonLocked() || !user.isAccountNonExpired()
                    || !user.isCredentialsNonExpired()
                    || user.getAuthorities().stream().noneMatch(a -> role.equals(a.getAuthority()))) {
                reject(response);
                return;
            }
        } catch (UsernameNotFoundException ex) {
            reject(response);
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean matchesUser(String encoded, String username) {
        try {
            return URLDecoder.decode(encoded, StandardCharsets.UTF_8).equals(username);
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private static void reject(HttpServletResponse response) {
        SecurityContextHolder.clearContext();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
    }
}
