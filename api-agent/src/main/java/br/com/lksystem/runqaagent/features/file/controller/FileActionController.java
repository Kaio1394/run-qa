package br.com.lksystem.runqaagent.features.file.controller;

import br.com.lksystem.runqaagent.features.file.dto.FileActionRequestDto;
import br.com.lksystem.runqaagent.features.file.dto.FileActionResponseDto;
import br.com.lksystem.runqaagent.features.file.service.FileActionService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/files")
public class FileActionController {

    private final FileActionService fileActionService;

    public FileActionController(FileActionService fileActionService) {
        this.fileActionService = fileActionService;
    }

    @PostMapping("/action")
    public ResponseEntity<FileActionResponseDto> execute(@Valid @RequestBody FileActionRequestDto request) {
        return ResponseEntity.ok(fileActionService.execute(request));
    }
}
