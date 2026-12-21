package br.com.lksystem.runqa.features.workflow.controller;

import br.com.lksystem.runqa.features.workflow.dto.HttpProxyRequestDto;
import br.com.lksystem.runqa.features.workflow.dto.HttpProxyResponseDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowCreateDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowDeleteDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowGetDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowUpdateDto;
import br.com.lksystem.runqa.features.workflow.service.HttpProxyService;
import br.com.lksystem.runqa.features.workflow.service.WorkflowService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/workflows")
public class WorkflowController {

    private final WorkflowService workflowService;
    private final HttpProxyService httpProxyService;

    public WorkflowController(WorkflowService workflowService, HttpProxyService httpProxyService) {
        this.workflowService = workflowService;
        this.httpProxyService = httpProxyService;
    }

    @PostMapping("/http-request")
    public ResponseEntity<HttpProxyResponseDto> executeHttpRequest(@Valid @RequestBody HttpProxyRequestDto dto) {
        return ResponseEntity.ok(httpProxyService.execute(dto));
    }

    @GetMapping
    public ResponseEntity<List<WorkflowGetDto>> findAll() {
        return ResponseEntity.ok(workflowService.findAll());
    }

    @PostMapping
    public ResponseEntity<WorkflowGetDto> create(@Valid @RequestBody WorkflowCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(workflowService.add(dto));
    }

    @PutMapping
    public ResponseEntity<WorkflowGetDto> update(@Valid @RequestBody WorkflowUpdateDto dto) {
        return ResponseEntity.ok(workflowService.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody WorkflowDeleteDto dto) {
        workflowService.delete(dto);
        return ResponseEntity.noContent().build();
    }
}
