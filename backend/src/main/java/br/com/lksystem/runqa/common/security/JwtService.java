package br.com.lksystem.runqa.common.security;

import br.com.lksystem.runqa.features.user.entity.UserEntity;

import java.util.UUID;

public interface JwtService {
    String generate(UserEntity user);
    boolean isValid(String token);
    long getExpiration();
    UUID extractUserId(String token);
}
