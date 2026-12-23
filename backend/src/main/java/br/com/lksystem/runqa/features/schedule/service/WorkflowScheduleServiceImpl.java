package br.com.lksystem.runqa.features.schedule.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.agentapi.entity.AgentApiEntity;
import br.com.lksystem.runqa.features.agentapi.repository.AgentApiRepository;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleCreateDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleDeleteDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleGetDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleUpdateDto;
import br.com.lksystem.runqa.features.schedule.entity.WorkflowScheduleEntity;
import br.com.lksystem.runqa.features.schedule.enums.ScheduleType;
import br.com.lksystem.runqa.features.schedule.repository.WorkflowScheduleRepository;
import br.com.lksystem.runqa.features.workflow.entity.WorkflowEntity;
import br.com.lksystem.runqa.features.workflow.repository.WorkflowRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.support.CronExpression;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

@Service
public class WorkflowScheduleServiceImpl implements WorkflowScheduleService {

    private static final Logger log = LoggerFactory.getLogger(WorkflowScheduleServiceImpl.class);

    private final WorkflowScheduleRepository repository;
    private final WorkflowRepository workflowRepository;
    private final AgentApiRepository agentApiRepository;
    private final WorkflowOrchestratorService orchestratorService;
    private final ObjectMapper objectMapper;

    private final Set<UUID> runningScheduleIds = ConcurrentHashMap.newKeySet();
    private final ExecutorService executor = Executors.newFixedThreadPool(4, r -> {
        Thread t = new Thread(r, "run-qa-scheduler-worker");
        t.setDaemon(true);
        return t;
    });

    public WorkflowScheduleServiceImpl(
            WorkflowScheduleRepository repository,
            WorkflowRepository workflowRepository,
            AgentApiRepository agentApiRepository,
            WorkflowOrchestratorService orchestratorService,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.workflowRepository = workflowRepository;
        this.agentApiRepository = agentApiRepository;
        this.orchestratorService = orchestratorService;
        this.objectMapper = objectMapper;
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
    }

    @Override
    @Transactional(readOnly = true)
    public List<WorkflowScheduleGetDto> findAll() {
        Map<UUID, String> wfNames = workflowRepository.findAll().stream()
                .collect(Collectors.toMap(WorkflowEntity::getId, WorkflowEntity::getName, (a, b) -> a));
        Map<UUID, String> agentNames = agentApiRepository.findAll().stream()
                .collect(Collectors.toMap(AgentApiEntity::getId, AgentApiEntity::getName, (a, b) -> a));

        return repository.findAllByOrderByCreatedAtDesc().stream()
                .map(s -> WorkflowScheduleGetDto.fromEntity(
                        s,
                        wfNames.getOrDefault(s.getWorkflowId(), "(Fluxo removido)"),
                        s.getTargetAgentId() != null ? agentNames.getOrDefault(s.getTargetAgentId(), "(Agente removido)") : null,
                        runningScheduleIds.contains(s.getId())
                ))
                .toList();
    }

