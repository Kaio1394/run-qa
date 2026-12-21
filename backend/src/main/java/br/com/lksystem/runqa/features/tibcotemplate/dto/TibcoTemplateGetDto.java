package br.com.lksystem.runqa.features.tibcotemplate.dto;

import br.com.lksystem.runqa.features.tibcotemplate.entity.TibcoTemplateEntity;

import java.time.LocalDateTime;
import java.util.UUID;

public record TibcoTemplateGetDto(
        UUID id,
        String name,
        String description,
        String configJson,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static TibcoTemplateGetDto fromEntity(TibcoTemplateEntity e) {
        return new TibcoTemplateGetDto(
                e.getId(),
                e.getName(),
                e.getDescription(),
                e.getConfigJson(),
                e.getCreatedBy(),
                e.getCreatedAt(),
                e.getUpdatedAt()
        );
    }
}
