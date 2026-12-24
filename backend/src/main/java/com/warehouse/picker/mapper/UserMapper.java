package com.warehouse.picker.mapper;

import com.warehouse.picker.dto.UserResponse;
import com.warehouse.picker.entity.User;

public final class UserMapper {
    private UserMapper() {
    }

    public static UserResponse toResponse(User user) {
        return new UserResponse(
                user.getId(),
                user.getUsername(),
                user.getFullName(),
                user.getRole().name(),
                user.isActive()
        );
    }
}
