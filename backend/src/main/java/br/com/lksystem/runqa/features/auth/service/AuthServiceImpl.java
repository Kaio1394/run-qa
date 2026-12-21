package br.com.lksystem.runqa.features.auth.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.common.security.JwtService;
import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ForbiddenOperationException;
import br.com.lksystem.runqa.exception.InvalidCredentialsException;
import br.com.lksystem.runqa.exception.UserAlreadyExistsException;
import br.com.lksystem.runqa.features.auth.dto.AuthResponseDto;
import br.com.lksystem.runqa.features.auth.dto.BootstrapStatusDto;
import br.com.lksystem.runqa.features.auth.dto.ChangePasswordRequestDto;
import br.com.lksystem.runqa.features.auth.dto.LoginRequestDto;
import br.com.lksystem.runqa.features.auth.dto.RegisterRequestDto;
import br.com.lksystem.runqa.features.user.dto.UserGetDto;
import br.com.lksystem.runqa.features.user.entity.UserEntity;
import br.com.lksystem.runqa.features.user.enums.Role;
import br.com.lksystem.runqa.features.user.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthServiceImpl implements AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final MessageSource messageSource;

    @Value("${app.registration.enabled:false}")
    private boolean registrationEnabled;

    public AuthServiceImpl(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            MessageSource messageSource
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.messageSource = messageSource;
    }

    @Override
    @Transactional(readOnly = true)
    public BootstrapStatusDto getBootstrapStatus() {
        return new BootstrapStatusDto(registrationEnabled, false);
    }

    @Override
    @Transactional
    public AuthResponseDto register(RegisterRequestDto request) {
        if (!registrationEnabled) {
            throw new ForbiddenOperationException(
                    messageSource.getMessage("exception.registration.closed", null, LocaleContextHolder.getLocale())
            );
        }

        String normalizedUsername = request.username().trim();
        if (userRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new UserAlreadyExistsException(
                    messageSource.getMessage("exception.user.already.exists", new Object[]{normalizedUsername}, LocaleContextHolder.getLocale())
            );
        }

        String fullName = (request.fullName() == null || request.fullName().isBlank())
                ? null
                : request.fullName().trim();

        UserEntity user = UserEntity.builder()
                .username(normalizedUsername)
                .password(passwordEncoder.encode(request.password()))
                .fullName(fullName)
                .role(Role.COMMON)
                .active(true)
                .build();

        UserEntity saved = userRepository.save(user);
        String token = jwtService.generate(saved);
        return new AuthResponseDto(UserGetDto.fromEntity(saved), token, jwtService.getExpiration());
    }

    @Override
    @Transactional(readOnly = true)
    public AuthResponseDto login(LoginRequestDto request) {
        String normalizedUsername = request.username().trim();
        UserEntity user = userRepository.findByUsernameIgnoreCase(normalizedUsername)
                .orElseThrow(this::invalidCredentials);

        if (!Boolean.TRUE.equals(user.getActive())
                || !passwordEncoder.matches(request.password(), user.getPassword())) {
            throw invalidCredentials();
        }

        String token = jwtService.generate(user);
        return new AuthResponseDto(UserGetDto.fromEntity(user), token, jwtService.getExpiration());
    }

    @Override
    @Transactional
    public void changeMyPassword(ChangePasswordRequestDto request) {
        UserEntity authenticated = CurrentUser.get();
        UserEntity user = userRepository.findById(authenticated.getId())
                .orElseThrow(this::invalidCredentials);

        if (!passwordEncoder.matches(request.currentPassword(), user.getPassword())) {
            throw new BusinessException("Senha atual incorreta.");
        }

        user.setPassword(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);
    }

    private InvalidCredentialsException invalidCredentials() {
        return new InvalidCredentialsException(
                messageSource.getMessage("exception.invalid.credentials", null, LocaleContextHolder.getLocale())
        );
    }
}
