package br.com.lksystem.runqa.features.scriptcard.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardCreateDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardDeleteDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardGetDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardUpdateDto;
import br.com.lksystem.runqa.features.scriptcard.entity.ScriptCardEntity;
import br.com.lksystem.runqa.features.scriptcard.repository.ScriptCardRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class ScriptCardServiceImpl implements ScriptCardService {

    private final ScriptCardRepository repository;

    public ScriptCardServiceImpl(ScriptCardRepository repository) {
        this.repository = repository;
    }

    @Override
    @Transactional(readOnly = true)
    public List<ScriptCardGetDto> findAll() {
        return repository.findAllByOrderByUpdatedAtDesc()
                .stream()
                .map(ScriptCardGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public ScriptCardGetDto add(ScriptCardCreateDto dto) {
        String name = dto.name().trim();
        if (repository.existsByNameIgnoreCase(name)) {
            throw new BusinessException("Já existe um card cadastrado com o nome '" + name + "'.");
        }

        ScriptCardEntity entity = ScriptCardEntity.builder()
                .name(name)
                .category(normCategory(dto.category()))
                .description(normOpt(dto.description()))
                .agentId(dto.agentId())
                .scriptPath(dto.scriptPath().trim())
                .arguments(normOpt(dto.arguments()))
                .workingDirectory(normOpt(dto.workingDirectory()))
                .timeoutSeconds(dto.timeoutSeconds() != null ? dto.timeoutSeconds() : 120)
                .createdBy(CurrentUser.get().getUsername())
                .build();

        return ScriptCardGetDto.fromEntity(repository.save(entity));
    }

    @Override
    @Transactional
    public ScriptCardGetDto update(ScriptCardUpdateDto dto) {
        ScriptCardEntity entity = repository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Card de script não encontrado."));

        if (dto.name() != null && !dto.name().isBlank()) {
            String newName = dto.name().trim();
            if (!newName.equalsIgnoreCase(entity.getName()) && repository.existsByNameIgnoreCase(newName)) {
                throw new BusinessException("Já existe um card cadastrado com o nome '" + newName + "'.");
            }
            entity.setName(newName);
        }

        if (dto.category() != null && !dto.category().isBlank()) {
            entity.setCategory(normCategory(dto.category()));
        }

        if (dto.description() != null) {
            entity.setDescription(normOpt(dto.description()));
        }

        if (dto.agentId() != null) {
            entity.setAgentId(dto.agentId());
        }

        if (dto.scriptPath() != null && !dto.scriptPath().isBlank()) {
            entity.setScriptPath(dto.scriptPath().trim());
        }

        if (dto.arguments() != null) {
            entity.setArguments(normOpt(dto.arguments()));
        }

        if (dto.workingDirectory() != null) {
            entity.setWorkingDirectory(normOpt(dto.workingDirectory()));
        }

        if (dto.timeoutSeconds() != null) {
            entity.setTimeoutSeconds(dto.timeoutSeconds());
        }

        return ScriptCardGetDto.fromEntity(repository.save(entity));
    }

    @Override
    @Transactional
    public void delete(ScriptCardDeleteDto dto) {
        if (!repository.existsById(dto.id())) {
            throw new ResourceNotFoundException("Card de script não encontrado.");
        }
        repository.deleteById(dto.id());
    }

    private String normCategory(String val) {
        if (val == null || val.isBlank()) return "CUSTOM";
        String upper = val.trim().toUpperCase();
        return switch (upper) {
            case "START", "STOP", "CLEANUP", "RESTART", "CUSTOM" -> upper;
            default -> "CUSTOM";
        };
    }

    private String normOpt(String val) {
        return (val == null || val.isBlank()) ? null : val.trim();
    }
}
