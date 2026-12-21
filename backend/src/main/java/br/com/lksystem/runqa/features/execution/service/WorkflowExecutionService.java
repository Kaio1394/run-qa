package br.com.lksystem.runqa.features.execution.service;

import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionFinishDto;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionGetDto;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionStartDto;

import java.util.List;
import java.util.UUID;

public interface WorkflowExecutionService {
    List<WorkflowExecutionGetDto> findAll();
    WorkflowExecutionGetDto start(WorkflowExecutionStartDto dto);
    WorkflowExecutionGetDto finish(UUID id, WorkflowExecutionFinishDto dto);
}
