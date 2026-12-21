package br.com.lksystem.runqa.features.auth.dto;

import br.com.lksystem.runqa.features.user.dto.UserGetDto;

public record AuthResponseDto(
        UserGetDto user,
        String token,
        long expiresIn
) {
}