    @Override
    @Transactional
    public WorkflowScheduleGetDto add(WorkflowScheduleCreateDto dto) {
        WorkflowEntity wf = workflowRepository.findById(dto.workflowId())
                .orElseThrow(() -> new ResourceNotFoundException("Fluxo não encontrado."));
        String agentName = null;
        if (dto.targetAgentId() != null) {
            AgentApiEntity agent = agentApiRepository.findById(dto.targetAgentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Agente alvo não encontrado."));
            agentName = agent.getName();
        }

        String tz = normalizeTimezone(dto.timezone());
        boolean active = dto.active() == null || dto.active();
        validateScheduleConfig(dto.scheduleType(), dto.cronExpression(), dto.intervalMinutes(), dto.timeOfDay(), dto.daysOfWeek(), dto.runAt());

        LocalDateTime nextRun = active
                ? computeNextRunAt(dto.scheduleType(), dto.cronExpression(), dto.intervalMinutes(), dto.timeOfDay(), dto.daysOfWeek(), dto.runAt(), tz, LocalDateTime.now())
                : null;

        WorkflowScheduleEntity entity = WorkflowScheduleEntity.builder()
                .name(dto.name().trim())
                .workflowId(wf.getId())
                .targetAgentId(dto.targetAgentId())
                .scheduleType(dto.scheduleType())
                .cronExpression(normOpt(dto.cronExpression()))
                .intervalMinutes(dto.intervalMinutes())
                .timeOfDay(normOpt(dto.timeOfDay()))
                .daysOfWeek(normOpt(dto.daysOfWeek()))
                .runAt(dto.runAt())
                .timezone(tz)
                .inputOverridesJson(normOpt(dto.inputOverridesJson()))
                .active(active)
                .nextRunAt(nextRun)
                .createdBy(CurrentUser.get().getUsername())
                .build();

        WorkflowScheduleEntity saved = repository.save(entity);
        return WorkflowScheduleGetDto.fromEntity(saved, wf.getName(), agentName, false);
    }

    @Override
    @Transactional
    public WorkflowScheduleGetDto update(WorkflowScheduleUpdateDto dto) {
        WorkflowScheduleEntity entity = repository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Agendamento não encontrado."));

        if (dto.name() != null && !dto.name().isBlank()) entity.setName(dto.name().trim());
        if (dto.workflowId() != null) {
            if (!workflowRepository.existsById(dto.workflowId())) {
                throw new ResourceNotFoundException("Fluxo não encontrado.");
            }
            entity.setWorkflowId(dto.workflowId());
        }
        if (Boolean.TRUE.equals(dto.clearTargetAgent())) {
            entity.setTargetAgentId(null);
        } else if (dto.targetAgentId() != null) {
            if (!agentApiRepository.existsById(dto.targetAgentId())) {
                throw new ResourceNotFoundException("Agente alvo não encontrado.");
            }
            entity.setTargetAgentId(dto.targetAgentId());
        }
        if (dto.scheduleType() != null) entity.setScheduleType(dto.scheduleType());
        if (dto.cronExpression() != null) entity.setCronExpression(normOpt(dto.cronExpression()));
        if (dto.intervalMinutes() != null) entity.setIntervalMinutes(dto.intervalMinutes());
        if (dto.timeOfDay() != null) entity.setTimeOfDay(normOpt(dto.timeOfDay()));
        if (dto.daysOfWeek() != null) entity.setDaysOfWeek(normOpt(dto.daysOfWeek()));
        if (dto.runAt() != null) entity.setRunAt(dto.runAt());
        if (dto.timezone() != null && !dto.timezone().isBlank()) entity.setTimezone(normalizeTimezone(dto.timezone()));
        if (dto.inputOverridesJson() != null) entity.setInputOverridesJson(normOpt(dto.inputOverridesJson()));
        if (dto.active() != null) entity.setActive(dto.active());

        validateScheduleConfig(
                entity.getScheduleType(),
                entity.getCronExpression(),
                entity.getIntervalMinutes(),
                entity.getTimeOfDay(),
                entity.getDaysOfWeek(),
                entity.getRunAt()
        );

        entity.setNextRunAt(Boolean.TRUE.equals(entity.getActive())
                ? computeNextRunAt(entity.getScheduleType(), entity.getCronExpression(), entity.getIntervalMinutes(),
                entity.getTimeOfDay(), entity.getDaysOfWeek(), entity.getRunAt(), entity.getTimezone(), LocalDateTime.now())
                : null);

        WorkflowScheduleEntity saved = repository.save(entity);
        String wfName = workflowRepository.findById(saved.getWorkflowId()).map(WorkflowEntity::getName).orElse("(Fluxo removido)");
        String agentName = saved.getTargetAgentId() != null
                ? agentApiRepository.findById(saved.getTargetAgentId()).map(AgentApiEntity::getName).orElse("(Agente removido)")
                : null;
        return WorkflowScheduleGetDto.fromEntity(saved, wfName, agentName, runningScheduleIds.contains(saved.getId()));
    }

    @Override
    @Transactional
    public void delete(WorkflowScheduleDeleteDto dto) {
        if (!repository.existsById(dto.id())) {
            throw new ResourceNotFoundException("Agendamento não encontrado.");
        }
        repository.deleteById(dto.id());
    }

    @Override
    public WorkflowScheduleGetDto runNow(UUID id) {
        WorkflowScheduleEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Agendamento não encontrado."));
        String triggerUser = "MANUAL (" + CurrentUser.get().getUsername() + ") • " + entity.getName();
        triggerAsync(entity, false, triggerUser);
        String wfName = workflowRepository.findById(entity.getWorkflowId()).map(WorkflowEntity::getName).orElse("(Fluxo removido)");
        String agentName = entity.getTargetAgentId() != null
                ? agentApiRepository.findById(entity.getTargetAgentId()).map(AgentApiEntity::getName).orElse("(Agente removido)")
                : null;
        return WorkflowScheduleGetDto.fromEntity(entity, wfName, agentName, true);
    }

    @Scheduled(fixedDelay = 30000, initialDelay = 15000)
    public void pollDueSchedules() {
        LocalDateTime now = LocalDateTime.now();
        List<WorkflowScheduleEntity> due = repository.findByActiveTrueAndNextRunAtLessThanEqual(now);
        for (WorkflowScheduleEntity s : due) {
            triggerAsync(s, true, "AGENDAMENTO: " + s.getName());
        }
    }

    private void triggerAsync(WorkflowScheduleEntity schedule, boolean advanceNextRun, String triggeredBy) {
        UUID schedId = schedule.getId();
        if (!runningScheduleIds.add(schedId)) {
            log.info("Agendamento '{}' já está em execução; ignorando disparo duplicado.", schedule.getName());
            return;
        }

        if (advanceNextRun) {
            if (schedule.getScheduleType() == ScheduleType.ONCE) {
                schedule.setActive(false);
                schedule.setNextRunAt(null);
            } else {
                LocalDateTime next = computeNextRunAt(
                        schedule.getScheduleType(),
                        schedule.getCronExpression(),
                        schedule.getIntervalMinutes(),
                        schedule.getTimeOfDay(),
                        schedule.getDaysOfWeek(),
                        schedule.getRunAt(),
                        schedule.getTimezone(),
                        LocalDateTime.now().plusSeconds(5)
                );
                schedule.setNextRunAt(next);
            }
            schedule.setLastRunAt(LocalDateTime.now());
            schedule.setLastStatus("RUNNING");
            repository.save(schedule);
        }

        Map<String, String> overrides = parseInputOverrides(schedule.getInputOverridesJson());
        UUID wfId = schedule.getWorkflowId();
        UUID targetAgentId = schedule.getTargetAgentId();

        executor.submit(() -> {
            try {
                WorkflowOrchestratorService.OrchestrationResult res = orchestratorService.executeWorkflow(
                        wfId, targetAgentId, overrides, triggeredBy
                );
                repository.findById(schedId).ifPresent(fresh -> {
                    fresh.setLastRunAt(LocalDateTime.now());
                    fresh.setLastStatus(res.status().name());
                    fresh.setLastExecutionId(res.executionId());
                    repository.save(fresh);
                });
            } catch (Exception ex) {
                log.error("Falha ao executar agendamento {}: {}", schedId, ex.getMessage(), ex);
                repository.findById(schedId).ifPresent(fresh -> {
                    fresh.setLastRunAt(LocalDateTime.now());
                    fresh.setLastStatus("FAILED");
                    repository.save(fresh);
                });
            } finally {
                runningScheduleIds.remove(schedId);
            }
        });
    }

    private void validateScheduleConfig(
            ScheduleType type,
            String cronExpr,
            Integer intervalMin,
            String timeOfDay,
            String daysOfWeek,
            LocalDateTime runAt
    ) {
        switch (type) {
            case ONCE -> {
                if (runAt == null) throw new BusinessException("Informe a data e hora de execução.");
            }
            case INTERVAL -> {
                if (intervalMin == null || intervalMin < 1 || intervalMin > 43200) {
                    throw new BusinessException("Informe um intervalo entre 1 e 43200 minutos.");
                }
            }
            case DAILY -> parseTimeOfDay(timeOfDay);
            case WEEKLY -> {
                parseTimeOfDay(timeOfDay);
                if (parseDaysOfWeek(daysOfWeek).isEmpty()) {
                    throw new BusinessException("Selecione pelo menos um dia da semana.");
                }
            }
            case CRON -> {
                if (cronExpr == null || cronExpr.isBlank()) {
                    throw new BusinessException("Informe a expressão Cron (ex.: 0 0 8 * * MON-FRI).");
                }
                String normalized = normalizeCron(cronExpr);
                if (!CronExpression.isValidExpression(normalized)) {
                    throw new BusinessException("Expressão Cron inválida: " + cronExpr);
                }
            }
        }
    }

    private LocalDateTime computeNextRunAt(
            ScheduleType type,
            String cronExpr,
            Integer intervalMin,
            String timeOfDay,
            String daysOfWeek,
            LocalDateTime runAt,
            String timezone,
            LocalDateTime baseNow
    ) {
        ZoneId zone = ZoneId.of(normalizeTimezone(timezone));
        ZonedDateTime nowZoned = baseNow.atZone(ZoneId.systemDefault()).withZoneSameInstant(zone);

        ZonedDateTime nextZoned = switch (type) {
            case ONCE -> runAt != null ? runAt.atZone(zone) : null;
            case INTERVAL -> nowZoned.plusMinutes(Math.max(1, intervalMin != null ? intervalMin : 15)).withSecond(0).withNano(0);
            case DAILY -> {
                LocalTime t = parseTimeOfDay(timeOfDay);
                ZonedDateTime candidate = nowZoned.with(t).withSecond(0).withNano(0);
                yield candidate.isAfter(nowZoned) ? candidate : candidate.plusDays(1);
            }
            case WEEKLY -> {
                LocalTime t = parseTimeOfDay(timeOfDay);
                Set<DayOfWeek> allowed = parseDaysOfWeek(daysOfWeek);
                ZonedDateTime found = null;
                for (int d = 0; d <= 7; d++) {
                    ZonedDateTime cand = nowZoned.plusDays(d).with(t).withSecond(0).withNano(0);
                    if (allowed.contains(cand.getDayOfWeek()) && cand.isAfter(nowZoned)) {
                        found = cand;
                        break;
                    }
                }
                yield found;
            }
            case CRON -> {
                CronExpression expr = CronExpression.parse(normalizeCron(cronExpr));
                yield expr.next(nowZoned);
            }
        };

        if (nextZoned == null) return null;
        return nextZoned.withZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime();
    }

    private String normalizeCron(String raw) {
        String trimmed = raw.trim().replaceAll("\\s+", " ");
        // Accept standard 5-field Unix cron (min hour dom mon dow) by prefixing "0 " for seconds
        if (trimmed.split(" ").length == 5) {
            return "0 " + trimmed;
        }
        return trimmed;
    }

    private LocalTime parseTimeOfDay(String raw) {
        if (raw == null || raw.isBlank()) throw new BusinessException("Informe o horário (HH:mm).");
        try {
            return LocalTime.parse(raw.trim());
        } catch (Exception ex) {
            throw new BusinessException("Horário inválido (use HH:mm): " + raw);
        }
    }

    private Set<DayOfWeek> parseDaysOfWeek(String raw) {
        if (raw == null || raw.isBlank()) return Set.of();
        return Arrays.stream(raw.split(","))
                .map(s -> s.trim().toUpperCase(Locale.ROOT))
                .filter(s -> !s.isEmpty())
                .map(s -> switch (s) {
                    case "MON", "MONDAY", "SEG" -> DayOfWeek.MONDAY;
                    case "TUE", "TUESDAY", "TER" -> DayOfWeek.TUESDAY;
                    case "WED", "WEDNESDAY", "QUA" -> DayOfWeek.WEDNESDAY;
                    case "THU", "THURSDAY", "QUI" -> DayOfWeek.THURSDAY;
                    case "FRI", "FRIDAY", "SEX" -> DayOfWeek.FRIDAY;
                    case "SAT", "SATURDAY", "SAB" -> DayOfWeek.SATURDAY;
                    case "SUN", "SUNDAY", "DOM" -> DayOfWeek.SUNDAY;
                    default -> throw new BusinessException("Dia da semana inválido: " + s);
                })
                .collect(Collectors.toSet());
    }

    private String normalizeTimezone(String tz) {
        if (tz == null || tz.isBlank()) return "America/Sao_Paulo";
        try {
            ZoneId.of(tz.trim());
            return tz.trim();
        } catch (Exception ex) {
            return "America/Sao_Paulo";
        }
    }

    private Map<String, String> parseInputOverrides(String rawJson) {
        if (rawJson == null || rawJson.isBlank()) return Map.of();
        try {
            Map<String, Object> raw = objectMapper.readValue(rawJson, new TypeReference<>() {});
            Map<String, String> out = new LinkedHashMap<>();
            for (Map.Entry<String, Object> en : raw.entrySet()) {
                if (en.getValue() != null && !String.valueOf(en.getValue()).isEmpty()) {
                    out.put(en.getKey(), String.valueOf(en.getValue()));
                }
            }
            return out;
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private String normOpt(String v) {
        return (v == null || v.isBlank()) ? null : v.trim();
    }
}
