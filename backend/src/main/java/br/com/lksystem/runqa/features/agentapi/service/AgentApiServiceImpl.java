package br.com.lksystem.runqa.features.agentapi.service;

import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiCreateDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiDeleteDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiGetDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiUpdateDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentDiscoverRequestDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentDiscoverResponseDto;
import br.com.lksystem.runqa.features.agentapi.entity.AgentApiEntity;
import br.com.lksystem.runqa.features.agentapi.repository.AgentApiRepository;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;

@Service
public class AgentApiServiceImpl implements AgentApiService {

    private final AgentApiRepository agentApiRepository;
    private final MessageSource messageSource;
    private final HttpClient httpClient;

    public AgentApiServiceImpl(AgentApiRepository agentApiRepository, MessageSource messageSource) {
        this.agentApiRepository = agentApiRepository;
        this.messageSource = messageSource;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(4))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    @Override
    @Transactional
    public AgentApiGetDto add(AgentApiCreateDto dto) {
        String normalizedName = dto.name().trim();
        if (agentApiRepository.existsByNameIgnoreCase(normalizedName)) {
            throw new BusinessException(
                    messageSource.getMessage("exception.agent.api.already.exists", new Object[]{normalizedName}, LocaleContextHolder.getLocale())
            );
        }

        AgentApiEntity entity = AgentApiEntity.builder()
                .name(normalizedName)
                .url(dto.url().trim())
                .port(dto.port())
                .description(normalizeOptional(dto.description()))
                .active(dto.active() != null ? dto.active() : true)
                .build();

        return AgentApiGetDto.fromEntity(agentApiRepository.save(entity));
    }

    @Override
    @Transactional(readOnly = true)
    public List<AgentApiGetDto> findAll() {
        return agentApiRepository.findAllByOrderByNameAsc().stream()
                .map(AgentApiGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public AgentApiGetDto update(AgentApiUpdateDto dto) {
        AgentApiEntity entity = agentApiRepository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("API Agente não encontrada."));

        if (dto.name() != null && !dto.name().isBlank()) {
            String normalizedName = dto.name().trim();
            if (!normalizedName.equalsIgnoreCase(entity.getName())
                    && agentApiRepository.existsByNameIgnoreCase(normalizedName)) {
                throw new BusinessException(
                        messageSource.getMessage("exception.agent.api.already.exists", new Object[]{normalizedName}, LocaleContextHolder.getLocale())
                );
            }
            entity.setName(normalizedName);
        }

        if (dto.url() != null && !dto.url().isBlank()) {
            entity.setUrl(dto.url().trim());
        }

        if (dto.port() != null) {
            entity.setPort(dto.port());
        }

        if (dto.description() != null) {
            entity.setDescription(normalizeOptional(dto.description()));
        }

        if (dto.active() != null) {
            entity.setActive(dto.active());
        }

        return AgentApiGetDto.fromEntity(agentApiRepository.save(entity));
    }

    @Override
    @Transactional
    public void delete(AgentApiDeleteDto dto) {
        AgentApiEntity entity = agentApiRepository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("API Agente não encontrada."));
        agentApiRepository.delete(entity);
    }

    @Override
    public AgentDiscoverResponseDto discover(AgentDiscoverRequestDto request) {
        URI targetUri;
        try {
            targetUri = buildTargetUri(request.url(), request.port());
        } catch (IllegalArgumentException ex) {
            return new AgentDiscoverResponseDto(false, null, request.url(), "URL inválida: " + ex.getMessage());
        }

        String resolvedUrl = targetUri.toString();
        try {
            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(targetUri)
                    .timeout(Duration.ofSeconds(4))
                    .GET()
                    .build();

            HttpResponse<Void> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.discarding());
            int status = response.statusCode();
            return new AgentDiscoverResponseDto(
                    true,
                    status,
                    resolvedUrl,
                    "Conexão estabelecida com resposta HTTP " + status + "."
            );
        } catch (Exception ex) {
            String detail = ex.getMessage() != null && !ex.getMessage().isBlank()
                    ? ex.getMessage()
                    : ex.getClass().getSimpleName();
            return new AgentDiscoverResponseDto(
                    false,
                    null,
                    resolvedUrl,
                    "Não foi possível conectar ao agente: " + detail
            );
        }
    }

    private URI buildTargetUri(String rawUrl, Integer port) {
        String trimmed = rawUrl.trim();
        String withScheme = (trimmed.startsWith("http://") || trimmed.startsWith("https://"))
                ? trimmed
                : "http://" + trimmed;

        URI parsed = URI.create(withScheme);
        if (parsed.getHost() == null || parsed.getHost().isBlank()) {
            throw new IllegalArgumentException("Host não identificado.");
        }

        int finalPort = (port != null) ? port : parsed.getPort();
        String path = (parsed.getRawPath() == null || parsed.getRawPath().isEmpty()) ? "/" : parsed.getRawPath();
        String query = parsed.getRawQuery() != null ? "?" + parsed.getRawQuery() : "";
        String portPart = finalPort > 0 ? ":" + finalPort : "";
        return URI.create(parsed.getScheme() + "://" + parsed.getHost() + portPart + path + query);
    }

    private String normalizeOptional(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
