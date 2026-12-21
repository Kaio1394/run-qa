package br.com.lksystem.runqa.features.user.controller;

import br.com.lksystem.runqa.features.user.dto.UserCreateDto;
import br.com.lksystem.runqa.features.user.dto.UserDeleteDto;
import br.com.lksystem.runqa.features.user.dto.UserGetDto;
import br.com.lksystem.runqa.features.user.dto.UserUpdateDto;
import br.com.lksystem.runqa.features.user.service.UserService;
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
@RequestMapping("/api/v1/users")
public class UserController {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @GetMapping
    public ResponseEntity<List<UserGetDto>> findAll() {
        return ResponseEntity.ok(userService.findAll());
    }

    @PostMapping
    public ResponseEntity<UserGetDto> create(@Valid @RequestBody UserCreateDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(userService.add(dto));
    }

    @PutMapping
    public ResponseEntity<UserGetDto> update(@Valid @RequestBody UserUpdateDto dto) {
        return ResponseEntity.ok(userService.update(dto));
    }

    @DeleteMapping
    public ResponseEntity<Void> delete(@Valid @RequestBody UserDeleteDto dto) {
        userService.delete(dto);
        return ResponseEntity.noContent().build();
    }
}
