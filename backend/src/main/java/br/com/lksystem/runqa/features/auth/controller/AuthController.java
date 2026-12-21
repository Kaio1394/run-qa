package br.com.lksystem.runqa.features.auth.controller;

import br.com.lksystem.runqa.features.auth.dto.AuthResponseDto;
import br.com.lksystem.runqa.features.auth.dto.BootstrapStatusDto;
import br.com.lksystem.runqa.features.auth.dto.LoginRequestDto;
import br.com.lksystem.runqa.features.auth.dto.RegisterRequestDto;
import br.com.lksystem.runqa.features.auth.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping("/bootstrap-status")
    public ResponseEntity<BootstrapStatusDto> bootstrapStatus() {
        return ResponseEntity.ok(authService.getBootstrapStatus());
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponseDto> register(@Valid @RequestBody RegisterRequestDto request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponseDto> login(@Valid @RequestBody LoginRequestDto request) {
        return ResponseEntity.ok(authService.login(request));
    }
}
