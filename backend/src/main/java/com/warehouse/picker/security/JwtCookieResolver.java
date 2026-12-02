package com.warehouse.picker.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;

public final class JwtCookieResolver implements BearerTokenResolver {

    public static final String COOKIE_NAME = "PICKER_ACCESS";
    public static final String LOGIN = "/api/auth/login";
    public static final String CSRF = "/api/auth/csrf";
    public static final String LOGOUT = "/api/auth/logout";

    @Override
    public String resolve(HttpServletRequest request) {
        String path = path(request);
        if (!path.startsWith("/api/") || LOGIN.equals(path) || CSRF.equals(path)) {
            return null;
        }
        return readCookie(request);
    }

    public static String readCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if (COOKIE_NAME.equals(cookie.getName()) && !cookie.getValue().isBlank()) {
                    return cookie.getValue();
                }
            }
        }
        return null;
    }

    public static String path(HttpServletRequest request) {
        return request.getRequestURI().substring(request.getContextPath().length());
    }
}
