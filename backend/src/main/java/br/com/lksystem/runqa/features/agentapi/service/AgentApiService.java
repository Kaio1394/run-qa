package br.com.lksystem.runqa.features.agentapi.service;

import br.com.lksystem.runqa.common.service.BaseService;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiCreateDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiDeleteDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiGetDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiUpdateDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentDiscoverRequestDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentDiscoverResponseDto;

public interface AgentApiService extends BaseService<AgentApiCreateDto, AgentApiUpdateDto, AgentApiGetDto, AgentApiDeleteDto> {
    AgentDiscoverResponseDto discover(AgentDiscoverRequestDto request);
}
