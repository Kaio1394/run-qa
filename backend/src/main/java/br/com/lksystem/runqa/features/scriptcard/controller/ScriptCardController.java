package br.com.lksystem.runqa.features.scriptcard.controller;

import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardCreateDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardDeleteDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardGetDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardUpdateDto;
import br.com.lksystem.runqa.features.scriptcard.service.ScriptCardService;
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
@RequestMapping("/api/v1/script-cards")
public class ScriptCardController {

    private final ScriptCardService service;

    public ScriptCardController(ScriptCardService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<ScriptCardGetDto>> findAll() {
        return ResponseEntity.ok(service.findAll());
    }

    @PostMapping
    public ResponseEntity<ScriptCardGetDto> create(@Valid @RequestBody ScriptCardCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.add(dto));
    }

    @PutMapping
    public ResponseEntity<ScriptCardGetDto> update(@Valid @RequestBody ScriptCardUpdateDto dto) {
        return ResponseEntity.ok(service.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody ScriptCardDeleteDto dto) {
        service.delete(dto);
        return ResponseEntity.noContent().build();
    }
}
