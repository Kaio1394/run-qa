package br.com.lksystem.runqa.features.workflow.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowCreateDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowDeleteDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowGetDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowUpdateDto;
import br.com.lksystem.runqa.features.workflow.entity.WorkflowEntity;
import br.com.lksystem.runqa.features.workflow.repository.WorkflowRepository;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class WorkflowServiceImpl implements WorkflowService {

    private final WorkflowRepository workflowRepository;
    private final MessageSource messageSource;

    public WorkflowServiceImpl(WorkflowRepository workflowRepository, MessageSource messageSource) {
        this.workflowRepository = workflowRepository;
        this.messageSource = messageSource;
    }

    @Override
    @Transactional
    public WorkflowGetDto add(WorkflowCreateDto dto) {
        String normalizedName = dto.name().trim();
        if (workflowRepository.existsByNameIgnoreCase(normalizedName)) {
            throw new BusinessException(
                    messageSource.getMessage("exception.workflow.already.exists", new Object[]{normalizedName}, LocaleContextHolder.getLocale())
            );
        }

        WorkflowEntity entity = WorkflowEntity.builder()
                .name(normalizedName)
                .description(normalizeOptional(dto.description()))
                .nodesJson(dto.nodesJson())
                .active(dto.active() != null ? dto.active() : true)
                .createdBy(CurrentUser.get().getUsername())
                .build();

        return WorkflowGetDto.fromEntity(workflowRepository.save(entity));
    }

    @Override
    @Transactional(readOnly = true)
    public List<WorkflowGetDto> findAll() {
        return workflowRepository.findAllByOrderByUpdatedAtDesc().stream()
                .map(WorkflowGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public WorkflowGetDto update(WorkflowUpdateDto dto) {
        WorkflowEntity entity = workflowRepository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Workflow não encontrado."));

        if (dto.name() != null && !dto.name().isBlank()) {
            String normalizedName = dto.name().trim();
            if (!normalizedName.equalsIgnoreCase(entity.getName())
                    && workflowRepository.existsByNameIgnoreCase(normalizedName)) {
                throw new BusinessException(
                        messageSource.getMessage("exception.workflow.already.exists", new Object[]{normalizedName}, LocaleContextHolder.getLocale())
                );
            }
            entity.setName(normalizedName);
        }

        if (dto.description() != null) {
            entity.setDescription(normalizeOptional(dto.description()));
        }

        if (dto.nodesJson() != null && !dto.nodesJson().isBlank()) {
            entity.setNodesJson(dto.nodesJson());
        }

        if (dto.active() != null) {
            entity.setActive(dto.active());
        }

        return WorkflowGetDto.fromEntity(workflowRepository.save(entity));
    }

    @Override
    @Transactional
    public void delete(WorkflowDeleteDto dto) {
        WorkflowEntity entity = workflowRepository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Workflow não encontrado."));
        workflowRepository.delete(entity);
    }

    private String normalizeOptional(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
