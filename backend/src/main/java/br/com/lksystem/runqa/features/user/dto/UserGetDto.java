package br.com.lksystem.runqa.features.user.dto;

import br.com.lksystem.runqa.features.user.entity.UserEntity;
import br.com.lksystem.runqa.features.user.enums.Role;

import java.time.LocalDateTime;
import java.util.UUID;

public record UserGetDto(
        UUID id,
        String username,
        String fullName,
        Role role,
        Boolean active,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static UserGetDto fromEntity(UserEntity entity) {
        return new UserGetDto(
                entity.getId(),
                entity.getUsername(),
                entity.getFullName(),
                entity.getRole(),
                entity.getActive(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
