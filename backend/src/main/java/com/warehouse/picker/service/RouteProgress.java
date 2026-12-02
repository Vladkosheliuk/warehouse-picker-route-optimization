package com.warehouse.picker.service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

final class RouteProgress {

    private RouteProgress() {
    }

    record Item(long productId, int required, int collected) {
    }

    record Pick(long productId, int quantity) {
    }

    static int nextStop(List<Item> items, List<Pick> picks) {
        Map<Long, Item> byProduct = new HashMap<>();
        Map<Long, Long> planned = new HashMap<>();
        for (Item item : items) {
            if (item.required() <= 0 || item.collected() < 0
                    || item.collected() > item.required()
                    || byProduct.putIfAbsent(item.productId(), item) != null) {
                throw invalid();
            }
        }
        for (Pick pick : picks) {
            if (pick.quantity() <= 0 || !byProduct.containsKey(pick.productId())) {
                throw invalid();
            }
            planned.merge(pick.productId(), (long) pick.quantity(), Long::sum);
        }
        Map<Long, Long> confirmed = new HashMap<>();
        for (Item item : items) {
            long baseline = item.required() - planned.getOrDefault(item.productId(), 0L);
            if (baseline < 0 || item.collected() < baseline) {
                throw invalid();
            }
            confirmed.put(item.productId(), item.collected() - baseline);
        }
        int next = 0;
        for (Pick pick : picks) {
            long quantity = confirmed.get(pick.productId());
            if (quantity < pick.quantity()) {
                break;
            }
            confirmed.put(pick.productId(), quantity - pick.quantity());
            next++;
        }
        if (confirmed.values().stream().anyMatch(quantity -> quantity != 0)) {
            throw invalid();
        }
        return next;
    }

    private static IllegalStateException invalid() {
        return new IllegalStateException(
                "Collected quantities do not match the saved route. Contact a manager."
        );
    }
}
