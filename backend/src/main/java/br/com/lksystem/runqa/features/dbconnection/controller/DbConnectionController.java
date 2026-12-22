package br.com.lksystem.runqa.features.dbconnection.controller;

import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionCreateDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionDeleteDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionGetDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionTestRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionTestResponseDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionUpdateDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteResponseDto;
import br.com.lksystem.runqa.features.dbconnection.service.DbConnectionService;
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
import java.util.Map;

@RestController
@RequestMapping("/api/v1/db-connections")
public class DbConnectionController {

    private final DbConnectionService service;

    public DbConnectionController(DbConnectionService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<DbConnectionGetDto>> findAll() {
        return ResponseEntity.ok(service.findAll());
    }

    @PostMapping
    public ResponseEntity<DbConnectionGetDto> create(@Valid @RequestBody DbConnectionCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.add(dto));
    }

    @PutMapping
    public ResponseEntity<DbConnectionGetDto> update(@Valid @RequestBody DbConnectionUpdateDto dto) {
        return ResponseEntity.ok(service.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody DbConnectionDeleteDto dto) {
        service.delete(dto);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/test")
    public ResponseEntity<DbConnectionTestResponseDto> test(@RequestBody DbConnectionTestRequestDto dto) {
        return ResponseEntity.ok(service.testConnection(dto));
    }

    @PostMapping("/execute")
    public ResponseEntity<DbQueryExecuteResponseDto> execute(@Valid @RequestBody DbQueryExecuteRequestDto dto) {
        return ResponseEntity.ok(service.executeQuery(dto));
    }

    @PostMapping("/close-session")
    public ResponseEntity<Map<String, Object>> closeSession(@RequestBody(required = false) Map<String, String> body) {
        String sessionKey = body != null ? body.get("sessionKey") : null;
        int closed = service.closeSession(sessionKey);
        return ResponseEntity.ok(Map.of("closed", closed));
    }
}
