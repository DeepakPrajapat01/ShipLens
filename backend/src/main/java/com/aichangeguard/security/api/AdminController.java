package com.aichangeguard.security.api;

import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserProfileResponse;
import com.aichangeguard.security.store.UserStore;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Controller providing administrative operations restricted to users with ROLE_ADMIN.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final UserStore userStore;

    public AdminController(UserStore userStore) {
        this.userStore = userStore;
    }

    /**
     * Lists all registered user accounts. Restricted to ROLE_ADMIN.
     */
    @GetMapping(value = "/users", produces = "application/json")
    public ResponseEntity<List<UserProfileResponse>> listUsers() {
        List<UserProfileResponse> users = userStore.findAll().stream()
                .map(User::toProfile)
                .toList();
        return ResponseEntity.ok(users);
    }
}

