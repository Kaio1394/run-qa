package br.com.lksystem.runqa.features.auth.service;

import br.com.lksystem.runqa.features.auth.dto.AuthResponseDto;
import br.com.lksystem.runqa.features.auth.dto.BootstrapStatusDto;
import br.com.lksystem.runqa.features.auth.dto.ChangePasswordRequestDto;
import br.com.lksystem.runqa.features.auth.dto.LoginRequestDto;
import br.com.lksystem.runqa.features.auth.dto.RegisterRequestDto;

public interface AuthService {
    BootstrapStatusDto getBootstrapStatus();
    AuthResponseDto register(RegisterRequestDto request);
    AuthResponseDto login(LoginRequestDto request);
    void changeMyPassword(ChangePasswordRequestDto request);
}
