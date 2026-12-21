package br.com.lksystem.runqa.features.workflow.service;

import br.com.lksystem.runqa.common.service.BaseService;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowCreateDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowDeleteDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowGetDto;
import br.com.lksystem.runqa.features.workflow.dto.WorkflowUpdateDto;

public interface WorkflowService extends BaseService<WorkflowCreateDto, WorkflowUpdateDto, WorkflowGetDto, WorkflowDeleteDto> {
}
