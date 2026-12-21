package br.com.lksystem.runqa.features.execution.controller;

import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionFinishDto;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionGetDto;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionStartDto;
import br.com.lksystem.runqa.features.execution.service.WorkflowExecutionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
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
@RequestMapping("/api/v1/executions")
public class WorkflowExecutionController {

    private final WorkflowExecutionService executionService;

    public WorkflowExecutionController(WorkflowExecutionService executionService) {
        this.executionService = executionService;
    }

    @GetMapping
    public ResponseEntity<List<WorkflowExecutionGetDto>> findAll() {
        return ResponseEntity.ok(executionService.findAll());
    }

    @PostMapping
    public ResponseEntity<WorkflowExecutionGetDto> start(@Valid @RequestBody WorkflowExecutionStartDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(executionService.start(dto));
    }

    @PutMapping("/{id}/finish")
    public ResponseEntity<WorkflowExecutionGetDto> finish(
            @PathVariable UUID id,
            @Valid @RequestBody WorkflowExecutionFinishDto dto
    ) {
        return ResponseEntity.ok(executionService.finish(id, dto));
    }
}
