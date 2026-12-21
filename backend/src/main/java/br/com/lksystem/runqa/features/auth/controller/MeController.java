package br.com.lksystem.runqa.features.auth.controller;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.features.user.dto.UserGetDto;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me")
public class MeController {

    @GetMapping
    public ResponseEntity<UserGetDto> me() {
        return ResponseEntity.ok(UserGetDto.fromEntity(CurrentUser.get()));
    }
}
