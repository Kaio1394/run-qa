package br.com.lksystem.runqa.features.schedule.service;

import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleCreateDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleDeleteDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleGetDto;
import br.com.lksystem.runqa.features.schedule.dto.WorkflowScheduleUpdateDto;

import java.util.List;
import java.util.UUID;

public interface WorkflowScheduleService {
    List<WorkflowScheduleGetDto> findAll();
    WorkflowScheduleGetDto add(WorkflowScheduleCreateDto dto);
    WorkflowScheduleGetDto update(WorkflowScheduleUpdateDto dto);
    void delete(WorkflowScheduleDeleteDto dto);
    WorkflowScheduleGetDto runNow(UUID id);
}
