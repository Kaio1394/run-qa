package br.com.lksystem.runqa.features.tibcotemplate.controller;

import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateCreateDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateDeleteDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateGetDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateUpdateDto;
import br.com.lksystem.runqa.features.tibcotemplate.service.TibcoTemplateService;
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
@RequestMapping("/api/v1/tibco-templates")
public class TibcoTemplateController {

    private final TibcoTemplateService service;

    public TibcoTemplateController(TibcoTemplateService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<TibcoTemplateGetDto>> findAll() {
        return ResponseEntity.ok(service.findAll());
    }

    @PostMapping
    public ResponseEntity<TibcoTemplateGetDto> create(@Valid @RequestBody TibcoTemplateCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.add(dto));
    }

    @PutMapping
    public ResponseEntity<TibcoTemplateGetDto> update(@Valid @RequestBody TibcoTemplateUpdateDto dto) {
        return ResponseEntity.ok(service.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody TibcoTemplateDeleteDto dto) {
        service.delete(dto);
        return ResponseEntity.noContent().build();
    }
}
