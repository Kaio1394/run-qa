package br.com.lksystem.runqa.features.schedule.controller;

import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleCreateDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleDeleteDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleGetDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleUpdateDto;
import br.com.lksystem.runqa.features.schedule.service.WorkflowScheduleService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/schedules")
public class WorkflowScheduleController {

    private final WorkflowScheduleService service;

    public WorkflowScheduleController(WorkflowScheduleService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<WorkflowScheduleGetDto>> findAll() {
        return ResponseEntity.ok(service.findAll());
    }

    @PostMapping
    public ResponseEntity<WorkflowScheduleGetDto> create(@Valid @RequestBody WorkflowScheduleCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.add(dto));
    }

    @PutMapping
    public ResponseEntity<WorkflowScheduleGetDto> update(@Valid @RequestBody WorkflowScheduleUpdateDto dto) {
        return ResponseEntity.ok(service.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody WorkflowScheduleDeleteDto dto) {
        service.delete(dto);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/run-now")
    public ResponseEntity<WorkflowScheduleGetDto> runNow(@PathVariable UUID id) {
        return ResponseEntity.ok(service.runNow(id));
    }
}
