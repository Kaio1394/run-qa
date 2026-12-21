package br.com.lksystem.runqa.features.tibcotemplate.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateCreateDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateDeleteDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateGetDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateUpdateDto;
import br.com.lksystem.runqa.features.tibcotemplate.entity.TibcoTemplateEntity;
import br.com.lksystem.runqa.features.tibcotemplate.repository.TibcoTemplateRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class TibcoTemplateServiceImpl implements TibcoTemplateService {

    private final TibcoTemplateRepository repository;
    private final ObjectMapper objectMapper;

    public TibcoTemplateServiceImpl(TibcoTemplateRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    @Override
    @Transactional(readOnly = true)
    public List<TibcoTemplateGetDto> findAll() {
        return repository.findAllByOrderByUpdatedAtDesc()
                .stream()
                .map(TibcoTemplateGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public TibcoTemplateGetDto add(TibcoTemplateCreateDto dto) {
        String name = dto.name().trim();
        if (repository.existsByNameIgnoreCase(name)) {
            throw new BusinessException("Já existe um template TIBCO cadastrado com o nome '" + name + "'.");
        }
        validateJson(dto.configJson());

        TibcoTemplateEntity entity = TibcoTemplateEntity.builder()
                .name(name)
                .description(normOpt(dto.description()))
                .configJson(dto.configJson().trim())
                .createdBy(CurrentUser.get().getUsername())
                .build();

        return TibcoTemplateGetDto.fromEntity(repository.save(entity));
    }

    @Override
    @Transactional
    public TibcoTemplateGetDto update(TibcoTemplateUpdateDto dto) {
        TibcoTemplateEntity entity = repository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Template TIBCO não encontrado."));

        if (dto.name() != null && !dto.name().isBlank()) {
            String newName = dto.name().trim();
            if (!newName.equalsIgnoreCase(entity.getName()) && repository.existsByNameIgnoreCase(newName)) {
                throw new BusinessException("Já existe um template TIBCO cadastrado com o nome '" + newName + "'.");
            }
            entity.setName(newName);
        }

        if (dto.description() != null) {
            entity.setDescription(normOpt(dto.description()));
        }

        if (dto.configJson() != null && !dto.configJson().isBlank()) {
            validateJson(dto.configJson());
            entity.setConfigJson(dto.configJson().trim());
        }

        return TibcoTemplateGetDto.fromEntity(repository.save(entity));
    }

    @Override
    @Transactional
    public void delete(TibcoTemplateDeleteDto dto) {
        if (!repository.existsById(dto.id())) {
            throw new ResourceNotFoundException("Template TIBCO não encontrado.");
        }
        repository.deleteById(dto.id());
    }

    private void validateJson(String raw) {
        try {
            objectMapper.readTree(raw);
        } catch (Exception ex) {
            throw new BusinessException("O conteúdo de configJson não é um JSON válido.");
        }
    }

    private String normOpt(String val) {
        return (val == null || val.isBlank()) ? null : val.trim();
    }
}
