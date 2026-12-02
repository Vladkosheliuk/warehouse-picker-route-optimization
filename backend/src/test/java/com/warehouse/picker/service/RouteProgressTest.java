package com.warehouse.picker.service;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RouteProgressTest {

    private final List<RouteProgress.Pick> picks = List.of(
            new RouteProgress.Pick(1L, 2),
            new RouteProgress.Pick(2L, 1),
            new RouteProgress.Pick(1L, 3)
    );

    private List<RouteProgress.Item> items(int first, int second) {
        return List.of(new RouteProgress.Item(1L, 5, first),
                new RouteProgress.Item(2L, 1, second));
    }

    @Test
    void restoresEveryPrefixIncludingSplitProduct() {
        assertEquals(0, RouteProgress.nextStop(items(0, 0), picks));
        assertEquals(1, RouteProgress.nextStop(items(2, 0), picks));
        assertEquals(2, RouteProgress.nextStop(items(2, 1), picks));
        assertEquals(3, RouteProgress.nextStop(items(5, 1), picks));
    }

    @Test
    void rejectsPartialOrOutOfOrderCollection() {
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(1, 0), picks));
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(0, 1), picks));
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(5, 0), picks));
    }

    @Test
    void supportsPreviouslyCollectedProductsOnLegacyOrder() {
        List<RouteProgress.Pick> remaining = List.of(new RouteProgress.Pick(1L, 3));
        assertEquals(0, RouteProgress.nextStop(items(2, 1), remaining));
        assertEquals(1, RouteProgress.nextStop(items(5, 1), remaining));
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(1, 1), remaining));
    }

    @Test
    void rejectsUnknownProductsAndInvalidQuantities() {
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(0, 0),
                List.of(new RouteProgress.Pick(99L, 1))));
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(0, 0),
                List.of(new RouteProgress.Pick(1L, 6))));
        assertThrows(IllegalStateException.class, () -> RouteProgress.nextStop(items(6, 1), picks));
    }
}
