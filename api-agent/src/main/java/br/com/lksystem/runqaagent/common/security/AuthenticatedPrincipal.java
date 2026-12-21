package br.com.lksystem.runqaagent.common.security;

import java.util.UUID;

public record AuthenticatedPrincipal(
        UUID userId,
        String username,
        String role
) {
}
