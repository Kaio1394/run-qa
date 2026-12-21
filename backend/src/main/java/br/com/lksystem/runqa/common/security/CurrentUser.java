package br.com.lksystem.runqa.common.security;

import br.com.lksystem.runqa.features.user.entity.UserEntity;
import br.com.lksystem.runqa.features.user.enums.Role;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.UUID;

public final class CurrentUser {
    private CurrentUser() {
    }

    public static UserEntity get() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UserEntity user)) {
            throw new AccessDeniedException("Unauthenticated");
        }
        return user;
    }

    public static UUID id() {
        return get().getId();
    }

    public static boolean isAdmin() {
        return get().getRole() == Role.ADMIN;
    }
}
