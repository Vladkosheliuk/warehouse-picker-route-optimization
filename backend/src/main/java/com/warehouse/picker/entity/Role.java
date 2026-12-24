package com.warehouse.picker.entity;

public enum Role {
    MANAGER,
    PICKER;

    public String authority() {
        return "ROLE_" + name();
    }
}
