package br.com.lksystem.runqa.features.agentapi.controller;

import br.com.lksystem.runqa.features.agentapi.dto.AgentApiCreateDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiDeleteDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiGetDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentApiUpdateDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentDiscoverRequestDto;
import br.com.lksystem.runqa.features.agentapi.dto.AgentDiscoverResponseDto;
import br.com.lksystem.runqa.features.agentapi.service.AgentApiService;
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
@RequestMapping("/api/v1/agent-apis")
public class AgentApiController {

    private final AgentApiService agentApiService;

    public AgentApiController(AgentApiService agentApiService) {
        this.agentApiService = agentApiService;
    }

    @GetMapping
    public ResponseEntity<List<AgentApiGetDto>> findAll() {
        return ResponseEntity.ok(agentApiService.findAll());
    }

    @PostMapping("/discover")
    public ResponseEntity<AgentDiscoverResponseDto> discover(@Valid @RequestBody AgentDiscoverRequestDto request) {
        return ResponseEntity.ok(agentApiService.discover(request));
    }

    @PostMapping
    public ResponseEntity<AgentApiGetDto> create(@Valid @RequestBody AgentApiCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(agentApiService.add(dto));
    }

    @PutMapping
    public ResponseEntity<AgentApiGetDto> update(@Valid @RequestBody AgentApiUpdateDto dto) {
        return ResponseEntity.ok(agentApiService.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody AgentApiDeleteDto dto) {
        agentApiService.delete(dto);
        return ResponseEntity.noContent().build();
    }
}
