package br.com.lksystem.runqa.features.auth.controller;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.features.auth.dto.ChangePasswordRequestDto;
import br.com.lksystem.runqa.features.auth.service.AuthService;
import br.com.lksystem.runqa.features.user.dto.UserGetDto;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me")
public class MeController {

    private final AuthService authService;

    public MeController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping
    public ResponseEntity<UserGetDto> me() {
        return ResponseEntity.ok(UserGetDto.fromEntity(CurrentUser.get()));
    }

    @PutMapping("/password")
    public ResponseEntity<Void> changeMyPassword(@Valid @RequestBody ChangePasswordRequestDto request) {
        authService.changeMyPassword(request);
        return ResponseEntity.noContent().build();
    }
}
